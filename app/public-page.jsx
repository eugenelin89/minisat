import {useEffect,useRef,useState} from 'react'
import {MountainSnow,Copy,Download,ChevronLeft,Smartphone} from 'lucide-react'
import {drawQR} from './qr'

export function Connect({reference=false,apiPath}){
  const canvas=useRef(null)
  const [address,setAddress]=useState('')
  const [fail,setFail]=useState(false)
  const [notice,setNotice]=useState('')
  useEffect(()=>{
    const controller=new AbortController()
    fetch(apiPath,{credentials:'omit',redirect:'error',signal:controller.signal})
      .then(r=>{if(!r.ok)throw Error();return r.json()})
      .then(data=>{
        if(data.version!=='v1')throw Error()
        drawQR(canvas.current,data.apiBaseURL)
        setAddress(data.apiBaseURL)
      }).catch(()=>{if(!controller.signal.aborted)setFail(true)})
    return ()=>controller.abort()
  },[apiPath])
  async function copy(){
    try{await navigator.clipboard.writeText(address);setNotice('URL copied.')}
    catch{setNotice('Select and copy the address above.')}
  }
  function download(){
    const a=document.createElement('a')
    a.href=canvas.current.toDataURL('image/png')
    a.download='mini-study-server.png'
    a.click()
  }
  return <section className="connect-card">
    <div>
      <small><Smartphone aria-hidden="true"/> IPHONE &amp; IPAD</small>
      <h1>Connect your Mini Study app</h1>
      {reference&&<p>This is an example server for Mini Study. Connect to practice reading, writing and math, pause a timed test or review your progress across devices.</p>}
      <p>Open Mini Study on your iPhone or iPad. On the first screen, choose Scan QR Code and scan the code below. If you’re already connected, go to Settings → Server Configuration → Scan QR Code.</p>
      <p>Check the server address in the app before you confirm. Then sign in with your student account or create one in the app.</p>
      {address&&<>
        <div className="public-url">{address}</div>
        <div className="connect-actions">
          <button className="primary" onClick={copy}><Copy/>Copy URL</button>
          <button className="login" onClick={download}><Download/>Download QR Code</button>
        </div>
        {address.startsWith('http:')&&<p>Development address. The installed app requires HTTPS.</p>}
        <div role="status">{notice}</div>
      </>}
      {fail&&<p role="alert">Couldn’t load the server address. <button onClick={()=>location.reload()}>Retry</button></p>}
    </div>
    <figure>
      <canvas hidden={!address} ref={canvas} role="img" aria-label="QR code containing only the public practice API address"/>
      {!address&&!fail&&<p role="status">Preparing QR code…</p>}
      <figcaption>On the same device? Download the code, save it to Photos and choose Import QR Code from Photos in the app.</figcaption>
    </figure>
  </section>
}
function Contact(){
  return <p>For the reference service at asymmetri.co, contact <a href="mailto:info@asymmetri.co">info@asymmetri.co</a>. If your school runs its own server, contact its administrator. Never send a password, recovery code, private link or student answers.</p>
}
export function Privacy(){
  return <article>
    <h1>Mini Study privacy policy</h1>
    <p>Mini Study is an iPhone and iPad client for compatible practice servers, including this reference service. It starts without a server or question bank. The server you choose operates your account. Check the address on the sign-in screen and ask independent operators about their own privacy and retention practices.</p>
    <h2>Account and practice data</h2>
    <p>The service uses your username, account identifier, password verifier, recovery and session records to sign you in and protect your account. Use a nickname without personal details. The app sends sign-in details over HTTPS. The server stores salted password hashes and digests of recovery codes and login tokens.</p>
    <p>Your selected server stores answers, review flags, position, timing, scores and history to resume and grade tests across devices. Its administrator can view usernames, progress and scores. Other students cannot view your practice records. Server operators and their hosting providers handle requests, including IP addresses and request times, to deliver and protect the service. Infrastructure logs and backups may be retained separately by the operator.</p>
    <h2>On your device</h2>
    <p>The app saves the server address in preferences and keeps the login token and pending responses in device-only Keychain storage. Pending edits are removed after synchronization. The website uses a session cookie. Signing out ends local access. A copied recovery code is placed on the local clipboard for up to 90 seconds.</p>
    <p>Camera and photo access are optional. The app reads QR codes on your device. It sends a connection check to the indicated server without account credentials. It does not upload photos or video. Mini Study includes no advertising, analytics or cross-app tracking software and does not sell student data.</p>
    <h2>Access, correction and deletion</h2>
    <p>Use History to review your work and Settings to change your username or password. Practice records are kept with your account until deletion. Choose Settings → Delete account in the app and confirm with your current password. This permanently removes your account, credentials and practice records from the live service, including unfinished tests. Signing out or removing the app does not delete an account. Contact your server operator for other requests, including questions about backups or a child’s data.</p>
    <Contact/>
  </article>
}
export function Support(){
  return <article>
    <h1>Mini Study support</h1>
    <h2>Connect and sign in</h2>
    <p>Mini Study starts with an empty server address. To try the optional example server, open <a href="/ministudy">Connect App</a> and scan its code under Server Configuration. You can also enter the website address or the complete API address and choose Test Connection. Check the full address before connecting. Then use your existing student account or create one.</p>
    <h2>Recover access</h2>
    <p>Choose Forgot your password? and use your username and saved recovery code. If you lost both credentials, ask your administrator for a private reset link. Save the replacement recovery code privately.</p>
    <h2>Keep your progress</h2>
    <p>Wait for Saved before switching devices. Choose Pause and wait for Timer paused before leaving. Backgrounding the app does not pause a test. If a save fails, reconnect and retry before time expires. At expiry, the server grades the last answers it received on time.</p>
    <h2>Remove an account</h2>
    <p>In the app, open Settings → Delete account. Enter your current password and confirm deletion. Your practice data and account will be removed on all devices using that server.</p>
    <h2>Get help</h2><Contact/>
  </article>
}
export default function PublicPage({page}){
  const title={connect:'Connect App',support:'Support',privacy:'Privacy'}[page]
  useEffect(()=>{document.title=title+' | Mini SAT'},[title])
  return <><header><div><strong><span className="brand"><MountainSnow size={24}/></span>Mini SAT</strong>
    <a className="login" href="/minisat"><ChevronLeft/>Back to Mini SAT</a></div></header>
    <main className="mobile-help">
      {page==='connect'?<Connect apiPath="/minisat/api/v1/"/>:page==='privacy'?<Privacy/>:<Support/>}
      <footer><a href="/minisat/connect">Connect App</a> · <a href="/minisat/support">Support</a> · <a href="/minisat/privacy">Privacy</a><br/>
        Independent SAT practice. SAT is a registered trademark of College Board. Mini SAT is not affiliated with or endorsed by College Board.</footer>
    </main></>
}
