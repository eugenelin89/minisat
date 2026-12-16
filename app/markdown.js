import {check} from './metadata.js'

// Headings locate records. Numbering is for readers only and is not an identity.
const heading=/^### (Reading and Writing|Math) \d+[ \t]*$/gmi
const bad=message=>{throw Object.assign(new Error(message),{status:400})}
export function identity({part,prompt}){
  // Local reference names can differ across equivalent individual and batch files.
  return part+'\n'+prompt.replace(/\]\[[\w-]+\]/g,'][]').replace(/^\[[\w-]+\]: data:/gm,'[]: data:').trim()
}
export function validateItem(item){
  const {part,prompt,key,explanation}=item||{}
  if(!['math','rw'].includes(part)||typeof prompt!=='string'||!prompt.trim()||
     typeof explanation!=='string'||!explanation.trim()||typeof key!=='string'||
     !(/^[A-D]$/.test(key)||(part==='math'&&key.split('|').every(v=>check(v,v)&&!/^[A-D]$/.test(v)))))
    bad('Each entry needs a section, question, valid answer and explanation.')
  if(/^\*\*(Answer|Explanation)\*\*/mi.test(prompt)||/Question ID\s*:?\s*[\da-f]{8}/i.test(prompt+explanation))
    bad('Remove question IDs and keep answers below the question.')
  return {part,prompt,key,explanation}
}
export function* parseMarkdown(source){
  const text=source.replace(/\r\n?/g,'\n')
  const starts=[...text.matchAll(heading)]
  if(!starts.length)bad('Start each entry with ### Math 1 or ### Reading and Writing 1.')
  for(const [i,match] of starts.entries()){
    const part=match[1].toLowerCase()==='math'?'math':'rw'
    const body=text.slice(match.index+match[0].length,starts[i+1]?.index).trim()
    const answer=/^\*\*Answer\*\*[ \t]+([^\n]+)/mi.exec(body)
    if(!answer){
      if(!body||/^\*\*(Answer|Explanation)/mi.test(body))bad('Check '+match[0]+'.')
      yield {part,prompt:body}
      continue
    }
    const key=answer[1].trim().split(/\s*(?:,\s*or\b|[,;|]|\bor\b)\s*/i).join('|').replaceAll('−','-')
    const after=body.slice(answer.index+answer[0].length).trim()
    if(!/^\*\*Explanation\*\*/i.test(after))bad('Add **Explanation** after the answer for '+match[0]+'.')
    yield validateItem({part,prompt:body.slice(0,answer.index).trim(),key,
      explanation:after.replace(/^\*\*Explanation\*\*/i,'').trim()})
  }
}

// Keep requests bounded by bytes without limiting the number of questions.
export function* chunks(items){
  const encoder=new TextEncoder()
  let batch=[],bytes=0
  for(const item of items){
    const size=encoder.encode(JSON.stringify(item)).length+1
    if(size>12*1024*1024)bad('Reduce the image size in this question before uploading.')
    if(batch.length&&bytes+size>2*1024*1024){yield batch;batch=[];bytes=0}
    batch.push(item);bytes+=size
  }
  if(batch.length)yield batch
}
