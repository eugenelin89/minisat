import {parsePages,pageText,paired} from './metadata'
import {pdf} from './reader'

const ref=d=>({file:d.file,first:d.first,last:d.last})
export async function analyze(files,bank,update){
  if(!files.length||files.length>16)throw Error('Choose between 2 and 16 PDF files.')
  const copies=new Map(),records=[],skipped=[]
  for(const [i,file] of files.entries()){
    if(!/\.pdf$/i.test(file.name)||file.size>32*1024*1024)throw Error('Choose PDFs up to 32 MB each.')
    const data=await file.arrayBuffer()
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('')
    if(copies.has(hash))continue
    const doc=await pdf(data).catch(()=>{throw Error('Could not open '+file.name+'. Use a PDF without a password.')})
    try{
      const pages=[]
      for(let n=1;n<=doc.numPages;n++){
        if(n===1||n%10===0)update('Checking PDF '+(i+1)+' of '+files.length+' · Page '+n+' of '+doc.numPages)
        const page=await doc.getPage(n)
        pages.push(pageText((await page.getTextContent()).items))
        page.cleanup()
      }
      const {docs,reasons}=parsePages(pages,hash)
      if(Object.keys(reasons).length||!docs.length){
        const issues=Object.entries(reasons).map(([reason,count])=>count+' '+reason).join(', ')
        throw Error(file.name+' — '+(issues||'No matching questions')+'. Check the export headers and Hard filter.')
      }
      copies.set(hash,file)
      records.push(...docs)
    }finally{await doc.destroy()}
  }
  const pairs=paired(records)
  const ids=new Set(records.map(q=>q.id))
  if(ids.size!==pairs.length)throw Error('There are '+(ids.size-pairs.length)+' unmatched or conflicting question IDs. Select the same questions with and without explanations, with headers on both copies.')
  const known=new Set([...bank.days.flat(),...bank.waiting].map(q=>q.id))
  const questions=[]
  for(const q of pairs){
    if(known.has(q.id)){skipped.push(q.id);continue}
    questions.push({id:q.id,part:q.part,key:q.solution.key,paper:ref(q.paper),solution:ref(q.solution)})
  }
  if(questions.length>1000)throw Error('Choose up to 1,000 new questions at a time.')
  const needed=new Set(questions.flatMap(q=>[q.paper.file,q.solution.file]))
  const rw=questions.filter(q=>q.part==='rw').length,math=questions.length-rw
  const tests=Math.floor(Math.min(bank.rw+rw,bank.math+math)/8)-bank.days.length
  return {questions,files:[...copies].filter(([hash])=>needed.has(hash)),version:bank.version,
    duplicates:skipped.length,rw,math,tests}
}
