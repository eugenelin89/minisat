'use client'
import {useState,useEffect,useRef} from 'react'
import {UploadCloud,Users,RefreshCw,Search,CheckCircle2,ChevronDown,BookOpen,ChartNoAxesColumn,Copy,KeyRound} from 'lucide-react'
import {analyze} from './import-bank'

const test=n=>'Mini SAT '+String(n+1).padStart(2,'0')
const stamp=n=>new Date(n).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})
const total=score=>score.rw+score.math
const avg=scores=>scores.length?Math.round(scores.reduce((n,s)=>n+total(s),0)*100/(16*scores.length))+'%':'—'
const completed=student=>new Set(student.scores.map(x=>x.day)).size

export default function Admin({account,bank,onPublish,lock}){
  const [mode,setMode]=useState(bank.days.length?'Students':'Upload questions'),[busy,setBusy]=useState(false)
  async function request(options={},suffix='',route='admin'){
    const r=await fetch('/minisat/api/'+route+suffix,{...options,cache:'no-store',
      headers:{'x-practice-scope':account.scope,...options.headers}})
    if(r.status===401||r.status===403){lock();throw Error('Sign in again.')}
    const result=await r.json().catch(()=>null)
    if(!r.ok||!result)throw Error(result?.message||'Could not connect. Please try again.')
    return result
  }
  return <div className="admin">
    <div className="row"><div><small>ADMIN</small><h1>Dashboard</h1></div>
      <div className="filters">{['Students','Upload questions'].map((s,i)=>
        <button key={s} disabled={busy} aria-pressed={mode===s} className={mode===s?'selected':''} onClick={()=>setMode(s)}>{i?<UploadCloud/>:<Users/>}{s}</button>)}</div>
    </div>
    {mode==='Students'?<Roster request={request}/>:<Upload {...{bank,request,busy,setBusy,onPublish}}/>}
  </div>
}

function Roster({request}){
  const [data,set]=useState(null),[error,warn]=useState(false),[rev,refresh]=useState(0)
  const [filter,search]=useState(''),[pending,wait]=useState(true),[sort,order]=useState('Recent activity')
  useEffect(()=>{
    let active=true
    wait(true);warn(false)
    request().then(d=>{if(active)set(d)}).catch(()=>{if(active)warn(true)}).finally(()=>{if(active)wait(false)})
    return ()=>{active=false}
  },[rev])
  const rows=data?.rows||[],all=rows.flatMap(r=>r.scores)
  const visible=rows.filter(p=>(p.name+' '+p.code).toLowerCase().includes(filter.trim().toLowerCase()))
    .sort((a,b)=>sort==='Name'?a.name.localeCompare(b.name):sort==='Most completed'?completed(b)-completed(a):
      Number(!!b.active)-Number(!!a.active)||(b.scores[0]?.end||b.joined)-(a.scores[0]?.end||a.joined))
  return <>
    <div className="stats">{[[<Users key="s"/>,'Students',rows.length],[<BookOpen key="t"/>,'Tests submitted',all.length],[<ChartNoAxesColumn key="a"/>,'Average score',avg(all)]].map(([icon,label,value])=>
      <section key={label}><span className="icon">{icon}</span><div>{label}<b>{data?value:'—'}</b></div></section>)}</div>
    <section className="roster">
      <div className="row"><div><h3>Student progress</h3><p className="quiet">Expand a student to see scores by test. Retakes count once toward progress.</p></div>
        <button className="startlink" disabled={pending} onClick={()=>refresh(n=>n+1)}><RefreshCw/>{pending?'Loading…':'Refresh'}</button></div>
      {error&&<p className="red" role="alert">Couldn’t update the roster. Please refresh.</p>}
      {!!rows.length&&<div className="row search"><label><Search/><input type="search" aria-label="Find a student" value={filter} placeholder="Search by name or ID" onChange={e=>search(e.target.value)}/></label>
        <select value={sort} aria-label="Sort students" onChange={e=>order(e.target.value)}>{['Recent activity','Name','Most completed'].map(s=><option key={s}>{s}</option>)}</select></div>}
      {data&&!visible.length&&<div className="empty"><Users/><h3>{rows.length?'No students found':'No students yet'}</h3><p>{rows.length?'Try a different name or account ID.':'Students will appear here when they sign in. Your own practice stays in History.'}</p></div>}
      {visible.length>0&&<div className="rosterline columns"><b>Student</b><b>Progress</b><b>Latest score</b><b>Average</b></div>}
      {visible.map(p=><details key={p.code+'-'+p.joined}>
        <summary className="rosterline">
          <div><b>{p.name||'Name pending'}</b><div className="quiet">ID {p.code}{p.pending&&' · Invite needed'}</div></div>
          <div>{data.tests?<><b>{completed(p)} / {data.tests} {data.tests===1?'test':'tests'}</b><progress aria-label="Tests completed" max={data.tests} value={completed(p)}/></>:<b>No tests yet</b>}</div>
          <div><em>Latest </em><b>{p.scores.length?total(p.scores[0])+'/16':'—'}</b></div>
          <div><em>Average </em><b>{avg(p.scores)}</b></div><ChevronDown/>
        </summary>
        <div className="breakdown">
          {p.active&&<b>{test(p.active.day)} in progress · {p.active.answered} of 16 answered</b>}
          {!p.scores.length&&<div className="quiet">No submitted tests</div>}
          {p.scores.map((s,i)=><div key={i} className="row"><div><b>{test(s.day)}</b><div className="quiet">{stamp(s.end)}</div></div>
            <span>R&amp;W {s.rw}/8</span><span>Math {s.math}/8</span><b>{total(s)}/16 · {avg([s])}</b></div>)}
          <ResetLink student={p} request={request} key={p.code+String(!!p.pending)}/>
        </div>
      </details>)}
      {data&&<p className="quiet">Updated {stamp(data.now)}</p>}
    </section>
  </>
}

function Upload({bank,request,busy,setBusy,onPublish}){
  const [batch,set]=useState(null),[error,warn]=useState(''),[status,tell]=useState(''),[names,label]=useState([])
  const input=useRef(null)
  async function stage(event){
    const files=Array.from(event.target.files)
    event.target.value=''
    if(!files.length)return
    set(null);warn('');setBusy(true);label(files.map(f=>f.name));tell('Reading files…')
    try{set(await analyze(files,bank,tell))}
    catch(e){warn(e.message)}
    finally{tell('');setBusy(false)}
  }
  async function publish(){
    if(!batch?.questions.length||busy)return
    setBusy(true);warn('')
    try{
      for(const [i,[hash,file]] of batch.files.entries()){
        tell('Uploading PDF '+(i+1)+' of '+batch.files.length+'…')
        const result=await request({method:'PUT',body:file,headers:{'Content-Type':'application/pdf'}},'?file='+hash)
        if(result.verified!==hash)throw Error('Please retry the upload.')
      }
      tell('Publishing questions…')
      const result=await request({method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({version:batch.version,questions:batch.questions})})
      onPublish(result.bank);set(null);label([])
      tell(result.added+' new questions published to all students. The bank now has '+(result.bank.rw+result.bank.math)+' questions.')
    }catch(e){warn(e.message);tell('')}
    finally{setBusy(false)}
  }
  return <section className="upload">
    <div className="row"><h3>Add to the shared bank</h3><b>{bank.rw+bank.math} {bank.rw+bank.math===1?'question':'questions'} · {bank.days.length} {bank.days.length===1?'test':'tests'}</b></div>
    {!bank.days.length&&<p>The first timed test needs 8 Reading and Writing questions and 8 Math questions. You can upload each section separately.</p>}
    <p>Choose paired College Board SAT Hard exports. Include the questions-only PDF and the matching PDF with answers and explanations. Keep headers on both.</p>
    <div className="filebox">
      <input ref={input} type="file" hidden multiple accept=".pdf,application/pdf" aria-label="Question and answer PDFs" onChange={stage}/>
      <button className="startlink" disabled={busy} onClick={()=>input.current.click()}><UploadCloud/>{names.length?'Choose different PDFs':'Choose PDFs'}</button>
      <p className="quiet">Select both copies together. Up to 16 files, 32 MB each.</p>
      {names.map((n,i)=><div key={i} className="quiet">{n}</div>)}
    </div>
    {status&&<p role="status" className="match">{!busy&&<CheckCircle2/>} {status}</p>}
    {error&&<p className="red" role="alert">{error}</p>}
    {batch&&<div className="receipt"><div className="row"><h3>{batch.questions.length} new questions</h3><b>{batch.duplicates} already in the bank</b></div>
      <p>Reading and Writing +{batch.rw} · Math +{batch.math} · New tests +{batch.tests}</p>
      {batch.questions.length>0?<><p>Students can preview these questions once you publish. Existing tests and scores stay unchanged.</p>
        <button className="primary" disabled={busy} onClick={publish}>Publish {batch.questions.length} to all students</button></>:<p>Nothing to publish. All matching IDs are already available.</p>}
    </div>}
    <p className="quiet">Each set of 8 Reading and Writing and 8 Math questions creates a timed test. Extra questions remain available in Preview until the next set is complete. Only upload material you can share with all students.</p>
  </section>
}

function ResetLink({student,request}){
  const [confirm,show]=useState(false),[busy,wait]=useState(false),[error,warn]=useState('')
  const [link,set]=useState(null),[feedback,tell]=useState('')
  const box=useRef(null),field=useRef(null)
  const title=student.pending?'Invite student':'Reset password'
  function hide(){
    set(null);show(false);warn('');tell('')
  }
  useEffect(()=>{
    const panel=box.current.closest('details')
    function toggle(){if(!panel.open)hide()}
    panel.addEventListener('toggle',toggle)
    return ()=>panel.removeEventListener('toggle',toggle)
  },[])
  useEffect(()=>{
    if(!link)return
    const timer=setTimeout(()=>{
      set(null);warn('This link expired. Create a new one if needed.')
    },Math.max(link.expires-Date.now(),0))
    return ()=>clearTimeout(timer)
  },[link])
  async function generate(){
    if(busy)return
    wait(true);warn('');tell('')
    try{
      const data=await request({method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({code:student.code})},'','reset')
      if(!/^[0-9a-f]{64}$/i.test(data.token)||!Number.isFinite(data.expires))throw Error('Could not create the link. Try again.')
      if(box.current?.closest('details')?.open){
        set({url:window.location.origin+'/minisat#'+(student.pending?'activate':'reset')+'='+data.token,expires:data.expires})
      }
    }catch(e){warn(e.message)}
    finally{wait(false)}
  }
  async function copy(){
    try{
      await navigator.clipboard.writeText(link.url)
      tell('Link copied')
    }catch{
      field.current?.focus();field.current?.select()
      tell('Copy the selected link manually.')
    }
  }
  return <div ref={box} className="reset-control">
    {!confirm?<button className="startlink" onClick={()=>show(true)}><KeyRound/>{title}</button>:link?<>
      <b>Private one-time link for {student.name}</b>
      <p>Share only with this student. The link expires {stamp(link.expires)}.</p>
      <input aria-label="Private one-time link" readOnly ref={field} value={link.url} onFocus={e=>e.currentTarget.select()}/>
      <div className="reset-actions"><button className="primary" onClick={copy}><Copy/>Copy link</button><button onClick={hide}>Hide link</button></div>
      <div className="quiet" role="status">{feedback}</div>
    </>:<>
      <b>{title} for {student.name}?</b>
      <p>Verify this student’s identity before sharing. Anyone with the link can {student.pending?'choose a username and password for this account.':'set a new password for this account. Using it signs the student out on all devices.'} This one-time link lasts 30 minutes.</p>
      {error&&<p role="alert" className="red">{error}</p>}
      <div className="reset-actions"><button className="primary" disabled={busy} onClick={generate}>{busy?'Creating…':'Create private link'}</button><button disabled={busy} onClick={hide}>Cancel</button></div>
    </>}
  </div>
}
