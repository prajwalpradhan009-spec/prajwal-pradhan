import React, { useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Menu, X } from 'lucide-react'
import { profile, sections } from '../data/profile'

function ActiveDot() {
  return (
    <motion.span
      aria-hidden="true"
      className="nav-active-dot"
      layoutId="navbar-active-section"
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    />
  )
}

const magneticPointer = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'

function followPointer(event) {
  if (event.pointerType !== 'mouse' || !matchMedia(magneticPointer).matches) return
  const link = event.currentTarget
  const bounds = link.getBoundingClientRect()
  link.style.setProperty('--talk-x', ((event.clientX - bounds.left) / bounds.width - 0.5) * 8 + 'px')
  link.style.setProperty('--talk-y', ((event.clientY - bounds.top) / bounds.height - 0.5) * 5 + 'px')
}

function resetPointer(event) {
  event.currentTarget.style.removeProperty('--talk-x')
  event.currentTarget.style.removeProperty('--talk-y')
}

export function Navbar({ active }) {
  const menu = useRef(null)
  const [open, setOpen] = useState(false)
  const close = () => menu.current.close()
  return (
    <>
      <header className={'masthead on-' + active}>
        <div className="mast-inner">
          <a href="#home" className="signature" aria-label="Prajwal Pradhan, home">
            <img className="nav-portrait" src={profile.portrait} width="42" height="42" alt="" />
            <span className="signature-name">
              Prajwal
              <br />
              Pradhan
            </span>
          </a>
          <nav aria-label="Primary" className="desktop-nav">
            {sections.slice(0, -1).map(([id, label]) => (
              <a key={id} href={'#' + id} aria-current={active === id ? 'location' : undefined}>
                {active === id && <ActiveDot />}
                <span className="nav-label">{label}</span>
              </a>
            ))}
          </nav>
          <a
            className="talk-link"
            href="#contact"
            aria-current={active === 'contact' ? 'location' : undefined}
            onPointerMove={followPointer}
            onPointerLeave={resetPointer}
            onPointerCancel={resetPointer}
            onBlur={resetPointer}
          >
            <i aria-hidden="true">{active === 'contact' && <ActiveDot />}</i>
            Let’s talk
          </a>
          <button
            className="menu-toggle"
            aria-label="Open navigation"
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => {
              menu.current.showModal()
              setOpen(true)
            }}
          >
            Menu <Menu size={16} />
          </button>
        </div>
      </header>
      <dialog
        id="site-menu"
        className="menu-sheet"
        ref={menu}
        onClose={() => setOpen(false)}
        data-lenis-prevent
      >
        <div className="flex items-center justify-between">
          <img className="nav-portrait" src={profile.portrait} width="42" height="42" alt={profile.name} />
          <button aria-label="Close navigation" onClick={close}>
            <X />
          </button>
        </div>
        <nav aria-label="Mobile">
          {sections.map(([id, label]) => (
            <a href={'#' + id} key={id} onClick={close} aria-current={active === id ? 'location' : undefined}>
              <span className="nav-label">{label}<span className="menu-period">.</span></span>
            </a>
          ))}
        </nav>
        <a className="mono" href={'mailto:' + profile.email}>
          {profile.email}
        </a>
      </dialog>
    </>
  )
}
