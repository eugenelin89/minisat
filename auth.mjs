import {createHash,randomBytes,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {atomic} from './database.mjs'

export const fail=(status,message)=>{throw Object.assign(new Error(message),{status})}
const digest=text=>createHash('sha256').update(text).digest('hex')
const random=()=>randomBytes(32).toString('hex')
const derive=promisify(scrypt)
const options={N:32768,r:8,p:3,maxmem:48*1024*1024}
const lifetime=12*60*60
const stale='That setup link is invalid, expired or already used.'
const invalid='Check your username and password.'
const taken='That username is unavailable. Choose another.'
export const profile=user=>user?{name:user.username,scope:user.id,admin:user.admin===1}:null
export function createAuth(db,secure){
  const cookieName=secure?'__Secure-MiniSAT':'MiniSATDev'
  const cookie=(value,age)=>cookieName+'='+value+'; Path=/minisat; Max-Age='+age+'; HttpOnly; SameSite=Strict'+(secure?'; Secure':'')
  const userByLogin=db.prepare('SELECT u.id,u.username,u.admin FROM logins s JOIN users u ON u.id=s.user WHERE s.digest=? AND s.expires>?')
  const cookieDigest=req=>{
    const fields=(req.headers.cookie||'').split(';').map(f=>f.trim()).filter(f=>f.startsWith(cookieName+'='))
    const value=fields.length===1?fields[0].slice(cookieName.length+1):''
    return /^[a-f0-9]{64}$/.test(value)?digest(value):''
  }
  function current(req){return userByLogin.get(cookieDigest(req),Date.now())}
  const buckets=new Map()
  const maxDelay='Please wait before trying again.'
  function rate(key,max,ms){
    const now=Date.now()
    if(buckets.size>1000){
      for(const [k,b] of buckets)if(b.end<=now)buckets.delete(k)
      if(buckets.size>10000&&!buckets.has(key))fail(429,maxDelay)
    }
    let b=buckets.get(key)
    if(!b||b.end<=now){b={count:0,end:now+ms};buckets.set(key,b)}
    if(++b.count>max)fail(429,maxDelay)
  }
  let hashing=0
  async function kdf(password,salt){
    if(hashing>=2)fail(429,'Sign-in is busy. Please try again in a moment.')
    hashing++
    try{return await derive(password,salt,32,options)}
    finally{hashing--}
  }
  function reset(code){
    if(typeof code!=='string'||!(/^[0-9a-f]{12}$/).test(code))fail(400,'Check the student ID.')
    const rows=db.prepare('SELECT id FROM users WHERE admin=0 AND substr(id,1,12)=?').all(code)
    if(rows.length!==1)fail(404,'Student unavailable.')
    const token=random(),expires=Date.now()+30*60000
    db.prepare('UPDATE users SET setup=?,setup_expires=? WHERE id=? AND admin=0').run(digest(token),expires,rows[0].id)
    return {token,expires}
  }
  function issue(req,res,user){
    const secret=random(),now=Date.now()
    db.prepare('DELETE FROM logins WHERE digest=? OR expires<=?').run(cookieDigest(req),now)
    db.prepare('INSERT INTO logins(digest,user,expires) VALUES(?,?,?)').run(digest(secret),user.id,now+lifetime*1000)
    res.setHeader('Set-Cookie',cookie(secret,lifetime))
    return {account:profile(user)}
  }
  async function change(req,res,user,body){
    const {currentPassword,newPassword}=body
    if(Object.keys(body).length!==2||typeof currentPassword!=='string'||currentPassword.length>128||
      typeof newPassword!=='string'||newPassword.length<12||newPassword.length>128)
      fail(400,'Enter your current password and a new password of 12–128 characters.')
    if(newPassword===currentPassword)fail(400,'Choose a different new password.')
    const bucket='change:'+user.id
    rate(bucket,5,300000)
    const previous=db.prepare('SELECT password FROM users WHERE id=?').get(user.id)?.password
    const [salt,stored]=(previous||'').split('.')
    if(!stored||!timingSafeEqual(await kdf(currentPassword,salt),Buffer.from(stored,'hex')))
      fail(400,'Your current password is incorrect.')
    const nextSalt=random()
    const next=nextSalt+'.'+(await kdf(newPassword,nextSalt)).toString('hex')
    return atomic(db,()=>{
      // Another request may have replaced this login during either scrypt call.
      if(current(req)?.id!==user.id)fail(401,'Please sign in again.')
      const update=db.prepare('UPDATE users SET password=?,setup=NULL,setup_expires=NULL WHERE id=? AND password=?')
        .run(next,user.id,previous)
      if(!update.changes)fail(409,'Please sign in again.')
      db.prepare('DELETE FROM logins WHERE user=?').run(user.id)
      buckets.delete(bucket)
      return issue(req,res,user)
    })
  }
  async function handle(req,res,body){
    const {action,username:name,password,token}=body
    if(action==='logout'){
      db.prepare('DELETE FROM logins WHERE digest=?').run(cookieDigest(req))
      res.setHeader('Set-Cookie',cookie('',0))
      return {account:null}
    }
    if(!['register','login','activate'].includes(action))fail(400,'Unknown sign-in request.')
    const ip=req.headers['x-real-ip']||req.socket.remoteAddress||'local'
    rate('ip:'+ip,50,60000)
    if(typeof name!=='string'||!(/^[a-zA-Z0-9._-]{3,32}$/).test(name))fail(400,'Use 3–32 letters, digits, periods, underscores or hyphens.')
    if(typeof password!=='string'||password.length<12||password.length>128)fail(400,'Use a password of 12–128 characters.')
    const limitKey='login:'+name.toLowerCase()+':'+ip
    if(action==='login')rate(limitKey,8,300000)
    if(action==='register')rate('join:'+ip,20,600000)
    const users=db.prepare('SELECT * FROM users WHERE username=?')
    let user=users.get(name)
    if(action==='login'){
      const [salt,stored]=(user?.password||'').split('.')
      const computed=await kdf(password,salt||random())
      if(!stored||!timingSafeEqual(computed,Buffer.from(stored,'hex'))||users.get(name)?.password!==user.password)fail(401,invalid)
      buckets.delete(limitKey)
    }else{
      let setup
      if(action==='activate'){
        if(typeof token!=='string'||!(/^[a-f0-9]{64}$/).test(token))fail(400,stale)
        setup=db.prepare('SELECT * FROM users WHERE setup=? AND setup_expires>?').get(digest(token),Date.now())
        if(!setup)fail(400,stale)
        if(setup.username&&setup.username.toLowerCase()!==name.toLowerCase())fail(400,'Use the username associated with this link.')
      }
      if(!setup?.admin&&/^(admin|administrator|owner|support|minisat)$/i.test(name))fail(409,taken)
      if(user&&user.id!==setup?.id)fail(409,taken)
      const salt=random()
      const hashed=salt+'.'+(await kdf(password,salt)).toString('hex')
      user=atomic(db,()=>{
        const now=Date.now()
        const duplicate=users.get(name)
        if(duplicate&&duplicate.id!==setup?.id)fail(409,taken)
        if(setup){
          const result=db.prepare('UPDATE users SET username=?,password=?,setup=NULL,setup_expires=NULL WHERE id=? AND setup=? AND setup_expires>?')
            .run(name,hashed,setup.id,digest(token),now)
          if(!result.changes)fail(400,stale)
          db.prepare('DELETE FROM logins WHERE user=?').run(setup.id)
        }else{
          db.prepare('INSERT INTO users(id,username,display_name,joined,password) VALUES(?,?,?,?,?)').run(random(),name,name,now,hashed)
        }
        return users.get(name)
      })
    }
    return issue(req,res,user)
  }
  return {current,handle,reset,change}
}
