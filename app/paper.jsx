'use client'
import {useRef,useState,useEffect} from 'react'
import {pdf} from './reader'
import Reading from './reading'

export function createLibrary(scope,lock){
  const documents=new Map()
  let closed=false
  async function open(hash){
    const r=await fetch('/minisat/api/bank?file='+hash,{cache:'no-store',headers:{'x-practice-scope':scope}})
    if(r.status===401||r.status===409)lock()
    if(!r.ok)throw Error('File unavailable')
    return pdf(await r.arrayBuffer())
  }
  return {
    async read(id,attempt){
      const params=new URLSearchParams({item:id})
      if(attempt)params.set('attempt',attempt)
      const r=await fetch('/minisat/api/markdown?'+params,{cache:'no-store',headers:{'x-practice-scope':scope}})
      if(r.status===401||r.status===409)lock()
      if(!r.ok||closed)throw Error('Question unavailable')
      return r.json()
    },
    get(hash){
      if(closed)throw Error('Library closed')
      if(!documents.has(hash))documents.set(hash,open(hash).catch(err=>{documents.delete(hash);throw err}))
      return documents.get(hash)
    },
    close(){
      closed=true
      for(const doc of documents.values())doc.then(d=>d.destroy()).catch(()=>{})
      documents.clear()
    }
  }
}

export default function Paper(props){
  return props.part.markdown?<Reading {...props}/>:<PdfPaper {...props}/>
}
function PdfPaper({part,library,label}){
  const node=useRef(null)
  const [status,S]=useState('Opening question…'),[zoom,Z]=useState(100),[attempt,retry]=useState(0)
  useEffect(()=>{
    let closed=false,job
    const div=node.current
    div.replaceChildren()
    S('Opening question…')
    async function draw(){
      const doc=await library.get(part.file)
      for(let n=part.first;n<=part.last;n++){
        if(closed)return
        const page=await doc.getPage(n)
        if(closed)return
        const vp=page.getViewport({scale:1500/page.getViewport({scale:1}).width})
        const canvas=document.createElement('canvas')
        canvas.width=vp.width;canvas.height=vp.height
        canvas.setAttribute('role','img')
        canvas.setAttribute('aria-label',label+' · page '+n)
        job=page.render({canvas,viewport:vp})
        await job.promise
        if(closed)return
        div.appendChild(canvas)
        if(n===part.first)S('')
        const text=await page.getTextContent()
        if(closed)return
        const accessible=document.createElement('div')
        accessible.className='sr-only'
        accessible.textContent=text.items.map(i=>i.str).join(' ')
        div.appendChild(accessible)
      }
    }
    draw().catch(()=>{if(!closed)S('Unable to open this page. Check your connection and try again.')})
    return ()=>{closed=true;job?.cancel()}
  },[library,part,label,attempt])
  return <div className="paper"><div className="tools"><span>{part.last>part.first?'Pages '+part.first+'–'+part.last:'Page '+part.first}</span>
    <div><button aria-label="Zoom out" disabled={zoom<=80} onClick={()=>Z(zoom-20)}>−</button>{zoom}%<button aria-label="Zoom in" disabled={zoom>=220} onClick={()=>Z(zoom+20)}>+</button></div></div>
    {status&&<p className="load" role="status">{status} {status.startsWith('Unable')&&<button className="startlink" onClick={()=>retry(v=>v+1)}>Retry</button>}</p>}
    <div className="sheet"><div style={{width:zoom+'%'}} ref={node}/></div></div>
}
