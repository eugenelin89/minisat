import {createRoot} from 'react-dom/client'
import {MountainSnow} from 'lucide-react'
import {Connect} from './public-page'

function Demo(){
  return <><header><div>
    <strong><span className="brand"><MountainSnow size={24}/></span>Mini Study</strong>
    <a className="connect-nav" href="/ministudy/support">Get help</a>
  </div></header>
  <main className="mobile-help">
    <h1>Practice demo</h1>
    <p>Try one 30-minute test with eight reading and writing questions and eight math questions.
      Review the explanations after you submit.</p>
    <p><strong>Use a demo account only.</strong> This server keeps its own accounts and scores.
      Use the sign-in details provided to you or create a new nickname and a unique password in the app.</p>
    <Connect apiPath="/ministudy/demo/api/v1/"/>
    <footer><a href="/ministudy/support">Support</a> · <a href="/ministudy/privacy">Privacy</a></footer>
  </main></>
}
createRoot(document.getElementById('root')).render(<Demo/>)
