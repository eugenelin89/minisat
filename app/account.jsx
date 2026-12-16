import {useState,useRef} from 'react'
import {ArrowRight,Eye,EyeOff,LockKeyhole} from 'lucide-react'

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
  return result.account
}

const headings={login:'Sign in',register:'Create an account',activate:'Set up your account',reset:'Set a new password'}
const actions={login:'Sign in',register:'Create account',activate:'Activate account',reset:'Save password'}

export default function Account({mode,token,onChange,onSuccess}){
  const [busy,setBusy]=useState(false),[message,warn]=useState(''),[show,reveal]=useState(false)
  const login=mode==='login',reset=mode==='reset',setup=mode==='activate'
  async function submit(event){
    event.preventDefault()
    if(busy)return
    const fields=new FormData(event.currentTarget)
    const username=fields.get('username').trim(),password=fields.get('password')
    if(!/^[A-Za-z0-9_.-]{3,32}$/.test(username))return warn('Use 3 to 32 letters, numbers, periods, hyphens or underscores for your username.')
    if(password.length<12||password.length>128)return warn('Your password must be 12 to 128 characters long.')
    if((setup||reset)&&!token)return warn('Please reopen your private setup link.')
    warn('');setBusy(true)
    try{
      const account=await auth({action:setup||reset?'activate':mode,token,username,password})
      onSuccess(account)
    }catch(error){
      warn(error.message);setBusy(false)
    }
  }
  return <section className="hero account-hero">
    <div className="scene"/>
    <div className="account-card">
      <small><LockKeyhole aria-hidden="true"/> MINI SAT</small>
      {mode==='invalid'?<>
        <h1>Incomplete link</h1>
        <p>Open the full link you received or ask the site admin for a new one.</p>
        <button className="startlink" onClick={()=>onChange('login')}>Sign in</button>
      </>:<>
      <h1>{headings[mode]}</h1>
      {reset&&<p>Enter your existing username. Saving a new password signs you out on other devices.</p>}
      {setup&&<p>Choose your username and password to activate your account. This link works once.</p>}
      <form method="post" action="/minisat/api/auth" onSubmit={submit}>
        <label htmlFor="username">Username</label>
        <input autoFocus id="username" name="username" required minLength={3} maxLength={32} autoComplete="username" autoCapitalize="none" spellCheck={false} autoCorrect="off"
          aria-describedby={login||reset?undefined:'username-help'}/>
        {!login&&!reset&&<div id="username-help" className="quiet">3–32 characters. Use letters, numbers, periods, hyphens or underscores.</div>}
        <label htmlFor="password">{login?'Password':reset?'New password':'Choose a password'}</label>
        <div className="password-field">
          <input id="password" name="password" type={show?'text':'password'} required minLength={12} maxLength={128} autoComplete={login?'current-password':'new-password'}
            autoCapitalize="none" spellCheck={false} aria-describedby={login?undefined:'password-help'}/>
          <button type="button" onClick={()=>reveal(!show)} aria-label={show?'Hide password':'Show password'}>{show?<EyeOff/>:<Eye/>}</button>
        </div>
        {!login&&<div id="password-help" className="quiet">Use 12–128 characters.</div>}
        {mode==='register'&&<p className="quiet">The admin sees your username, scores and progress. Other students cannot see your records.</p>}
        {message&&<p className="red" role="alert">{message}</p>}
        <button className="primary" type="submit" disabled={busy}>{busy?'Please wait…':actions[mode]}<ArrowRight/></button>
      </form>
      {login&&<details><summary>Forgot your password?</summary><p className="quiet">Ask the site admin for a private password reset link. Include your username when you ask.</p><p className="quiet">If you’re the admin, use the private recovery tool on the server.</p></details>}
      {!setup&&!reset&&<div className="switch-auth">{login?'New here?':'Already registered?'} <button className="text-action" disabled={busy} onClick={()=>onChange(login?'register':'login')}>{login?'Create an account':'Sign in'}</button></div>}
      </>}
    </div>
  </section>
}

export function ChangePassword({account,lock}){
  const dialog=useRef(null),form=useRef(null)
  const [busy,setBusy]=useState(false),[message,warn]=useState(''),[saved,setSaved]=useState(false)
  function clear(){
    form.current?.reset()
    warn('');setSaved(false)
  }
  async function submit(event){
    event.preventDefault()
    if(busy)return
    const fields=new FormData(event.currentTarget)
    const currentPassword=fields.get('currentPassword'),newPassword=fields.get('newPassword')
    if(newPassword.length<12||newPassword.length>128)return warn('Use 12 to 128 characters for your new password.')
    if(newPassword===currentPassword)return warn('Choose a password different from your current one.')
    if(newPassword!==fields.get('confirmPassword'))return warn('The new passwords don’t match. Please check both fields.')
    warn('');setBusy(true)
    try{
      const response=await fetch('/minisat/api/password',{method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json','x-practice-scope':account.scope},
        body:JSON.stringify({currentPassword,newPassword})})
      if(response.status===401||response.status===409){lock();return}
      const result=await response.json().catch(()=>null)
      if(!response.ok||!result?.account){
        warn(result?.message||'Couldn’t change your password. Please try again.')
        return
      }
      if(result.account.scope!==account.scope){lock();return}
      form.current?.reset()
      setSaved(true)
    }catch{
      warn('Couldn’t confirm the change. Check your connection and try again.')
    }finally{
      setBusy(false)
    }
  }
  return <>
    <button type="button" className="login password-action" aria-haspopup="dialog" onClick={()=>dialog.current.showModal()}>
      <LockKeyhole aria-hidden="true"/>Change password
    </button>
    <dialog ref={dialog} className="password-dialog account-card" aria-labelledby="password-title"
      onClose={clear} onCancel={event=>{if(busy)event.preventDefault()}}>
      <small><LockKeyhole aria-hidden="true"/> MINI SAT</small>
      <h2 id="password-title">{saved?'Password changed':'Change password'}</h2>
      {saved?<div>
        <p role="status">You’re still signed in here. Your other devices have been signed out and previous reset links have expired.</p>
        <button type="button" autoFocus className="primary" onClick={()=>dialog.current.close()}>Done</button>
      </div>:<form ref={form} method="post" action="/minisat/api/password" onSubmit={submit}>
        <p className="quiet">Signed in as <b>{account.name}</b>. Changing your password signs you out on other devices and cancels previous reset links.</p>
        <input type="hidden" name="username" value={account.name} autoComplete="username"/>
        <label htmlFor="currentPassword">Current password</label>
        <input id="currentPassword" name="currentPassword" type="password" required maxLength={128} autoComplete="current-password"/>
        <label htmlFor="newPassword">New password</label>
        <input id="newPassword" name="newPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password" aria-describedby="new-password-help"/>
        <div className="quiet" id="new-password-help">Use 12–128 characters.</div>
        <label htmlFor="confirmPassword">Confirm new password</label>
        <input id="confirmPassword" name="confirmPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/>
        {message&&<p role="alert" className="red">{message}</p>}
        <div className="password-actions">
          <button type="button" disabled={busy} onClick={()=>dialog.current.close()}>Cancel</button>
          <button type="submit" disabled={busy} className="primary">{busy?'Saving…':'Save password'}</button>
        </div>
      </form>}
    </dialog>
  </>
}
