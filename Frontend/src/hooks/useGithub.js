import { useEffect, useRef, useState } from 'react'
import { profile } from '../data/profile'
import { apiBase } from '../api'

const ttl = 5 * 60_000
const key = 'pp:github:v1:' + profile.github
const cooldownKey = key + ':retryAt'
const publicApi = 'https://github-contributions-api.jogruber.de/v4/'

function read(key) {
  try { return JSON.parse(sessionStorage.getItem(key)) } catch { return null }
}

function save(key, value) {
  try { sessionStorage.setItem(key, JSON.stringify(value)) } catch { /* Storage is optional. */ }
}

function validProfile(data) {
  return data?.ok && typeof data.profile?.username === 'string' && data.stats &&
    Array.isArray(data.repositories) && data.repositories.every(repo => typeof repo?.url === 'string')
}

function validCalendar(calendar) {
  return Number.isInteger(calendar?.totalContributions) && Array.isArray(calendar.weeks) &&
    calendar.weeks.length > 0 && calendar.weeks.every(week =>
      Array.isArray(week?.contributionDays) && week.contributionDays.length > 0 &&
      week.contributionDays.every(day => day?.date && Number.isInteger(day.weekday) && Number.isInteger(day.contributionCount)))
}

function validDays(days) {
  return Array.isArray(days) && days.length > 0 && days.every(day =>
    /^\d{4}-\d{2}-\d{2}$/.test(day?.date) && Number.isFinite(Date.parse(day.date)) &&
    Number.isInteger(day.count) && day.count >= 0 && Number.isInteger(day.level) && day.level >= 0 && day.level <= 4)
}

function cached() {
  const record = read(key)
  if (!validProfile(record?.data) || !Number.isFinite(record.time)) return null
  if (validCalendar(record.data.contributions)) {
    return { ...record, updatedAt: Date.parse(record.data.meta?.fetchedAt) || record.time }
  }
  if (validDays(record.publicCalendar?.days) && Number.isFinite(record.updatedAt)) return record
  return { data: { ...record.data, contributions: null }, time: 0 }
}

function rateLimit(resetAt, retryAfter) {
  const retryTime = retryAfter && /^\d+$/.test(retryAfter)
    ? Date.now() + Number(retryAfter) * 1000 : Date.parse(retryAfter)
  const until = Math.max(Date.parse(resetAt) || 0, retryTime || 0)
  return Object.assign(new Error('rate-limited'), { retryAt: until > Date.now() ? until : Date.now() + 60_000 })
}

async function fetchJson(url, signal, manual) {
  const response = await fetch(url, { signal, cache: manual ? 'no-cache' : 'default' })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const retry = response.headers.get('Retry-After') || body?.error?.retryAfter
    if (response.status === 429 || body?.error?.code === 'rate-limited' || retry ||
        (response.status === 403 && response.headers.get('X-RateLimit-Remaining') === '0')) {
      const reset = Number(response.headers.get('X-RateLimit-Reset'))
      throw rateLimit(body?.error?.rateLimitResetAt || (reset && new Date(reset * 1000).toISOString()), retry)
    }
    throw new Error('unavailable')
  }
  return body
}

export function useGithub(enabled) {
  const [record, setRecord] = useState(cached)
  const latest = useRef(record)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [retryAt, setRetryAt] = useState(() => Number(read(cooldownKey)) || 0)
  const action = useRef(null)

  useEffect(() => {
    if (!enabled) return
    let controller
    let timer
    let disposed = false
    let blockedUntil = Number(read(cooldownKey)) || 0

    function commit(value) {
      latest.current = value
      setRecord(value)
      if (value.updatedAt) save(key, value)
    }

    async function refresh(manual = false) {
      if (controller || Date.now() < blockedUntil) return
      clearTimeout(timer)
      controller = new AbortController()
      const { signal } = controller
      const timeout = setTimeout(() => controller.abort(), 35_000)
      setLoading(true)
      setRetryAt(0)
      const previous = latest.current
      try {
        const data = await fetchJson(apiBase + '/github' + (manual ? '?refresh=1' : ''), signal, manual)
        if (!validProfile(data)) throw new Error('unavailable')
        const time = Date.now()
        const fetchedAt = Date.parse(data.meta?.fetchedAt) || time
        if (!previous?.updatedAt && !disposed) {
          commit({ data: { ...data, contributions: null }, time: 0 })
        }
        if (data.meta?.stale && previous?.updatedAt) {
          if (data.meta.upstreamError === 'rate-limited') throw rateLimit(data.meta.rateLimitResetAt)
          throw new Error('stale')
        }
        if (data.contributionsUnavailableReason === 'rate-limited') throw rateLimit(data.contributionsRetryAt)

        let value
        if (validCalendar(data.contributions)) {
          value = { data, time, updatedAt: fetchedAt }
        } else {
          // A partial response must never displace a verified GraphQL calendar.
          if (data.contributions || previous?.data.contributions) throw new Error('calendar')
          const year = new Date().getFullYear()
          const publicData = await fetchJson(publicApi + encodeURIComponent(data.profile.username) + '?y=' + year, signal, manual)
          if (!validDays(publicData?.contributions) || !Number.isFinite(publicData.total?.[year]))
            throw new Error('calendar')
          value = {
            data, time, updatedAt: Date.now(),
            publicCalendar: { days: publicData.contributions, total: publicData.total[year] },
          }
        }
        if (disposed) return
        if (previous?.updatedAt > value.updatedAt) throw new Error('stale')
        commit(value)
        if (data.meta?.upstreamError === 'rate-limited') throw rateLimit(data.meta.rateLimitResetAt)
        if (data.meta?.stale) setMessage('Showing saved GitHub activity.')
        else if (manual && data.meta?.fromCache && !value.publicCalendar) setMessage('Calendar is up to date.')
        else setMessage('')
      } catch (error) {
        if (disposed) return
        if (error.retryAt) {
          blockedUntil = error.retryAt
          save(cooldownKey, blockedUntil)
          setRetryAt(blockedUntil)
        } else if (latest.current?.updatedAt) {
          setMessage(error.message === 'stale' ? 'Showing saved GitHub activity.' : 'Refresh failed. Showing the saved calendar.')
        } else {
          setMessage(latest.current ? 'Contribution calendar is temporarily unavailable.' : 'GitHub activity is temporarily unavailable.')
        }
      } finally {
        clearTimeout(timeout)
        controller = null
        if (!disposed) {
          setLoading(false)
          const cooling = blockedUntil > Date.now()
          timer = setTimeout(() => refresh(cooling), cooling ? blockedUntil - Date.now() : ttl)
        }
      }
    }

    action.current = () => refresh(true)
    const cooling = blockedUntil > Date.now()
    const delay = (cooling ? blockedUntil : (latest.current?.time || 0) + ttl) - Date.now()
    if (delay > 0) timer = setTimeout(() => refresh(cooling), delay)
    else refresh()
    return () => {
      disposed = true
      action.current = null
      clearTimeout(timer)
      controller?.abort()
    }
  }, [enabled])

  const limited = retryAt > Date.now()
  const status = limited
    ? 'Rate limited. Retry after ' + new Date(retryAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '.'
    : message
  return { record, loading, status, limited, refresh: () => action.current?.() }
}
