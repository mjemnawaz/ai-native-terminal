import { randomBytes, timingSafeEqual } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { TOKEN_HEADER } from './settings'
import type { HookEvent } from './status'

/** Tool payloads (e.g. a big file read) can be large; anything past this is rejected. */
const MAX_BODY_BYTES = 8 * 1024 * 1024
const ROUTE = /^\/hook\/([A-Za-z0-9-]{1,64})$/

/**
 * Local HTTP receiver for Claude Code hook events. Listens on loopback only; every tab has its own
 * URL and secret token, so a stray local process can't spoof another session's status.
 */
export class HookServer {
  private server: http.Server | null = null
  private readonly tokens = new Map<string, string>()
  private port = 0

  constructor(private readonly onEvent: (tabId: string, event: HookEvent) => void) {}

  async start(): Promise<void> {
    const server = http.createServer((req, res) => this.handle(req, res))
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    this.port = (server.address() as AddressInfo).port
    this.server = server
  }

  stop(): void {
    this.server?.close()
    this.server = null
    this.tokens.clear()
  }

  /** Create (or replace) the secret for a tab. */
  register(tabId: string): string {
    const token = randomBytes(24).toString('hex')
    this.tokens.set(tabId, token)
    return token
  }

  unregister(tabId: string): void {
    this.tokens.delete(tabId)
  }

  urlFor(tabId: string): string {
    return `http://127.0.0.1:${this.port}/hook/${tabId}`
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    const reply = (status: number): void => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(status === 200 ? '{}' : JSON.stringify({ error: http.STATUS_CODES[status] }))
    }

    const match = ROUTE.exec(req.url ?? '')
    if (!match) return reply(404)
    if (req.method !== 'POST') return reply(405)

    const tabId = match[1]
    const expected = this.tokens.get(tabId)
    if (!expected) return reply(404)
    if (!tokensEqual(expected, req.headers[TOKEN_HEADER.toLowerCase()])) return reply(401)

    const chunks: Buffer[] = []
    let size = 0
    let rejected = false
    req.on('data', (chunk: Buffer) => {
      if (rejected) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        rejected = true
        reply(413)
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (rejected) return
      let event: unknown
      try {
        event = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch {
        return reply(400)
      }
      if (!isHookEvent(event)) return reply(400)
      try {
        this.onEvent(tabId, event)
      } catch (err) {
        console.error('hook handler failed', err)
      }
      reply(200)
    })
  }
}

function isHookEvent(value: unknown): value is HookEvent {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Record<string, unknown>).hook_event_name === 'string'
  )
}

function tokensEqual(expected: string, received: string | string[] | undefined): boolean {
  if (typeof received !== 'string') return false
  const a = Buffer.from(expected)
  const b = Buffer.from(received)
  return a.length === b.length && timingSafeEqual(a, b)
}
