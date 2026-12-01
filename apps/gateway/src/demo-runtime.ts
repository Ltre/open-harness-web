import { DevelopmentDemoAdapter, type ConversationDriver } from './development-demo-adapter.js'
import type { ConversationStore } from './conversation-store.js'
import type { ConversationLogs } from './conversation-log.js'
export class DemoRuntime {
  private active = new Map<string,Promise<void>>()
  private stopping = false
  readonly listeners = new Set<(session: string) => void>()
  private readonly driver:ConversationDriver
  constructor(readonly store: ConversationStore, readonly logs: ConversationLogs, stepMs = 60) { this.driver=new DevelopmentDemoAdapter(stepMs) }
  async initialize() {
    this.store.failUnfinished('SERVICE_RESTARTED')
    for (const session of this.store.eventSessions()) await this.logs.sync(session)
  }
  async publish(session: string) {
    await this.logs.sync(session)
    for (const listener of this.listeners) listener(session)
  }
  async submitted(session: string) { await this.publish(session); this.pump() }
  private pump() {
    if (this.stopping) return
    for (const task of this.store.queued()) {
      if (this.active.size >= 4) break
      if (this.active.has(task.sessionId)) continue
      const run = this.execute(task.id).catch(async () => {
        this.store.setState(task.id,'failed','DEMO_FAILED')
        await this.publish(task.sessionId).catch(() => {})
      }).finally(() => { this.active.delete(task.sessionId); this.pump() })
      this.active.set(task.sessionId,run)
    }
  }
  private async execute(id: string) {
    const task = this.store.setState(id,'running')
    if (!task || task.state !== 'running') return
    await this.publish(task.sessionId)
    const text = this.store.getMessage(task.userMessageId)!.content
    for await (const signal of this.driver.run(text)) {
      if (this.stopping || this.store.getTask(id)?.state!=='running') return
      if (signal.kind==='text-delta') { if(!this.store.append(id,signal.text))return }
      else this.store.tool(id,signal.phase)
      await this.publish(task.sessionId)
    }
    this.store.setState(id,'completed')
    await this.publish(task.sessionId)
  }
  async close() {
    this.stopping = true
    await Promise.allSettled([...this.active.values()])
    this.store.failUnfinished('SERVICE_STOPPED')
    for (const session of this.store.eventSessions()) await this.logs.sync(session).catch(() => {})
    await this.logs.drain()
  }
}
