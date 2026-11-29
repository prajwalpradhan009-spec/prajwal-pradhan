import { useEffect, useRef, useState } from 'react'

const idle = { phase: 'idle', end: 0, mouth: .4 }

// The API delivers a complete reply. Only its visible presentation is timed.
export function useReplyPlayback(reply, open) {
  const [frame, setFrame] = useState(idle)
  const finished = useRef(null)

  useEffect(() => {
    if (!reply) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let timer
    function finish(smile) {
      clearTimeout(timer)
      finished.current = reply
      const full = { ...idle, reply, end: reply.text.length }
      setFrame({ ...full, phase: smile ? 'happy' : 'idle' })
      if (smile) timer = setTimeout(() => setFrame(full), 1100)
    }
    function skipMotion() {
      if (motion.matches || document.hidden) finish(false)
    }
    if (finished.current === reply || motion.matches || document.hidden) {
      finish(false)
      return
    }
    if (!open) {
      finish(true)
    } else {
      const words = [...reply.text.matchAll(/\S+\s*/gu)]
      const beats = Math.min(60, words.length)
      let beat = 0
      function advance() {
        if (beat === beats) return finish(true)
        beat++
        const word = words[Math.ceil(beat * words.length / beats) - 1]
        const end = word.index + word[0].length
        const pause = /[.!?,:;]\s*$/u.test(word[0])
        setFrame({ reply, end, phase: 'talking', mouth: pause ? .25 : beat % 2 ? 1 : .52 })
        timer = setTimeout(advance, pause ? 112 : 62)
      }
      advance()
    }
    motion.addEventListener('change', skipMotion)
    document.addEventListener('visibilitychange', skipMotion)
    return () => {
      clearTimeout(timer)
      motion.removeEventListener('change', skipMotion)
      document.removeEventListener('visibilitychange', skipMotion)
    }
  }, [reply, open])

  return reply && frame.reply === reply ? frame : idle
}
