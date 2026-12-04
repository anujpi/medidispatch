/**
 * Reading the service's live feed (Server-Sent Events) with fetch instead of the browser's EventSource, because
 * EventSource cannot send the login token as a header (and a token in the URL would end up in logs). The stream is
 * read as it arrives and cut into events ("event: snapshot" + "data: {...}", ended by a blank line).
 *
 * How the connection is opened is swappable, so tests can push events by hand ({@link setLiveOpener}).
 */

/** What the reader reports. */
export interface LiveHandlers {
  /** one event, as its name and its data text */
  event: (name: string, data: string) => void
  /** the stream could not open or has ended; status is the HTTP status, or 0 for a network failure or a drop */
  error: (status: number) => void
}

/** An open stream. */
export interface LiveConnection {
  readonly url: string
  close: () => void
}

export type LiveOpener = (url: string, token: string | null, handlers: LiveHandlers) => LiveConnection

let opener: LiveOpener = fetchLive

/** Replaces how streams are opened (tests); null puts the real one back. */
export function setLiveOpener(replacement: LiveOpener | null) {
  opener = replacement ?? fetchLive
}

/** Opens the stream at url, sending the token if there is one. */
export function openLive(url: string, token: string | null, handlers: LiveHandlers): LiveConnection {
  return opener(url, token, handlers)
}

/**
 * Cuts complete events off the front of the text received so far.
 *
 * @returns the complete events and the unfinished rest, to be continued by the next chunk
 */
export function parseEvents(buffer: string): { events: { name: string; data: string }[]; rest: string } {
  const text = buffer.replace(/\r\n/g, '\n')
  const blocks = text.split('\n\n')
  const rest = blocks.pop() ?? ''
  const events: { name: string; data: string }[] = []
  for (const block of blocks) {
    let name = 'message'
    const data: string[] = []
    for (const line of block.split('\n')) {
      if (line.startsWith(':')) continue                  // a comment (keep-alive)
      const colon = line.indexOf(':')
      const field = colon === -1 ? line : line.slice(0, colon)
      let value = colon === -1 ? '' : line.slice(colon + 1)
      if (value.startsWith(' ')) value = value.slice(1)
      if (field === 'event') name = value
      if (field === 'data') data.push(value)
    }
    if (data.length > 0) events.push({ name, data: data.join('\n') })
  }
  return { events, rest }
}

// the real thing: fetch with the token, then read the body chunk by chunk until it ends or is closed
function fetchLive(url: string, token: string | null, handlers: LiveHandlers): LiveConnection {
  const abort = new AbortController()
  const run = async () => {
    let response: Response
    try {
      const headers: Record<string, string> = { Accept: 'text/event-stream' }
      if (token) headers.Authorization = `Bearer ${token}`
      response = await fetch(url, { headers, signal: abort.signal })
    } catch {
      if (!abort.signal.aborted) handlers.error(0)
      return
    }
    if (!response.ok || !response.body) {
      handlers.error(response.status)
      return
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const parsed = parseEvents(buffer)
        buffer = parsed.rest
        for (const e of parsed.events) handlers.event(e.name, e.data)
      }
    } catch {
      // closed by us, or the connection dropped: reported below unless closed
    }
    if (!abort.signal.aborted) handlers.error(0)
  }
  void run()
  return { url, close: () => abort.abort() }
}
