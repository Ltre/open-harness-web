<script setup lang="ts">
import { ref, useId } from 'vue'
import { useConversation } from '../stores/conversation'
import type { ConversationTaskState } from '../../../../packages/contracts/src/conversation'
const conversation=useConversation()
const labels:Record<ConversationTaskState,string>={queued:'排队中',running:'运行中',completed:'已完成',failed:'已中断',cancelled:'已取消'}
const tab = ref<'files' | 'tasks'>('files')
const id = useId()
</script>
<template>
  <section class="resource-content" aria-label="文件与任务面板">
    <div class="panel-tabs" role="tablist" aria-label="资源面板">
      <button :id="id + '-files'" :class="{ active: tab === 'files' }" role="tab" :aria-selected="tab === 'files'" :aria-controls="id + '-panel'" @click="tab = 'files'"><i class="pi pi-folder" aria-hidden="true"></i>文件</button>
      <button :id="id + '-tasks'" :class="{ active: tab === 'tasks' }" role="tab" :aria-selected="tab === 'tasks'" :aria-controls="id + '-panel'" @click="tab = 'tasks'"><i class="pi pi-list" aria-hidden="true"></i>任务<span class="count-badge">{{ conversation.tasks.length }}</span></button>
    </div>
    <div :id="id + '-panel'" class="resource-body" role="tabpanel" :aria-labelledby="id + (tab === 'files' ? '-files' : '-tasks')">
      <template v-if="tab === 'files'">
        <div class="resource-heading"><span>工作区</span><span class="subtle-label">待连接</span></div>
        <div class="empty-resource"><span class="empty-icon"><i class="pi pi-folder-open" aria-hidden="true"></i></span><h3>文件会在这里汇集</h3><p>查看工作区文件、预览内容，<br />与对话保持在同一个工作台。</p><button class="text-button" disabled><i class="pi pi-upload" aria-hidden="true"></i>上传尚未接通</button></div>
      </template>
      <template v-else>
        <div class="resource-heading"><span>任务队列</span><span class="subtle-label">开发演示</span></div>
        <div v-if="!conversation.tasks.length" class="empty-resource"><span class="empty-icon"><i class="pi pi-list-check" aria-hidden="true"></i></span><h3>暂无任务</h3><p>发送消息后，这里会显示<br />排队、运行和完成状态。</p></div>
        <ol v-else class="task-list" aria-label="会话任务">
          <li v-for="(task,index) in [...conversation.tasks].reverse()" :key="task.id" class="task-card" :data-task-state="task.state">
            <div><strong>任务 {{ conversation.tasks.length-index }}</strong><span :class="['task-state',task.state]">{{ labels[task.state] }}</span></div>
            <p>开发演示 · 未连接真实 Codex</p>
            <button v-if="task.state==='queued'||task.state==='running'" class="text-button" :aria-label="'取消任务 '+(conversation.tasks.length-index)" @click="conversation.cancel(task.id)">取消任务</button>
            <p v-if="task.errorCode">任务中断：{{ task.errorCode }}</p>
          </li>
        </ol>
      </template>
    </div>
    <div class="panel-note"><i class="pi pi-shield" aria-hidden="true"></i><span>演示任务只生成文本与状态，不执行命令或读取文件。</span></div>
  </section>
</template>
