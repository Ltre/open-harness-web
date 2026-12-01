export type ConversationSource = 'development-demo'
export type ConversationTaskState = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
export interface ChatMessage {
  id: string; sessionId: string; taskId: string; role: 'user' | 'assistant'; content: string
  status: 'streaming' | 'completed' | 'failed' | 'cancelled'; source: ConversationSource
  createdAt: string; updatedAt: string
}
export interface ConversationTask {
  id: string; sessionId: string; userMessageId: string; assistantMessageId: string
  state: ConversationTaskState; errorCode: string | null; source: ConversationSource
  createdAt: string; updatedAt: string
}
export interface PlatformEvent {
  schemaVersion: 1; eventId: string; webSessionId: string; taskId: string | null
  seq: number; occurredAt: string; source: ConversationSource; kind: string
  codexThreadId: null; turnId: null; nativeMethod: null; payload: Record<string, unknown>
}
export interface ConversationSnapshot {
  messages: ChatMessage[]; tasks: ConversationTask[]; lastSeq: number; hasOlder: boolean
}
export interface SessionLog {
  text: string; logGeneration: string; offsetBytes: number; nextOffsetBytes: number; hasMore: boolean
}
