import React, { Suspense, lazy, useEffect, useRef } from 'react'
import { useInView } from 'framer-motion'
import { Github, GitFork, Star, BookMarked, RefreshCw } from 'lucide-react'
import { Count } from '../components/Chrome'
import { profile } from '../data/profile'
import { useGithub } from '../hooks/useGithub'

const Calendar = lazy(() => import('react-activity-calendar'))
const languagePalette = ['#FF531A', '#0D0D0D', '#595650', '#817C74']
const calendarPalette = ['#EBEDF0', '#9BE9A8', '#40C463', '#30A14E', '#216E39']
const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE']
const mouseMotion = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'

function followPointer(event) {
  if (event.pointerType !== 'mouse' || !window.matchMedia(mouseMotion).matches) return
  const card = event.currentTarget
  const bounds = card.getBoundingClientRect()
  card.style.setProperty('--gh-x', (event.clientX - bounds.left) / bounds.width - 0.5)
  card.style.setProperty('--gh-y', (event.clientY - bounds.top) / bounds.height - 0.5)
  card.dataset.tracking = 'true'
}

function resetPointer(event) {
  const card = event.currentTarget
  delete card.dataset.tracking
  card.style.removeProperty('--gh-x')
  card.style.removeProperty('--gh-y')
}

const pointerEvents = {
  onPointerMove: followPointer,
  onPointerLeave: resetPointer,
  onPointerCancel: resetPointer,
}

function Reveal({ as: Tag = 'div', order = 0, className = '', children, ...props }) {
  const ref = useRef(null)
  const visible = useInView(ref, { once: true })
  return (
    <Tag
      {...props}
      ref={ref}
      className={'gh-reveal ' + className}
      data-visible={visible || undefined}
      style={{ '--gh-delay': order * 65 + 'ms' }}
    >
      {children}
    </Tag>
  )
}

function dayLabel(day) {
  const count = day.contributionCount ?? day.count
  return day.date + ' · ' + count + (count === 1 ? ' contribution' : ' contributions')
}

function contributionLevel(day) {
  const value = day.contributionLevel ?? day.level
  const level = levels.indexOf(value)
  if (level >= 0) return level
  if (Number.isInteger(value) && value >= 0 && value <= 4) return value
  const count = day.contributionCount ?? day.count ?? 0
  return Math.min(4, Math.ceil(count / 3))
}

function RefreshButton({ loading, limited, refresh, children = 'Refresh' }) {
  return (
    <button
      type="button"
      className="pill outline gh-magnet gh-refresh"
      {...pointerEvents}
      onClick={refresh}
      disabled={loading || limited}
      aria-busy={loading}
    >
      <RefreshCw size={15} aria-hidden="true" />
      {children}
    </button>
  )
}

function CalendarView({ record, status, ...controls }) {
  const { data, publicCalendar, updatedAt } = record
  const cal = data.contributions
  const tooltip = useRef(null)
  const hideTooltip = () => { tooltip.current.hidden = true }
  const showTooltip = (event) => {
    const cell = event.target.closest('[data-gh-day]')
    if (!cell) return hideTooltip()
    const tip = tooltip.current
    const card = tip.parentElement
    const bounds = card.getBoundingClientRect()
    const square = cell.getBoundingClientRect()
    tip.textContent = cell.getAttribute('aria-label')
    tip.hidden = false
    const left = square.left - bounds.left + (square.width - tip.offsetWidth) / 2
    tip.style.left = Math.max(4, Math.min(left, card.clientWidth - tip.offsetWidth - 4)) + 'px'
    tip.style.top = square.top - bounds.top - tip.offsetHeight - 6 + 'px'
  }

  useEffect(() => {
    hideTooltip()
    const dismissOutside = (event) => {
      if (!tooltip.current.parentElement.contains(event.target)) hideTooltip()
    }
    document.addEventListener('pointerdown', dismissOutside)
    return () => document.removeEventListener('pointerdown', dismissOutside)
  }, [updatedAt])

  function navigateDays(event) {
    if (event.key === 'Escape') return hideTooltip()
    const offsets = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }
    if (!(event.key in offsets)) return
    const cells = [...event.currentTarget.querySelectorAll('[data-gh-day]')]
    if (!cells.length) return
    event.preventDefault()
    const index = cells.indexOf(event.target)
    const last = cells.length - 1
    const next = index < 0 ? last : Math.max(0, Math.min(last, index + offsets[event.key]))
    cells[next].focus()
  }

  return (
    <Reveal className="activity-box gh-card" order={2} {...pointerEvents}>
      <div className="gh-calendar-head">
        <h3>{cal ? cal.totalContributions.toLocaleString() + ' contributions' : 'Contribution calendar'}</h3>
        <RefreshButton {...controls} />
      </div>
      <div className="gh-calendar-info" role="status">
        <span>{updatedAt ? <>Last updated <time dateTime={new Date(updatedAt).toISOString()}>
          {new Date(updatedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })}
        </time></> : 'Awaiting first update'}</span>
        <span>{controls.loading ? 'Updating…' : status}</span>
      </div>
      <div
        className="calendar-scroll"
        tabIndex="0"
        role="region"
        aria-label="GitHub contribution calendar"
        onPointerOver={showTooltip}
        onClick={showTooltip}
        onPointerLeave={hideTooltip}
        onScrollCapture={hideTooltip}
        onFocus={showTooltip}
        onBlur={hideTooltip}
        onKeyDown={navigateDays}
      >
        {cal?.weeks ? (
          <>
            <div className="heatmap">
              {cal.weeks.map((week) => (
                <div key={week.firstDay}>
                  {week.contributionDays.map((day) => {
                    const level = contributionLevel(day)
                    return (
                      <i
                        key={day.date}
                        data-level={level}
                        data-gh-day=""
                        role="img"
                        tabIndex={-1}
                        aria-label={dayLabel(day)}
                        style={{
                          gridRow: day.weekday + 1,
                          background: calendarPalette[level],
                        }}
                      />
                    )
                  })}
                </div>
              ))}
            </div>
            <small className="mono">Past 12 months</small>
          </>
        ) : publicCalendar ? (
          <Suspense fallback={null}>
            <Calendar
              data={publicCalendar.days}
              totalCount={publicCalendar.total}
              labels={{ totalCount: '{{count}} contributions in {{year}}' }}
              theme={{ light: calendarPalette }}
              colorScheme="light"
              blockSize={11}
              blockMargin={4}
              fontSize={13}
              renderBlock={(block, day) =>
                React.cloneElement(block, {
                  className: 'heat-cell',
                  'data-gh-day': '',
                  role: 'img',
                  tabIndex: -1,
                  'aria-label': dayLabel(day),
                })
              }
            />
          </Suspense>
        ) : null}
      </div>
      <span ref={tooltip} role="tooltip" className="gh-tooltip" hidden />
    </Reveal>
  )
}

export default function GithubLive() {
  const ref = useRef(null)
  const seen = useInView(ref, { once: true, margin: '250px 0px' })
  const { record, status, ...controls } = useGithub(seen)
  const data = record?.data
  const languages = {}
  data?.repositories.forEach((r) => {
    if (r.language) languages[r.language] = (languages[r.language] || 0) + 1
  })
  const ordered = Object.entries(languages)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
  return (
    <section id="github" className="github dark-section" ref={ref}>
      <div className="section-wrap">
        <div className="kicker">
          <i className="signal" />
          Open source
        </div>
        <div className="section-heading">
          <Reveal className="gh-title-mask" {...pointerEvents}>
            <h2 className="section-title">
              GitHub, live<span>.</span>
            </h2>
          </Reveal>
          <a
            href={profile.socials.GitHub}
            target="_blank"
            rel="noreferrer"
            className="pill outline gh-magnet"
            {...pointerEvents}
          >
            <Github size={16} />
            Visit GitHub
          </a>
        </div>
        {!data && status && (
          <div className="github-error" role="status">
            {status}
            <RefreshButton {...controls}>Retry</RefreshButton>
          </div>
        )}
        {!data && !status && (
          <div className="github-skeleton" role="status">
            Loading GitHub activity…
          </div>
        )}
        {data && (
          <>
            <Reveal className="gh-overview gh-card" {...pointerEvents}>
              <div className="gh-person">
                <img
                  loading="lazy"
                  width="58"
                  height="58"
                  src={data.profile.avatarUrl || profile.portrait}
                  alt=""
                />
                <div>
                  <h3>{data.profile.name || data.profile.username}</h3>
                  <a href={data.profile.profileUrl}>@{data.profile.username}</a>
                </div>
              </div>
              <p>
                {data.profile.bio ||
                  'Full-stack development, Python tools and open-source projects.'}
              </p>
            </Reveal>
            <Reveal className="gh-stats gh-card" order={1} {...pointerEvents}>
              {[
                ['Public repos', data.stats.publicRepos],
                ['Followers', data.stats.followers],
                ['Following', data.stats.following],
                ['Stars earned', data.stats.totalStars],
              ].map(([label, n], i) => (
                <Reveal key={label} order={i + 1}>
                  <b>
                    <Count value={n ?? 0} />
                  </b>
                  <span>{label}</span>
                </Reveal>
              ))}
            </Reveal>
            <CalendarView record={record} status={status} {...controls} />
            {ordered.length > 0 && (
              <Reveal className="language-strip gh-card" order={2} {...pointerEvents}>
                <span className="mono">Top languages</span>
                {ordered.map(([name, n], i) => (
                  <Reveal key={name} order={i + 1}>
                    <i
                      style={{
                        background: languagePalette[i],
                        height: 4,
                        width: 32 + (60 * n) / ordered[0][1] + '%',
                      }}
                    />
                    {name}
                  </Reveal>
                ))}
              </Reveal>
            )}
            <div className="repo-grid">
              {data.repositories.slice(0, 6).map((r, i) => (
                <Reveal
                  as="a"
                  className="gh-card"
                  order={i % 3}
                  {...pointerEvents}
                  key={r.url}
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <BookMarked size={18} />
                  <h3>{r.name}</h3>
                  {r.description && <p>{r.description}</p>}
                  <div className="repo-meta">
                    <span>{r.language || 'Repository'}</span>
                    <span>
                      <Star size={13} />
                      {r.stars}
                    </span>
                    <span>
                      <GitFork size={13} />
                      {r.forks}
                    </span>
                    {r.updatedAt && (
                      <time dateTime={r.updatedAt}>
                        {new Date(r.updatedAt).toLocaleDateString('en-GB', {
                          month: 'short',
                          year: 'numeric',
                        })}
                      </time>
                    )}
                  </div>
                </Reveal>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
