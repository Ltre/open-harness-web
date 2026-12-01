import { randomUUID } from 'node:crypto'
import type { PlatformStore } from './store.js'
import type { ChatMessage, ConversationTask, ConversationTaskState, ConversationSnapshot, PlatformEvent } from '../../../packages/contracts/src/conversation.js'
type Row = Record<string, unknown>
export class ConversationError extends Error {
  constructor(readonly code: string, readonly status = 409) { super(code) }
}
export class ConversationStore {
  constructor(readonly platform: PlatformStore) {}
  private get db() { return this.platform.db }
  private atomic<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try { const value = work(); this.db.exec('COMMIT'); return value }
    catch (error) { this.db.exec('ROLLBACK'); throw error }
  }
  private message(row: Row): ChatMessage {
    return { id: String(row.id), sessionId: String(row.session_id), taskId: String(row.task_id),
      role: row.role as ChatMessage['role'], content: String(row.content), status: row.status as ChatMessage['status'],
      source: 'development-demo', createdAt: String(row.created_at), updatedAt: String(row.updated_at) }
  }
  private task(row: Row): ConversationTask {
    return { id: String(row.id), sessionId: String(row.session_id), userMessageId: String(row.user_message_id),
      assistantMessageId: String(row.assistant_message_id), state: row.state as ConversationTaskState,
      errorCode: row.error_code ? String(row.error_code) : null, source: 'development-demo',
      createdAt: String(row.created_at), updatedAt: String(row.updated_at) }
  }
  getTask(id: string) { const r = this.db.prepare('SELECT * FROM conversation_tasks WHERE id=?').get(id); return r ? this.task(r) : null }
  getMessage(id: string) { const r = this.db.prepare('SELECT * FROM conversation_messages WHERE id=?').get(id); return r ? this.message(r) : null }
  lastSeq(session: string) { return Number(this.db.prepare('SELECT COALESCE(MAX(seq),0) AS seq FROM conversation_events WHERE session_id=?').get(session)?.seq) }
  snapshot(session: string): ConversationSnapshot {
    const messages = this.db.prepare('SELECT * FROM conversation_messages WHERE session_id=? ORDER BY rowid DESC LIMIT 201').all(session)
    const tasks = this.db.prepare('SELECT * FROM conversation_tasks WHERE session_id=? ORDER BY rowid DESC LIMIT 200').all(session)
    return { messages: messages.slice(0,200).reverse().map(r => this.message(r)), tasks: tasks.reverse().map(r => this.task(r)),
      lastSeq: this.lastSeq(session), hasOlder: messages.length > 200 }
  }
  private event(session: string, task: string | null, kind: string, payload: Record<string, unknown>) {
    const e: PlatformEvent = { schemaVersion: 1, eventId: randomUUID(), webSessionId: session, taskId: task,
      seq: this.lastSeq(session) + 1, occurredAt: new Date().toISOString(), source: 'development-demo',
      kind, codexThreadId: null, turnId: null, nativeMethod: null, payload }
    this.db.prepare('INSERT INTO conversation_events(session_id,seq,event_json) VALUES(?,?,?)').run(session,e.seq,JSON.stringify(e))
    return e
  }
  *events(session: string, after = 0): Generator<PlatformEvent> {
    for (const r of this.db.prepare('SELECT event_json FROM conversation_events WHERE session_id=? AND seq>? ORDER BY seq').iterate(session,after)) {
      yield JSON.parse(String(r.event_json)) as PlatformEvent
    }
  }
  eventPage(session: string, after: number, limit = 250) {
    return this.db.prepare('SELECT event_json FROM conversation_events WHERE session_id=? AND seq>? ORDER BY seq LIMIT ?')
      .all(session,after,limit).map(r => JSON.parse(String(r.event_json)) as PlatformEvent)
  }
  eventSessions() { return this.db.prepare('SELECT DISTINCT session_id FROM conversation_events').all().map(r => String(r.session_id)) }
  createTurn(owner: string, session: string, key: string, text: string) {
    return this.atomic(() => {
      if (!this.platform.getSession(session,owner)) throw new ConversationError('NOT_FOUND',404)
      const old = this.db.prepare('SELECT * FROM conversation_tasks WHERE session_id=? AND client_key=?').get(session,key)
      if (old) {
        const task = this.task(old), message = this.getMessage(task.userMessageId)!
        if (message.content !== text) throw new ConversationError('IDEMPOTENCY_CONFLICT')
        return { task, message, duplicate: true }
      }
      const pending = this.db.prepare("SELECT COUNT(*) AS n FROM conversation_tasks WHERE session_id=? AND state IN ('queued','running')").get(session)
      const total = this.db.prepare("SELECT COUNT(*) AS n FROM conversation_tasks WHERE state IN ('queued','running')").get()
      if (Number(pending?.n) >= 8 || Number(total?.n) >= 128) throw new ConversationError('QUEUE_FULL',429)
      const id = randomUUID(), user = randomUUID(), assistant = randomUUID(), now = new Date().toISOString()
      this.db.prepare('INSERT INTO conversation_tasks(id,session_id,client_key,user_message_id,assistant_message_id,state,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
        .run(id,session,key,user,assistant,'queued',now,now)
      const insert = this.db.prepare('INSERT INTO conversation_messages(id,session_id,task_id,role,content,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
      insert.run(user,session,id,'user',text,'completed',now,now)
      insert.run(assistant,session,id,'assistant','','streaming',now,now)
      const message = this.getMessage(user)!, task = this.getTask(id)!
      this.event(session,id,'message.created',{ message })
      this.event(session,id,'message.created',{ message: this.getMessage(assistant)! })
      this.event(session,id,'task.updated',{ task })
      this.db.prepare('UPDATE sessions SET updated_at=? WHERE id=?').run(now,session)
      return { task, message, duplicate: false }
    })
  }
  queued() { return this.db.prepare("SELECT id FROM conversation_tasks WHERE state='queued' ORDER BY rowid").all().map(r => this.getTask(String(r.id))!) }
  setState(id: string, state: ConversationTaskState, errorCode: string | null = null) {
    return this.atomic(() => {
      const current = this.getTask(id)
      if (!current || !['queued','running'].includes(current.state)) return current
      if (state === 'running' && current.state !== 'queued') return current
      const now = new Date().toISOString()
      this.db.prepare('UPDATE conversation_tasks SET state=?,error_code=?,updated_at=? WHERE id=?').run(state,errorCode,now,id)
      if (state !== 'running') {
        const status = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'failed'
        this.db.prepare('UPDATE conversation_messages SET status=?,updated_at=? WHERE id=?').run(status,now,current.assistantMessageId)
        this.event(current.sessionId,id,'message.updated',{ message: this.getMessage(current.assistantMessageId)! })
      }
      const task = this.getTask(id)!
      this.event(task.sessionId,id,'task.updated',{ task })
      return task
    })
  }
  append(id: string, text: string) {
    return this.atomic(() => {
      const task = this.getTask(id)
      if (!task || task.state !== 'running') return false
      this.db.prepare('UPDATE conversation_messages SET content=content||?,updated_at=? WHERE id=?')
        .run(text,new Date().toISOString(),task.assistantMessageId)
      this.event(task.sessionId,id,'message.delta',{ messageId: task.assistantMessageId, text })
      return true
    })
  }
  tool(id: string, phase: 'running' | 'completed') {
    return this.atomic(() => {
      const task = this.getTask(id)
      if (task?.state === 'running') this.event(task.sessionId,id,'tool.updated',
        { name: '演示工具状态样本', phase, executed: false, detail: '未执行命令或读取文件' })
    })
  }
  failUnfinished(code: string) {
    const tasks = this.db.prepare("SELECT id FROM conversation_tasks WHERE state IN ('queued','running')").all()
    for (const r of tasks) this.setState(String(r.id),'failed',code)
  }
}
