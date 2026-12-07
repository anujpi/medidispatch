import { clockTime } from '../labels'
import { SendHorizontal } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ApiError } from '../api/client'
import { QUICK, sendChat, thread, type ChatMessage, type Writer } from '../api/chat'
import { initials } from '../member/initials'
import css from './chat.module.css'

const POLL_MS = 2_000

/**
 * One case's chat (design screen "Chat with the crew"): bubbles with the newest at the bottom, the app's own lines
 * in grey, quick replies for who is writing, and a message box. Used by the member's chat page, the crew phone and
 * the control room's case card; give it key={caseId} so another case starts fresh.
 * <p>
 * Polls every 2 seconds for what is new after the last seq it has. A sent message shows faded at once and firms up
 * when the service has it; if sending fails it goes back into the box with the reason.
 */
// ponytail: polling every 2 s; a per-case SSE stream would be instant and allow a typing indicator.
export function ChatPanel({ caseId, as, header, quick }: {
  caseId: string
  as: Writer
  header?: ReactNode
  /** one-tap replies in place of the writer's usual ones, e.g. the crew's for where the trip is */
  quick?: string[]
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [open, setOpen] = useState(true)
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const last = useRef(0)
  const nextPending = useRef(-1)

  useEffect(() => {
    let current = true
    const tick = () => {
      thread(caseId, last.current).then((t) => {
        if (!current) return
        setOpen(t.open)
        if (t.messages.length === 0) return
        last.current = t.messages[t.messages.length - 1].seq
        setMessages((before) => {
          const seen = new Set(before.map((m) => m.seq))
          return [...before, ...t.messages.filter((m) => !seen.has(m.seq))]
        })
      }, () => {})
    }
    tick()
    const timer = setInterval(tick, POLL_MS)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [caseId])

  async function send(text: string) {
    const clean = text.trim()
    if (!clean || !open) return
    const pending: ChatMessage = { seq: nextPending.current--, at: new Date().toISOString(), kind: 'TEXT', name: '', role: as,
      mine: true, urgent: false, text: clean }
    setMessages((b) => [...b, pending])
    setDraft('')
    setProblem(null)
    try {
      const saved = await sendChat(caseId, clean)
      // the next poll may have brought it already
      setMessages((b) => (b.some((m) => m.seq === saved.seq)
        ? b.filter((m) => m !== pending)
        : b.map((m) => (m === pending ? saved : m))))
    } catch (e) {
      setMessages((b) => b.filter((m) => m !== pending))
      setDraft(clean)
      setProblem(e instanceof ApiError ? e.message : 'Not sent. Check your connection and try again.')
    }
  }

  // staff words reach a worried family, so a staff quick reply only fills the box, to read and send; a patient's
  // or family member's ("Door is open") goes at once, since they may have no time to spare
  const input = useRef<HTMLInputElement>(null)
  const pick = (q: string) => {
    if (as === 'CREW' || as === 'CONTROL') {
      setDraft(q)
      input.current?.focus()
    } else {
      void send(q)
    }
  }

  return (
    <section className={css.chat} aria-label="Chat">
      {header}
      <ol className={css.thread} aria-live="polite">
        {[...shown(messages)].reverse().map((m) => <Bubble key={m.seq} m={m} />)}
        {messages.length === 0 && <li className={css.event}>Everyone on this case sees what you write here.</li>}
      </ol>
      {open ? (
        <form className={css.compose} onSubmit={(e) => { e.preventDefault(); void send(draft) }}>
          <div className={css.quick}>
            {(quick ?? QUICK[as]).map((q) => <button key={q} type="button" onClick={() => pick(q)}>{q}</button>)}
          </div>
          {problem && <p role="alert" className={css.problem}>{problem}</p>}
          <div className={css.row}>
            <input ref={input} aria-label="Message" placeholder="Message" value={draft} maxLength={500}
                   onChange={(e) => setDraft(e.target.value)} />
            <button type="submit" aria-label="Send" disabled={!draft.trim()}>
              <SendHorizontal size={20} aria-hidden="true" />
            </button>
          </div>
        </form>
      ) : (
        <p className={css.closed}>This case is closed, so the chat is read-only.</p>
      )}
    </section>
  )
}

// one status line, not a log: of back-to-back app events only the newest, so people's messages aren't crowded out
function shown(messages: ChatMessage[]): ChatMessage[] {
  return messages.filter((m, i) => !(m.kind === 'EVENT' && messages[i + 1]?.kind === 'EVENT'))
}

function Bubble({ m }: { m: ChatMessage }) {
  if (m.kind === 'EVENT') {
    return <li className={css.event}><time className={css.eventTime}>{clockTime(m.at)}</time>{m.text}</li>
  }
  if (m.mine) return <li className={css.mine} data-pending={m.seq < 0 || undefined}>{m.text}</li>
  return (
    <li className={css.theirs} data-urgent={m.urgent || undefined}>
      <span className={css.avatar} data-role={m.role} aria-hidden="true">{initials(m.name)}</span>
      <div>
        <span className={css.who}>{m.urgent ? `${m.name}, needs attention` : m.name}</span>
        <p>{m.text}</p>
      </div>
    </li>
  )
}
