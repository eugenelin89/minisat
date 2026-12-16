import {createHash} from 'node:crypto'
import {atomic} from './database.mjs'
import {identity,validateItem} from './app/markdown.js'
import {fail} from './auth.mjs'

export function markdownBank(db,get,append){
  db.exec('CREATE TABLE IF NOT EXISTS markdown_items(id TEXT PRIMARY KEY, prompt TEXT NOT NULL, explanation TEXT NOT NULL)')
  const insert=db.prepare('INSERT INTO markdown_items VALUES(?,?,?)')
  const find=db.prepare('SELECT prompt,explanation FROM markdown_items WHERE id=?')
  function publishMarkdown(items){
    if(!Array.isArray(items)||!items.length)fail(400,'Choose at least one complete question.')
    return atomic(db,()=>{
      const existing=get()
      const known=new Map(existing.questions.map(q=>[q.id,q.key]))
      const questions=[]
      for(const item of items){
        const {part,prompt,key,explanation}=validateItem(item)
        const id=createHash('sha256').update(identity(item)).digest('hex')
        if(known.has(id)){
          if(known.get(id)!==key||find.get(id)?.explanation!==explanation)fail(409,'This question has a different answer or explanation in the bank.')
          continue
        }
        insert.run(id,prompt,explanation)
        known.set(id,key)
        questions.push({id,part,key,paper:{markdown:id},solution:{markdown:id,review:true}})
      }
      if(questions.length){
        const added=append.run(existing.view.version+1,Date.now(),JSON.stringify({questions,files:[]}))
        if(!added.changes)fail(409,'Another import was published. Please retry.')
      }
      return {added:questions.length,duplicates:items.length-questions.length}
    })
  }
  function markdown(id,attempt,user){
    const q=find.get(id||'')
    if(!q)fail(404,'Question unavailable.')
    if(!attempt)return {prompt:q.prompt}
    const record=db.prepare('SELECT day FROM practice_sessions WHERE student=? AND id=? AND ended IS NOT NULL').get(user,attempt)
    if(!record||!get().plans[record.day]?.some(entry=>entry.id===id))fail(403,'Submit this test to see explanations.')
    return q
  }
  return {publishMarkdown,markdown}
}
