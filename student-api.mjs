import {fileURLToPath} from 'node:url'
import {fail} from './auth.mjs'
import {duration,forStudent} from './bank.mjs'
import {attemptPage,expireDraft,getAttempt,practice} from './practice.mjs'

const codes={400:'invalid_request',401:'unauthorized',403:'forbidden',404:'not_found',
  405:'method_not_allowed',409:'conflict',413:'payload_too_large',415:'unsupported_media_type',
  429:'rate_limited',500:'server_error'}
const validate=(body,fields)=>{
  if(Object.keys(body).length!==fields.length||!fields.every(f=>Object.hasOwn(body,f)))
    fail(400,'Expected fields: '+fields.join(', ')+'.')
  return body
}

function page(params){
  function integer(key,fallback,min,max){
    if(!params.has(key))return fallback
    const value=params.get(key)
    if(!/^\d+$/.test(value)||Number(value)<min||Number(value)>max)fail(400,'Invalid '+key+'.')
    return Number(value)
  }
  const offset=integer('offset',0,0,Number.MAX_SAFE_INTEGER),limit=integer('limit',50,1,100)
  return {offset,limit}
}
const question=q=>({
  id:q.id,section:q.part,responseType:q.numeric?'numeric':'choice',format:q.paper.markdown?'markdown':'pdf'
})
function score(record){
  if(!record.results)return null
  const rw=record.results.slice(0,8).filter(r=>r.ok).length
  const math=record.results.slice(8).filter(r=>r.ok).length
  return {rw,math,total:rw+math,accuracy:Math.round(100*(rw+math)/16)}
}
function summary(record){
  return {id:record.id,testId:record.day+1,status:record.results?'submitted':'in_progress',
    startedAt:record.start,deadline:record.deadline,pausedAt:record.pausedAt,
    submittedAt:record.end??null,score:score(record)}
}
function detail(record,catalog,serverTime){
  const data={...summary(record),serverTime,revision:record.revision,
    questions:catalog.view.days[record.day].map(question)}
  if(!record.results)return {...data,index:record.i,answers:record.answers,flags:record.flags}
  return {...data,results:record.results.map(r=>({questionId:r.id,answer:r.answer,flagged:r.flag,
    correct:r.ok,acceptedAnswers:r.key.split('|')}))}
}
function testQuestions(catalog,id){
  const items=Number.isSafeInteger(id)&&catalog.view.days[id-1]
  if(!items)fail(404,'Test unavailable.')
  return items
}
function checkFormat(q){
  if(!q.paper.markdown)fail(409,'Use the website for legacy PDF tests.')
}

export function createStudentApi({db,auth,bank,origin,publicApi,read,json,serve,reference=false,demo=false}){
  const base=demo?'/ministudy/demo/api/v1':reference?'/ministudy/api/v1':'/minisat/api/v1'
  const spec=fileURLToPath(new URL(demo?'./dist/demo.yaml':reference?'./dist/ministudy.yaml':'./docs/openapi.yaml',import.meta.url))
  // All paths resolve against the bearer account. There is no user ID parameter.
  const routes=[]
  function add(path,method,handler,{publicRoute=false,fields,query=[]}={}){
    const pattern=new RegExp('^'+path+'$')
    routes.push({pattern,method,handler,publicRoute,fields,query})
  }
  add('/','GET',({send})=>send({version:'v1',openapi:base+'/openapi.yaml',apiBaseURL:publicApi}),{publicRoute:true})
  add('/openapi.yaml','GET',({req,res})=>serve(req,res,spec),{publicRoute:true})
  for(const [path,action] of [['/accounts','register'],['/sessions','login'],['/password-resets','activate'],['/recoveries','recover']]){
    const fields=['username','password']
    if(action!=='login')fields.push('confirmPassword')
    if(action==='activate')fields.push('token')
    if(action==='recover')fields.push('recoveryCode')
    add(path,'POST',async({send,req,body})=>{
      const session=await auth.signIn(req,action,body)
      send(session,201,action==='register'?'/me':'/sessions/current')
    },{publicRoute:true,fields})
  }
  add('/sessions/current','GET',({send,user})=>send({username:user.username,expiresAt:user.expires}))
  add('/sessions/current','DELETE',({req,res})=>{
    auth.logout(req)
    res.writeHead(204)
    res.end()
  })
  add('/me/password','PUT',async({send,req,user,body})=>send(await auth.change(req,user,body)),
    {fields:['currentPassword','newPassword','confirmPassword']})
  add('/me/username','PUT',async({send,req,user,body})=>send(await auth.change(req,user,body,'username')),
    {fields:['currentPassword','username']})
  add('/me/recovery-codes','POST',async({send,req,user,body})=>send(await auth.change(req,user,body,'recovery'),201),
    {fields:['currentPassword']})
  add('/me','DELETE',async({req,res,user,body})=>{
    await auth.change(req,user,body,'delete')
    res.writeHead(204)
    res.end()
  },{fields:['currentPassword']})
  add('/me','GET',({send,user,catalog})=>{
    const {now,draft,days,history}=practice(db,user.id,catalog)
    const completed=new Set(history.map(r=>r.day))
    const next=days.findIndex((_,day)=>!completed.has(day))
    const total=history.reduce((sum,r)=>sum+score(r).total,0)
    send({username:user.username,accountId:user.id.slice(0,12),serverTime:now,tests:days.length,completedTests:completed.size,
      submittedAttempts:history.length,averageAccuracy:history.length?Math.round(100*total/(16*history.length)):null,
      nextTestId:draft?draft.day+1:next<0?null:next+1,activeAttemptId:draft?.id??null})
  })
  add('/tests','GET',({send,user,catalog})=>{
    const {now,draft,days,history,rw,math,version,waiting}=practice(db,user.id,catalog)
    const latest=new Map()
    for(const record of history)if(!latest.has(record.day))latest.set(record.day,record)
    send({serverTime:now,version,rw,math,waiting:waiting.length,durationSeconds:duration/1000,
      tests:days.map((_,day)=>({id:day+1,activeAttemptId:day===draft?.day?draft.id:null,
        latest:latest.has(day)?summary(latest.get(day)):null}))})
  })
  add('/tests/([1-9][0-9]*)','GET',({send,catalog},test)=>{
    const id=Number(test)
    send({id,durationSeconds:duration/1000,questions:testQuestions(catalog,id).map(question)})
  })
  add('/questions','GET',({send,catalog,params})=>{
    const {days,waiting,version}=catalog.view
    const section=params.get('section'),onlyWaiting=params.get('waiting')
    if(section!==null&&!['rw','math'].includes(section))fail(400,'Invalid section.')
    if(onlyWaiting!==null&&!['true','false'].includes(onlyWaiting))fail(400,'Invalid waiting filter.')
    const {offset,limit}=page(params)
    const all=onlyWaiting==='true'?waiting:days.flat().concat(onlyWaiting==='false'?[]:waiting)
    const list=section?all.filter(q=>q.part===section):all
    send({version,offset,limit,total:list.length,questions:list.slice(offset,offset+limit).map(question)})
  },{query:['offset','limit','section','waiting']})
  add('/questions/([a-f0-9]+)','GET',({send,catalog,user},id)=>{
    const q=catalog.questions.find(q=>q.id===id)
    if(!q)fail(404,'Question unavailable.')
    checkFormat(q)
    const {prompt}=bank.markdown(id,null,user.id)
    send({...question(forStudent(q)),prompt})
  })
  add('/attempts','GET',({send,user,catalog,params})=>{
    const {offset,limit}=page(params)
    const status=params.get('status')
    if(status!==null&&!['in_progress','submitted'].includes(status))fail(400,'Invalid status.')
    const {now,total,records}=attemptPage(db,user.id,catalog,status,limit,offset)
    send({serverTime:now,offset,limit,total,attempts:records.map(summary)})
  },{query:['offset','limit','status']})
  add('/attempts','POST',({send,user,catalog,body})=>{
    if(!Number.isSafeInteger(body.testId)||body.testId<1)fail(400,'Use a positive integer testId.')
    testQuestions(catalog,body.testId).forEach(checkFormat)
    const {draft,now}=practice(db,user.id,catalog,{action:'start',day:body.testId-1})
    send(detail(draft,catalog,now),201,'/attempts/'+draft.id)
  },{fields:['testId']})
  const attempt='/attempts/([a-f0-9-]+)'
  add(attempt,'GET',({send,user,catalog},id)=>{
    const now=expireDraft(db,user.id)
    send(detail(getAttempt(db,user.id,catalog,id),catalog,now))
  })
  add(attempt+'/timer','PUT',({send,body,user,catalog},id)=>{
    const {paused,revision}=body
    if(typeof paused!=='boolean'||!Number.isSafeInteger(revision)||revision<0)fail(400,'Invalid timer state or revision.')
    const {record,draft,now}=practice(db,user.id,catalog,{id,revision,action:paused?'pause':'resume'})
    send(detail(record??draft,catalog,now))
  },{fields:['revision','paused']})
  for(const [resource,action] of [['draft','save'],['submission','finish']]){
    add(attempt+'/'+resource,'PUT',({send,body,user,catalog},id)=>{
      const {answers,flags,revision,index}=body
      if(!Number.isSafeInteger(revision)||revision<0)fail(400,'Invalid revision.')
      const {record,now}=practice(db,user.id,catalog,{action,id,revision,answers,flags,i:index})
      send(detail(record??getAttempt(db,user.id,catalog,id),catalog,now))
    },{fields:['revision','index','answers','flags']})
  }
  add(attempt+'/explanations/([a-f0-9]+)','GET',({send,user,catalog},id,questionId)=>{
    expireDraft(db,user.id)
    const record=getAttempt(db,user.id,catalog,id)
    if(!record.results)fail(403,'Submit the test to review explanations.')
    const match=record.results.find(r=>r.id===questionId)
    if(!match)fail(404,'Question unavailable for this attempt.')
    if(!match.solution.markdown)fail(409,'Use the website for legacy PDF tests.')
    const {prompt,explanation}=bank.markdown(questionId,id,user.id)
    send({questionId,prompt,explanation})
  })

  return async function route(req,res,url){
    try{
      if((req.headers.origin!==undefined&&req.headers.origin!==origin)||req.headers['sec-fetch-site']==='cross-site')
        fail(403,'Origin mismatch.')
      const path=url.pathname.slice(base.length).replace(/\/$/,'')||'/'
      const matches=routes.filter(r=>r.pattern.test(path))
      if(!matches.length)fail(404,'Resource unavailable.')
      const match=matches.find(r=>r.method===req.method)
      if(!match){
        res.setHeader('Allow',matches.map(r=>r.method).join(', '))
        fail(405,'Method not allowed.')
      }
      const params=url.searchParams
      for(const key of params.keys())if(!match.query.includes(key)||params.getAll(key).length!==1)
        fail(400,'Unknown or repeated query parameter.')
      const user=match.publicRoute?null:auth.current(req)
      if(!match.publicRoute&&!user)fail(401,'Sign in again.')
      let body
      if(match.fields){
        body=validate(await read(req,4096),match.fields)
        if(user&&auth.current(req)?.id!==user.id)fail(401,'Sign in again.')
      }
      const send=(value,status=200,location)=>{
        if(location)res.setHeader('Location',base+location)
        json(res,value,status)
      }
      return await match.handler({req,res,send,params,user,body,catalog:user?bank.get():null},
        ...match.pattern.exec(path).slice(1))
    }catch(err){
      if(res.headersSent)return res.destroy()
      const status=Object.hasOwn(codes,err.status)?err.status:500
      if(status===401)res.setHeader('WWW-Authenticate',reference?'Bearer realm="Mini Study"':'Bearer realm="Mini SAT"')
      if(status===500)console.error('Student API request failed',err.code||err.name)
      json(res,{code:codes[status],message:status===500?'Service unavailable. Please try again.':err.message},status)
    }
  }
}
