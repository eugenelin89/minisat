import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createService } from '../server.mjs'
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
    if (actor.scope) headers['x-practice-scope'] = actor.scope
    if (method !== 'GET') {
      headers.origin = options.origin ?? origin
      headers['content-type'] = method === 'PUT' ? 'application/pdf' : 'application/json'
    }
    return fetch(base + path, {
      method, headers, redirect: 'error',
      body: method === 'PUT' ? body : JSON.stringify(body)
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
    const r = await request('/auth', {}, { action, username, password, token })
    assert.ok(r.ok, action + ' returned ' + r.status)
    const header = r.headers.get('set-cookie')
    assert.match(header, /;\s*HttpOnly\b/i)
    const { account } = await r.json()
    assert.ok(account.scope)
    const actor = { cookie: header.split(';')[0], scope: account.scope, admin: account.admin }
    assert.deepEqual((await api('/session', actor)).account, account)
    return actor
  }
  return { db, seed, request, api, denied, auth }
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
    await denied('/password', student, { currentPassword, newPassword })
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
    const changed = await request('/password', first, { currentPassword, newPassword })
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
