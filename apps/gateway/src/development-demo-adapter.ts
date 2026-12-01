import { setTimeout as delay } from 'node:timers/promises'
export type DriverSignal = { kind:'text-delta';text:string } | { kind:'tool-status';phase:'running'|'completed';executed:false }
export interface ConversationDriver {
  readonly source:'development-demo'
  run(content:string):AsyncIterable<DriverSignal>
}
/** Deterministic platform-only driver. Has no process, file, network or native RPC capability. */
export class DevelopmentDemoAdapter implements ConversationDriver {
  readonly source='development-demo' as const
  constructor(readonly stepMs=60) {}
  async *run(content:string):AsyncGenerator<DriverSignal> {
    yield {kind:'tool-status',phase:'running',executed:false}
    const response=Array.from('开发演示回复：已收到“'+Array.from(content).slice(0,240).join('')+'”。\n这是确定性的演示数据，未调用真实 Codex，也未执行任何工具。')
    for(let offset=0;offset<response.length;offset+=8) {
      await delay(this.stepMs)
      yield {kind:'text-delta',text:response.slice(offset,offset+8).join('')}
    }
    yield {kind:'tool-status',phase:'completed',executed:false}
  }
}
