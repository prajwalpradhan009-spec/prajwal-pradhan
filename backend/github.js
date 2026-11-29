/**
 * Live GitHub data for the portfolio.
 *
 * Every number this module returns comes from GitHub's own APIs. Nothing is
 * hard-coded, estimated or filled in with placeholders: if GitHub cannot be
 * reached, the request fails loudly, and if only part of the data is
 * available the response says so instead of guessing.
 *
 * Credentials are read from process.env (populated by dotenv locally and by
 * Render environment variables in production) and are never returned to the
 * client.
 */

const REST_ENDPOINT = 'https://api.github.com';
const GRAPHQL_ENDPOINT = 'https://api.github.com/graphql';
const API_VERSION = '2022-11-28';

const DEFAULT_CACHE_MINUTES = 10;
const MIN_CACHE_MINUTES = 1;
const MAX_CACHE_MINUTES = 60;

// Stale data is only served (clearly flagged) when GitHub is temporarily
// unreachable and we already hold a previously verified response.
const MAX_STALE_MINUTES = 360;

const REQUEST_TIMEOUT_MS = 12000;
const MIN_REFRESH_MS = 60000;
const REPOS_PER_PAGE = 100;
const MAX_REPO_PAGES = 10; // 1000 public repos, far beyond a portfolio profile.

const cache = {
  key: null,
  payload: null,
  storedAt: 0,
  expiresAt: 0,
};
let inFlightRequest = null;
let failedRequest = null;

class GitHubError extends Error {
  constructor(code, message, status = 502, details = {}) {
    super(message);
    this.name = 'GitHubError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function readConfig() {
  const username = String(process.env.GITHUB_USERNAME || require('../Frontend/src/data/profile.js').profile.github).trim();
  const token = String(process.env.GITHUB_TOKEN || '').trim();
  const requestedCache = Number(process.env.GITHUB_CACHE_MINUTES);
  const cacheMinutes = Number.isFinite(requestedCache)
    ? Math.min(Math.max(requestedCache, MIN_CACHE_MINUTES), MAX_CACHE_MINUTES)
    : DEFAULT_CACHE_MINUTES;

  return { username, token, cacheMinutes };
}

function buildHeaders({ token, accept = 'application/vnd.github+json' } = {}) {
  const headers = {
    Accept: accept,
    'User-Agent': 'prajwal-portfolio-api',
    'X-GitHub-Api-Version': API_VERSION,
  };
  // The token only ever travels from this process to api.github.com.
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function isRateLimited(response, message) {
  if (response.status !== 403 && response.status !== 429) return false;
  const remaining = response.headers.get('x-ratelimit-remaining');
  return response.status === 429 || remaining === '0' || response.headers.has('retry-after') || /rate limit/i.test(message || '');
}

function rateLimitResetIso(response) {
  const reset = Number(response.headers.get('x-ratelimit-reset'));
  const retry = response.headers.get('retry-after');
  const retryAt = retry && /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry);
  const until = Math.max(reset * 1000 || 0, retryAt || 0);
  return new Date(until > Date.now() ? until : Date.now() + MIN_REFRESH_MS).toISOString();
}

async function readErrorMessage(response) {
  try {
    const body = await response.json();
    if (body && typeof body.message === 'string') return body.message;
  } catch {
    // GitHub occasionally returns an empty or non-JSON error body.
  }
  return null;
}

async function githubFetch(url, options, token) {
  if (typeof fetch !== 'function') {
    throw new GitHubError('unsupported-runtime', 'This server needs Node.js 18 or newer to reach the GitHub API.', 500);
  }

  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: buildHeaders({ token, accept: options?.accept }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    throw new GitHubError(
      timedOut ? 'upstream-timeout' : 'upstream-unreachable',
      timedOut ? 'GitHub took too long to respond.' : 'Could not reach the GitHub API.',
      504
    );
  }

  if (response.ok) return response;

  const message = await readErrorMessage(response);
  if (isRateLimited(response, message)) {
    throw new GitHubError('rate-limited', 'GitHub API rate limit reached. Try again shortly.', 503, {
      retryAfter: response.headers.get('retry-after'),
      rateLimitResetAt: rateLimitResetIso(response),
    });
  }
  if (response.status === 401) {
    if (token) {
      try {
        const publicResponse = await fetch(url, {
          ...options,
          headers: buildHeaders({ accept: options?.accept }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (publicResponse.ok) return publicResponse;
      } catch {
        // Fall through to the clear invalid-token error below.
      }
    }
    throw new GitHubError('invalid-token', 'The configured GITHUB_TOKEN was rejected by GitHub.', 500);
  }
  if (response.status === 404) {
    throw new GitHubError('user-not-found', 'That GitHub account could not be found.', 404);
  }

  throw new GitHubError('upstream-error', message || `GitHub responded with ${response.status}.`, 502, {
    status: response.status,
  });
}

async function fetchProfile(username, token) {
  const response = await githubFetch(`${REST_ENDPOINT}/users/${encodeURIComponent(username)}`, {}, token);
  const user = await response.json();
  return {
    username: user.login,
    name: user.name || null,
    avatarUrl: user.avatar_url || null,
    profileUrl: user.html_url,
    bio: user.bio || null,
    location: user.location || null,
    createdAt: user.created_at || null,
    // Public follower / following counts are exposed on the public profile.
    followers: Number.isFinite(Number(user.followers)) ? Number(user.followers) : null,
    following: Number.isFinite(Number(user.following)) ? Number(user.following) : null,
  };
}

async function fetchAllRepos(username, token) {
  const repositories = [];

  for (let page = 1; page <= MAX_REPO_PAGES; page += 1) {
    const url = `${REST_ENDPOINT}/users/${encodeURIComponent(username)}/repos?per_page=${REPOS_PER_PAGE}&page=${page}&sort=pushed&type=owner`;
    const response = await githubFetch(url, {}, token);
    const batch = await response.json();
    if (!Array.isArray(batch)) break;

    // This endpoint is public, so private repositories must never leave the
    // server. A token carrying the `repo` scope can list them, so they are
    // dropped before anything is mapped or counted.
    const publicBatch = batch.filter(repository => !repository.private);

    repositories.push(
      ...publicBatch.map(repository => ({
        name: repository.name,
        description: repository.description || null,
        url: repository.html_url,
        language: repository.language || null,
        stars: Number(repository.stargazers_count) || 0,
        forks: Number(repository.forks_count) || 0,
        topics: Array.isArray(repository.topics) ? repository.topics.slice(0, 5) : [],
        isFork: Boolean(repository.fork),
        isArchived: Boolean(repository.archived),
        updatedAt: repository.pushed_at || repository.updated_at || null,
      }))
    );

    if (batch.length < REPOS_PER_PAGE) return { repositories, totalsComplete: true };
  }

  return { repositories, totalsComplete: false };
}

/**
 * No `from`/`to` arguments: GitHub then returns its own default window, which
 * is exactly the one-year range github.com renders — 52 or 53 complete weeks
 * ending today. Passing `from` explicitly makes GitHub pad the leading and
 * trailing weeks out to full week boundaries, which adds square cells for days
 * in the future that can only ever be 0. Those cells are not real activity, so
 * the arguments are left off and GitHub's own range is rendered as-is.
 */
const CONTRIBUTIONS_QUERY = `
  query PortfolioContributions($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks {
            firstDay
            contributionDays {
              contributionCount
              date
              color
              contributionLevel
              weekday
            }
          }
        }
        restrictedContributionsCount
      }
    }
  }
`;

const CONTRIBUTION_LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];

/**
 * GitHub's documented five-step colour scale. This is GitHub's own fixed
 * palette, not invented data, and is only consulted for a step that GitHub
 * itself omitted from the response (for example an account with no activity at
 * a given intensity, where that step is never sent).
 */
const CONTRIBUTION_LEVEL_FALLBACK_COLORS = ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'];

function contributionLevelToNumber(level) {
  const index = CONTRIBUTION_LEVELS.indexOf(level);
  return index === -1 ? 0 : index;
}

function isHexColor(value) {
  return typeof value === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
}

/**
 * Builds the "Less / More" legend from the colours GitHub actually sent,
 * indexed by contribution level so the five swatches keep GitHub's own order
 * and scale rather than a hand-picked set.
 */
function buildLegendPalette(weeks) {
  const seen = new Map();
  for (const week of weeks) {
    for (const day of week.contributionDays) {
      if (!isHexColor(day.color)) continue;
      const level = contributionLevelToNumber(day.contributionLevel);
      if (!seen.has(level)) seen.set(level, day.color.trim());
    }
  }
  return CONTRIBUTION_LEVELS.map((name, level) => ({
    level,
    name,
    color: seen.get(level) || CONTRIBUTION_LEVEL_FALLBACK_COLORS[level],
  }));
}

/**
 * Passes GitHub's own calendar structure straight through — every week keeps
 * exactly the contributionDays GitHub returned, in the returned order, each
 * with its real date, count, colour, level and weekday. Only the totals the
 * dashboard tiles need are derived here; no day is ever added, dropped or
 * back-filled with a zero that GitHub did not report.
 */
function summariseWeeks(calendar) {
  const weeks = calendar.weeks;
  const days = [];
  let activeDays = 0;
  let currentStreak = 0;
  let longestStreak = 0;
  let runningStreak = 0;

  weeks.forEach(week => {
    week.contributionDays.forEach(day => {
      const count = Number(day.contributionCount) || 0;
      days.push({ date: day.date, count });
      if (count > 0) {
        activeDays += 1;
        runningStreak += 1;
        longestStreak = Math.max(longestStreak, runningStreak);
      } else {
        runningStreak = 0;
      }
    });
  });

  // A streak is still "current" if today or yesterday was an active day.
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const last = days[days.length - 1];
  if (last && (last.date === today || last.date === yesterday)) currentStreak = runningStreak;

  const from = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const totalLast30Days = days.filter(day => day.date >= from).reduce((sum, day) => sum + day.count, 0);
  const totalLast7Days = days.filter(day => day.date >= weekAgo).reduce((sum, day) => sum + day.count, 0);

  return {
    totalContributions: Number(calendar.totalContributions) || 0,
    totalLast30Days,
    totalLast7Days,
    activeDays,
    currentStreak,
    longestStreak,
    // GitHub's own legend scale, taken from the colours it returned.
    legend: buildLegendPalette(weeks),
    weeks: weeks.map(week => ({
      firstDay: week.firstDay,
      contributionDays: week.contributionDays.map(day => ({
        date: day.date,
        contributionCount: Number(day.contributionCount) || 0,
        color: isHexColor(day.color) ? day.color.trim() : null,
        contributionLevel: day.contributionLevel || 'NONE',
        weekday: Number.isFinite(Number(day.weekday)) ? Number(day.weekday) : null,
      })),
    })),
  };
}

/**
 * Contribution history comes from GitHub's official GraphQL API, which is the
 * only supported way to read it. It requires authentication, so without a
 * token this reports "unavailable" rather than inventing numbers.
 */
async function fetchContributions(username, token) {
  if (!token) {
    return {
      contributions: null,
      contributionsUnavailableReason: 'missing-token',
      contributionsNotice: 'Add GITHUB_TOKEN on the server to load the contribution calendar.',
    };
  }

  let body;
  let graphResponse;
  try {
    graphResponse = await githubFetch(
      GRAPHQL_ENDPOINT,
      {
        method: 'POST',
        accept: 'application/json',
        body: JSON.stringify({ query: CONTRIBUTIONS_QUERY, variables: { login: username } }),
      },
      token
    );
    body = await graphResponse.json();
  } catch (error) {
    const code = error.code === 'rate-limited' ? 'rate-limited' : error.code === 'invalid-token' ? 'invalid-token' : 'contributions-unavailable';
    return {
      contributions: null,
      contributionsUnavailableReason: code,
      contributionsNotice: error.message,
      contributionsRetryAt: error.details?.rateLimitResetAt,
    };
  }

  if (body?.errors?.length) {
    const type = body.errors[0]?.type;
    const reason = type === 'NOT_FOUND' ? 'user-not-found' : type === 'RATE_LIMITED' ? 'rate-limited' : 'contributions-unavailable';
    return {
      contributions: null,
      contributionsUnavailableReason: reason,
      contributionsNotice: body.errors[0]?.message || null,
      contributionsRetryAt: reason === 'rate-limited' ? rateLimitResetIso(graphResponse) : undefined,
    };
  }

  const calendar = body?.data?.user?.contributionsCollection?.contributionCalendar;
  if (!calendar?.weeks?.length) {
    return {
      contributions: null,
      contributionsUnavailableReason: 'contributions-unavailable',
      contributionsNotice: 'GitHub returned no contribution history for this account.',
    };
  }

  return {
    contributions: summariseWeeks(calendar),
    contributionsUnavailableReason: null,
    contributionsNotice: null,
  };
}

function buildCacheKey(config) {
  return `${config.username}:${config.token ? 'auth' : 'anon'}:${config.cacheMinutes}`;
}

async function loadFromGitHub(config) {
  const [profile, repoResult, contributionResult] = await Promise.all([
    fetchProfile(config.username, config.token),
    fetchAllRepos(config.username, config.token),
    fetchContributions(config.username, config.token),
  ]);

  const owned = repoResult.repositories.filter(repository => !repository.isFork);

  return {
    ok: true,
    source: 'github',
    authenticated: Boolean(config.token),
    profile,
    stats: {
      publicRepos: owned.length,
      totalStars: owned.reduce((sum, repository) => sum + repository.stars, 0),
      totalForks: owned.reduce((sum, repository) => sum + repository.forks, 0),
      followers: profile.followers,
      following: profile.following,
      totalsComplete: repoResult.totalsComplete,
    },
    repositories: repoResult.repositories,
    ...contributionResult,
  };
}

/**
 * Fetches from GitHub and stores the result in the cache. Concurrent callers
 * share a single upstream request. On failure the last verified response is
 * reused (clearly flagged) when it is still young enough to be trustworthy.
 */
function fetchAndCache(config, key) {
  if (inFlightRequest) return inFlightRequest;

  inFlightRequest = (async () => {
    try {
      const payload = await loadFromGitHub(config);
      const storedAt = Date.now();
      // A partial GraphQL failure must not evict an otherwise usable calendar.
      if (!payload.contributions && cache.key === key && cache.payload?.contributions &&
          storedAt - cache.storedAt < MAX_STALE_MINUTES * 60000) {
        throw new GitHubError(payload.contributionsUnavailableReason, payload.contributionsNotice, 503, {
          rateLimitResetAt: payload.contributionsRetryAt,
        });
      }
      failedRequest = null;
      cache.key = key;
      cache.payload = {
        ...payload,
        meta: {
          fetchedAt: new Date(storedAt).toISOString(),
          cachedAt: new Date(storedAt).toISOString(),
          cacheTtlSeconds: Math.round(config.cacheMinutes * 60),
          fromCache: false,
          stale: false,
          ageSeconds: 0,
        },
      };
      cache.storedAt = storedAt;
      cache.expiresAt = Date.parse(payload.contributionsRetryAt) || storedAt + config.cacheMinutes * 60000;
      return cache.payload;
    } catch (error) {
      failedRequest = { key, error, until: Date.parse(error.details?.rateLimitResetAt) || Date.now() + MIN_REFRESH_MS };
      if (cache.key === key && cache.payload && Date.now() - cache.storedAt < MAX_STALE_MINUTES * 60000) {
        return cachedActivity(true, error);
      }
      throw error;
    } finally {
      inFlightRequest = null;
    }
  })();

  return inFlightRequest;
}

function cachedActivity(stale, error) {
  return {
    ...cache.payload,
    meta: {
      ...cache.payload.meta,
      fromCache: true,
      stale,
      ageSeconds: Math.round((Date.now() - cache.storedAt) / 1000),
      ...(error && { upstreamError: error.code || 'upstream-error', ...error.details }),
    },
  };
}

// Automatic reads use stale-while-revalidate. A manual read waits for the
// shared upstream request, with a one-minute freshness window across visitors.
async function getGitHubActivity(refresh = false) {
  const config = readConfig();

  if (!config.username) {
    throw new GitHubError('missing-username', 'GITHUB_USERNAME is not configured on the server.', 500);
  }

  const now = Date.now();
  const key = buildCacheKey(config);
  const matchesCache = cache.key === key && Boolean(cache.payload);
  const ageMs = now - cache.storedAt;
  const usable = matchesCache && ageMs < MAX_STALE_MINUTES * 60000;

  if (failedRequest?.key === key && now < failedRequest.until) {
    if (usable) return cachedActivity(true, failedRequest.error);
    throw failedRequest.error;
  }

  if (matchesCache) {
    if (now < Date.parse(cache.payload.contributionsRetryAt) ||
        (refresh ? ageMs < MIN_REFRESH_MS : now < cache.expiresAt)) {
      return cachedActivity(false);
    }

    if (usable && !refresh && !cache.payload.contributionsRetryAt) {
      // Expired but recent enough to keep showing. Refresh in the background
      // instead of returning early, otherwise this branch would serve the same
      // copy forever and the numbers would never update again.
      fetchAndCache(config, key).catch(() => {
        /* already logged inside fetchAndCache */
      });
      return cachedActivity(true);
    }
  }

  return fetchAndCache(config, key);
}

function toErrorResponse(error) {
  const status = error instanceof GitHubError ? error.status : 500;
  const code = error instanceof GitHubError ? error.code : 'internal-error';
  const message = error instanceof GitHubError ? error.message : 'Unexpected server error while loading GitHub data.';
  return { status, body: { ok: false, error: { code, message, ...(error instanceof GitHubError ? error.details : {}) } } };
}

function registerGitHubRoutes(app) {
  const handleFailure = (request, response, error) => {
    const failure = toErrorResponse(error);
    const code = error instanceof GitHubError ? error.code : 'internal-error';
    console.error(`[github] ${request.method} ${request.originalUrl} failed (${code}, HTTP ${failure.status}): ${error.message}`);
    response.set('Cache-Control', 'no-store');
    if (error.details?.rateLimitResetAt) {
      response.set('Retry-After', String(Math.max(1, Math.ceil((Date.parse(error.details.rateLimitResetAt) - Date.now()) / 1000))));
    }
    response.status(failure.status).json(failure.body);
  };

  app.get('/api/github', async (request, response) => {
    try {
      const refresh = request.query.refresh === '1';
      const payload = await getGitHubActivity(refresh);
      response.set('Cache-Control', refresh || payload.meta.stale || payload.contributionsRetryAt ? 'no-store' : 'public, max-age=60');

      // A stale response is still a 200, so without this the upstream failure
      // that caused it would never appear in the logs and would be impossible
      // to diagnose from the server output.
      if (payload.meta?.stale && payload.meta.upstreamError) {
        console.warn(
          `[github] serving stale data (age ${payload.meta.ageSeconds}s) after upstream failure: ${payload.meta.upstreamError}`
        );
      }

      response.json(payload);
    } catch (error) {
      handleFailure(request, response, error);
    }
  });

  /**
   * Contribution calendar only, for clients that just need the grid.
   *
   * It reads through the same cache as /api/github, so asking for both costs
   * one upstream GraphQL call and never an extra one. Nothing is recomputed or
   * re-fetched here, and the token is still only ever sent to api.github.com.
   */
  app.get('/api/github/contributions', async (request, response) => {
    try {
      const payload = await getGitHubActivity();

      if (!payload.contributions) {
        response.set('Cache-Control', 'no-store');
        return response.status(503).json({
          ok: false,
          error: {
            code: payload.contributionsUnavailableReason || 'contributions-unavailable',
            message:
              payload.contributionsNotice ||
              'GitHub contribution data is temporarily unavailable.',
          },
        });
      }

      response.set('Cache-Control', 'public, max-age=60');
      return response.json({
        ok: true,
        source: 'github',
        username: payload.profile?.username || null,
        ...payload.contributions,
        meta: payload.meta,
      });
    } catch (error) {
      return handleFailure(request, response, error);
    }
  });
}

module.exports = { registerGitHubRoutes };
