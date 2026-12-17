'use client'
import {useState,useEffect,useRef,useMemo} from 'react'
import {MountainSnow,BookOpen,Clock3,LayoutGrid,History,Files,Play,Pause,Bookmark,Check,Timer,LockKeyhole,ChevronLeft,ChevronRight,LogOut,ChartNoAxesColumn,UserRound,ShieldCheck,UploadCloud,RefreshCw} from 'lucide-react'
import Admin from './admin'
import Account,{auth,takeLink,AccountSettings} from './account'
import Paper,{createLibrary} from './paper'

const seq=d=>String(d+1).padStart(2,'0')
const score=(x,start=0)=>x.results.slice(start,start+8).filter(r=>r.ok).length
const total=x=>score(x)+score(x,8)
const time=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
const stamp=n=>new Date(n).toLocaleString(undefined,{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})
const section=i=>i<8?'Reading and Writing':'Math'
const fields=x=>({answers:x.answers,flags:x.flags,i:x.i})
const brand=<strong><span className="brand"><MountainSnow size={24}/></span>Mini SAT</strong>
const footer=<footer><a href="/minisat/support">Support</a> · <a href="/minisat/privacy">Privacy</a><br/>Independent SAT practice. SAT is a registered trademark of College Board. This site is not affiliated with or endorsed by College Board. Scores show practice accuracy only.</footer>
const details=<div className="meta"><span><Clock3/>30 minutes</span><span><BookOpen/>8 Reading and Writing</span><span><ChartNoAxesColumn/>8 Math</span></div>

function Welcome({form,change,complete}){
  if(form)return <><header><div>{brand}<button className="login" onClick={()=>change(null)}><ChevronLeft/>Back</button></div></header>
    <main className="entry"><Account key={form.mode} mode={form.mode} token={form.token} onChange={change} onSuccess={complete}/>{footer}</main></>

  return <><header><div>{brand}<div className="welcome-links"><a className="login" href="/minisat/connect">Connect App</a><button className="login" onClick={()=>change('login')}>Sign in</button></div></div></header>
  <main className="welcome">
    <section className="hero"><div className="scene"/><div className="front">
      <small>SAT PRACTICE · HARD</small>
      <h1>One test at a time.</h1>
      <p>Sign in to see which tests are available, review your scores and continue a session on any device.</p>
      <button className="primary" onClick={()=>change('login')}><UserRound/>Sign in</button>
      <p className="register">New here? <button className="text-action" onClick={()=>change('register')}>Create an account</button></p>
    </div></section>
    <div className="intro"><div><span className="icon"><LayoutGrid/></span><h3>30-minute tests</h3><p>Each test pairs 8 Reading and Writing questions with 8 Math questions.</p></div>
    <div><span className="icon"><BookOpen/></span><h3>Shared question bank</h3><p>Preview questions as the admin adds them. Review explanations after you submit a test.</p></div>
    <div><span className="icon"><LockKeyhole/></span><h3>Who sees your scores?</h3><p>You’re the only student who can see your records.</p></div></div>
    {footer}
  </main></>
}

function FirstTest({bank,admin,go,refresh,busy,library}){
  const partial=bank.rw+bank.math>0
  return <>
    <section className="bank">
      <div>
        <small>FIRST PRACTICE TEST</small>
        <h3>{partial?'Waiting for a complete test':'No questions yet'}</h3>
        <p>{admin?'Upload Markdown questions with answers to build the shared bank.':'The site admin publishes questions for everyone.'} The first timed test opens when both sections have at least 8 questions.</p>
        {partial&&<p>You can already preview the questions below.</p>}
        {admin?<button className="primary" onClick={()=>go('Admin')}><UploadCloud/>Upload questions</button>:
          <button className="startlink" disabled={busy} onClick={refresh}><RefreshCw/>{busy?'Checking…':'Check for updates'}</button>}
      </div>
      <div className="filebox">
        <h3>Questions published</h3>
        {[['Reading and Writing',bank.rw],['Math',bank.math]].map(([label,n])=><div key={label}>
          <div className="counts"><span>{label}</span><b>{n}</b></div>
          <progress aria-label={label+' progress toward the first test'} max={8} value={Math.min(n,8)}/>
        </div>)}
      </div>
    </section>
    {partial&&<Preview days={bank.days} waiting={bank.waiting} library={library}/>}
  </>
}

export default function Practice(){
  const [form,setForm]=useState(takeLink)
  const [account,setAccount]=useState(form?null:undefined)
  const [error,setError]=useState(false),[leaving,setLeaving]=useState('')
  const generation=useRef(0),channel=useRef(null),editing=useRef(!!form),exiting=useRef(false)
  function lock(){
    generation.current++
    setAccount(null);setError(false)
  }
  function change(mode){
    editing.current=!!mode
    generation.current++
    setForm(mode?{mode}:null)
    window.scrollTo(0,0)
    if(!mode)verify()
  }
  function complete(current){
    generation.current++
    editing.current=false
    setForm(null);setAccount(current);setError(false)
    document.documentElement.removeAttribute('data-locked')
    channel.current?.postMessage('changed')
  }
  async function verify(){
    if(editing.current||exiting.current)return
    const n=++generation.current
    try{
      const r=await fetch('/minisat/api/session',{cache:'no-store'})
      if(!r.ok)throw Error()
      const data=await r.json()
      if(n!==generation.current)return
      setAccount(data.account);setError(false)
      document.documentElement.removeAttribute('data-locked')
    }catch{
      if(n===generation.current)setError(true)
    }
  }
  useEffect(()=>{
    verify()
    const hide=()=>{document.documentElement.dataset.locked='1'}
    const focus=()=>{if(!document.hidden)verify()}
    const visibility=()=>document.hidden?hide():focus()
    const link=()=>{
      const next=takeLink()
      if(!next)return
      lock();editing.current=true;setForm(next)
    }
    if('BroadcastChannel' in window){
      channel.current=new BroadcastChannel('minisat-local-auth')
      channel.current.onmessage=()=>{hide();lock();focus()}
    }
    window.addEventListener('pagehide',hide);window.addEventListener('pageshow',focus)
    window.addEventListener('hashchange',link);window.addEventListener('focus',focus)
    document.addEventListener('visibilitychange',visibility)
    return ()=>{generation.current++;channel.current?.close()
      window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',focus)
      window.removeEventListener('hashchange',link);window.removeEventListener('focus',focus)
      document.removeEventListener('visibilitychange',visibility)}
  },[])
  async function leave(){
    lock();exiting.current=true;setLeaving('pending')
    try{
      await auth({action:'logout'})
      setLeaving('');exiting.current=false
      channel.current?.postMessage('changed')
      window.scrollTo(0,0)
    }catch{setLeaving('failed')}
  }
  if(leaving==='failed')return <main><section role="alert"><h3>Sign-out failed</h3><p>Reconnect and try again before leaving this device.</p><button onClick={leave} className="primary">Retry sign-out</button></section></main>
  if(leaving)return <main><p role="status">Signing out…</p></main>
  if(error)return <main><section role="alert"><h3>Couldn’t verify your account</h3><p>Check your connection to reopen your practice plan.</p><button onClick={verify} className="primary">Try again</button></section></main>
  if(account===undefined)return <main><p role="status">Opening Mini SAT…</p></main>
  if(!account)return <Welcome form={form} change={change} complete={complete}/>
  return <Student key={account.scope+String(account.admin)} account={account} leave={leave} lock={lock} updateAccount={complete}/>
}

function Student({account,leave,lock,updateAccount}){
  const [page,P]=useState('Practice'),[history,H]=useState([]),[days,plan]=useState(null)
  const [bank,setBank]=useState(null)
  function acceptBank({days,version,rw,math,waiting}){plan(days);setBank({days,version,rw,math,waiting})}
  const [draft,D]=useState(null),[now,N]=useState(0),[confirm,C]=useState(false),[notice,B]=useState('')
  const [review,R]=useState(null),[current,I]=useState(0),[missed,F]=useState(false)
  const [busy,busySet]=useState(false),[saving,savingSet]=useState(''),[reload,bump]=useState(0)
  const [library,setLibrary]=useState(null)
  const delta=useRef(0),latest=useRef(null),rev=useRef(0),queue=useRef(Promise.resolve())
  const active=useRef(true),ending=useRef(false),conflict=useRef(false)
  const done=useMemo(()=>new Set(history.map(x=>x.day)),[history])
  const next=days?.findIndex((_,i)=>!done.has(i))??-1
  const paused=draft?.pausedAt!=null
  const left=draft?Math.max(0,Math.ceil((draft.deadline-(draft.pausedAt??now))/1000)):0
  const index=draft?.i,question=draft&&days?.[draft.day][index]
  function go(s){P(s);C(false);F(false);window.scrollTo(0,0)}
  function open(x){R(x);I(0);go('Review')}
  function refresh(){bump(n=>n+1)}
  async function api(body){
    const response=await fetch('/minisat/api',{cache:'no-store',headers:{'x-practice-scope':account.scope,'Content-Type':'application/json'},
      ...(body?{method:'POST',body:JSON.stringify(body),keepalive:true}:{})})
    if(!active.current)throw Error()
    if(response.status===401){lock();throw Error()}
    if(response.status===409){conflict.current=true;throw Error('conflict')}
    if(!response.ok)throw Error()
    const data=await response.json()
    if(!active.current)throw Error()
    delta.current=data.now-Date.now();N(data.now)
    return data
  }
  useEffect(()=>{
    let disposed=false
    active.current=true
    const lib=createLibrary(account.scope,()=>{if(!disposed)lock()})
    setLibrary(lib)
    const tick=setInterval(()=>N(Date.now()+delta.current),1000)
    return ()=>{disposed=true;active.current=false;clearInterval(tick);lib.close()}
  },[])
  useEffect(()=>{
    let disposed=false
    B('');busySet(true)
    api().then(data=>{
      if(disposed)return
      conflict.current=false
      latest.current=data.draft;rev.current=data.draft?.revision??0
      D(data.draft);H(data.history);acceptBank(data);go('Practice');savingSet('')
    }).catch(()=>{if(!disposed)B('Could not load your practice plan. Please reconnect and try again.')})
      .finally(()=>{if(!disposed)busySet(false)})
    return ()=>{disposed=true}
  },[reload])
  async function start(day){
    if(busy||conflict.current)return
    if(draft){if(paused)transition('resume');else go('Session');return}
    busySet(true);B('')
    try{
      const data=await api({action:'start',day})
      latest.current=data.draft;rev.current=data.draft.revision;D(data.draft);savingSet('');go('Session')
    }catch{B('Could not start the test. Reload your plan to check for a session in progress.')}
    finally{busySet(false)}
  }
  function store(action,state){
    queue.current=queue.current.then(async()=>{
      if(!active.current||conflict.current||state.id!==latest.current?.id)return
      if(action==='save'&&state!==latest.current)return
      try{
        const data=await api({action,id:state.id,revision:rev.current,...(action==='resume'?{}:fields(state))})
        if(data.record){
          latest.current=null;D(null);H(old=>[data.record,...old.filter(x=>x.id!==data.record.id)])
          savingSet('');B('');open(data.record)
        }else if(data.draft){
          latest.current=data.draft;rev.current=data.draft.revision;D(data.draft)
          B('');savingSet('Saved')
          if(action==='resume'||page==='Session')go('Session')
        }else{
          rev.current=data.revision
          if(state===latest.current){savingSet('Saved');B('')}
        }
      }catch{
        if(conflict.current){B('Your session changed in another tab or device. Reload your plan before continuing.');savingSet('')}
        else if(action==='pause'||action==='resume'){
          conflict.current=true
          savingSet('')
          B('Couldn’t confirm the timer change. Reconnect and reload your plan to check the timer.')
        }else {savingSet('Not saved');B('Your latest changes haven’t synced. Check your connection and retry.')}
      }
    })
    return queue.current
  }
  function edit(changes){
    if(!latest.current||latest.current.pausedAt!=null||conflict.current||ending.current||Date.now()+delta.current>=latest.current.deadline)return
    const updated={...latest.current,...changes}
    latest.current=updated;D(updated);savingSet('Saving…');store('save',updated)
  }
  function transition(action){
    if(!latest.current||ending.current||conflict.current||paused!==(action==='resume'))return
    ending.current=true;busySet(true);C(false)
    if(action==='pause')savingSet('Pausing…')
    store(action,latest.current).finally(()=>{ending.current=false;busySet(false)})
  }
  function finish(){transition('finish')}
  function retry(){
    if(!latest.current||conflict.current)return refresh()
    if(!left)return finish()
    savingSet('Saving…');store('save',latest.current)
  }
  useEffect(()=>{if(draft&&!paused&&now&&!left&&!ending.current&&!notice)finish()},[!!draft,paused,left,notice])
  function answer(a){edit({answers:draft.answers.map((v,i)=>i===index?a:v)})}
  function jump(i){C(false);edit({i});window.scrollTo(0,0)}
  const buttons=['Practice','Question bank','History',...(account.admin?['Admin']:[])]
  const name=account.name.split(/\s+/)[0]
  const r=review?.results[current]
  const completed=history.length
  const accuracy=completed?Math.round(history.reduce((s,x)=>s+total(x),0)*100/(completed*16))+'%':'—'
  const disabled=busy||conflict.current
  const pauseButton=<button className="startlink pause" disabled={disabled||!left} onClick={()=>transition('pause')}><Pause/>Pause</button>
  const head=<header><div>{brand}
    {page!=='Session'&&<nav>{buttons.map((s,i)=><button key={s} aria-current={s===page?'page':undefined} className={s===page?'active':''} onClick={()=>go(s)}>{[<LayoutGrid key="p"/>,<Files key="f"/>,<History key="h"/>,<ShieldCheck key="a"/>][i]}{s}</button>)}<a className="connect-nav" href="/minisat/connect">Connect App</a></nav>}
    <div className="profile"><AccountSettings account={account} lock={lock} updateAccount={updateAccount}/>
    <button onClick={leave} className="logout"><LogOut/>Sign out</button></div>
    </div></header>
  return <div className="student">{head}<main>
    {notice&&<aside role="alert">{notice}<button disabled={busy} onClick={retry}>{draft&&!conflict.current?'Retry':'Reload plan'}</button></aside>}
    {!days||!library?!notice&&<p role="status">Loading your practice plan…</p>:page==='Admin'&&account.admin?<Admin bank={bank} onPublish={acceptBank} account={account} lock={lock}/>:
    !days.length&&(page==='Practice'||page==='Question bank')?<>
      <div className="row"><h1>{page==='Practice'?'Welcome, '+name:'Question bank'}</h1><span className="date"><LockKeyhole/>{account.admin?'Administrator':'Personal practice plan'}</span></div>
      <FirstTest bank={bank} admin={account.admin} go={go} refresh={refresh} busy={busy} library={library}/>
    </>:page==='Question bank'?<>
      <div className="row"><h1>Question bank</h1><button className="startlink" onClick={()=>go('Practice')}>Practice plan</button></div>
      <section className="bank"><div><small>SAT · HARD</small><h3>{bank.rw+bank.math} questions · {days.length} timed {days.length===1?'test':'tests'}</h3><p>Your account includes the complete question bank. Each session has 8 Reading and Writing questions and 8 Math questions. Explanations appear after you submit.</p>
      <p>Everyone practices with the same questions. Only the site admin can publish new questions.</p></div>
      <div className="filebox"><h3>Available on every device</h3>{['Reading and Writing','Math'].map((s,i)=><div key={s}><div className="counts"><span>{s}</span><b>{i?bank.math:bank.rw}</b></div><progress max={Math.max(bank.rw,bank.math)} value={i?bank.math:bank.rw}/></div>)}<div className="match"><b><Check/>{bank.rw+bank.math} Hard questions matched</b></div></div></section>
      <Preview days={days} waiting={bank.waiting} library={library}/>
    </>:page==='Practice'?<>
      <div className="row"><h1>Welcome{completed||draft?' back':''}, {name}</h1><span className="date"><LockKeyhole/>{account.admin?"Administrator":"Personal practice plan"}</span></div>
      <section className="hero"><div className="scene"/><div className="front">
        <small>{paused?'PAUSED':draft?'IN PROGRESS':next>=0?'TODAY’S PRACTICE':'PLAN COMPLETE'}</small>
        <h2>{draft||next>=0?'Mini SAT '+seq(draft?.day??next):days.length===1?'Test complete':'All '+days.length+' complete'}</h2>
        {draft?<div className="meta"><span><Clock3/>{time(left)} left</span><span>{draft.answers.filter(Boolean).length} of 16 answered</span></div>:details}
        <div className="practice-actions">
          <button className="primary" disabled={disabled} onClick={()=>draft?start(draft.day):next>=0?start(next):go('History')}>{draft||next>=0?<Play/>:<History/>}{draft?'Resume session':next>=0?'Start session':'Review scores'}</button>
          {draft&&!paused&&pauseButton}
        </div>
      </div></section>
      <div className="stats">{[['Tests completed',done.size+' / '+days.length,<Check key="a"/>],['Average accuracy',accuracy,<History key="b"/>],['Hard questions',bank.rw+bank.math,<Files key="c"/>]].map(([label,value,icon])=><section key={label}><span className="icon">{icon}</span><div>{label}<b>{value}</b></div></section>)}</div>
      <div className="row"><h3>Practice plan</h3><span className="date">SAT · Hard only</span></div>
      <div className="grid">{days.map((list,i)=>{
        const last=history.find(x=>x.day===i),inProgress=draft?.day===i
        return <button key={i} className={inProgress||!draft&&next===i?'current':last?'done':''} disabled={disabled||!!draft&&!inProgress&&!last} onClick={()=>inProgress?start(i):last?open(last):start(i)}><b>{seq(i)}</b><span>{inProgress?'Resume':last?total(last)+'/16':'Ready'}</span></button>})}</div>
      <p className="note">The admin can see your username, progress and scores. Other students cannot see your records. Choose Pause before leaving to stop the timer. Otherwise it keeps running. Answers save to your account as you work. Unanswered questions count as incorrect. Have scratch paper and a calculator ready.</p>
    </>:page==='Session'&&paused?<>
      <section className="paused-session" aria-labelledby="paused-title">
        <small>MINI SAT {seq(draft.day)} · QUESTION {index+1} OF 16</small>
        <h1 id="paused-title">Timer paused</h1>
        <strong><Timer/>{time(left)} left</strong>
        <p>Your answers are saved. You can close this page and resume later.</p>
        <button autoFocus className="primary" disabled={disabled} onClick={()=>transition('resume')}><Play/>{busy?'Resuming…':'Resume session'}</button>
        <button disabled={disabled} onClick={()=>go('Practice')}>Exit to plan</button>
      </section>
    </>:page==='Session'&&draft?<>
      <div className="row session-bar"><b>Mini SAT {seq(draft.day)}</b>
        <div className="session-clock"><strong className={left<180?'red':''}><Timer/>{time(left)}</strong>{pauseButton}</div>
        <span className="saving" role="status">{saving}</span><button disabled={disabled} onClick={()=>go('Practice')}>Exit to plan</button></div>
      <div className="jump">{days[draft.day].map((q,j)=><button key={q.id} aria-label={'Question '+(j+1)+(draft.flags[j]?', marked':'')} aria-current={index===j?'step':undefined} className={(index===j?'selected':draft.answers[j]?'done':'')+(draft.flags[j]?' flagged':'')} onClick={()=>jump(j)}>{j+1}</button>)}</div>
      <div className="workspace"><Paper key={question.id} label={section(index)+' question '+(index+1)} part={question.paper} library={library}/>
        <section className="side"><small>{section(index).toUpperCase()} · HARD</small><h3>Question {index+1} of 16</h3>
        <button aria-pressed={draft.flags[index]} onClick={()=>edit({flags:draft.flags.map((v,i)=>i===index?!v:v)})}><Bookmark fill={draft.flags[index]?'currentColor':'none'}/>{draft.flags[index]?'Marked':'Mark for review'}</button>
        {!question.numeric?<div className="letters">{['A','B','C','D'].map(a=><button key={a} aria-pressed={a===draft.answers[index]} className={a===draft.answers[index]?'selected':''} onClick={()=>answer(a)}>{a}</button>)}</div>:<label>Enter a number or fraction<input type="text" autoComplete="off" maxLength={30} value={draft.answers[index]} onChange={e=>answer(e.target.value.replace(/−/g,'-').replace(/[^0-9+./-]/g,''))}/></label>}
        <div className="row"><button disabled={!index} onClick={()=>jump(index-1)}><ChevronLeft/>Back</button>{index<15&&<button className="primary" onClick={()=>jump(index+1)}>Next<ChevronRight/></button>}</div>
        <button className="submit" disabled={disabled} onClick={()=>C(true)}>{busy&&saving!=='Pausing…'?'Submitting…':'Submit session'}</button></section>
      </div>
      {confirm&&<div className="overlay" role="dialog" aria-modal="true" aria-labelledby="submit-title"><section><h3 id="submit-title">Submit Mini SAT {seq(draft.day)}?</h3><p>{draft.answers.filter(Boolean).length} of 16 answered · {draft.flags.filter(Boolean).length} marked</p><div className="row"><button autoFocus onClick={()=>C(false)}>Keep working</button><button className="primary" onClick={finish}>Submit &amp; score</button></div></section></div>}
    </>:page==='History'?<>
      <h1>Score history</h1><p>Your answers are private. The site admin can see your username, progress and scores. Choose a test to review your answers.</p><p className="quiet">Account ID {account.scope.slice(0,12)}</p>
      {!history.length&&<section><h3>No scores yet</h3><p>{days.length?'Complete a timed session to see scores here.':'Your scores will appear here once tests are available and you submit your first session.'}</p><button className="primary" onClick={()=>go('Practice')}>View practice plan</button></section>}
      {history.map(x=><button className="record" key={x.id} onClick={()=>open(x)}><b>Mini SAT {seq(x.day)}</b><span>{stamp(x.end)}</span><span>R&amp;W {score(x)}/8 · Math {score(x,8)}/8</span><b>{total(x)}/16 · {Math.round(total(x)*6.25)}%</b>Review</button>)}
    </>:page==='Review'&&review?<>
      <div className="row"><h1>Mini SAT {seq(review.day)} results</h1><button onClick={()=>go('History')}>All attempts</button></div>
      <section className="result"><h2>{total(review)}/16 · {Math.round(total(review)*6.25)}%</h2><p>Reading and Writing {score(review)}/8 · Math {score(review,8)}/8 · {time(Math.floor((review.end-review.start-review.pausedMs)/1000))} used</p>{stamp(review.end)}{!draft&&<button className="primary" disabled={disabled} onClick={()=>start(review.day)}>Retake session</button>}</section>
      <div className="row"><h3>Answer review</h3>{total(review)<16&&<button onClick={()=>{if(!missed)I(review.results.findIndex(z=>!z.ok));F(!missed)}}>{missed?'Show all':'Missed only'}</button>}</div>
      <div className="jump">{review.results.map((z,i)=>missed&&z.ok?null:<button key={z.id} className={i===current?'selected':z.ok?'done':'wrong'} onClick={()=>I(i)}>{i+1}</button>)}</div>
      <div className="workspace"><Paper key={r.id} part={r.solution} attempt={review.id} label={'Explanation for question '+(current+1)} library={library}/>
      <section className="side"><small className={r.ok?'':'red'}>{r.ok?'CORRECT':'INCORRECT'} {r.flag?' · MARKED':''}</small><h3>Question {current+1}</h3>
        <p>Your answer <b>{r.answer||'Skipped'}</b></p><p>Key <b>{r.key.split('|').join(' or ')}</b></p>
        <button disabled={!current} onClick={()=>{F(false);I(current-1)}}>Previous</button><button disabled={current===15} onClick={()=>{F(false);I(current+1)}}>Next</button>
      </section></div>
    </>:null}
    {footer}
  </main></div>
}
function Preview({days,waiting,library}){
  const [i,pick]=useState(null)
  const items=[...days.flat(),...waiting],item=items[i],end=days.length*16
  return <section className="preview"><div className="row"><div><h3>Preview questions</h3><p className="quiet">Browse without starting a timer or recording a score.</p></div>
    <button className="startlink" onClick={()=>pick(item?null:0)}>{item?'Close preview':'Preview questions'}</button></div>
    {!!days.length&&!!waiting.length&&<p>{waiting.length} {waiting.length===1?'question is':'questions are'} available for preview until the next test has 8 questions per section. <button className="startlink" onClick={()=>pick(end)}>See new questions</button></p>}
    {item&&<><div className="row">
      <select aria-label="Choose a test to preview" value={Math.min(days.length,Math.floor(i/16))} onChange={e=>pick(Number(e.target.value)*16)}>
        {days.map((_,n)=><option key={n} value={n}>Mini SAT {seq(n)}</option>)}
        {!!waiting.length&&<option value={days.length}>New questions</option>}
      </select>
      <b>{item.part==='rw'?'Reading and Writing':'Math'} · {i+1} of {items.length}</b>
      <div><button disabled={i===0} onClick={()=>pick(i-1)}>Previous</button><button disabled={i===items.length-1} onClick={()=>pick(i+1)}>Next</button></div>
      </div><Paper key={item.id} label={'Question '+(i+1)} part={item.paper} library={library}/></>}
  </section>
}
