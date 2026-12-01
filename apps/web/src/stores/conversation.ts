import { ref } from 'vue'
import { defineStore } from 'pinia'
import { request, ApiRequestError } from '../../../../packages/ui/src/client'
import type { ChatMessage, ConversationTask, ConversationSnapshot, PlatformEvent, SessionLog } from '../../../../packages/contracts/src/conversation'
interface Context { id:string; run:number; offset:number; logGeneration:string; busy:boolean; dirty:boolean; socket:WebSocket|null; timer:ReturnType<typeof setTimeout>|null; logTimer:ReturnType<typeof setTimeout>|null; recovering:boolean }
export const useConversation = defineStore('conversation',() => {
  const messages=ref<ChatMessage[]>([]),tasks=ref<ConversationTask[]>([]),tools=ref<Array<{taskId:string|null;phase:string}>>([])
  const logText=ref(''),error=ref(''),loading=ref(false),sending=ref(false),transport=ref('未订阅'),hasOlder=ref(false),logTruncated=ref(false)
  let epoch=0,active:Context|null=null,pending:{id:string;content:string;session:string}|null=null
  const base=(id:string)=>'/api/v1/sessions/'+encodeURIComponent(id)
  const current=(c:Context)=>active===c && c.run===epoch
  function stop() {
    epoch++;pending=null
    if(active) { if(active.timer)clearTimeout(active.timer);if(active.logTimer)clearTimeout(active.logTimer);active.socket?.close();active=null }
    messages.value=[];tasks.value=[];tools.value=[];logText.value='';error.value='';loading.value=false;sending.value=false
    transport.value='未订阅';hasOlder.value=false;logTruncated.value=false
  }
  let seq=0
  async function snapshot(c:Context) {
    const value=await request<ConversationSnapshot>(base(c.id)+'/conversation')
    if(!current(c) || value.lastSeq<seq)return
    messages.value=value.messages;tasks.value=value.tasks;seq=value.lastSeq;hasOlder.value=value.hasOlder
  }
  async function log(c:Context) {
    if(!current(c))return
    if(c.busy){c.dirty=true;return}
    c.busy=true
    try {
      for(let pages=0;pages<16;pages++) {
        c.dirty=false
        const page=await request<SessionLog>(base(c.id)+'/log?offsetBytes='+c.offset)
        if(!current(c))return
        if(c.offset && page.logGeneration!==c.logGeneration) {c.offset=0;c.logGeneration='';logText.value='';continue}
        c.logGeneration=page.logGeneration;c.offset=page.nextOffsetBytes
        logText.value+=page.text
        if(logText.value.length>1_000_000){logText.value=logText.value.slice(-1_000_000);logTruncated.value=true}
        if(!page.hasMore && !c.dirty)break
        if(page.hasMore)c.dirty=true
      }
    } catch(cause){
      if(current(c)) {
        if(cause instanceof ApiRequestError && cause.status===409 && c.offset>0) {
          c.offset=0;c.logGeneration='';logText.value='';logTruncated.value=false;c.dirty=true
        } else error.value=cause instanceof Error?cause.message:'日志读取失败。'
      }
    }
    finally{c.busy=false;if(current(c)&&c.dirty)scheduleLog(c)}
  }
  function scheduleLog(c:Context) {
    c.dirty=true
    if(!current(c)||c.logTimer)return
    c.logTimer=setTimeout(()=>{c.logTimer=null;void log(c)},100)
  }
  function upsertMessage(message:ChatMessage) {
    const i=messages.value.findIndex(v=>v.id===message.id)
    if(i>=0)messages.value[i]=message
    else {messages.value.push(message);if(messages.value.length>200){messages.value.shift();hasOlder.value=true}}
  }
  function apply(c:Context,event:PlatformEvent) {
    if(!current(c)||event.webSessionId!==c.id||event.seq<=seq)return
    if(event.seq!==seq+1){void recover(c);return}
    if(event.kind==='message.created'||event.kind==='message.updated')upsertMessage(event.payload.message as ChatMessage)
    else if(event.kind==='message.delta') {
      const m=messages.value.find(v=>v.id===event.payload.messageId)
      if(!m){void recover(c);return}
      m.content+=String(event.payload.text)
    } else if(event.kind==='task.updated') {
      const task=event.payload.task as ConversationTask
      const i=tasks.value.findIndex(t=>t.id===task.id)
      if(i>=0)tasks.value[i]=task;else tasks.value.push(task)
      if(tasks.value.length>200)tasks.value.shift()
    } else if(event.kind==='tool.updated') {
      tools.value.push({taskId:event.taskId,phase:String(event.payload.phase)})
      if(tools.value.length>30)tools.value.shift()
    }
    seq=event.seq;scheduleLog(c)
  }
  async function recover(c:Context) {
    if(!current(c)||c.recovering)return
    c.recovering=true
    c.socket?.close();c.socket=null
    try {await snapshot(c);await log(c);if(current(c))connect(c)}
    catch(cause){if(current(c)){error.value=cause instanceof Error?cause.message:'连接失败。';retry(c)}}
    finally{c.recovering=false}
  }
  function retry(c:Context) {
    if(!current(c)||c.timer)return
    transport.value='重连中'
    c.timer=setTimeout(()=>{c.timer=null;void recover(c)},1200)
  }
  function connect(c:Context) {
    if(!current(c))return
    const socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/v1/events/ws')
    c.socket=socket;transport.value='连接中'
    socket.onopen=()=>{if(current(c)&&c.socket===socket)socket.send(JSON.stringify({type:'subscribe',webSessionId:c.id,afterSeq:seq}))}
    socket.onmessage=message=>{
      if(!current(c)||c.socket!==socket)return
      try {
        const value=JSON.parse(String(message.data)) as {type:string;event?:PlatformEvent;seq?:number;webSessionId?:string}
        if(value.type==='event'&&value.event)apply(c,value.event)
        if(value.type==='ack'&&value.webSessionId===c.id){transport.value='实时';error.value='';scheduleLog(c)}
      } catch{error.value='事件读取失败，请重新打开会话。';void recover(c)}
    }
    socket.onerror=()=>{if(current(c)&&c.socket===socket)transport.value='重连中'}
    socket.onclose=event=>{
      if(!current(c)||c.socket!==socket)return
      c.socket=null
      if(event.code===4401){stop();window.dispatchEvent(new Event('ohw:auth-expired'));return}
      retry(c)
    }
  }
  async function open(id:string|null) {
    stop();seq=0
    if(!id)return
    const c:Context={id,run:epoch,offset:0,logGeneration:'',busy:false,dirty:false,socket:null,timer:null,logTimer:null,recovering:false}
    active=c;loading.value=true
    try {await snapshot(c);await log(c);if(current(c))connect(c)}
    catch(cause){if(current(c)){error.value=cause instanceof Error?cause.message:'会话读取失败。';retry(c)}}
    finally{if(current(c))loading.value=false}
  }
  async function send(content:string) {
    const c=active
    if(!c||sending.value||!content.trim())return false
    if(!pending||pending.session!==c.id||pending.content!==content)pending={id:crypto.randomUUID(),content,session:c.id}
    const key=pending.id
    sending.value=true;error.value=''
    try {
      await request(base(c.id)+'/messages','POST',{content,clientMessageId:key})
      if(!current(c))return false
      pending=null;await snapshot(c);scheduleLog(c);return true
    } catch(cause){if(current(c))error.value=cause instanceof Error?cause.message:'发送失败，请重试。';return false}
    finally{if(current(c))sending.value=false}
  }
  async function cancel(id:string) {
    const c=active;if(!c)return
    try {await request(base(c.id)+'/tasks/'+encodeURIComponent(id)+'/cancel','POST',{});if(current(c)){await snapshot(c);scheduleLog(c)}}
    catch(cause){if(current(c))error.value=cause instanceof Error?cause.message:'取消失败。'}
  }
  return {messages,tasks,tools,logText,error,loading,sending,transport,hasOlder,logTruncated,open,stop,send,cancel}
})
