import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createService } from '../server.mjs'
import { openDatabase } from '../database.mjs'
import { DatabaseSync } from 'node:sqlite'
import { seedCatalog } from './synthetic.mjs'

const origin = 'http://localhost'
const key = () => randomBytes(32).toString('hex')
const digest = value => createHash('sha256').update(value).digest('hex')

// All requests stay on an ephemeral loopback port. Each test has its own users,
// cookies and SQLite file, and no production configuration or PDF directory.
async function fixture(t, { withQuestions = false } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'minisat-test-'))
  if (withQuestions) seedCatalog(dataDir)
  const { server, db, close } = createService({ dataDir, origin, secure: false })
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve))
    await close()
    rmSync(dataDir, { recursive: true, force: true })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/minisat/api'

  const seed = (name, admin, expires = Date.now() + 60000) => {
    const token = key()
    db.prepare(`INSERT INTO users(id, username, display_name, joined, admin, setup, setup_expires)
      VALUES (?, NULL, ?, ?, ?, ?, ?)`).run(key(), name, Date.now(), admin, digest(token), expires)
    return token
  }

  async function request(path, actor = {}, body, options = {}) {
    const method = options.method || (body === undefined ? 'GET' : 'POST')
    const headers = {}
    if (actor.cookie) headers.cookie = actor.cookie
    if (actor.accessToken) headers.authorization = 'Bearer ' + actor.accessToken
    if (actor.scope) headers['x-practice-scope'] = actor.scope
    if (method !== 'GET') {
      if(options.origin!==null)headers.origin = options.origin ?? origin
      headers['content-type'] = Buffer.isBuffer(body) ? 'application/pdf' : 'application/json'
    }
    return fetch(base + path, {
      method, headers, redirect: 'error',
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body)
    })
  }
  async function api(...args) {
    const response = await request(...args)
    assert.ok(response.ok, (args[0] || 'practice') + ' returned ' + response.status)
    return response.json()
  }
  async function denied(...args) {
    const response = await request(...args)
    await response.arrayBuffer()
    assert.ok(response.status >= 400 && response.status < 500 && response.status !== 429,
      'Expected rejection by the application, received ' + response.status)
  }
  async function auth(username, password, action = 'register', token) {
    const r = await request('/auth', {}, { action, username, password, confirmPassword:password, token })
    assert.ok(r.ok, action + ' returned ' + r.status)
    const header = r.headers.get('set-cookie')
    assert.match(header, /;\s*HttpOnly\b/i)
    const { account } = await r.json()
    assert.ok(account.scope)
    const actor = { cookie: header.split(';')[0], scope: account.scope, admin: account.admin }
    assert.deepEqual((await api('/session', actor)).account, account)
    return actor
  }
  async function mobile(method,path,actor={},body,expected=200){
    const r=await request('/v1'+path,actor,body,{method,origin:null})
    assert.equal(r.status,expected,method+' '+path.split('?')[0])
    assert.equal(r.headers.get('set-cookie'),null)
    assert.match(r.headers.get('cache-control'),/no-store/)
    if(expected===204)return
    const result=await r.json()
    if(expected>=400)assert.ok(result.message&&result.code)
    return result
  }
  return { db, seed, request, api, denied, auth, mobile, base }
}

test('a new install has no practice tests until an admin publishes questions', async t => {
  const { seed, api, auth, denied } = await fixture(t)
  const owner = await auth('qaowner', key(), 'activate', seed('Owner', 1))
  const student = await auth('jamie', key())
  const plan = await api('', student)
  assert.deepEqual(plan.days, [])
  assert.deepEqual(plan.waiting, [])
  assert.equal(plan.rw, 0)
  assert.equal(plan.math, 0)
  assert.equal((await api('/admin', owner)).tests, 0)
  await denied('', student, { action: 'start', day: 0 })
  assert.equal((await api('', student)).draft, null)
})

test('public registration cannot grant admin access or claim a pending account', async t => {
  const { seed, api, request, denied, auth } = await fixture(t)
  const token = seed('Owner', 1)
  const expired = seed('Former profile', 0, Date.now() - 5000)
  assert.equal((await api('/session')).account, null)
  for (const path of ['', '/admin', '/bank?file=' + key()]) await denied(path)
  const credentials = { action: 'register', username: 'alex', password: key() }
  credentials.confirmPassword = credentials.password
  await denied('/auth', {}, credentials, { origin: 'https://other.invalid' })
  await denied('/auth', {}, { ...credentials, password: 'short' })
  await denied('/auth', {}, { ...credentials, action: 'activate', token: expired })
  const roleAttempt = await request('/auth', {}, { ...credentials, admin: true })
  if (roleAttempt.ok) {
    assert.equal((await roleAttempt.json()).account.admin, false)
  } else {
    assert.ok([400, 403, 422].includes(roleAttempt.status))
    await roleAttempt.arrayBuffer()
    assert.equal((await auth(credentials.username, credentials.password)).admin, false)
  }
  const owner = await auth('qaowner', key(), 'activate', token)
  assert.equal(owner.admin, true)
  await denied('/auth', {}, { action: 'activate', username: 'qaowner', password: key(), token })
  await denied('/auth', {}, { ...credentials, username: 'ALEX' })
  await denied('/auth', {}, { ...credentials, action: 'login', password: key() })
  await denied('/auth', owner, { action: 'logout' }, { origin: 'https://other.invalid' })
  assert.equal((await api('/session', owner)).account.admin, true)
})

test('students share the fixed plan, but not drafts, scores, or admin capabilities', async t => {
  const { db, seed, auth, api, denied } = await fixture(t, { withQuestions: true })
  const owner = await auth('qaowner', key(), 'activate', seed('Owner', 1))
  const a = await auth('alexa', key())
  const b = await auth('blair', key())
  assert.notEqual(a.scope, b.scope)
  const plan = await api('', a)
  assert.deepEqual((await api('', b)).days, plan.days)
  assert.equal(plan.days.length, 30)
  assert.equal(new Set(plan.days.flat().map(q => q.id)).size, 480)
  for (const day of plan.days) {
    assert.equal(day.length, 16)
    day.forEach((q, i) => {
      assert.equal(q.part, i < 8 ? 'rw' : 'math')
      assert.ok(!('key' in q) && !('solution' in q))
    })
  }
  await denied('/admin', a)
  await denied('/admin', { ...a, scope: owner.scope })
  await denied('/admin', a, { version: 0, questions: [] })
  const pdf = Buffer.from('%PDF-1.7 local test')
  await denied('/admin?file=' + digest(pdf), a, pdf, { method: 'PUT' })
  await denied('', { ...b, scope: a.scope })
  await denied('', a, { action: 'start', day: 0 }, { origin: 'https://other.invalid' })
  const { draft } = await api('', a, { action: 'start', day: 0 })
  await denied('', a, { action: 'start', day: 1 })
  draft.flags[3] = true
  const save = { ...draft, action: 'save', i: 3 }
  await api('', a, save)
  await denied('', a, save)
  const resumed = (await api('', a)).draft
  assert.equal(resumed.i, 3)
  assert.equal(resumed.flags[3], true)
  await denied('', b, { ...resumed, action: 'save' })
  await denied('', b, { ...resumed, action: 'finish' })
  assert.equal((await api('', b)).draft, null)
  const roster = await api('/admin', owner)
  assert.equal(roster.rows.length, 2)
  assert.equal(roster.rows.find(p => p.name === 'alexa').active.day, 0)

  // Client-supplied scores, start times and test numbers cannot change a result.
  const { record } = await api('', a, { ...resumed, action: 'finish', day: 28, start: 1,
    results: Array(16).fill({ ok: true }) })
  assert.equal(record.day, 0)
  assert.equal(record.start, draft.start)
  assert.equal(record.results.length, 16)
  assert.equal(record.results.filter(r => r.ok).length, 0)
  const retake = (await api('', a, { action: 'start', day: 0 })).draft
  retake.answers[0] = record.results[0].key
  const graded = await api('', a, { ...retake, action: 'finish' })
  assert.equal(graded.record.results.filter(r => r.ok).length, 1)
  assert.equal((await api('', b)).history.length, 0)

  const timed = (await api('', b, { action: 'start', day: 4 })).draft
  db.prepare('UPDATE practice_sessions SET started=started-1801000 WHERE id=?').run(timed.id)
  const expired = await api('', b)
  assert.equal(expired.draft, null)
  assert.equal(expired.history.length, 1)
  assert.equal(expired.history[0].day, 4)
  assert.equal(expired.history[0].end - expired.history[0].start, 1800000)
  assert.deepEqual((await api('', a)).history.map(r => r.day), [0, 0])
  const report = await api('/admin', owner)
  const scores = report.rows.find(p => p.name === 'alexa').scores
  assert.deepEqual(scores.map(s => s.rw + s.math).sort(), [0, 1])
  assert.doesNotMatch(JSON.stringify(report), /"(answers|response|flags|results|password|setup|token|solution)":/)
})

test('admin reset is one-time, preserves scores, and revokes old sessions', async t => {
  const { auth, seed, api, denied, request } = await fixture(t, { withQuestions: true })
  const owner = await auth('qaowner', key(), 'activate', seed('Owner', 1))
  const oldPassword = key(), password = key()
  const old = await auth('robin', oldPassword)
  const { draft } = await api('', old, { action: 'start', day: 8 })
  const { record } = await api('', old, { ...draft, action: 'finish' })
  const { code } = (await api('/admin', owner)).rows.find(p => p.name === 'robin')
  await denied('/reset', old, { code })
  await denied('/reset', owner, { code }, { origin: 'https://other.invalid' })
  const { token, expires } = await api('/reset', owner, { code })
  assert.match(token, /^[a-f0-9]{64}$/)
  assert.ok(expires > Date.now() && expires <= Date.now() + 1800000)
  const reset = await auth('robin', password, 'activate', token)
  assert.equal(reset.scope, old.scope)
  assert.equal(reset.admin, false)
  await denied('/auth', {}, { action: 'activate', username: 'robin', password: key(), token })
  assert.equal((await api('/session', old)).account, null)
  await denied('', old)
  await denied('/auth', {}, { action: 'login', username: 'robin', password: oldPassword })
  const logout = await request('/auth', reset, { action: 'logout' })
  assert.ok(logout.ok)
  await logout.arrayBuffer()
  assert.equal((await api('/session', reset)).account, null)
  const returning = await auth('robin', password, 'login')
  assert.equal((await api('', returning)).history[0].id, record.id)
})

test('password changes require the correct session, scope, origin and password', async t => {
  const { auth, api, denied } = await fixture(t)
  const currentPassword = key()
  const student = await auth('jules', currentPassword)
  const body = { currentPassword, newPassword: key() }
  body.confirmPassword = body.newPassword
  await denied('/password', { scope: student.scope }, body)
  await denied('/password', { cookie: student.cookie }, body)
  await denied('/password', { ...student, scope: key() }, body)
  await denied('/password', student, body, { origin: 'https://other.invalid' })
  await denied('/password', student, { ...body, currentPassword: key() })
  await denied('/password', student, { newPassword: body.newPassword })
  assert.equal((await api('/session', student)).account.scope, student.scope)
  assert.equal((await auth('jules', currentPassword, 'login')).scope, student.scope)
})

test('unchanged, short and overlong passwords leave the credential intact', async t => {
  const { auth, denied } = await fixture(t)
  const currentPassword = key()
  const student = await auth('casey', currentPassword)
  for (const newPassword of [currentPassword, key().slice(0, 11), key() + key() + 'a']) {
    await denied('/password', student, { currentPassword, newPassword, confirmPassword:newPassword })
  }
  assert.equal((await auth('casey', currentPassword, 'login')).scope, student.scope)
})

test('client-supplied target and role fields cannot change another user or grant privileges', async t => {
  const { auth, seed, request, db } = await fixture(t)
  const owner = await auth('qaowner', key(), 'activate', seed('Owner', 1))
  const password = key()
  const student = await auth('drew', password)
  const row = db.prepare('SELECT username, admin, password FROM users WHERE id=?')
  const before = row.get(owner.scope)
  const change = await request('/password', student, {
    currentPassword: password, newPassword: key(),
    username: 'qaowner', id: owner.scope, scope: owner.scope, admin: true
  })
  // Validation may reject unknown fields or ignore them and change only the caller.
  assert.ok(change.ok || [400, 403, 409, 422].includes(change.status))
  await change.arrayBuffer()
  assert.deepEqual(row.get(owner.scope), before)
  assert.equal(row.get(student.scope).admin, 0)
  assert.equal(row.get(student.scope).username, 'drew')
})

for (const admin of [false, true]) {
  test((admin ? 'admin' : 'student') + ' password change rotates sessions, retaining access and scores', async t => {
    const { auth, seed, request, denied, api } = await fixture(t, { withQuestions: true })
    const username = admin ? 'qaowner' : 'marin'
    const currentPassword = key(), newPassword = admin ? key() + key() : key().slice(0, 12)
    const owner = await auth('qaowner', admin ? currentPassword : key(), 'activate', seed('Owner', 1))
    const first = admin ? owner : await auth(username, currentPassword)
    const second = await auth(username, currentPassword, 'login')
    const { draft } = await api('', first, { action: 'start', day: 2 })
    const { record } = await api('', first, { ...draft, action: 'finish' })
    let pending
    if (!admin) {
      const { code } = (await api('/admin', owner)).rows.find(row => row.name === username)
      pending = (await api('/reset', owner, { code })).token
      assert.match(pending, /^[a-f0-9]{64}$/)
    }
    const changed = await request('/password', first, { currentPassword, newPassword, confirmPassword:newPassword })
    assert.equal(changed.status, 200)
    const header = changed.headers.get('set-cookie')
    assert.match(header, /;\s*HttpOnly\b/i)
    const rotated = { ...first, cookie: header.split(';')[0] }
    const { account } = await changed.json()
    assert.deepEqual(account, { name: username, scope: first.scope, admin })
    assert.deepEqual((await api('/session', rotated)).account, account)
    for (const old of [first, second]) {
      assert.notEqual(rotated.cookie, old.cookie)
      assert.equal((await api('/session', old)).account, null)
      await denied('', old)
    }
    if (pending) {
      await denied('/auth', {}, { action: 'activate', username, password: key(), token: pending })
      assert.equal((await api('/session', owner)).account.admin, true)
    }
    await denied('/auth', {}, { action: 'login', username, password: currentPassword })
    const returning = await auth(username, newPassword, 'login')
    assert.equal(returning.scope, first.scope)
    assert.equal(returning.admin, admin)
    assert.deepEqual((await api('', returning)).history, [record])
    if (admin) assert.ok(Array.isArray((await api('/admin', returning)).rows))
    else await denied('/admin', returning)
  })
}

test('only an authenticated admin can import Markdown and students get prompts without keys',async t=>{
  const {seed,api,auth,denied}=await fixture(t)
  const owner=await auth('qaowner',key(),'activate',seed('Owner',1))
  const student=await auth('student',key())
  const items=[{part:'math',prompt:'Placeholder text',key:'A',explanation:'Placeholder explanation'}]
  await denied('/markdown',student,{items})
  await denied('/markdown',{},{items})
  assert.equal((await api('/markdown',owner,{items})).added,1)
  const plan=await api('',student)
  const {paper}=plan.waiting[0]
  assert.deepEqual(await api('/markdown?item='+paper.markdown,student),{prompt:items[0].prompt})
  await denied('/markdown?item='+paper.markdown+'&attempt=unknown',student)
})

const signup = (username,password=key())=>({username,password,confirmPassword:password})
const registration=(mobile,name)=>mobile('POST','/accounts',{},signup(name),201)
const draftBody=({index,answers,flags,revision})=>({index,answers,flags,revision})

test('v1 is bearer-only, accepts native requests and keeps administration on web',async t=>{
  const {request,mobile,auth,seed,db}=await fixture(t)
  assert.equal((await mobile('GET','/')).version,'v1')
  const spec=await request('/v1/openapi.yaml')
  assert.match(await spec.text(),/openapi: 3\.0\.3/)
  const body=signup('mobile')
  await mobile('POST','/accounts',{}, {...body,confirmPassword:key()},400)
  await mobile('POST','/accounts',{}, {...body,admin:true},400)
  assert.equal((await request('/v1/accounts',{},body,{origin:'https://other.invalid'})).status,403)
  const a=await mobile('POST','/accounts',{},body,201)
  assert.equal(a.tokenType,'Bearer')
  assert.equal((await mobile('GET','/sessions/current',a)).expiresAt,a.expiresAt)
  const web=await auth(body.username,body.password,'login')
  await mobile('GET','/me',web,undefined,401)
  await mobile('GET','/me',{accessToken:'ms1_'+web.cookie.split('=')[1]},undefined,401)
  assert.equal((await request('',{scope:web.scope,cookie:'MiniSATDev='+a.accessToken.slice(4)})).status,401)
  await mobile('GET','/admin',a,undefined,404)
  await mobile('POST','/tests',a,{},405)
  await mobile('GET','/attempts?student=someone',a,undefined,400)
  const token=seed('owner',1),admin=signup('qaowner')
  await mobile('POST','/password-resets',{}, {...admin,token},400)
  await auth(admin.username,admin.password,'activate',token)
  await mobile('POST','/sessions',{}, {username:admin.username,password:admin.password},403)
  await mobile('DELETE','/sessions/current',a,undefined,204)
  await mobile('GET','/me',a,undefined,401)
  const b=await mobile('POST','/sessions',{}, {username:body.username,password:body.password},201)
  db.prepare('UPDATE logins SET expires=0').run()
  await mobile('GET','/me',b,undefined,401)
})

test('v1 and web share practice state, conflicts, grades, private explanations and timeout rules',async t=>{
  const {mobile,auth,api,seed,db}=await fixture(t)
  const owner=await auth('qaowner',key(),'activate',seed('owner',1))
  const items=Array.from({length:34},(_,i)=>({part:i<17?'rw':'math',prompt:'Placeholder '+i,key:i<17?'A':'1/2',explanation:'Rationale '+i}))
  await api('/markdown',owner,{items})
  const body=signup('learner')
  const student=await mobile('POST','/accounts',{},body,201)
  const web=await auth(body.username,body.password,'login')
  const other=await registration(mobile,'someone')
  assert.equal((await mobile('GET','/me',student)).nextTestId,1)
  assert.equal((await mobile('GET','/tests',student)).waiting,2)
  const plan=await mobile('GET','/tests/1',student)
  assert.equal(plan.questions.length,16)
  const w=await mobile('GET','/questions?waiting=true&section=math&limit=1',student)
  assert.equal(w.total,1)
  assert.equal((await mobile('GET','/questions?offset=32&limit=3',student)).questions.length,2)
  await mobile('GET','/questions?limit=0',student,undefined,400)
  const q=plan.questions[0].id
  const prompt=await mobile('GET','/questions/'+q,student)
  assert.deepEqual(Object.keys(prompt).sort(),['format','id','prompt','responseType','section'])
  assert.equal(prompt.prompt,items[0].prompt)
  await mobile('POST','/attempts',student,{testId:1,student:'other'},400)
  const a=await mobile('POST','/attempts',student,{testId:1},201)
  assert.equal(a.deadline-a.startedAt,1800000)
  assert.ok(!a.results)
  const path='/attempts/'+a.id
  const explain=path+'/explanations/'
  await mobile('POST','/attempts',student,{testId:2},409)
  await mobile('GET',explain+q,student,undefined,403)
  await mobile('GET',path,other,undefined,404)
  const state=draftBody(a)
  state.answers[0]='A';state.answers[8]='.5';state.flags[3]=true;state.index=8
  await mobile('PUT',path+'/draft',student,{...state,index:16},400)
  const updated=await mobile('PUT',path+'/draft',student,state)
  assert.equal(updated.revision,1)
  const {draft}=await api('',web)
  assert.deepEqual(draft.answers,state.answers)
  assert.equal(draft.i,8)
  await api('',web,{...draft,action:'save',i:7})
  await mobile('PUT',path+'/submission',student,draftBody(updated),409)
  const resumed=await mobile('GET',path,student)
  assert.equal(resumed.index,7)
  await mobile('PUT',path+'/submission',other,draftBody(resumed),404)
  const result=await mobile('PUT',path+'/submission',student,draftBody(resumed))
  assert.deepEqual(result.score,{rw:1,math:1,total:2,accuracy:13})
  assert.deepEqual(result.results[8].acceptedAnswers,['1/2'])
  assert.equal(result.results[3].flagged,true)
  assert.equal((await mobile('PUT',path+'/submission',student,state)).submittedAt,result.submittedAt)
  assert.equal((await mobile('GET',explain+q,student)).explanation,items[0].explanation)
  await mobile('GET',explain+w.questions[0].id,student,undefined,404)
  await mobile('GET',explain+q,other,undefined,404)
  assert.equal((await mobile('GET','/attempts',other)).total,0)
  assert.equal((await mobile('GET','/tests',student)).tests[0].latest.id,a.id)
  assert.equal((await api('',web)).history[0].id,a.id)
  const retake=(await api('',web,{action:'start',day:0})).draft
  assert.equal((await mobile('GET','/attempts?status=in_progress',student)).attempts[0].id,retake.id)
  db.prepare('UPDATE practice_sessions SET started=started-1801000 WHERE id=?').run(retake.id)
  const late=await mobile('PUT','/attempts/'+retake.id+'/draft',student,state)
  assert.equal(late.score.total,0)
  assert.equal(late.submittedAt,late.deadline)
  const progress=await mobile('GET','/me',student)
  assert.equal(progress.completedTests,1)
  assert.equal(progress.submittedAttempts,2)
  assert.equal(progress.nextTestId,2)
  assert.equal((await mobile('GET','/attempts?status=submitted&limit=1',student)).total,2)
})

test('existing timers gain pause support without changing old results or active drafts', t=>{
  const dir=mkdtempSync(join(tmpdir(),'minisat-upgrade-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const old=new DatabaseSync(join(dir,'minisat.sqlite'))
  old.exec(`CREATE TABLE practice_sessions(id TEXT PRIMARY KEY,student TEXT,day INTEGER,
    started INTEGER,ended INTEGER,revision INTEGER,response TEXT);
    INSERT INTO practice_sessions VALUES ('first','a',0,100,200,3,'{}'),('second','a',1,500,NULL,2,'{}')`)
  old.close()
  for(let i=0;i<2;i++){
    const db=openDatabase(dir)
    const rows=db.prepare('SELECT * FROM practice_sessions ORDER BY started').all()
    assert.deepEqual(rows.map(r=>[r.started,r.ended,r.revision,r.paused_at,r.paused_ms]),
      [[100,200,3,null,0],[500,null,2,null,0]])
    db.close()
  }
})

test('pauses freeze the server timer across devices, protect drafts and preserve the exact time budget',async t=>{
  const {mobile,auth,api,seed,denied}=await fixture(t)
  const owner=await auth('qaowner',key(),'activate',seed('owner',1))
  const items=Array.from({length:16},(_,i)=>({part:i<8?'rw':'math',prompt:'Example '+i,key:'A',explanation:'Explanation '+i}))
  await api('/markdown',owner,{items})
  const body=signup('breaks')
  const student=await mobile('POST','/accounts',{},body,201)
  const web=await auth(body.username,body.password,'login')
  const other=await registration(mobile,'other')
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const {draft}=await api('',web,{action:'start',day:0})
  const path='/attempts/'+draft.id
  const timer=path+'/timer'
  now+=90000
  draft.answers[3]='A';draft.flags[3]=true
  const paused=(await api('',web,{...draft,action:'pause',i:3,pausedAt:1,deadline:1})).draft
  assert.equal(paused.pausedAt,now)
  assert.equal(paused.deadline-now,1710000)
  now+=3600000
  assert.deepEqual((await api('',web)).draft,paused)
  const active=(await api('/admin',owner)).rows.find(r=>r.name==='breaks')
  assert.equal(active.active.paused,true)
  assert.equal(active.scores.length,0)
  const held=await mobile('GET',path,student)
  assert.equal(held.pausedAt,paused.pausedAt)
  assert.equal(held.index,3)
  assert.equal(held.flags[3],true)
  assert.equal(held.answers[3],'A')
  assert.equal((await mobile('GET','/attempts?status=in_progress',student)).attempts[0].pausedAt,held.pausedAt)
  await denied('',web,{...paused,action:'save'})
  await mobile('PUT',path+'/submission',student,draftBody(held),409)
  await mobile('POST','/attempts',student,{testId:1},409)
  const resume={paused:false,revision:held.revision}
  await mobile('PUT',timer,other,resume,404)
  await mobile('PUT',timer,student,{...resume,paused:0},400)
  await mobile('PUT',timer,student,{...resume,deadline:now+99999},400)
  await mobile('PUT',timer,student,{...resume,revision:0},409)
  const resumed=await mobile('PUT',timer,student,resume)
  assert.equal(resumed.pausedAt,null)
  assert.equal(resumed.deadline-now,1710000)
  assert.equal(resumed.startedAt,draft.start)
  now+=10000
  const again=await mobile('PUT',timer,student,{paused:true,revision:resumed.revision})
  now+=123456
  const frozen=await mobile('PUT',timer,student,{paused:true,revision:again.revision})
  assert.equal(frozen.pausedAt,again.pausedAt)
  assert.equal(frozen.revision,again.revision)
  const final=(await api('',web,{action:'resume',id:draft.id,revision:frozen.revision})).draft
  assert.equal(final.pausedMs,3723456)
  assert.equal(final.deadline-now,1700000)
  now=final.deadline-1
  assert.equal((await api('',web)).draft.id,draft.id)
  now++
  const late=await mobile('PUT',timer,student,{paused:true,revision:final.revision})
  assert.equal(late.status,'submitted')
  assert.equal(late.submittedAt,final.deadline)
  assert.equal(late.score.total,1)
  const {history}=await api('',web)
  assert.equal(history[0].end-history[0].start-history[0].pausedMs,1800000)
  const retake=await mobile('POST','/attempts',student,{testId:1},201)
  assert.equal(retake.deadline-now,1800000)
  assert.equal(retake.pausedAt,null)
})

test('confirmation, username and recovery code changes work across clients and preserve attempts',async t=>{
  const {request,mobile,api,auth,seed,db}=await fixture(t)
  const admin=await auth('qaowner',key(),'activate',seed('owner',1))
  const start=signup('first')
  const web=await auth(start.username,start.password)
  const login={username:start.username,password:start.password}
  const first=await mobile('POST','/sessions',{},login,201)
  await api('/markdown',admin,{items:Array.from({length:16},(_,i)=>({part:i<8?'rw':'math',prompt:'Placeholder '+i,key:'A',explanation:'Rationale'}))})
  const {id}=await mobile('POST','/attempts',first,{testId:1},201)
  const password={currentPassword:start.password}
  const initial=await api('/recovery',web,password)
  await mobile('PUT','/me/username',first,{...password,username:'qaowner'},409)
  await mobile('PUT','/me/username',first,{currentPassword:key(),username:'next'},400)
  const changed=await mobile('PUT','/me/username',first,{...password,username:'next'})
  assert.equal(changed.username,'next')
  assert.notEqual(changed.recoveryCode,initial.recoveryCode)
  assert.equal((await api('/session',web)).account,null)
  await mobile('GET','/me',first,undefined,401)
  assert.equal((await mobile('GET','/me',changed)).activeAttemptId,id)
  const replacement=await mobile('POST','/me/recovery-codes',changed,password,201)
  const recovery={...signup('next'),recoveryCode:replacement.recoveryCode}
  await mobile('POST','/recoveries',{}, {...recovery,recoveryCode:changed.recoveryCode},400)
  await mobile('POST','/recoveries',{}, {...recovery,confirmPassword:key()},400)
  const recovered=await mobile('POST','/recoveries',{},recovery,201)
  await mobile('POST','/recoveries',{},recovery,400)
  await mobile('GET','/me',changed,undefined,401)
  const update={currentPassword:recovery.password,newPassword:key()}
  await mobile('PUT','/me/password',recovered,{...update,confirmPassword:key()},400)
  const updated=await mobile('PUT','/me/password',recovered,{...update,confirmPassword:update.newPassword})
  await mobile('GET','/me',recovered,undefined,401)
  const reset={...signup('next'),action:'recover',recoveryCode:updated.recoveryCode}
  const viaWeb=await api('/auth',{},reset)
  assert.equal(viaWeb.account.scope,web.scope)
  assert.equal((await request('/auth',{},reset)).status,400)
  const {token}=await api('/reset',admin,{code:web.scope.slice(0,12)})
  const newLogin={...signup('next'),token}
  const final=await mobile('POST','/password-resets',{},newLogin,201)
  await mobile('POST','/password-resets',{},newLogin,400)
  assert.equal((await mobile('GET','/me',final)).activeAttemptId,id)
  assert.equal(db.prepare('SELECT count(*) n FROM recovery_codes').get().n,1)
  const lastWeb=await auth('next',newLogin.password,'login')
  const rename=await api('/username',lastWeb,{currentPassword:newLogin.password,username:'again'})
  assert.equal(rename.account.name,'again')
  assert.equal(rename.account.scope,web.scope)
  assert.equal((await api('/admin',admin)).rows[0].name,'again')
})

test('deletion requires fresh proof and removes only the authenticated student across web and app', async t=>{
  const {mobile,auth,api,seed,db}=await fixture(t)
  const owner=await auth('qaowner',key(),'activate',seed('owner',1))
  await api('/markdown',owner,{items:Array.from({length:16},(_,i)=>({
    part:i<8?'rw':'math',prompt:'Sample '+i,key:'C',explanation:'Example '+i
  }))})
  const student=signup('deleteme')
  const phone=await mobile('POST','/accounts',{},student,201)
  const tablet=await mobile('POST','/sessions',{},{username:student.username,password:student.password},201)
  const web=await auth(student.username,student.password,'login')
  const other=await registration(mobile,'other')
  const proof={currentPassword:student.password}
  const first=await mobile('POST','/attempts',phone,{testId:1},201)
  await mobile('PUT','/attempts/'+first.id+'/submission',tablet,draftBody(first))
  const second=await mobile('POST','/attempts',tablet,{testId:1},201)
  await mobile('PUT','/attempts/'+second.id+'/timer',phone,{revision:second.revision,paused:true})
  const kept=await mobile('POST','/attempts',other,{testId:1},201)
  await mobile('DELETE','/me',web,proof,401)
  await mobile('DELETE','/me',owner,proof,401)
  await mobile('DELETE','/me',phone,{currentPassword:key()},400)
  await mobile('DELETE','/me',phone,{...proof,username:'other'},400)
  assert.equal((await mobile('GET','/me',phone)).submittedAttempts,1)
  assert.equal((await api('',web)).draft.id,second.id)
  await mobile('DELETE','/me',phone,proof,204)
  assert.equal((await api('/session',web)).account,null)
  await mobile('GET','/me',tablet,undefined,401)
  await mobile('DELETE','/me',phone,proof,401)
  await mobile('POST','/recoveries',{},{...student,recoveryCode:phone.recoveryCode},400)
  for(const [table,column] of [['users','id'],['practice_sessions','student'],['logins','user'],['recovery_codes','user']]){
    assert.equal(db.prepare('SELECT count(*) n FROM '+table+' WHERE '+column+'=?').get(web.scope).n,0)
  }
  assert.equal((await mobile('GET','/me',other)).activeAttemptId,kept.id)
  assert.equal((await api('/admin',owner)).tests,1)
  assert.equal((await registration(mobile,student.username)).username,student.username)
})

test('student can pause on phone, resume on tablet and see the submitted result everywhere', async t=>{
  const {mobile,auth,api,seed}=await fixture(t)
  const owner=await auth('qaowner',key(),'activate',seed('owner',1))
  await api('/markdown',owner,{items:Array.from({length:16},(_,i)=>({
    part:i<8?'rw':'math',prompt:'Practice '+i,key:i<8?'A':'1/2',explanation:'Example '+i
  }))})
  const body=signup('twodevices')
  const phone=await mobile('POST','/accounts',{},body,201)
  const web=await auth(body.username,body.password,'login')
  const start=await mobile('POST','/attempts',phone,{testId:1},201)
  const path='/attempts/'+start.id
  const draft=draftBody(start)
  draft.answers.fill('A',0,5)
  draft.flags[1]=true
  draft.index=5
  const saved=await mobile('PUT',path+'/draft',phone,draft)
  const pause=await mobile('PUT',path+'/timer',phone,{paused:true,revision:saved.revision})
  const tablet=await mobile('POST','/sessions',{},{username:body.username,password:body.password},201)
  const state=await mobile('GET',path,tablet)
  assert.equal(state.pausedAt,pause.pausedAt)
  assert.equal(state.index,5)
  assert.equal(state.flags[1],true)
  const resume=await mobile('PUT',path+'/timer',tablet,{paused:false,revision:state.revision})
  await mobile('PUT',path+'/draft',phone,draft,409)
  const finish=draftBody(resume)
  finish.answers.fill('A',5,8)
  finish.answers.fill('1/2',8)
  const submitted=await mobile('PUT',path+'/submission',tablet,finish)
  assert.equal(submitted.score.accuracy,100)
  for(const device of [phone,tablet]){
    assert.deepEqual((await mobile('GET',path,device)).score,submitted.score)
    assert.equal((await mobile('GET','/attempts?status=submitted',device)).total,1)
  }
  const history=(await api('',web)).history
  assert.equal(history[0].id,start.id)
  assert.equal(history[0].results.filter(r=>r.ok).length,16)
})

test('Mini Study and original endpoints share one student, catalog, draft and results',async t=>{
  const {mobile,auth,api,seed,base}=await fixture(t)
  const owner=await auth('qaowner',key(),'activate',seed('owner',1))
  await api('/markdown',owner,{items:Array.from({length:16},(_,i)=>({
    part:i<8?'rw':'math',prompt:'Example '+i,key:'A',explanation:'Reason '+i
  }))})
  const study=new URL('/ministudy',base).href
  const reference=study+'/api/v1'
  for(const path of ['','/','/support','/privacy','/static/ministudy.js','/api/v1/openapi.yaml']){
    const response=await fetch(study+path)
    assert.equal(response.status,200)
    assert.doesNotMatch(await response.text(),/minisat|\bSAT\b/i)
  }
  assert.equal((await fetch(study+'/api/admin')).status,404)
  assert.equal((await fetch(reference+'/me')).status,401)
  assert.deepEqual(await (await fetch(reference+'/')).json(),{
    version:'v1',openapi:'/ministudy/api/v1/openapi.yaml',apiBaseURL:origin+'/ministudy/api/v1/'
  })
  const student=signup('returning')
  const original=await mobile('POST','/accounts',{},student,201)
  const login=await fetch(reference+'/sessions',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({username:student.username,password:student.password})})
  assert.equal(login.status,201)
  const headers={authorization:'Bearer '+(await login.json()).accessToken,'content-type':'application/json'}
  const shared=async path=>{
    const result=await fetch(reference+path,{headers})
    assert.equal(result.status,200)
    return result.json()
  }
  const {serverTime:a,...plan}=await shared('/tests')
  const {serverTime:b,...previous}=await mobile('GET','/tests',original)
  assert.ok(Number.isSafeInteger(a)&&Number.isSafeInteger(b))
  assert.deepEqual(plan,previous)
  const attempt=await fetch(reference+'/attempts',{method:'POST',headers,body:JSON.stringify({testId:1})})
  assert.equal(attempt.status,201)
  const start=await attempt.json()
  const path='/attempts/'+start.id
  assert.equal(attempt.headers.get('location'),'/ministudy/api/v1'+path)
  assert.equal((await mobile('GET','/me',original)).activeAttemptId,start.id)
  const done=await mobile('PUT',path+'/submission',original,draftBody(start))
  assert.deepEqual((await shared(path)).score,done.score)
})
