import React, { useRef, useState } from 'react'
import { motion, useInView, useSpring } from 'framer-motion'
import { ArrowUpRight, LockKeyhole, X } from 'lucide-react'
import { apiBase } from '../api'
import '../styles/certifications.css'

const certificateId = 'letsupgrade-python-bootcamp'
const pointerMotion = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'
const bounce = { stiffness: 460, damping: 14, mass: 0.7 }

function Letter({ children }) {
  const x = useSpring(0, bounce)
  const y = useSpring(0, bounce)
  function follow(event) {
    if (event.pointerType !== 'mouse' || !matchMedia(pointerMotion).matches) return
    const rect = event.currentTarget.getBoundingClientRect()
    x.set(((event.clientX - rect.left) / rect.width - 0.5) * 12)
    y.set(-14 + ((event.clientY - rect.top) / rect.height - 0.5) * 12)
  }
  function release() {
    x.set(0)
    y.set(0)
  }
  return (
    <span className="certificate-letter" onPointerMove={follow} onPointerLeave={release} onPointerCancel={release}>
      <motion.span style={{ x, y }}>{children}</motion.span>
    </span>
  )
}

function RequestAccess() {
  const dialog = useRef(null)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (status === 'sending') return
    const email = new FormData(event.currentTarget).get('email')
    setStatus('sending')
    try {
      const response = await fetch(apiBase + '/certificate-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ certificate: certificateId, email }),
        signal: AbortSignal.timeout(15000),
      })
      if (response.status === 202 && response.headers.get('content-type')?.includes('application/json')) {
        setStatus('sent')
        return
      }
      setError(response.status === 429 ? 'Too many requests. Try again later.' : 'Your request couldn’t be recorded. Please try again.')
    } catch {
      setError('Couldn’t reach the server. Check your connection and try again.')
    }
    setStatus('error')
  }

  return (
    <>
      <button type="button" className="pill certificate-request certificate-cta" aria-haspopup="dialog" onClick={() => dialog.current.showModal()}>
        Request Access
        <ArrowUpRight size={20} aria-hidden="true" />
      </button>
      <dialog ref={dialog} className="certificate-dialog" aria-labelledby="certificate-request-title" data-lenis-prevent>
        <button className="certificate-close" aria-label="Close request" onClick={() => dialog.current.close()}>
          <X size={20} />
        </button>
        <h3 id="certificate-request-title">Request certificate access</h3>
        <p>LetsUpgrade · Python Bootcamp</p>
        {status !== 'sent' && (
          <form onSubmit={submit}>
            <label htmlFor="certificate-email">Email for a reply</label>
            <input id="certificate-email" name="email" type="email" autoComplete="email" maxLength={254} required autoFocus />
            <button className="pill certificate-request" disabled={status === 'sending'}>
              {status === 'sending' ? 'Sending…' : 'Send request'}
            </button>
          </form>
        )}
        <p role="status">
          {status === 'sent' ? 'Request received. Prajwal can review it and reply by email.' : status === 'error' ? error : ''}
        </p>
      </dialog>
    </>
  )
}

function CertificateCard() {
  const preview = useRef(null)
  const details = useRef(null)
  const previewVisible = useInView(preview, { once: true })
  const detailsVisible = useInView(details, { once: true })
  const x = useSpring(0, { stiffness: 150, damping: 26 })
  const y = useSpring(0, { stiffness: 150, damping: 26 })

  function follow(event) {
    if (event.pointerType !== 'mouse' || !matchMedia(pointerMotion).matches || event.target.closest('dialog')) return
    const rect = event.currentTarget.getBoundingClientRect()
    x.set((event.clientX - rect.left) / rect.width * 2 - 1)
    y.set((event.clientY - rect.top) / rect.height * 2 - 1)
  }

  function release() {
    x.set(0)
    y.set(0)
  }

  return (
    <div className="certificate-cards" onPointerMove={follow} onPointerLeave={release} onPointerCancel={release}>
      <motion.article className="certificate-card" aria-labelledby="python-bootcamp-title" style={{ '--cert-x': x, '--cert-y': y }}>
        <div className="certificate-card-header mono">
          <span>Professional certification</span>
          <time dateTime="2026">2026</time>
        </div>
        <div className="certificate-card-body">
          <div ref={preview} className="certificate-preview" data-visible={previewVisible}>
            <div className="certificate-photo">
              <img src="/media/python-bootcamp-preview.webp" width="720" height="510" loading="lazy" alt="" draggable="false" />
            </div>
            <div className="certificate-badge">
              <LockKeyhole size={24} aria-hidden="true" />
              <strong>Private Certificate</strong>
              <small>Approval required</small>
            </div>
          </div>
          <div ref={details} className="certificate-details" data-visible={detailsVisible}>
            <div className="certificate-heading">
              <p className="certificate-issuer mono">LetsUpgrade</p>
              <h3 id="python-bootcamp-title">Python<br />Bootcamp<span aria-hidden="true">.</span></h3>
            </div>
            <dl>
              <div><dt>Awarded to</dt><dd>Prajwal Pradhan</dd></div>
              <div><dt>Course dates</dt><dd>28–30 May 2026</dd></div>
              <div><dt>Duration</dt><dd>3 days</dd></div>
              <div><dt>Issued</dt><dd><time dateTime="2026-05-29">29 May 2026</time></dd></div>
            </dl>
            <div className="certificate-action"><RequestAccess /></div>
          </div>
        </div>
      </motion.article>
    </div>
  )
}

export default function Certifications() {
  const title = useRef(null)
  const revealTitle = useInView(title, { once: true })
  return (
    <section id="certificates" className="certifications" aria-label="Certifications">
      <div className="section-wrap">
        <div className="kicker"><i className="signal" /> Verified learning &amp; achievements</div>
        <h2 ref={title} className="section-title certificate-title" aria-label="Learned. Certified." data-visible={revealTitle}>
          {['LEARNED.', 'CERTIFIED.'].map(line => (
            <span className="certificate-line" aria-hidden="true" key={line}>
              {[...line].map((letter, index) => <Letter key={index}>{letter}</Letter>)}
            </span>
          ))}
        </h2>
        <CertificateCard />
      </div>
    </section>
  )
}
