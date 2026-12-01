import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { dirname, join } from 'node:path'
import type { Identity, PlatformStore } from './store.js'
import { ConversationStore, ConversationError } from './conversation-store.js'
import { ConversationLogs } from './conversation-log.js'
import { DemoRuntime } from './demo-runtime.js'
import { attachEventSocket } from './event-socket.js'
const object = (properties: Record<string,unknown>, required = Object.keys(properties)) => ({ type:'object',additionalProperties:false,properties,required })
const idSchema = { type:'string',format:'uuid' }
const idParams = object({id:idSchema})
export async function conversationRoutes(app: FastifyInstance, platform: PlatformStore,
  config: { member:boolean; demo:boolean; dataDir?:string; stepMs?:number; origin:string; cookieName:string },
  identities: WeakMap<FastifyRequest,Identity | null>,
  requireUser: (request: FastifyRequest,reply: FastifyReply) => Promise<unknown>,
  cookieValue: (header:string | undefined,name:string) => string | undefined) {
  const store = new ConversationStore(platform)
  const dataDir = config.dataDir ?? (platform.filename === ':memory:' ? undefined : join(dirname(platform.filename),'session-data'))
  if (config.demo && !dataDir) throw new Error('Development demo requires an explicit data directory')
  const logs = dataDir ? new ConversationLogs(dataDir,store) : null
  const runtime = config.member && logs ? new DemoRuntime(store,logs,config.stepMs) : null
  if (runtime) await runtime.initialize()
  const hub = attachEventSocket(app,platform,store,runtime,config.origin,config.cookieName,config.member,cookieValue)
  if (runtime) app.addHook('onClose',async () => runtime.close())
  if (!config.member) return hub
  const fail = (reply: FastifyReply,status:number,code:string,message:string) => reply.code(status).send({error:{code,message}})
  const owned = async (request: FastifyRequest<{Params:{id:string}}>,reply:FastifyReply) => {
    await requireUser(request,reply)
    if (reply.sent) return
    if (!platform.getSession(request.params.id,identities.get(request)!.user.id)) return fail(reply,404,'NOT_FOUND','会话不存在或不可访问。')
  }
  app.get<{Params:{id:string}}>('/api/v1/sessions/:id/conversation',{preHandler:owned,schema:{params:idParams}},
    async request => store.snapshot(request.params.id))
  app.get<{Params:{id:string};Querystring:{afterSeq?:string}}>('/api/v1/sessions/:id/events',{
    preHandler:owned,schema:{params:idParams,querystring:object({afterSeq:{type:'string',pattern:'^(0|[1-9][0-9]{0,15})$'}},[])},
  },async(request,reply) => {
    const after=Number(request.query.afterSeq ?? 0), last=store.lastSeq(request.params.id)
    if (!Number.isSafeInteger(after) || after>last) return fail(reply,409,'CURSOR_INVALID','请重新读取会话。')
    const events=store.eventPage(request.params.id,after)
    return {events,lastSeq:last,nextSeq:events.at(-1)?.seq ?? after,hasMore:(events.at(-1)?.seq ?? after)<last}
  })
  app.get<{Params:{id:string};Querystring:{offsetBytes?:string}}>('/api/v1/sessions/:id/log',{
    preHandler:owned,schema:{params:idParams,querystring:object({offsetBytes:{type:'string',pattern:'^(0|[1-9][0-9]{0,15})$'}},[])},
  },async(request,reply) => {
    const offset=Number(request.query.offsetBytes ?? 0)
    if (!Number.isSafeInteger(offset)) return fail(reply,400,'LOG_OFFSET_INVALID','日志位置不正确。')
    if (!logs) return {text:'',logGeneration:request.params.id,offsetBytes:0,nextOffsetBytes:0,hasMore:false}
    try { return await logs.read(request.params.id,offset) }
    catch(error) { if(error instanceof RangeError) return fail(reply,409,'LOG_OFFSET_INVALID','日志位置已失效，请从头读取。'); throw error }
  })
  app.post<{Params:{id:string};Body:{content:string;clientMessageId:string}}>('/api/v1/sessions/:id/messages',{
    preHandler:owned,schema:{params:idParams,body:object({content:{type:'string',minLength:1,maxLength:4000,pattern:'\\S'},clientMessageId:idSchema})},
  },async(request,reply) => {
    if (!config.demo || !runtime) return fail(reply,503,'DRIVER_UNAVAILABLE','消息驱动尚未启用；真实 Codex 未连接。')
    try {
      const value=store.createTurn(identities.get(request)!.user.id,request.params.id,request.body.clientMessageId,request.body.content.trim())
      await runtime.submitted(request.params.id)
      return reply.code(value.duplicate ? 200 : 201).send(value)
    } catch(error) {
      if (error instanceof ConversationError) return fail(reply,error.status,error.code,
        error.code==='QUEUE_FULL' ? '任务队列已满，请稍后再试。' : '消息请求冲突或会话不可访问。')
      throw error
    }
  })
  app.post<{Params:{id:string;taskId:string};Body:Record<string,never>}>('/api/v1/sessions/:id/tasks/:taskId/cancel',{
    preHandler:owned,schema:{params:object({id:idSchema,taskId:idSchema}),body:object({})},
  },async(request,reply) => {
    const task=store.getTask(request.params.taskId)
    if (!task || task.sessionId!==request.params.id) return fail(reply,404,'NOT_FOUND','任务不存在或不可访问。')
    if (!config.demo || !runtime) return fail(reply,503,'DRIVER_UNAVAILABLE','任务驱动尚未启用。')
    const updated=store.setState(task.id,'cancelled')
    await runtime.publish(task.sessionId)
    return {task:updated}
  })
  return hub
}
