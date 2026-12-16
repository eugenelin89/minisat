import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openDatabase} from '../database.mjs'
import {createAuth} from '../auth.mjs'
import {prepareAdminLink,checkAdmin} from '../ops/admin.mjs'

const secret=()=>randomBytes(32).toString('hex')
const hash=value=>createHash('sha256').update(value).digest('hex')

test('admin setup and recovery are private, replaceable, expiring and single-use',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'minisat-admin-'))
  const db=openDatabase(dir)
  t.after(()=>{db.close();rmSync(dir,{recursive:true})})
  const auth=createAuth(db,true)
  const req={headers:{},socket:{}}
  const res={setHeader(name,value){req.headers.cookie=value.split(';')[0]}}
  const activate=(token,password=secret(),username='admin')=>auth.handle(req,res,{action:'activate',username,password,confirmPassword:password,token})
  const issue=(token,now)=>prepareAdminLink(db,'recover',hash(token),now)
  assert.throws(()=>issue(secret()),/setup/)
  const obsolete=secret(),setup=secret()
  prepareAdminLink(db,'init',hash(obsolete))
  prepareAdminLink(db,'init',hash(setup))
  await assert.rejects(activate(obsolete),{status:400})
  assert.throws(()=>issue(secret()),/setup/)
  const original=secret()
  const {account}=await activate(setup,original)
  assert.equal(account.admin,true)
  assert.throws(()=>prepareAdminLink(db,'init',hash(secret())),/already activated/)
  assert.equal(checkAdmin(db),'admin')
  assert.throws(()=>auth.reset(account.scope.slice(0,12)),{status:404})
  const prev={headers:{cookie:req.headers.cookie}}
  const expired=secret(),old=secret(),valid=secret()
  issue(expired,Date.now()-31*60000)
  await assert.rejects(activate(expired),{status:400})
  issue(old)
  const now=Date.now()
  assert.deepEqual(issue(valid,now),{username:'admin',expires:now+1800000})
  assert.equal(db.prepare('SELECT setup FROM users WHERE admin=1').get().setup,hash(valid))
  await assert.rejects(activate(old),{status:400})
  await assert.rejects(activate(valid,secret(),'different'),{status:400})
  assert.equal(auth.current(prev).id,account.scope)
  const next=secret()
  assert.deepEqual((await activate(valid,next)).account,account)
  assert.equal(auth.current(prev),undefined)
  await assert.rejects(activate(valid),{status:400})
  const login=password=>auth.handle(req,res,{action:'login',username:'admin',password})
  await assert.rejects(login(original),{status:401})
  assert.deepEqual((await login(next)).account,account)
  const unused=secret()
  issue(unused)
  const newPassword=secret()
  await auth.change(req,res,auth.current(req),{currentPassword:next,newPassword,confirmPassword:newPassword})
  await assert.rejects(activate(unused),{status:400})
})
