import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openDatabase} from '../database.mjs'
import {createBank} from '../bank.mjs'
import {chunks,parseMarkdown} from '../app/markdown.js'
import {analyzeMarkdown} from '../app/import-markdown.js'
import {renderMarkdown} from '../app/render.js'
import {practice} from '../practice.mjs'

const entry=(part,i)=>'### '+part+' '+i+'\n\nPlaceholder '+i+'\n\n**Answer** '+(part==='Math'?'0.5, 1/2':'A')+'\n\n**Explanation**\n\nPlaceholder rationale.'
const file=text=>({name:'fixture.MD',text:async()=>text})
const fresh=t=>{
  const dir=mkdtempSync(join(tmpdir(),'md-test-'))
  const db=openDatabase(dir)
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})})
  return {db,bank:createBank(db,join(dir,'files'))}
}
test('more than 1000 entries, either order, no duplicate tests on retry',async t=>{
  const {bank}=fresh(t)
  const text=['Math','Reading and Writing'].map(part=>Array.from({length:550},(_,i)=>entry(part,i)).join('\n\n')).join('\n\n')
  const batch=await analyzeMarkdown([file(text),file(text),file('### Math 1\n\nPlaceholder 1')],bank.get().view,()=>{})
  assert.equal(batch.questions.length,1100)
  assert.equal(batch.tests,68)
  assert.equal(batch.duplicates,1100)
  for(const items of chunks(batch.questions))bank.publishMarkdown(items)
  assert.equal(bank.get().view.days.length,68)
  assert.equal(bank.get().view.waiting.length,12)
  assert.equal(bank.publishMarkdown(batch.questions).added,0)
  assert.equal((await analyzeMarkdown([file(text)],bank.get().view,()=>{})).questions.length,0)
  assert.equal(Array.from(chunks(Array(25).fill({prompt:'x'.repeat(200000)}))).length,3)
  assert.throws(()=>bank.publishMarkdown([{...batch.questions[0],key:'B'}]),{status:409})
})
test('Markdown grades are private and explanations require the caller’s completed attempt',t=>{
  const {db,bank}=fresh(t)
  for(const id of ['one','two'])db.prepare('INSERT INTO users (id,joined) VALUES(?,0)').run(id)
  for(const part of ['Math','Reading and Writing']){
    bank.publishMarkdown([...parseMarkdown(Array.from({length:16},(_,i)=>entry(part,i)).join('\n\n'))])
  }
  const plan=bank.get(),q=plan.view.days[0][8],other=plan.view.days[1][0]
  assert.equal(q.numeric,true)
  assert.deepEqual(bank.markdown(q.id,null,'one'),{prompt:'Placeholder 0'})
  const {draft}=practice(db,'one',plan,{action:'start',day:0})
  const read=(id,user)=>bank.markdown(id,draft.id,user)
  assert.throws(()=>read(q.id,'one'),{status:403})
  draft.answers[8]='1/2'
  assert.ok(practice(db,'one',plan,{...draft,action:'finish'}).record.results[8].ok)
  assert.equal(read(q.id,'one').explanation,'Placeholder rationale.')
  assert.throws(()=>read(q.id,'two'),{status:403})
  assert.throws(()=>read(other.id,'one'),{status:403})
})
test('incomplete or malformed items never become tests and untrusted HTML is inert',async t=>{
  const {bank}=fresh(t)
  await assert.rejects(analyzeMarkdown([file('### Math 1\n\nPlaceholder')],bank.get().view,()=>{}))
  assert.throws(()=>bank.publishMarkdown([...parseMarkdown(entry('Math',0)),{}]),{status:400})
  assert.equal(bank.get().questions.length,0)
  const html=renderMarkdown('$x^2$ <script>alert(1)</script> ![alt](https://example.invalid/a.png) <u>text</u>')
  assert.doesNotMatch(html,/<script|<img/)
  assert.match(html,/katex/)
  assert.match(html,/<u>text<\/u>/)
})
