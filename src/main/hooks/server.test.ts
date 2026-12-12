import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HookServer } from './server'
import { TOKEN_HEADER } from './settings'
import type { HookEvent } from './status'

let server: HookServer
let received: { tabId: string; event: HookEvent }[]

beforeEach(async () => {
  received = []
  server = new HookServer((tabId, event) => received.push({ tabId, event }))
  await server.start()
})
afterEach(() => server.stop())

const post = (url: string, token: string | undefined, body: string, method = 'POST') =>
  fetch(url, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { [TOKEN_HEADER]: token } : {}) },
    body: method === 'POST' ? body : undefined
  })

describe('HookServer', () => {
  it('delivers a valid event to the handler with the tab id', async () => {
    const token = server.register('tab-1')
    const body = JSON.stringify({ hook_event_name: 'Stop', session_id: 's1' })
    const res = await post(server.urlFor('tab-1'), token, body)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({})
    expect(received).toEqual([
      { tabId: 'tab-1', event: { hook_event_name: 'Stop', session_id: 's1' } }
    ])
  })

  it('listens on loopback only', () => {
    expect(server.urlFor('x')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/hook\/x$/)
  })

  it('rejects a missing or wrong token (401) and does not deliver', async () => {
    server.register('tab-1')
    const body = JSON.stringify({ hook_event_name: 'Stop' })
    expect((await post(server.urlFor('tab-1'), undefined, body)).status).toBe(401)
    expect((await post(server.urlFor('tab-1'), 'wrong', body)).status).toBe(401)
    expect(received).toHaveLength(0)
  })

  it("rejects one tab's token on another tab's url", async () => {
    const t1 = server.register('tab-1')
    server.register('tab-2')
    const res = await post(server.urlFor('tab-2'), t1, JSON.stringify({ hook_event_name: 'Stop' }))
    expect(res.status).toBe(401)
    expect(received).toHaveLength(0)
  })

  it('returns 404 for unknown tabs and unknown routes', async () => {
    const body = JSON.stringify({ hook_event_name: 'Stop' })
    expect((await post(server.urlFor('nobody'), 'x', body)).status).toBe(404)
    const base = server.urlFor('x').replace('/hook/x', '')
    expect((await post(`${base}/elsewhere`, 'x', body)).status).toBe(404)
  })

  it('stops accepting events after unregister', async () => {
    const token = server.register('tab-1')
    server.unregister('tab-1')
    const res = await post(
      server.urlFor('tab-1'),
      token,
      JSON.stringify({ hook_event_name: 'Stop' })
    )
    expect(res.status).toBe(404)
  })

  it('re-registering a tab invalidates the old token', async () => {
    const old = server.register('tab-1')
    const fresh = server.register('tab-1')
    const body = JSON.stringify({ hook_event_name: 'Stop' })
    expect((await post(server.urlFor('tab-1'), old, body)).status).toBe(401)
    expect((await post(server.urlFor('tab-1'), fresh, body)).status).toBe(200)
  })

  it('rejects non-POST methods', async () => {
    const token = server.register('tab-1')
    expect((await post(server.urlFor('tab-1'), token, '', 'GET')).status).toBe(405)
  })

  it('rejects malformed JSON and payloads without hook_event_name (400)', async () => {
    const token = server.register('tab-1')
    expect((await post(server.urlFor('tab-1'), token, '{ nope')).status).toBe(400)
    expect((await post(server.urlFor('tab-1'), token, '{"a":1}')).status).toBe(400)
    expect((await post(server.urlFor('tab-1'), token, '[1,2]')).status).toBe(400)
    expect(received).toHaveLength(0)
  })

  it('rejects oversized bodies (413)', async () => {
    const token = server.register('tab-1')
    const big = JSON.stringify({
      hook_event_name: 'PostToolUse',
      blob: 'x'.repeat(9 * 1024 * 1024)
    })
    const res = await post(server.urlFor('tab-1'), token, big).catch(() => null)
    // The server may cut the connection once it replies, which fetch reports as an error.
    if (res) expect(res.status).toBe(413)
    expect(received).toHaveLength(0)
  })

  it('still answers 200 if the handler throws', async () => {
    const bad = new HookServer(() => {
      throw new Error('boom')
    })
    await bad.start()
    const token = bad.register('t')
    const res = await post(bad.urlFor('t'), token, JSON.stringify({ hook_event_name: 'Stop' }))
    expect(res.status).toBe(200)
    bad.stop()
  })

  it('issues distinct, unguessable tokens', () => {
    const a = server.register('a')
    const b = server.register('b')
    expect(a).not.toBe(b)
    expect(a).toMatch(/^[0-9a-f]{48}$/)
  })
})
