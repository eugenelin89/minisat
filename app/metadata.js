// Chrome prints the assessment table column by column, sometimes after the rationale.
// Reconstruct visual rows before looking for a section or an answer. PDF coordinates
// have the origin at the lower left. Allow small baseline shifts between font runs.
export function pageText(items){
  const rows=[]
  const words=items.filter(x=>x.str?.trim()&&x.transform).sort((a,b)=>b.transform[5]-a.transform[5])
  for(const item of words){
    let row=rows.at(-1)
    const y=item.transform[5]
    if(!row||row.y-y>2) rows.push(row={y,words:[]})
    row.words.push(item)
  }
  return rows.map(row=>row.words.sort((a,b)=>a.transform[4]-b.transform[4])
    .map(w=>w.str).join(' ')).join(' ')
}

// Parse only the identifiers, test labels and scoring fields of paired personal exports.
export const normalize = text => text.normalize('NFKC').replace(/\bdi\s*f\s*f\s*i\s*culty\b/gi,'Difficulty').replace(/[\u200b-\u200f\ufeff]/g,'').replace(/[−–]/g,'-').replace(/\s+/g,' ').trim()
const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\/\d+)?$/
function value(s){
  if(!number.test(s))return NaN
  const [n,d='1']=s.split('/')
  return +d ? +n/+d : NaN
}
export function check(answer,key){
  const a=normalize(answer)
  if(!a)return false
  if(/^[A-D]$/.test(key))return a===key
  const num=value(a)
  return Number.isFinite(num)&&key.split('|').some(k=>Math.abs(num-value(k))<1e-10)
}
function readKey(field){
  const k=field.toUpperCase().replace(/\s*\/\s*/g,'/').replace(/\s*[,;|]\s*|\s+OR\s+/g,'|')
  if(/^[A-D]$/.test(k))return k
  return k.split('|').every(v=>Number.isFinite(value(v)))?k:null
}
export function parsePages(pages,file){
  const docs=[],starts=[],reasons={}
  const reject=r=>{reasons[r]=(reasons[r]||0)+1}
  pages=pages.map(normalize)
  // Printed page breaks can separate a key or its difficulty line from the question.
  const full=pages.join('\n')
  const offsets=[];let offset=0
  for(const p of pages){offsets.push(offset);offset+=p.length+1}
  const pageAt=pos=>offsets.filter(v=>v<=pos).length
  for(const m of full.matchAll(/\bQuestion\s*ID\s*:?\s*([\da-f]{8})\b/ig)){
    starts.push({id:m[1].toLowerCase(),pos:m.index})
  }
  if(!starts.length)reject('no question headers')
  const withAnswers=/\bCorrect\s*Answer\s*:/i.test(full)
  for(let i=0;i<starts.length;i++){
    const {id,pos}=starts[i],end=starts[i+1]?.pos??full.length
    const raw=normalize(full.slice(pos,end))
    const first=pageAt(pos),last=pageAt(Math.max(pos,end-2))
    const header=raw.replace(/^Question\s*ID\s*:?\s*[a-f0-9]{8}/i,'').slice(0,450).split(/\bID\s*:/i).at(0)
    const section=header.match(/\bSAT\s+(?:Test\s+|Section\s+)?(Reading\s*(?:and|&)\s*Writing|Reading\s+(?:and|&)\b|Math)\b/i)
    if(!/\bAssessment\b/i.test(header)||/\bPSAT/i.test(header)||!section){reject('missing SAT section or non-SAT');continue}
    const part=section[1].toLowerCase()==='math'?'math':'rw'
    const levels=[...raw.matchAll(/Question\s*Difficulty\s*:\s*(Hard|Medium|Easy)\b/ig)]
    if(levels.some(m=>m[1].toLowerCase()!=='hard')||/Difficulty\s*:?\s*(Easy|Medium)\b/i.test(header)){reject('below Hard');continue}
    const printedIds=[...raw.matchAll(/\bID\s*:\s*([a-f0-9]{8})\b/ig)]
    if(printedIds.some(m=>m[1].toLowerCase()!==id)){reject('inconsistent ID');continue}
    let key=null
    if(withAnswers){
      if(levels.length!==1){reject('missing Hard label');continue}
      const match=raw.match(/Correct\s*Answer\s*:\s*(.{1,80}?)\s*(?:Rationale\b|Explanation\b|Question\s*Difficulty\s*:)/i)
      key=match?readKey(match[1].trim()):null
      if(!key||(part==='rw'&&!/^[A-D]$/.test(key))){reject('unreadable key');continue}
    }else if(/\bRationale\b|\bID\s*:\s*[a-f\d]{8}\s*Answer\b/i.test(raw)){reject('unexpected answer text');continue}
    docs.push({id,part,file,first,last,key})
  }
  return {docs,reasons}
}
export function paired(records){
  const map=new Map(),blocked=new Set()
  for(const item of records){
    const r=map.get(item.id)||{id:item.id,part:item.part}
    if(r.part!==item.part||item.key&&r.solution&&r.solution.key!==item.key)blocked.add(item.id)
    if(item.key)r.solution=item
    else r.paper=item
    map.set(item.id,r)
  }
  return [...map.values()].filter(r=>!blocked.has(r.id)&&r.paper&&r.solution)
}
