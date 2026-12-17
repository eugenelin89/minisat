import {createRoot} from 'react-dom/client'
import {Connect,Privacy,Support} from './public-page'
import {MountainSnow} from 'lucide-react'

const page=location.pathname.split('/').filter(Boolean)[1]
document.title=({privacy:'Privacy',support:'Support'}[page]||'Connect your app')+' | Mini Study'
function Reference(){
  return <><header><div>
    <strong><span className="brand"><MountainSnow size={24}/></span>Mini Study</strong>
    <a className="connect-nav" href={page?'/ministudy':'/ministudy/support'}>{page?'Connect App':'Get help'}</a>
  </div></header>
  <main className="mobile-help">
    {page==='privacy'?<Privacy/>:page==='support'?<Support/>:<Connect reference apiPath="/ministudy/api/v1/"/>}
    <footer><a href="/ministudy">Connect App</a> · <a href="/ministudy/support">Support</a> · <a href="/ministudy/privacy">Privacy</a></footer>
  </main></>
}
createRoot(document.getElementById('root')).render(<Reference/>)
