<script setup lang="ts">
import { usePlatform } from '../stores/platform'
import { useConversation } from '../stores/conversation'
const conversation=useConversation()
const platform=usePlatform()
defineProps<{display:'native'|'log'}>()
</script>
<template>
  <section class="conversation-content" :aria-busy="conversation.loading">
    <p v-if="conversation.error" role="alert" class="error-text conversation-error">{{ conversation.error }}</p>
    <template v-if="display==='native'">
      <p v-if="conversation.loading" role="status" class="history-note">正在读取已保存消息…</p>
      <p v-if="conversation.hasOlder" class="history-note">当前显示最近 200 条消息；较早记录仍保存在服务端。</p>
      <div v-if="!conversation.messages.length" class="welcome">
        <span class="eyebrow">{{ platform.bootstrap?.execution.demoEnabled ? "开发演示 · 未连接真实 Codex" : "消息驱动未启用 · 未连接真实 Codex" }}</span><h1>把想法，推进一步。</h1>
        <p>新建会话后，发送一条消息。<br />平台会保存消息、任务和事件，并生成独立日志。</p>
      </div>
      <div v-else class="message-list" aria-label="会话消息">
        <article v-for="message in conversation.messages" :key="message.id" :class="['chat-message',message.role]" :data-message-id="message.id">
          <header><strong>{{ message.role==='user'?'你':'助手 · 开发演示' }}</strong><span>{{ message.status==='streaming'?'生成中':message.status==='cancelled'?'已取消':message.status==='failed'?'已中断':'已保存' }}</span></header>
          <div class="message-text">{{ message.content || (message.status==='cancelled'?'任务已取消。':message.status==='failed'?'任务已中断。':'等待任务运行…') }}</div>
        </article>
      </div>
      <div v-if="conversation.tools.length" class="tool-events" aria-label="演示工具状态">
        <p>工具状态样本 · 没有执行命令或读取文件</p>
        <span v-for="(tool,index) in conversation.tools" :key="index">演示工具：{{ tool.phase==='running'?'运行中':'已完成' }}</span>
      </div>
    </template>
    <template v-else>
      <div v-if="!conversation.logText" class="log-empty"><h2>暂无日志</h2><p>发送消息后，可在这里读取独立保存的 log.md。</p></div>
      <template v-else><p class="history-note">独立日志文件 · 开发演示，未连接真实 Codex</p><p v-if="conversation.logTruncated" class="history-note">显示日志最近片段；完整日志仍保存在服务端。</p><pre class="session-log" aria-label="会话日志">{{ conversation.logText }}</pre></template>
    </template>
  </section>
</template>
