import {useState,useRef} from 'react'
import {ArrowRight,Copy,Eye,EyeOff,KeyRound,LockKeyhole,UserRound} from 'lucide-react'

export function takeLink(){
  const match=location.hash.match(/^#(activate|reset)=([a-f0-9]{64})$/i)
  if(!/^#(activate|reset)\b/i.test(location.hash))return null
  window.history.replaceState(null,'',location.pathname)
  return match?{mode:match[1].toLowerCase(),token:match[2]}:{mode:'invalid'}
}

export async function auth(data){
  const response=await fetch('/minisat/api/auth',{method:'POST',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  if(data.action==='logout'&&(response.ok||response.status===401))return null
  const result=await response.json().catch(()=>null)
  if(!response.ok||!result?.account){
    throw Error(result?.message||(response.status===429?'Too many attempts. Please wait a few minutes and try again.':'Could not connect. Please try again.'))
  }
  return result
}

function RecoveryReceipt({code,name,done}){
  const [notice,setNotice]=useState('')
  async function copy(){
    try{
      await navigator.clipboard.writeText(code)
      setNotice('Code copied. Store it privately with your username.')
    }catch{setNotice('Select the code above and copy it manually.')}
  }
  return <div className="recovery-receipt">
    <p>Save this one-time code with your username <b>{name}</b> in a password manager. You’ll need both if you forget your password.</p>
    <code>{code}</code>
    <button type="button" className="startlink" onClick={copy}><Copy/>Copy code</button>
    <p className="quiet" role="status">{notice||'This code is shown once. It replaces any previous code. Keep it private.'}</p>
    <button className="primary" onClick={done}>I’ve saved my code <ArrowRight/></button>
  </div>
}

const headings={login:'Sign in',register:'Create an account',activate:'Set up your account',reset:'Set a new password',recover:'Recover your account'}
const actions={login:'Sign in',register:'Create account',activate:'Activate account',reset:'Save password',recover:'Reset password'}

export default function Account({mode,token,onChange,onSuccess}){
  const [busy,setBusy]=useState(false),[message,warn]=useState(''),[show,reveal]=useState(false)
  const [receipt,setReceipt]=useState(null)
  const login=mode==='login',recover=mode==='recover',reset=mode==='reset'||recover,setup=mode==='activate'
  async function submit(event){
    event.preventDefault()
    if(busy)return
    const fields=new FormData(event.currentTarget)
    const username=fields.get('username').trim(),password=fields.get('password')
    if(!/^[A-Za-z0-9_.-]{3,32}$/.test(username))return warn('Use 3 to 32 letters, numbers, periods, hyphens or underscores for your username.')
    if(password.length<12||password.length>128)return warn('Your password must be 12 to 128 characters long.')
    const confirmPassword=login?undefined:fields.get('confirmPassword')
    if(!login&&password!==confirmPassword)return warn('The new passwords don’t match. Please check both fields.')
    if((setup||mode==='reset')&&!token)return warn('Please reopen your private setup link.')
    warn('');setBusy(true)
    try{
      const result=await auth({action:setup||mode==='reset'?'activate':mode,token,username,password,confirmPassword,
        recoveryCode:recover?fields.get('recoveryCode'):undefined})
      if(result.recoveryCode){setReceipt(result);window.scrollTo(0,0)}
      else onSuccess(result.account)
    }catch(error){
      warn(error.message);setBusy(false)
    }
  }
  return <section className="hero account-hero">
    <div className="scene"/>
    <div className="account-card">
      <small><LockKeyhole aria-hidden="true"/> MINI SAT</small>
      {receipt?<><h1>Save your recovery code</h1>
        <RecoveryReceipt code={receipt.recoveryCode} name={receipt.account.name} done={()=>onSuccess(receipt.account)}/>
      </>:mode==='invalid'?<>
        <h1>Incomplete link</h1>
        <p>Open the full link you received or ask the site admin for a new one.</p>
        <button className="startlink" onClick={()=>onChange('login')}>Sign in</button>
      </>:<>
      <h1>{headings[mode]}</h1>
      {reset&&<p>Enter your existing username. Saving a new password signs you out on other devices.</p>}
      {recover&&<p className="quiet">Use the code you saved. If you lost it, ask the admin for a private reset link. Admins can use the server recovery tool.</p>}
      {setup&&<p>Choose your username and password to activate your account. This link works once.</p>}
      <form method="post" action="/minisat/api/auth" onSubmit={submit}>
        <label htmlFor="username">Username</label>
        <input autoFocus id="username" name="username" required minLength={3} maxLength={32} autoComplete="username" autoCapitalize="none" spellCheck={false} autoCorrect="off"
          aria-describedby={login||reset?undefined:'username-help'}/>
        {!login&&!reset&&<div id="username-help" className="quiet">3–32 characters. Use letters, numbers, periods, hyphens or underscores.</div>}
        {recover&&<>
          <label htmlFor="recoveryCode">Recovery code</label>
          <input id="recoveryCode" name="recoveryCode" type="password" required autoComplete="off" spellCheck={false} maxLength={80}/>
        </>}
        <label htmlFor="password">{login?'Password':reset?'New password':'Choose a password'}</label>
        <div className="password-field">
          <input id="password" name="password" type={show?'text':'password'} required minLength={12} maxLength={128} autoComplete={login?'current-password':'new-password'}
            autoCapitalize="none" spellCheck={false} aria-describedby={login?undefined:'password-help'}/>
          <button type="button" onClick={()=>reveal(!show)} aria-label={show?'Hide password':'Show password'}>{show?<EyeOff/>:<Eye/>}</button>
        </div>
        {!login&&<div id="password-help" className="quiet">Use 12–128 characters.</div>}
        {!login&&<>
          <label htmlFor="confirmPassword">Confirm {reset?'new ':''}password</label>
          <input id="confirmPassword" name="confirmPassword" type={show?'text':'password'} required minLength={12} maxLength={128} autoComplete="new-password" autoCapitalize="none" spellCheck={false}/>
        </>}
        {mode==='register'&&<p className="quiet">The admin sees your username, scores and progress. Other students cannot see your records.</p>}
        {message&&<p className="red" role="alert">{message}</p>}
        <button className="primary" type="submit" disabled={busy}>{busy?'Please wait…':actions[mode]}<ArrowRight/></button>
      </form>
      {login&&<button className="text-action forgot" disabled={busy} onClick={()=>onChange('recover')}>Forgot your password?</button>}
      {recover&&<div className="switch-auth"><button className="text-action" disabled={busy} onClick={()=>onChange('login')}>Back to sign in</button></div>}
      {!setup&&!reset&&<div className="switch-auth">{login?'New here?':'Already registered?'} <button className="text-action" disabled={busy} onClick={()=>onChange(login?'register':'login')}>{login?'Create an account':'Sign in'}</button></div>}
      </>}
    </div>
  </section>
}

const labels={home:'Account settings',password:'Change password',username:'Change username',recovery:'Get a recovery code'}
const description={
  password:'Changing your password signs you out on other devices and cancels previous reset links.',
  username:'Use 3–32 letters, digits, periods, underscores or hyphens. Your progress stays with you. Your old username becomes available and other devices are signed out.',
  recovery:'Enter your password to get a one-time recovery code. This cancels older codes and reset links.'
}
export function AccountSettings({account,lock,updateAccount}){
  const dialog=useRef(null)
  const initial=account.admin?'password':'home'
  const [mode,select]=useState(initial),[busy,setBusy]=useState(false)
  const [message,warn]=useState(''),[saved,setSaved]=useState(null)
  function clear(){warn('');setSaved(null);select(initial)}
  async function submit(event){
    event.preventDefault()
    if(busy)return
    const fields=new FormData(event.currentTarget)
    const body={currentPassword:fields.get('currentPassword')}
    if(mode==='password'){
      body.newPassword=fields.get('newPassword')
      body.confirmPassword=fields.get('confirmPassword')
      if(body.newPassword===body.currentPassword)return warn('Choose a different new password.')
      if(body.newPassword!==body.confirmPassword)return warn('The new passwords don’t match. Please check both fields.')
    }
    if(mode==='username')body.username=fields.get('username').trim()
    warn('');setBusy(true)
    try{
      const response=await fetch('/minisat/api/'+mode,{method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json','x-practice-scope':account.scope},
        body:JSON.stringify(body)})
      if(response.status===401){lock();return}
      const result=await response.json()
      if(!response.ok)return warn(result.message||'Please try again.')
      if(mode!=='recovery'){
        if(result.account?.scope!==account.scope){lock();return}
        updateAccount(result.account)
      }
      setSaved(result)
    }catch{
      warn('Couldn’t verify your change. Check your connection and sign in again if needed.')
    }finally{setBusy(false)}
  }
  const title=saved?({username:'Username changed',password:'Password changed',recovery:'Save your recovery code'})[mode]:labels[mode]
  return <>
    <button type="button" className="login password-action" aria-haspopup="dialog" onClick={()=>dialog.current.showModal()}>
      <LockKeyhole aria-hidden="true"/>{account.admin?'Change password':'Account'}
    </button>
    <dialog ref={dialog} className="password-dialog account-card" aria-labelledby="password-title"
      onClose={clear} onCancel={event=>{if(busy)event.preventDefault()}}>
      <small><LockKeyhole aria-hidden="true"/> MINI SAT</small>
      <h2 id="password-title">{title}</h2>
      {saved?saved.recoveryCode?
        <RecoveryReceipt code={saved.recoveryCode} name={account.name} done={()=>dialog.current.close()}/>:
        <div>
          <p role="status">You’re still signed in here. Other devices have been signed out and previous reset links have expired.</p>
          <button type="button" className="primary" onClick={()=>dialog.current.close()}>Done</button>
        </div>
      :mode==='home'?<>
        <p>Signed in as <b>{account.name}</b></p>
        <div className="settings-list">
          {Object.entries({password:LockKeyhole,username:UserRound,recovery:KeyRound}).map(([key,Icon])=>
            <button key={key} type="button" onClick={()=>select(key)}><Icon/>{labels[key]}<ArrowRight/></button>)}
        </div>
        <div className="password-actions"><button onClick={()=>dialog.current.close()}>Close</button></div>
      </>:<form key={mode} method="post" action={'/minisat/api/'+mode} onSubmit={submit}>
        <p className="quiet">{description[mode]}</p>
        {!account.admin&&mode!=='recovery'&&<p className="quiet">You’ll receive a new recovery code. Save it before leaving.</p>}
        {mode==='username'?<>
          <label htmlFor="newUsername">New username</label>
          <input id="newUsername" name="username" required minLength={3} maxLength={32} autoCapitalize="none" autoComplete="off" spellCheck={false}/>
        </>:<input type="hidden" name="username" value={account.name} autoComplete="username"/>}
        <label htmlFor="currentPassword">Current password</label>
        <input id="currentPassword" name="currentPassword" type="password" required maxLength={128} autoComplete="current-password"/>
        {mode==='password'&&<>
          <label htmlFor="newPassword">New password</label>
          <input id="newPassword" name="newPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password" aria-describedby="new-password-help"/>
          <div className="quiet" id="new-password-help">Use 12–128 characters.</div>
          <label htmlFor="confirmPassword">Confirm new password</label>
          <input id="confirmPassword" name="confirmPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/>
        </>}
        {message&&<p role="alert" className="red">{message}</p>}
        <div className="password-actions">
          <button type="button" disabled={busy} onClick={()=>dialog.current.close()}>Cancel</button>
          <button type="submit" disabled={busy} className="primary">{busy?'Saving…':mode==='recovery'?'Create code':'Save '+mode}</button>
        </div>
      </form>}
    </dialog>
  </>
}
