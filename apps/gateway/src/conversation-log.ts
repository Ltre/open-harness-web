import { mkdir, open, rename, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { PlatformEvent, SessionLog } from '../../../packages/contracts/src/conversation.js'
import type { ConversationStore } from './conversation-store.js'
const escapeMarkdown = (s: string) => s.replace(/[\\\x60*_{}[\]<>#|!]/g, '\\$&')
interface RenderCursor { messageId:string|null }
function segment(event: PlatformEvent, cursor:RenderCursor) {
  const p=event.payload, task=event.taskId ?? '无'
  if(event.kind==='message.created') {
    const message=p.message as {id:string;role:string;content:string}
    if(message.role!=='user')return ''
    cursor.messageId=message.id
    return '\n\n## 用户 · 任务 '+task+'\n\n'+escapeMarkdown(message.content)
  }
  if(event.kind==='message.delta') {
    const id=String(p.messageId)
    const heading=cursor.messageId===id?'':'\n\n## 助手（开发演示） · 任务 '+task+'\n\n'
    cursor.messageId=id
    return heading+escapeMarkdown(String(p.text))
  }
  if(event.kind==='task.updated') {
    const value=p.task as {state:string;errorCode:string|null}
    return '\n\n> 演示任务：'+value.state+' [任务 '+task+']'+(value.errorCode?' · '+value.errorCode:'')+'\n'
  }
  if(event.kind==='tool.updated')return '\n\n> 演示工具状态：'+String(p.phase)+' [任务 '+task+']；未执行命令或读取文件。\n'
  return ''
}
export class ConversationLogs {
  private known = new Map<string,number>()
  private pending = new Map<string,Promise<void>>()
  private speakers = new Map<string,string|null>()
  constructor(readonly root: string, readonly store: ConversationStore) {}
  private folder(session: string) {
    if (!/^[a-f0-9-]{36}$/.test(session)) throw new Error('Invalid internal session ID')
    return join(this.root,session)
  }
  sync(session: string) {
    const previous = this.pending.get(session) ?? Promise.resolve()
    const next = previous.catch(() => {}).then(() => this.write(session)).catch(error => { this.known.delete(session); throw error })
    this.pending.set(session,next)
    void next.finally(() => { if (this.pending.get(session) === next) this.pending.delete(session) }).catch(() => {})
    return next
  }
  private async write(session: string) {
    const folder = this.folder(session)
    await mkdir(join(folder,'events'), { recursive: true, mode: 0o700 })
    for (const p of [folder,join(folder,'events')]) if ((await lstat(p)).isSymbolicLink()) throw new Error('Invalid log directory')
    const first = !this.known.has(session)
    const suffix = first ? '.'+randomUUID()+'.tmp' : ''
    const logPath = join(folder,'log.md'), rawPath = join(folder,'events','000001.jsonl')
    for (const p of [logPath,rawPath]) {
      try { if ((await lstat(p)).isSymbolicLink()) throw new Error('Invalid log file') }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
    }
    const log = await open(logPath+suffix,first ? 'wx' : 'a',0o600)
    let raw
    try { raw = await open(rawPath+suffix,first ? 'wx' : 'a',0o600) }
    catch(error) { await log.close(); throw error }
    let seq = this.known.get(session) ?? 0
    const cursor:RenderCursor={messageId:first?null:this.speakers.get(session)??null}
    try {
      if (first) await log.write('# 会话日志\n\n> 开发演示，未连接真实 Codex；不执行命令或读取文件。\n')
      for (const event of this.store.events(session,seq)) {
        await raw.write(JSON.stringify(event)+'\n')
        await log.write(segment(event,cursor))
        seq = event.seq
      }
      await raw.sync(); await log.sync()
    } finally { await raw.close(); await log.close() }
    if (first) { await rename(rawPath+suffix,rawPath); await rename(logPath+suffix,logPath) }
    this.known.set(session,seq);this.speakers.set(session,cursor.messageId)
  }
  async read(session: string, offset: number): Promise<SessionLog> {
    const folder = this.folder(session)
    if (this.store.lastSeq(session) > 0) await this.sync(session)
    let file
    try { file = await open(join(folder,'log.md'),'r') }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { text: '',logGeneration: session,offsetBytes:0,nextOffsetBytes:0,hasMore:false }
      throw error
    }
    try {
      const stat = await file.stat(), generation = session+':'+stat.birthtimeMs
      if (offset > stat.size) throw new RangeError('LOG_OFFSET')
      const buffer = Buffer.alloc(65_540)
      const { bytesRead } = await file.read(buffer,0,buffer.length,offset)
      if (bytesRead && (buffer[0]! & 0xc0) === 0x80) throw new RangeError('LOG_OFFSET')
      let end = Math.min(bytesRead,65_536)
      while (end < bytesRead && end > 0 && (buffer[end]! & 0xc0) === 0x80) end--
      return { text: buffer.subarray(0,end).toString('utf8'),logGeneration:generation,offsetBytes:offset,
        nextOffsetBytes:offset+end,hasMore:offset+end<stat.size }
    } finally { await file.close() }
  }
  async drain() { await Promise.allSettled([...this.pending.values()]) }
}
