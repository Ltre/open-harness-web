<script setup lang="ts">
import { ref, watch, computed, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import Textarea from 'primevue/textarea'
import Drawer from 'primevue/drawer'
import SessionSidebar from '../components/SessionSidebar.vue'
import ResourcePanel from '../components/ResourcePanel.vue'
import ConversationDisplay from '../components/ConversationDisplay.vue'
import { useConversation } from '../stores/conversation'
import ConnectionStatus from '../components/ConnectionStatus.vue'
import { usePlatform } from '../stores/platform'

const platform = usePlatform()
const conversation = useConversation()
const draft = ref('')
const canSend = computed(() => Boolean(platform.currentSession && platform.bootstrap?.capabilities.messaging))
async function send() {
  const text=draft.value
  if(canSend.value && await conversation.send(text) && draft.value===text)draft.value=''
}
watch(() => platform.currentSession?.id, id => { draft.value=''; void conversation.open(id ?? null) }, { immediate:true })
onBeforeUnmount(() => conversation.stop())
const router = useRouter()
const route = useRoute()
const navigationOpen = ref(false)
const resourcesOpen = ref(false)
const display = ref<'native' | 'log'>('native')
watch(() => [platform.authenticated, platform.loading], ([active, loading]) => { if (!active && !loading) void router.replace('/login') })
watch(() => route.fullPath, () => { navigationOpen.value = false; resourcesOpen.value = false })
watch(() => route.query.session, value => { void platform.openSession(typeof value === 'string' ? value : null) }, { immediate: true })
</script>
<template>
  <div class="workbench">
    <aside class="desktop-sidebar" aria-label="会话导航"><SessionSidebar /></aside>
    <main id="main-content" class="conversation">
      <header class="workbench-header">
        <div class="header-title"><Button class="mobile-navigation icon-button" text aria-label="打开会话导航" @click="navigationOpen = true"><i class="pi pi-bars" aria-hidden="true"></i></Button><span class="workspace-symbol"><i class="pi pi-sparkles" aria-hidden="true"></i></span><span>工作台<span class="header-separator">/</span><span class="muted">{{ platform.currentSession?.title ?? "新对话" }}</span></span></div>
        <div class="header-end"><span class="native-status"><span class="status-dot"></span>Codex 未连接</span><Button class="mobile-resources icon-button" text aria-label="打开文件与任务" @click="resourcesOpen = true"><i class="pi pi-objects-column" aria-hidden="true"></i></Button></div>
      </header>
      <div class="preview-banner" role="status"><i class="pi pi-info-circle" aria-hidden="true"></i><span>{{ platform.bootstrap?.execution.demoEnabled ? (platform.currentSession ? "会话已保存 · 开发演示，未连接真实 Codex" : "开发演示就绪 · 未连接真实 Codex") : "消息驱动未启用 · 真实 Codex 未连接" }}</span></div>
      <p v-if="platform.sessionError" class="error-text workspace-error" role="alert">{{ platform.sessionError }}</p>
      <div class="display-tabs" role="tablist" aria-label="回显视图">
        <button id="native-tab" role="tab" :aria-selected="display === 'native'" aria-controls="conversation-display" :class="{ active: display === 'native' }" @click="display = 'native'"><i class="pi pi-comment" aria-hidden="true"></i>原生回显</button>
        <button id="log-tab" role="tab" :aria-selected="display === 'log'" aria-controls="conversation-display" :class="{ active: display === 'log' }" @click="display = 'log'"><i class="pi pi-file" aria-hidden="true"></i>日志回显</button>
      </div>
      <section id="conversation-display" class="conversation-display" :class="{ populated: conversation.messages.length || display==='log' }" role="tabpanel" :aria-labelledby="display === 'native' ? 'native-tab' : 'log-tab'">
        <ConversationDisplay :display="display" />
      </section>
      <div class="composer-area">
        <div class="composer">
          <label for="message" class="sr-only">消息</label><Textarea id="message" v-model="draft" rows="2" :disabled="!canSend || conversation.sending" :maxlength="4000" :placeholder="canSend ? '发送消息，体验开发演示…' : '请先新建或选择会话'" @keydown.ctrl.enter.prevent="send" class="message-input" />
          <div class="composer-controls"><div class="composer-tools"><button class="icon-button" disabled aria-label="附件尚未接通"><i class="pi pi-paperclip" aria-hidden="true"></i></button><button class="selector-button" disabled>模型待连接<i class="pi pi-angle-down" aria-hidden="true"></i></button><button class="selector-button effort-selector" disabled>推理强度<i class="pi pi-angle-down" aria-hidden="true"></i></button></div><Button class="send-button" aria-label="发送消息" :disabled="!canSend || !draft.trim() || conversation.sending" :loading="conversation.sending" @click="send"><i class="pi pi-arrow-up" aria-hidden="true"></i></Button></div>
        </div>
        <div class="composer-footnote"><span><i class="pi pi-shield" aria-hidden="true"></i>{{ platform.bootstrap?.execution.demoEnabled ? "开发演示 · 不执行工具" : "消息驱动未启用" }}</span><span>{{ conversation.transport }} · Ctrl+Enter 发送</span></div>
        <div class="workspace-connection"><ConnectionStatus /></div>
      </div>
    </main>
    <aside class="desktop-resources"><ResourcePanel /></aside>
    <Drawer v-model:visible="navigationOpen" header="会话导航" aria-label="会话导航" :close-button-props="{ 'aria-label': '关闭会话导航' }" position="left" class="navigation-drawer"><SessionSidebar /></Drawer>
    <Drawer v-model:visible="resourcesOpen" header="文件与任务" aria-label="文件与任务" :close-button-props="{ 'aria-label': '关闭文件与任务' }" position="right" class="resources-drawer"><ResourcePanel /></Drawer>
  </div>
</template>
