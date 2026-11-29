import React, { memo, useEffect, useId } from 'react'
import './robot.css'

const mouseMotion = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'

function useRobotGaze(ref) {
  useEffect(() => {
    const robot = ref.current
    const media = window.matchMedia(mouseMotion)
    let stop

    function configure() {
      stop?.()
      if (!media.matches) return
      let frame = 0, lastTime = 0
      let x = 0, y = 0
      let pointer = null
      let center = null

      function draw(now) {
        frame = 0
        if (!center) {
          const matrix = robot.getScreenCTM()
          if (!matrix) return
          center = new DOMPoint(56, 49).matrixTransform(matrix)
        }
        const dx = pointer ? pointer.x - center.x : 0
        const dy = pointer ? pointer.y - center.y : 0
        const distance = Math.hypot(dx, dy, 85)
        const targetX = dx / distance, targetY = dy / distance
        const blend = 1 - Math.exp(-Math.min(now - lastTime, 64) / 85)
        lastTime = now
        x += (targetX - x) * blend
        y += (targetY - y) * blend
        const settled = Math.abs(targetX - x) + Math.abs(targetY - y) < 0.001
        if (settled) { x = targetX; y = targetY }
        robot.style.setProperty('--look-x', x.toFixed(4))
        robot.style.setProperty('--look-y', y.toFixed(4))
        if (!settled) frame = requestAnimationFrame(draw)
      }
      function wake() {
        if (frame || document.hidden) return
        center = null
        lastTime = performance.now()
        frame = requestAnimationFrame(draw)
      }
      function neutral() {
        pointer = null
        delete robot.dataset.greeting
        wake()
      }
      function move(event) {
        if (event.pointerType !== 'mouse') return neutral()
        pointer = { x: event.clientX, y: event.clientY }
        wake()
      }
      function leave(event) {
        if (!event.relatedTarget) neutral()
      }
      function resize() {
        center = null
        if (pointer) wake()
      }
      function reset() {
        cancelAnimationFrame(frame)
        frame = 0
        x = y = 0
        pointer = center = null
        delete robot.dataset.greeting
        robot.style.removeProperty('--look-x')
        robot.style.removeProperty('--look-y')
      }
      const observer = new ResizeObserver(resize)
      observer.observe(robot)
      window.addEventListener('pointermove', move, { passive: true, capture: true })
      window.addEventListener('pointerout', leave, true)
      window.addEventListener('pointercancel', neutral)
      window.addEventListener('blur', neutral)
      window.addEventListener('resize', resize)
      document.addEventListener('visibilitychange', reset)
      stop = () => {
        observer.disconnect()
        window.removeEventListener('pointermove', move, true)
        window.removeEventListener('pointerout', leave, true)
        window.removeEventListener('pointercancel', neutral)
        window.removeEventListener('blur', neutral)
        window.removeEventListener('resize', resize)
        document.removeEventListener('visibilitychange', reset)
        reset()
      }
    }
    configure()
    media.addEventListener('change', configure)
    return () => {
      media.removeEventListener('change', configure)
      stop?.()
    }
  }, [ref])
}

export const Robot = memo(function Robot({ robotRef, phase, mouth, portrait = false }) {
  const shell = useId()
  useRobotGaze(robotRef)
  return (
    <svg ref={robotRef} className="chat-robot" viewBox={portrait ? '0 8 112 104' : '0 0 112 136'}
      aria-hidden="true" focusable="false" data-phase={phase} style={{ '--mouth': mouth }}
      onPointerEnter={event => {
        if (event.pointerType === 'mouse' && matchMedia(mouseMotion).matches) event.currentTarget.dataset.greeting = ''
      }}
      onPointerLeave={event => { delete event.currentTarget.dataset.greeting }}
      onPointerCancel={event => { delete event.currentTarget.dataset.greeting }}
    >
      <defs>
        <linearGradient id={shell} x1="0" y1="0" x2=".85" y2="1">
          <stop offset=".3" stopColor="#F2F0EB" />
          <stop offset="1" stopColor="#D3D3CF" />
        </linearGradient>
      </defs>
      {!portrait && <ellipse cx="56" cy="131" rx="25" ry="3.4" fill="#1B2A41" opacity=".2" />}
      <g fill={'url(#' + shell + ')'} stroke="#1B2A41" strokeOpacity=".16" strokeWidth=".9">
        <ellipse cx="56" cy="103" rx="23" ry="25" />
        <path d="M36 87C29 84 20 97 20 105c0 8 5 10 11 5 7-6 13-21 5-23Z" />
        <path className="robot-hand" d="M76 87c7-3 16 10 16 18 0 8-5 10-11 5-7-6-13-21-5-23Z" />
      </g>
      <rect x="44" y="92" width="24" height="17" rx="7" fill="#0D0D0D" />
      <path d="m56 94 2.3 4.3 5.2 2.1-5.2 1.8-2.3 4.3-2.4-4.3-5.1-1.8 5.1-2.1Z" fill="#FF531A" />
      <g className="robot-head">
        <g className="robot-nod">
          <path d="M56 26V13" stroke="#1B2A41" strokeWidth="3.2" />
          <circle cx="56" cy="12" r="4.8" fill="#F2F0EB" stroke="#1B2A41" strokeOpacity=".2" />
          <g fill="#1B2A41">
            <rect x="7" y="40" width="15" height="25" rx="11" />
            <rect x="90" y="40" width="15" height="25" rx="11" />
          </g>
          <rect x="15" y="22" width="82" height="61" rx="29" fill={'url(#' + shell + ')'} stroke="#1B2A41" strokeOpacity=".24" />
          <rect x="22" y="30" width="68" height="44" rx="21" fill="#0D0D0D" />
          <g className="robot-gaze">
            <g className="robot-blink" fill="#FF531A">
              <ellipse className="robot-eye" cx="42" cy="49" rx="5.7" ry="9.3" />
              <ellipse className="robot-eye" cx="70" cy="49" rx="5.7" ry="9.3" />
            </g>
          </g>
          <g stroke="#FF531A" strokeWidth="2.4" strokeLinecap="round" fill="none">
            <path className="robot-rest-mouth" d="M50 62q6 5 12 0" />
            <path className="robot-smile" d="M48 60q8 12 16 0" />
          </g>
          <path className="robot-talk" d="M49 60q7 4 14 0c0 11-14 11-14 0Z" fill="#FF531A" />
          <g className="robot-dots" fill="#FF531A">
            <circle cx="50" cy="63" r="1.6" /><circle cx="56" cy="63" r="1.6" /><circle cx="62" cy="63" r="1.6" />
          </g>
        </g>
      </g>
    </svg>
  )
})
