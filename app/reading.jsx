import {useEffect,useState,useMemo} from 'react'
import {renderMarkdown} from './render'

export default function Reading({library,part,label,attempt}){
  const [record,set]=useState(null),[zoom,scale]=useState(100),[retry,refresh]=useState(0)
  const id=part.markdown
  useEffect(()=>{
    let active=true
    set(null)
    library.read(id,part.review?attempt:null).then(data=>{if(active)set(data)}).catch(()=>{if(active)set(false)})
    return ()=>{active=false}
  },[id,part.review,attempt,library,retry])
  const content=useMemo(()=>record&&{
    prompt:renderMarkdown(record.prompt),
    explanation:record.explanation&&renderMarkdown(record.explanation)
  },[record])
  return <section className="paper">
    <div className="tools"><span>{label}</span><div>
      <button aria-label="Zoom out" disabled={zoom<=80} onClick={()=>scale(zoom-10)}>−</button>{zoom}%
      <button aria-label="Zoom in" disabled={zoom>=200} onClick={()=>scale(zoom+10)}>+</button>
    </div></div>
    {record===null?<p className="load" role="status">Opening question…</p>:!record?
      <p className="load" role="alert">Couldn’t open this question. <button className="startlink" onClick={()=>refresh(retry+1)}>Retry</button></p>:
      <div className="sheet" key={id}><div className="markdown" style={{fontSize:zoom+'%'}}>
        <div dangerouslySetInnerHTML={{__html:content.prompt}}/>
        {content.explanation&&<><h3>Explanation</h3><div dangerouslySetInnerHTML={{__html:content.explanation}}/></>}
      </div></div>}
  </section>
}
