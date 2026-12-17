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
const reserved=/^(admin|administrator|owner|support|minisat)$/i
const validName=name=>typeof name==='string'&&/^[a-zA-Z0-9._-]{3,32}$/.test(name)
const badName='Use 3–32 letters, digits, periods, underscores or hyphens.'
const badRecovery='Check your username and recovery code or ask the admin for a private reset link.'
export const profile=user=>user?{name:user.username,scope:user.id,admin:user.admin===1}:null
export function createAuth(db,secure){
  const cookieName=secure?'__Secure-MiniSAT':'MiniSATDev'
  const cookie=(value,age)=>cookieName+'='+value+'; Path=/minisat; Max-Age='+age+'; HttpOnly; SameSite=Strict'+(secure?'; Secure':'')
  const userByLogin=db.prepare('SELECT u.id,u.username,u.admin,s.expires FROM logins s JOIN users u ON u.id=s.user WHERE s.digest=? AND s.expires>?')
  const cookieDigest=req=>{
    const fields=(req.headers.cookie||'').split(';').map(f=>f.trim()).filter(f=>f.startsWith(cookieName+'='))
    const value=fields.length===1?fields[0].slice(cookieName.length+1):''
    return /^[a-f0-9]{64}$/.test(value)?digest(value):''
  }
  // App secrets include a prefix in the digest. Cookie secrets are bare hex.
  // Never fall back to cookies on the native API, even on the same origin.
  function bearerDigest(req){
    const match=/^Bearer +(ms1_[a-f0-9]{64})$/i.exec(req.headers.authorization||'')
    return match?digest(match[1]):''
  }
  function current(req,native=false){
    const user=userByLogin.get(native?bearerDigest(req):cookieDigest(req),Date.now())
    if(!native||!user?.admin)return user
  }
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
  function rotateCode(user){
    if(user.admin)return {}
    const raw=randomBytes(16).toString('hex')
    db.prepare('INSERT INTO recovery_codes(user,digest) VALUES(?,?) ON CONFLICT(user) DO UPDATE SET digest=excluded.digest')
      .run(user.id,digest(raw))
    return {recoveryCode:raw.toUpperCase().match(/.{4}/g).join('-')}
  }
  function issue(req,res,user,native){
    if(native&&user.admin)fail(403,'Use the website for administrator accounts.')
    const secret=(native?'ms1_':'')+random(),now=Date.now(),expiresAt=now+lifetime*1000
    db.prepare('DELETE FROM logins WHERE digest=? OR expires<=?').run(native?'':cookieDigest(req),now)
    db.prepare('INSERT INTO logins(digest,user,expires) VALUES(?,?,?)').run(digest(secret),user.id,expiresAt)
    if(native)return {accessToken:secret,tokenType:'Bearer',expiresAt,username:user.username}
    res.setHeader('Set-Cookie',cookie(secret,lifetime))
    return {account:profile(user)}
  }
  async function change(req,res,user,body,native=false,field='password'){
    const {currentPassword,newPassword,confirmPassword,username}=body
    const keys={password:['newPassword','confirmPassword'],username:['username'],recovery:[],delete:[]}[field]
    if(!keys||!Object.hasOwn(body,'currentPassword')||typeof currentPassword!=='string'||
      currentPassword.length>128||Object.keys(body).length!==keys.length+1||!keys.every(k=>Object.hasOwn(body,k)))
      fail(400,'Check the account fields and enter your current password.')
    if(field!=='password'&&user.admin)fail(403,'Use the private admin tools.')
    if(field==='username'){
      if(!validName(username))fail(400,badName)
      if(reserved.test(username))fail(409,taken)
      if(username===user.username)fail(400,'Choose a different username.')
    }
    if(field==='password'){
      if(typeof newPassword!=='string'||newPassword.length<12||newPassword.length>128)
        fail(400,'Use a new password of 12–128 characters.')
      if(confirmPassword!==newPassword)fail(400,'The new passwords don’t match.')
      if(newPassword===currentPassword)fail(400,'Choose a different new password.')
    }
    const bucket='change:'+user.id
    rate(bucket,5,300000)
    const previous=db.prepare('SELECT password FROM users WHERE id=?').get(user.id)?.password
    const [salt,stored]=(previous||'').split('.')
    if(!stored||!timingSafeEqual(await kdf(currentPassword,salt),Buffer.from(stored,'hex')))
      fail(400,'Your current password is incorrect.')
    let next=previous
    if(field==='password'){
      const nextSalt=random()
      next=nextSalt+'.'+(await kdf(newPassword,nextSalt)).toString('hex')
    }
    return atomic(db,()=>{
      // Another request may have replaced this login during either scrypt call.
      if(current(req,native)?.id!==user.id)fail(401,'Please sign in again.')
      if(field==='delete'){
        // The bearer session and password must still identify the same student
        // after scrypt yields. Any failed precondition rolls the whole operation back.
        if(!native||user.admin)fail(403,'Student accounts only.')
        db.prepare('DELETE FROM practice_sessions WHERE student=?').run(user.id)
        db.prepare('DELETE FROM logins WHERE user=?').run(user.id)
        db.prepare('DELETE FROM recovery_codes WHERE user=?').run(user.id)
        const removed=db.prepare('DELETE FROM users WHERE id=? AND admin=0 AND password=?').run(user.id,previous)
        if(removed.changes!==1)fail(409,'Please sign in again.')
        buckets.delete(bucket)
        return
      }
      if(field==='recovery'){
        db.prepare('UPDATE users SET setup=NULL,setup_expires=NULL WHERE id=?').run(user.id)
        buckets.delete(bucket)
        return rotateCode(user)
      }
      const name=field==='username'?username:user.username
      if(field==='username'&&db.prepare('SELECT 1 FROM users WHERE username=? AND id<>?').get(name,user.id))fail(409,taken)
      const update=db.prepare('UPDATE users SET username=?,password=?,setup=NULL,setup_expires=NULL WHERE id=? AND password=?')
        .run(name,next,user.id,previous)
      if(!update.changes)fail(409,'Please sign in again.')
      db.prepare('DELETE FROM logins WHERE user=?').run(user.id)
      buckets.delete(bucket)
      return {...issue(req,res,{...user,username:name},native),...rotateCode(user)}
    })
  }
  async function handle(req,res,body,native=false){
    const {action,username:name,password,token}=body
    if(action==='logout'){
      db.prepare('DELETE FROM logins WHERE digest=?').run(cookieDigest(req))
      res.setHeader('Set-Cookie',cookie('',0))
      return {account:null}
    }
    if(!['register','login','activate','recover'].includes(action))fail(400,'Unknown sign-in request.')
    const ip=req.headers['x-real-ip']||req.socket.remoteAddress||'local'
    rate('ip:'+ip,50,60000)
    if(!validName(name))fail(400,badName)
    if(typeof password!=='string'||password.length<12||password.length>128)fail(400,'Use a password of 12–128 characters.')
    if(action!=='login'&&password!==body.confirmPassword)fail(400,'The new passwords don’t match.')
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
      let setup,proof
      if(action==='recover'){
        rate('recover:'+ip,10,300000)
        const code=typeof body.recoveryCode==='string'?body.recoveryCode.replace(/[\s-]/g,'').toLowerCase():''
        if(!/^[a-f0-9]{32}$/.test(code))fail(400,badRecovery)
        proof=digest(code)
        setup=db.prepare('SELECT u.* FROM users u JOIN recovery_codes c ON c.user=u.id WHERE c.digest=? AND u.username=? AND u.admin=0').get(proof,name)
        if(!setup)fail(400,badRecovery)
      }
      if(action==='activate'){
        if(typeof token!=='string'||!(/^[a-f0-9]{64}$/).test(token))fail(400,stale)
        setup=db.prepare('SELECT * FROM users WHERE setup=? AND setup_expires>?').get(digest(token),Date.now())
        if(!setup||(native&&setup.admin))fail(400,stale)
        if(setup.username&&setup.username.toLowerCase()!==name.toLowerCase())fail(400,'Use the username associated with this link.')
      }
      if(!setup?.admin&&reserved.test(name))fail(409,taken)
      if(user&&user.id!==setup?.id)fail(409,taken)
      const salt=random()
      const hashed=salt+'.'+(await kdf(password,salt)).toString('hex')
      return atomic(db,()=>{
        const now=Date.now()
        const duplicate=users.get(name)
        if(duplicate&&duplicate.id!==setup?.id)fail(409,taken)
        if(setup){
          if(proof){
            const used=db.prepare('DELETE FROM recovery_codes WHERE user=? AND digest=?').run(setup.id,proof)
            if(!used.changes)fail(400,badRecovery)
            db.prepare('UPDATE users SET password=?,setup=NULL,setup_expires=NULL WHERE id=? AND admin=0').run(hashed,setup.id)
          }else{
            const result=db.prepare('UPDATE users SET username=?,password=?,setup=NULL,setup_expires=NULL WHERE id=? AND setup=? AND setup_expires>?')
              .run(name,hashed,setup.id,digest(token),now)
            if(!result.changes)fail(400,stale)
          }
          db.prepare('DELETE FROM logins WHERE user=?').run(setup.id)
        }else{
          db.prepare('INSERT INTO users(id,username,display_name,joined,password) VALUES(?,?,?,?,?)').run(random(),name,name,now,hashed)
        }
        const account=users.get(name)
        return {...issue(req,res,account,native),...rotateCode(account)}
      })
    }
    return issue(req,res,user,native)
  }
  const mobile={
    current:req=>current(req,true),
    signIn:(req,action,body)=>handle(req,null,{...body,action},true),
    change:(req,user,body,field)=>change(req,null,user,body,true,field),
    logout:req=>db.prepare('DELETE FROM logins WHERE digest=?').run(bearerDigest(req))
  }
  return {current,handle,reset,change,mobile}
}
