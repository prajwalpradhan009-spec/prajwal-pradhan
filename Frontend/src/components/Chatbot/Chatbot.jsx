import React, { useEffect, useRef, useState } from 'react'
import { X, Send } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { useChat } from './useChat'
import { Robot } from './Robot'
import { useReplyPlayback } from './useReplyPlayback'

export default function Chatbot({ active }) {
  const { messages, pending, send, latestReply } = useChat()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const panel = useRef(null),
    log = useRef(null),
    input = useRef(null)
  const reduce = useReducedMotion()
  const robot = useRef(null)
  const followLog = useRef(true)
  const playback = useReplyPlayback(latestReply, open)
  const phase = pending ? 'thinking' : playback.phase
  useEffect(() => {
    if (open && log.current && followLog.current) log.current.scrollTop = log.current.scrollHeight
  }, [open, pending, messages, playback.end])
  function ask(question) {
    if (pending || !question.trim()) return
    followLog.current = true
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const head = robot.current?.querySelector('.robot-nod')
      head?.getAnimations().forEach(animation => animation.cancel())
      head?.animate([
        { transform: 'none' },
        { transform: 'translateY(3px) scaleY(.93)', offset: .42 },
        { transform: 'none' },
      ], { duration: 390, easing: 'ease-in-out' })
    }
    send(question)
  }
  const submit = (e) => {
    e.preventDefault()
    if (!pending && text.trim()) {
      ask(text)
      setText('')
      input.current?.focus()
    }
  }
  const openChat = () => {
    followLog.current = true
    panel.current.showModal()
    setOpen(true)
  }
  return (
    <div className={'chat-root on-' + active}>
      <button
        aria-label="Ask Prajwal’s assistant"
        className="chat-launch"
        aria-expanded={open}
        aria-controls="portfolio-chat"
        onClick={openChat}
      >
        {!open && <Robot robotRef={robot} phase={phase} mouth={playback.mouth} />}
      </button>
      <dialog
        id="portfolio-chat"
        className="chat-panel"
        ref={panel}
        aria-labelledby="chat-title"
        data-lenis-prevent
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === panel.current) {
            const b = panel.current.getBoundingClientRect()
            if (
              e.clientX < b.left ||
              e.clientX > b.right ||
              e.clientY < b.top ||
              e.clientY > b.bottom
            )
              panel.current.close()
          }
        }}
      >
        {open && (
          <motion.div
            className="chat-sheet"
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', damping: 22, stiffness: 260 }}
          >
            <header>
              <span className="chat-mark">
                <Robot robotRef={robot} phase={phase} mouth={playback.mouth} portrait />
              </span>
              <div>
                <h2 id="chat-title">Ask about Prajwal</h2>
                <p>Portfolio assistant</p>
              </div>
              <button aria-label="Close chat" onClick={() => panel.current.close()} autoFocus>
                <X size={19} />
              </button>
            </header>
            <div ref={log} className="chat-log" role="log" aria-live="polite"
              onScroll={event => {
                const node = event.currentTarget
                followLog.current = node.scrollHeight - node.scrollTop - node.clientHeight < 32
              }}>
              <p className="bubble">Hi! Ask me about Prajwal’s projects, skills or availability.</p>
              {messages.map((m, i) => (
                <p key={i} className={'bubble ' + m.role}>
                  <span className="sr-only">{m.role === 'user' ? 'You' : 'Assistant'}: </span>
                  {m === latestReply ? (
                    <>
                      <span className="sr-only">{m.text}</span>
                      <span aria-hidden="true">{m.text.slice(0, playback.end)}</span>
                    </>
                  ) : m.text}
                </p>
              ))}
              {pending && (
                <p className="bubble typing" aria-label="Assistant is typing">
                  •••
                </p>
              )}
            </div>
            <div className="quick-replies">
              {['Show projects', 'Your skills?', 'Hire you?', 'Contact'].map((q) => (
                <button key={q} disabled={pending} onClick={() => ask(q)}>
                  {q}
                </button>
              ))}
            </div>
            <form onSubmit={submit}>
              <input
                aria-label="Your question"
                value={text}
                ref={input}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
                placeholder="Ask a question…"
              />
              <button aria-label="Send question" disabled={pending || !text.trim()}>
                <Send size={18} />
              </button>
            </form>
          </motion.div>
        )}
      </dialog>
    </div>
  )
}
