import {randomUUID} from 'node:crypto'
import {duration,empty,grade,readAnswers} from './bank.mjs'
import {fail} from './auth.mjs'
const conflict=()=>fail(409,'This session changed. Please reload your practice plan.')
const deadline=row=>row.started+duration+row.paused_ms
function present(row,bank){
  const state=JSON.parse(row.response)
  const info={id:row.id,day:row.day,start:row.started,revision:row.revision,
    deadline:deadline(row),pausedAt:row.paused_at,pausedMs:row.paused_ms}
  return row.ended===null?{...info,...state}:{...info,end:row.ended,results:grade(row.day,state,bank)}
}
export function expireDraft(db,student){
  const now=Date.now()
  db.prepare(`UPDATE practice_sessions SET ended=started+paused_ms+?,revision=revision+1
    WHERE student=? AND ended IS NULL AND paused_at IS NULL AND started+paused_ms<=?`)
    .run(duration,student,now-duration)
  return now
}
export function getAttempt(db,student,bank,id){
  const row=db.prepare('SELECT * FROM practice_sessions WHERE student=? AND id=?').get(student,id)
  if(!row)fail(404,'Attempt unavailable.')
  return present(row,bank)
}
export function attemptPage(db,student,bank,status,limit,offset){
  const now=expireDraft(db,student)
  const filter=status==='submitted'?' AND ended IS NOT NULL':status==='in_progress'?' AND ended IS NULL':''
  const source=' FROM practice_sessions WHERE student=?'+filter
  const total=db.prepare('SELECT count(*) AS n'+source).get(student).n
  const rows=db.prepare('SELECT *'+source+' ORDER BY started DESC,rowid DESC LIMIT ? OFFSET ?')
    .all(student,limit,offset)
  return {now,total,records:rows.map(row=>present(row,bank))}
}
export function practice(db,student,bank,body){
  const now=expireDraft(db,student)
  if(!body){
    const records=db.prepare('SELECT * FROM practice_sessions WHERE student=? ORDER BY started DESC,rowid DESC').all(student)
    const history=[]
    let draft=null
    for(const row of records){
      if(row.ended===null)draft=present(row,bank)
      else history.push(present(row,bank))
    }
    return {now,draft,history,...bank.view}
  }
  if(body.action==='start'){
    if(!Number.isInteger(body.day)||!bank.plans[body.day])fail(400,'Unknown test.')
    const row=db.prepare('INSERT INTO practice_sessions(id,student,day,started,response) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING *')
      .get(randomUUID(),student,body.day,now,JSON.stringify(empty()))
    if(!row)conflict()
    return {now,draft:present(row,bank)}
  }
  if(!['save','finish','pause','resume'].includes(body.action)||typeof body.id!=='string')fail(400,'Unknown action.')
  const prior=db.prepare('SELECT * FROM practice_sessions WHERE student=? AND id=?').get(student,body.id)
  if(!prior)fail(404,'Unavailable.')
  if(prior.ended!==null)return {now,record:present(prior,bank)}
  if(prior.revision!==body.revision)conflict()
  if(body.action==='pause'||body.action==='resume'){
    const pause=body.action==='pause'
    if(pause===(prior.paused_at!==null))return {now,draft:present(prior,bank)}
    // The web client can save its last edit and pause in one write. The timer
    // endpoint on v1 always operates on the most recently saved draft.
    let response=prior.response
    if(pause&&body.answers!==undefined){
      const state=readAnswers(body,prior.day,bank)
      if(!state)fail(400,'Invalid response.')
      response=JSON.stringify(state)
    }
    const elapsed=pause?0:Math.max(0,now-prior.paused_at)
    const row=db.prepare(`UPDATE practice_sessions SET paused_at=?,paused_ms=paused_ms+?,
      response=?,revision=revision+1 WHERE student=? AND id=? AND ended IS NULL AND revision=? RETURNING *`)
      .get(pause?now:null,elapsed,response,student,prior.id,prior.revision)
    if(!row)conflict()
    return {now,draft:present(row,bank)}
  }
  if(prior.paused_at!==null)fail(409,'Resume the timer before editing or submitting.')
  const state=readAnswers(body,prior.day,bank)
  if(!state)fail(400,'Invalid response.')
  const row=db.prepare('UPDATE practice_sessions SET ended=?,response=?,revision=revision+1 WHERE student=? AND id=? AND ended IS NULL AND revision=? RETURNING *')
    .get(body.action==='finish'?now:null,JSON.stringify(state),student,prior.id,prior.revision)
  if(!row)conflict()
  return row.ended===null?{now,revision:row.revision}:{now,record:present(row,bank)}
}
export function roster(db,bank){
  const now=Date.now(),rows=new Map()
  for(const u of db.prepare('SELECT id,username,display_name,joined FROM users WHERE admin=0 ORDER BY joined DESC').all()){
    rows.set(u.id,{code:u.id.slice(0,12),name:u.username||u.display_name||'Name pending',pending:!u.username,joined:u.joined,active:null,scores:[]})
  }
  for(const row of db.prepare('SELECT * FROM practice_sessions ORDER BY started DESC,rowid DESC').iterate()){
    const student=rows.get(row.student)
    if(!student)continue
    const state=JSON.parse(row.response)
    if(row.ended===null&&(row.paused_at!==null||now<deadline(row))){
      student.active={day:row.day,answered:state.answers.filter(Boolean).length,paused:row.paused_at!==null}
    }else{
      const marks=grade(row.day,state,bank)
      student.scores.push({day:row.day,end:row.ended??deadline(row),
        rw:marks.slice(0,8).filter(m=>m.ok).length,math:marks.slice(8).filter(m=>m.ok).length})
    }
  }
  return {now,tests:bank.view.days.length,rows:Array.from(rows.values())}
}
