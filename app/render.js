import MarkdownIt from 'markdown-it'
import katex from 'katex'

// Never accept raw HTML, navigation or remotely hosted resources from a document.
const md=new MarkdownIt({html:false,linkify:false,typographer:false})
md.validateLink=url=>/^data:image\/png;base64,[a-z0-9+/]+=*$/i.test(url)
md.disable(['link','autolink'])
md.inline.ruler.before('escape','notation',(state,silent)=>{
  const at=state.pos
  const marker=state.src[at]
  if(marker!=='$'&&marker!=='<')return false
  const match=marker==='<'?/^<\/?(?:i|u)>/.exec(state.src.slice(at)):
    /^\$((?:\\.|[^$\\\n])+)\$/.exec(state.src.slice(at))
  if(!match)return false
  if(!silent){
    const token=state.push('notation','',0)
    token.content=match[0]
  }
  state.pos+=match[0].length
  return true
})
md.renderer.rules.notation=(tokens,i)=>{
  const text=tokens[i].content
  if(text.startsWith('<'))return text
  return katex.renderToString(text.slice(1,-1),{trust:false,throwOnError:false,maxExpand:250,maxSize:10,strict:'ignore'})
}
export const renderMarkdown=source=>md.render(source)
