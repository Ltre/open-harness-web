import {test,type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir,mkdtemp,readFile,appendFile,access} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {spawnSync} from 'node:child_process'
import {WebSocket} from 'ws'
import {buildApp} from '../../apps/gateway/src/app.js'
import {PlatformStore} from '../../apps/gateway/src/store.js'
import {ConversationStore} from '../../apps/gateway/src/conversation-store.js'
import {ConversationLogs} from '../../apps/gateway/src/conversation-log.js'
import {seedIdentities,fixturePassword} from '../fixtures/identities.js'
import type {PlatformEvent,ConversationSnapshot} from '../../packages/contracts/src/conversation.js'
type App=Awaited<ReturnType<typeof buildApp>>
const origin='http://member.test'
async function setup(t:TestContext,stepMs=1,demoEnabled=true){
  await mkdir('test/.runtime/R03',{recursive:true})
  const folder=await mkdtemp(resolve('test/.runtime/R03/api-')),filename=join(folder,'platform.sqlite')
  const store=new PlatformStore(filename),users=await seedIdentities(store)
  const app=await buildApp({mode:'test',origin,store,demoEnabled,demoStepMs:stepMs})
  t.after(async()=>{await app.close();store.close()})
  const login=async(username='alice')=>{
    const res=await app.inject({method:'POST',url:'/api/v1/auth/login',headers:{host:'member.test',origin},payload:{username,password:fixturePassword}})
    assert.equal(res.statusCode,200)
    return {host:'member.test',origin,cookie:String(res.headers['set-cookie']).split(';')[0]!,'x-csrf-token':String(res.json().csrfToken)}
  }
  const alice=await login(),bob=await login('bob')
  const session=async(headers=alice)=>(await app.inject({method:'POST',url:'/api/v1/sessions',headers,payload:{title:'R03 test'}})).json().session.id as string
  const send=async(id:string,content='演示消息',key=randomUUID(),headers=alice)=>app.inject({method:'POST',url:'/api/v1/sessions/'+id+'/messages',headers,payload:{content,clientMessageId:key}})
  const snapshot=async(id:string,headers=alice)=>(await app.inject({url:'/api/v1/sessions/'+id+'/conversation',headers})).json() as ConversationSnapshot
  const done=async(id:string)=>{
    for(let i=0;i<300;i++){const value=await snapshot(id);if(value.tasks.length&&value.tasks.every(t=>!['queued','running'].includes(t.state))) {
      // A DB snapshot may precede the independent file flush; the log API is the durability barrier.
      const log=await app.inject({url:'/api/v1/sessions/'+id+'/log',headers:alice})
      assert.equal(log.statusCode,200)
      return value
    };await delay(10)}
    throw new Error('demo did not terminate')
  }
  return {folder,filename,store,users,app,alice,bob,login,session,send,snapshot,done}
}
test('R03 sends through authenticated demo driver, persists monotonic events and truthful native fields',async t=>{
  const x=await setup(t),id=await x.session()
  const boot=(await x.app.inject({url:'/api/v1/bootstrap',headers:x.alice})).json()
  assert.equal(boot.execution.driver,'development-demo');assert.equal(boot.native.connected,false)
  assert.equal((await x.send(id,'你好 <script>样本</script> 😀')).statusCode,201)
  const snap=await x.done(id);assert.equal(snap.messages.length,2);assert.equal(snap.tasks[0]!.state,'completed')
  assert.match(snap.messages[1]!.content,/开发演示回复/);assert.match(snap.messages[1]!.content,/😀/)
  const page=(await x.app.inject({url:'/api/v1/sessions/'+id+'/events?afterSeq=0',headers:x.alice})).json()
  const events=page.events as PlatformEvent[]
  assert.deepEqual(events.map(e=>e.seq),Array.from({length:events.length},(_,i)=>i+1))
  assert.equal(new Set(events.map(e=>e.eventId)).size,events.length)
  assert.ok(events.some(e=>e.kind==='message.delta'));assert.ok(events.some(e=>e.kind==='tool.updated'&&e.payload.executed===false))
  assert.ok(events.every(e=>e.webSessionId===id&&e.codexThreadId===null&&e.turnId===null&&e.nativeMethod===null&&e.source==='development-demo'))
  const raw=(await readFile(join(x.folder,'session-data',id,'events/000001.jsonl'),'utf8')).trim().split('\n').map(s=>JSON.parse(s) as PlatformEvent)
  assert.equal(raw.length,events.length);assert.equal(raw.at(-1)!.seq,snap.lastSeq)
})
test('message retry is idempotent and schema, origin, CSRF and ownership reject forged requests',async t=>{
  const x=await setup(t),id=await x.session(),key=randomUUID()
  const first=await x.send(id,'one',key);assert.equal(first.statusCode,201)
  const repeat=await x.send(id,'one',key);assert.equal(repeat.statusCode,200);assert.equal(repeat.json().task.id,first.json().task.id)
  assert.equal((await x.send(id,'different',key)).statusCode,409)
  assert.equal((await x.send(id,'cross',randomUUID(),x.bob)).statusCode,404)
  for(const suffix of ['/conversation','/log','/events'])assert.equal((await x.app.inject({url:'/api/v1/sessions/'+id+suffix,headers:x.bob})).statusCode,404)
  assert.equal((await x.send(id,'csrf',randomUUID(),{...x.alice,'x-csrf-token':'bad'})).statusCode,403)
  assert.equal((await x.send(id,'origin',randomUUID(),{...x.alice,origin:'http://evil.test'})).statusCode,403)
  for(const payload of [{content:' ',clientMessageId:randomUUID()},{content:'x'.repeat(4001),clientMessageId:randomUUID()},{content:'x',clientMessageId:randomUUID(),owner:'bob'}])
    assert.equal((await x.app.inject({method:'POST',url:'/api/v1/sessions/'+id+'/messages',headers:x.alice,payload})).statusCode,400)
  assert.equal((await x.snapshot(id)).messages.filter(m=>m.role==='user').length,1)
})
test('queue is visible, bounded and cancellable with no additional deltas after cancel',async t=>{
  const x=await setup(t,40),id=await x.session(),second=await x.session()
  const one=(await x.send(id,'slow '.repeat(45))).json()
  const two=(await x.send(id,'queued')).json()
  assert.equal((await x.snapshot(id)).tasks[1]!.state,'queued')
  const cancel=async(session:string,task:string,headers=x.alice)=>x.app.inject({method:'POST',url:'/api/v1/sessions/'+session+'/tasks/'+task+'/cancel',headers,payload:{}})
  assert.equal((await cancel(second,one.task.id)).statusCode,404)
  assert.equal((await cancel(id,one.task.id,x.bob)).statusCode,404)
  assert.equal((await cancel(id,two.task.id)).statusCode,200)
  assert.equal((await cancel(id,one.task.id)).statusCode,200)
  const seq=(await x.snapshot(id)).lastSeq;await delay(100)
  assert.equal((await x.snapshot(id)).lastSeq,seq)
  assert.ok((await x.snapshot(id)).tasks.every(v=>v.state==='cancelled'))
  for(let i=0;i<8;i++)assert.equal((await x.send(id,'bounded '+i)).statusCode,201)
  assert.equal((await x.send(id,'overflow')).statusCode,429)
})
test('separate sessions retain distinct histories, including another member session',async t=>{
  const x=await setup(t),a=await x.session(),b=await x.session(),other=await x.session(x.bob)
  await x.send(a,'only-a');await x.send(b,'only-b');await x.send(other,'only-bob',randomUUID(),x.bob)
  await x.done(a);await x.done(b)
  assert.ok((await x.snapshot(a)).messages.every(m=>!m.content.includes('only-b')))
  assert.ok((await x.snapshot(b)).messages.every(m=>!m.content.includes('only-a')))
  assert.equal((await x.app.inject({url:'/api/v1/sessions/'+other+'/events',headers:x.alice})).statusCode,404)
})
test('log endpoint reads the independent file with valid byte offsets and escaped Markdown',async t=>{
  const x=await setup(t),id=await x.session()
  await x.send(id,'你好 <script> *sample* 😀');await x.done(id)
  const path=join(x.folder,'session-data',id,'log.md')
  const disk=await readFile(path,'utf8'),url='/api/v1/sessions/'+id+'/log'
  const log=(await x.app.inject({url,headers:x.alice})).json()
  assert.equal(log.text,disk);assert.equal(log.nextOffsetBytes,Buffer.byteLength(disk))
  assert.match(disk,/\\<script\\>/);assert.ok(!disk.includes('<script>'))
  await appendFile(path,'\nINDEPENDENT_FILE_ONLY\n')
  const extra=(await x.app.inject({url:url+'?offsetBytes='+log.nextOffsetBytes,headers:x.alice})).json()
  assert.equal(extra.text,'\nINDEPENDENT_FILE_ONLY\n')
  assert.ok(!(await x.snapshot(id)).messages.some(m=>m.content.includes('INDEPENDENT_FILE_ONLY')))
  assert.equal((await x.app.inject({url:url+'?offsetBytes=3',headers:x.alice})).statusCode,409)
  assert.equal((await x.app.inject({url:url+'?offsetBytes=999999',headers:x.alice})).statusCode,409)
})
test('UTF-8 log paging never splits multibyte characters',async t=>{
  const x=await setup(t),id=await x.session(),store=new ConversationStore(x.store)
  const turn=store.createTurn(x.users.alice.id,id,randomUUID(),'large log')
  store.setState(turn.task.id,'running')
  store.append(turn.task.id,'😀中文'.repeat(12000));store.setState(turn.task.id,'completed')
  const logs=new ConversationLogs(join(x.folder,'paging'),store);await logs.sync(id)
  let offset=0,text='',more=true,pages=0
  while(more){const page=await logs.read(id,offset);assert.ok(!page.text.includes('�'));offset=page.nextOffsetBytes;text+=page.text;more=page.hasMore;pages++}
  assert.ok(pages>1);assert.equal(text,await readFile(join(x.folder,'paging',id,'log.md'),'utf8'))
})
test('SQLite and log recovery retain completed messages and fail abandoned tasks explicitly',async t=>{
  await mkdir('test/.runtime/R03',{recursive:true})
  const folder=await mkdtemp(resolve('test/.runtime/R03/restart-')),filename=join(folder,'platform.sqlite')
  let store=new PlatformStore(filename);const users=await seedIdentities(store)
  const id=store.createSession(users.alice.id,'restart').id,convo=new ConversationStore(store)
  const completed=convo.createTurn(users.alice.id,id,randomUUID(),'saved');convo.setState(completed.task.id,'running');convo.append(completed.task.id,'persisted answer');convo.setState(completed.task.id,'completed')
  const abandoned=convo.createTurn(users.alice.id,id,randomUUID(),'interrupted')
  store.close()
  store=new PlatformStore(filename)
  assert.equal(store.db.prepare('PRAGMA user_version').get()?.user_version,2)
  const app=await buildApp({mode:'test',origin,store,demoEnabled:true,demoStepMs:1})
  t.after(async()=>{await app.close();store.close()})
  const restored=new ConversationStore(store)
  assert.equal(restored.getTask(abandoned.task.id)!.errorCode,'SERVICE_RESTARTED')
  assert.equal(restored.getTask(completed.task.id)!.state,'completed')
  assert.equal(restored.getMessage(completed.task.assistantMessageId)!.content,'persisted answer')
  assert.match(await readFile(join(folder,'session-data',id,'log.md'),'utf8'),/persisted answer/)
})
test('production refuses demo and disabled demo rejects task creation without writing messages',async t=>{
  const x=await setup(t,1,false),id=await x.session()
  assert.equal((await x.send(id)).statusCode,503);assert.equal((await x.snapshot(id)).messages.length,0)
  assert.equal((await x.app.inject({url:'/api/v1/bootstrap',headers:x.alice})).json().capabilities.messaging,false)
  await assert.rejects(buildApp({mode:'production',origin:'https://member.test',store:x.store,demoEnabled:true}),/forbidden/)
  const productionDb=join(x.folder,'production-must-not-exist.sqlite')
  const child=spawnSync(process.execPath,['dist/node/apps/gateway/src/index.js'],{encoding:'utf8',timeout:10000,env:{...process.env,NODE_ENV:'production',OHW_SITE:'member',OHW_MEMBER_ORIGIN:'https://member.test',OHW_DEMO_ENABLED:'1',OHW_DB_PATH:productionDb}})
  assert.equal(child.status,1);assert.match(child.stderr,/Development demo is forbidden/);await assert.rejects(access(productionDb))
})
async function socket(url:string,cookie:string,options:{origin?:string;host?:string}={}){
  const ws=new WebSocket(url,{origin:options.origin??origin,headers:{cookie,host:options.host??'member.test'}})
  await new Promise<void>((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject)})
  return ws
}
async function rejectSocket(url:string,cookie:string,expected:number,options:{origin?:string;host?:string}={}){
  await new Promise<void>((resolve,reject)=>{
    const ws=new WebSocket(url,{origin:options.origin??origin,headers:{cookie,host:options.host??'member.test'}})
    ws.once('unexpected-response',(_req,res)=>{try{assert.equal(res.statusCode,expected);res.resume();resolve()}catch(e){reject(e)}})
    ws.once('open',()=>{ws.terminate();reject(new Error('unexpected open'))});ws.once('error',()=>{})
  })
}
test('WebSocket requires same-origin login, replays exact session seq and closes on logout',{timeout:15000},async t=>{
  const x=await setup(t,5),id=await x.session(),other=await x.session(x.bob)
  await x.app.listen({host:'127.0.0.1',port:0})
  const port=(x.app.server.address() as {port:number}).port,url='ws://127.0.0.1:'+port+'/api/v1/events/ws'
  await rejectSocket(url,'',401);await rejectSocket(url,x.alice.cookie,403,{origin:'http://evil.test'})
  await rejectSocket(url,x.alice.cookie,403,{host:'evil.test'});await rejectSocket(url+'?token=forged',x.alice.cookie,404)
  const denied=await socket(url,x.alice.cookie);t.after(()=>denied.terminate())
  const deniedClose=new Promise<number>(resolve=>denied.once('close',code=>resolve(code)))
  denied.send(JSON.stringify({type:'subscribe',webSessionId:other,afterSeq:0}));assert.equal(await deniedClose,4404)
  const ws=await socket(url,x.alice.cookie);t.after(()=>ws.terminate())
  const received:PlatformEvent[]=[];ws.on('message',raw=>{const v=JSON.parse(raw.toString());if(v.type==='event')received.push(v.event)})
  ws.send(JSON.stringify({type:'subscribe',webSessionId:id,afterSeq:0}))
  await x.send(id,'live-event');const snap=await x.done(id)
  for(let i=0;i<100&&received.at(-1)?.seq!==snap.lastSeq;i++)await delay(10)
  assert.deepEqual(received.map(e=>e.seq),Array.from({length:snap.lastSeq},(_,i)=>i+1))
  assert.ok(received.every(e=>e.webSessionId===id))
  ws.close();await new Promise<void>(resolve=>ws.once('close',()=>resolve()))
  const resume=await socket(url,x.alice.cookie);t.after(()=>resume.terminate())
  const replay:PlatformEvent[]=[]
  const ack=new Promise<void>(resolve=>resume.on('message',raw=>{const v=JSON.parse(raw.toString());if(v.type==='event')replay.push(v.event);if(v.type==='ack')resolve()}))
  resume.send(JSON.stringify({type:'subscribe',webSessionId:id,afterSeq:3}));await ack
  assert.deepEqual(replay.map(e=>e.seq),Array.from({length:snap.lastSeq-3},(_,i)=>i+4))
  const closed=new Promise<number>(resolve=>resume.once('close',code=>resolve(code)))
  assert.equal((await x.app.inject({method:'POST',url:'/api/v1/auth/logout',headers:x.alice,payload:{}})).statusCode,204)
  assert.equal(await closed,4401)
})

test('a real schema-1 database migrates additively without changing R02 identities, sessions or settings',async t=>{
  await mkdir('test/.runtime/R03',{recursive:true})
  const folder=await mkdtemp(resolve('test/.runtime/R03/migration-')),filename=join(folder,'platform.sqlite')
  let store=new PlatformStore(filename);const users=await seedIdentities(store)
  const session=store.createSession(users.alice.id,'R02 preserved'),login=store.createLogin(users.alice.id,'member'),settings=store.settings()
  store.db.exec('DROP TABLE conversation_events; DROP TABLE conversation_messages; DROP TABLE conversation_tasks; PRAGMA user_version=1;')
  store.close();store=new PlatformStore(filename);t.after(()=>store.close())
  assert.equal(store.db.prepare('PRAGMA user_version').get()?.user_version,2)
  assert.equal(store.identity(login.token,'member')!.user.id,users.alice.id)
  assert.equal(store.getSession(session.id,users.alice.id)!.title,'R02 preserved')
  assert.deepEqual(store.settings(),settings)
  assert.equal(new ConversationStore(store).snapshot(session.id).messages.length,0)
})
test('WebSocket rejects malformed/future subscriptions and rechecks expired or disabled identities',{timeout:15000},async t=>{
  const x=await setup(t),id=await x.session()
  await x.app.listen({host:'127.0.0.1',port:0})
  const port=(x.app.server.address() as {port:number}).port,url='ws://127.0.0.1:'+port+'/api/v1/events/ws'
  for(const [frame,code] of [
    [{type:'subscribe',webSessionId:id,afterSeq:1},4409],
    [{type:'subscribe',webSessionId:id,afterSeq:0,uid:0},4400],
    [{type:'subscribe',webSessionId:id,afterSeq:-1},4400],
  ] as const){
    const ws=await socket(url,x.alice.cookie);t.after(()=>ws.terminate())
    const closed=new Promise<number>(resolve=>ws.once('close',resolve))
    ws.send(JSON.stringify(frame));assert.equal(await closed,code)
  }
  const expired=await socket(url,x.alice.cookie);t.after(()=>expired.terminate())
  const expiredClose=new Promise<number>(resolve=>expired.once('close',resolve))
  x.store.db.prepare("UPDATE auth_sessions SET expires_at=0 WHERE user_id=?").run(x.users.alice.id)
  assert.equal(await expiredClose,4401)
  const disabled=await socket(url,x.bob.cookie);t.after(()=>disabled.terminate())
  const disabledClose=new Promise<number>(resolve=>disabled.once('close',resolve))
  x.store.db.prepare("UPDATE web_users SET status='disabled' WHERE id=?").run(x.users.bob.id)
  assert.equal(await disabledClose,4401)
})

test('interjected user input and resumed assistant deltas keep explicit task attribution in the log',async t=>{
  const x=await setup(t,1,false),id=await x.session(),store=new ConversationStore(x.store)
  const a=store.createTurn(x.users.alice.id,id,randomUUID(),'original question').task
  store.setState(a.id,'running');store.append(a.id,'FIRST-BEFORE')
  const b=store.createTurn(x.users.alice.id,id,randomUUID(),'USER-INTERJECTION').task
  store.append(a.id,'FIRST-AFTER');store.setState(a.id,'completed')
  store.setState(b.id,'running');store.append(b.id,'SECOND-REPLY');store.setState(b.id,'completed')
  const logs=new ConversationLogs(join(x.folder,'interjection-log'),store);await logs.sync(id)
  const log=await readFile(join(x.folder,'interjection-log',id,'log.md'),'utf8')
  const before=log.indexOf('FIRST-BEFORE'),input=log.indexOf('USER-INTERJECTION'),after=log.indexOf('FIRST-AFTER'),reply=log.indexOf('SECOND-REPLY')
  assert.ok(before<input&&input<after&&after<reply)
  const headings=log.slice(0,after).match(/## 助手[^\n]*/g)!
  assert.ok(headings.at(-1)!.includes(a.id))
  assert.ok(log.slice(after,reply).includes('## 助手（开发演示） · 任务 '+b.id))
  await logs.sync(id);assert.equal(await readFile(join(x.folder,'interjection-log',id,'log.md'),'utf8'),log)
})
