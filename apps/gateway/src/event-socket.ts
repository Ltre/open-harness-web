import { WebSocketServer, WebSocket } from 'ws'
import type { FastifyInstance } from 'fastify'
import type { PlatformStore } from './store.js'
import type { ConversationStore } from './conversation-store.js'
import type { DemoRuntime } from './demo-runtime.js'
interface Subscription { token: string; digest: string; owner: string; session: string | null; seq: number; alive: boolean }
export function attachEventSocket(app: FastifyInstance, platform: PlatformStore, store: ConversationStore,
  runtime: DemoRuntime | null, origin: string, cookieName: string, member: boolean,
  cookieValue: (header: string | undefined, name: string) => string | undefined) {
  const server = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false })
  const states = new Map<WebSocket,Subscription>()
  function send(ws: WebSocket, value: unknown) {
    if (ws.readyState !== WebSocket.OPEN) return false
    if (ws.bufferedAmount > 262144) { ws.close(1013,'请重新连接并恢复游标'); return false }
    ws.send(JSON.stringify(value)); return true
  }
  function valid(ws: WebSocket, s: Subscription) {
    if (!platform.identity(s.token,'member')) { ws.close(4401,'登录已失效'); return false }
    if (s.session && !platform.getSession(s.session,s.owner)) { ws.close(4404,'会话不可访问'); return false }
    return true
  }
  function replay(ws: WebSocket, s: Subscription) {
    if (!s.session || !valid(ws,s)) return
    const last = store.lastSeq(s.session)
    if (s.seq > last) { ws.close(4409,'事件游标已失效，请重新读取会话'); return }
    while (s.seq < last) {
      const page = store.eventPage(s.session,s.seq)
      if (!page.length) { ws.close(4409,'请重新读取会话'); return }
      for (const event of page) {
        if (!send(ws,{ type: 'event', event })) return
        s.seq = event.seq
      }
    }
    send(ws,{ type: 'ack', webSessionId: s.session, seq: s.seq })
  }
  const publish = (session: string) => { for (const [ws,s] of states) if (s.session === session) replay(ws,s) }
  runtime?.listeners.add(publish)
  app.server.on('upgrade',(request,socket,head) => {
    const reject = (status: number) => { socket.end('HTTP/1.1 '+status+' Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n') }
    if (!member || request.url !== '/api/v1/events/ws') return reject(404)
    if (request.headers.host !== new URL(origin).host || request.headers.origin !== origin) return reject(403)
    const token = cookieValue(request.headers.cookie,cookieName)
    const actor = platform.identity(token,'member')
    if (!actor || !token) return reject(401)
    if (states.size >= 64 || [...states.values()].filter(s => s.digest === actor.tokenDigest).length >= 6) return reject(429)
    server.handleUpgrade(request,socket,head,ws => {
      const state: Subscription = { token, digest: actor.tokenDigest,owner: actor.user.id,session: null,seq: 0,alive:true }
      states.set(ws,state)
      ws.on('error',() => {})
      ws.on('close',() => states.delete(ws))
      ws.on('pong',() => { state.alive = true })
      ws.on('message',(raw,isBinary) => {
        if (!valid(ws,state)) return
        try {
          if (isBinary) throw new Error()
          const v: unknown = JSON.parse(raw.toString())
          if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error()
          const x = v as Record<string,unknown>
          if (Object.keys(x).sort().join(',') !== 'afterSeq,type,webSessionId' || x.type !== 'subscribe' ||
            typeof x.webSessionId !== 'string' || !/^[a-f0-9-]{36}$/.test(x.webSessionId) ||
            !Number.isSafeInteger(x.afterSeq) || Number(x.afterSeq)<0) throw new Error()
          if (!platform.getSession(x.webSessionId,state.owner)) { ws.close(4404,'会话不可访问'); return }
          state.session=x.webSessionId;state.seq=Number(x.afterSeq)
          replay(ws,state)
        } catch { ws.close(4400,'订阅格式不正确') }
      })
      send(ws,{ type:'ready' })
    })
  })
  const timer = setInterval(() => {
    for (const [ws,s] of states) {
      if (!valid(ws,s)) continue
      if (!s.alive) { ws.terminate(); continue }
      s.alive = false; ws.ping()
    }
  },1000)
  timer.unref()
  const close = () => new Promise<void>(resolve => {
    clearInterval(timer); runtime?.listeners.delete(publish)
    for (const ws of states.keys()) ws.terminate()
    server.close(() => resolve())
  })
  app.addHook('preClose',close)
  return { disconnect: (digest: string) => { for (const [ws,s] of states) if (s.digest===digest) ws.close(4401,'登录已失效') } }
}
