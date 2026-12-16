import {useState,useRef} from 'react'
import {CheckCircle2,UploadCloud} from 'lucide-react'
import {analyzeMarkdown} from './import-markdown'
import {chunks} from './markdown'

export default function Upload({bank,request,busy,setBusy,onPublish}){
  const [batch,set]=useState(null),[error,warn]=useState(''),[status,tell]=useState(''),[files,label]=useState(0)
  const input=useRef(null)
  async function stage(event){
    const files=Array.from(event.target.files)
    event.target.value=''
    if(!files.length)return
    set(null);warn('');setBusy(true);label(files.length)
    try{set(await analyzeMarkdown(files,bank,tell))}
    catch(e){warn(e.message)}
    finally{tell('');setBusy(false)}
  }
  async function publish(){
    if(!batch?.questions.length||busy)return
    setBusy(true);warn('')
    let done=0,added=0
    try{
      for(const items of chunks(batch.questions)){
        tell('Publishing questions · '+done+' of '+batch.questions.length)
        const result=await request({method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({items})},'','markdown')
        added+=result.added;done+=items.length
      }
      const result=await request({},'','')
      onPublish(result);set(null);label(0)
      tell(added+' new questions published. The bank now has '+(result.rw+result.math)+' questions.')
    }catch(e){
      warn(e.message+' Select the files again to resume. Any published questions will be skipped.')
      tell('');set(null)
      try{onPublish(await request({},'',''))}catch{}
    }finally{setBusy(false)}
  }
  return <section className="upload">
    <div className="row"><h3>Add to the shared bank</h3><b>{bank.rw+bank.math} questions · {bank.days.length} tests</b></div>
    <p>Choose one or more Markdown files with questions, answers and explanations. Each file can contain a single question or a full batch.</p>
    <div className="filebox">
      <input ref={input} type="file" hidden multiple accept=".md,text/markdown" aria-label="Markdown question files" onChange={stage}/>
      <button className="startlink" disabled={busy} onClick={()=>input.current.click()}><UploadCloud/>{files?'Choose different files':'Choose Markdown files'}</button>
      <p className="quiet">{files?files+' selected · ':''}No question count limit. Large uploads are sent in smaller groups.</p>
    </div>
    {status&&<p role="status" className="match">{!busy&&<CheckCircle2/>} {status}</p>}
    {error&&<p className="red" role="alert">{error}</p>}
    {batch&&<div className="receipt"><div className="row"><h3>{batch.questions.length} new questions</h3><b>{batch.duplicates} duplicates skipped</b></div>
      <p>Reading and Writing +{batch.rw} · Math +{batch.math} · New tests +{batch.tests}</p>
      {batch.questions.length>0?<button className="primary" disabled={busy} onClick={publish}>Publish {batch.questions.length} to all students</button>:<p>All matching questions are already available.</p>}
    </div>}
    <details><summary>Markdown format</summary>
      <p>Start each question with a numbered heading. Use Math or Reading and Writing. Add a letter A–D or a numeric answer. Separate alternative numeric answers with commas.</p>
      <pre>{'### Math 1\n\n[Question and choices]\n\n**Answer** B\n\n**Explanation**\n\n[Worked solution]'}</pre>
      <p>Use dollar signs around LaTeX math. Embed images as PNG data in the same file.</p>
    </details>
    <p className="quiet">Each 8 Reading and Writing and 8 Math questions add a timed test. Extras stay available in Preview. Only publish material you can share with all students.</p>
  </section>
}
