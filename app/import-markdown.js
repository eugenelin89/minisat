import {identity,parseMarkdown} from './markdown.js'

async function hash(item){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity(item)))
  return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')
}

export async function analyzeMarkdown(files,bank,update){
  const unique=new Map(),practice=new Set()
  const known=new Set([...bank.days.flat(),...bank.waiting].map(q=>q.id))
  let complete=0
  for(const [i,file] of files.entries()){
    if(!/\.md$/i.test(file.name))throw Error('Select Markdown (.md) files.')
    update('Reading file '+(i+1)+' of '+files.length+'…')
    try{
      for(const q of parseMarkdown(await file.text())){
        const id=await hash(q)
        if(!q.key){practice.add(id);continue}
        complete++
        const prev=unique.get(id)
        if(prev&&(prev.key!==q.key||prev.explanation!==q.explanation))throw Error('Conflicting answers for the same question.')
        unique.set(id,q)
      }
    }catch(err){throw Error(file.name+' — '+err.message)}
  }
  for(const id of practice)if(!known.has(id)&&!unique.has(id))
    throw Error('A question has no answer. Include the matching Markdown file with answers and explanations.')
  const questions=[]
  for(const [id,q] of unique)if(!known.has(id))questions.push(q)
  const rw=questions.filter(q=>q.part==='rw').length,math=questions.length-rw
  const tests=Math.floor(Math.min(bank.rw+rw,bank.math+math)/8)-bank.days.length
  return {questions,duplicates:complete-questions.length,rw,math,tests}
}
