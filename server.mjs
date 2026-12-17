import {createServer} from 'node:http'
import {createReadStream,statSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,extname,resolve} from 'node:path'
import {openDatabase} from './database.mjs'
import {createAuth,profile,fail} from './auth.mjs'
import {createBank} from './bank.mjs'
import {practice,roster} from './practice.mjs'
import {settings,publicAddress} from './settings.mjs'
import {createStudentApi} from './student-api.mjs'

const root=fileURLToPath(new URL('./dist/',import.meta.url))
const base='/minisat',api=base+'/api'
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.wasm':'application/wasm','.pdf':'application/pdf','.ttf':'font/ttf','.woff2':'font/woff2','.woff':'font/woff'}
const miss=()=>fail(404,'Not found.')
function serve(req,res,path){
  if(!path)miss()
  const info=statSync(path,{throwIfNoEntry:false})
  if(!info?.isFile())miss()
  res.setHeader('Content-Type',extname(path)==='.yaml'?'application/yaml':types[extname(path)]||'application/octet-stream')
  res.setHeader('Content-Length',info.size)
  if(req.method==='HEAD')return res.end()
  const stream=createReadStream(path)
  stream.on('error',()=>res.destroy())
  res.on('close',()=>stream.destroy())
  stream.pipe(res)
}
function json(res,value,status=200){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
  res.end(JSON.stringify(value))
}
async function read(req,max,pdf=false){
  const type=req.headers['content-type']?.split(';')[0].trim().toLowerCase()
  if(type!==(pdf?'application/pdf':'application/json'))fail(415,'Unsupported data type.')
  if(Number(req.headers['content-length'])>max)fail(413,'File too large.')
  const chunks=[]
  let size=0
  for await(const chunk of req){
    size+=chunk.length
    if(size>max)fail(413,'File too large.')
    chunks.push(chunk)
  }
  const data=Buffer.concat(chunks)
  if(pdf)return data
  let value
  try{value=JSON.parse(data.toString('utf8'))}catch{}
  if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'Invalid request.')
  return value
}

export function createService({dataDir,origin,secure=true,publicApi,demo=false}){
  publicApi=publicAddress(origin,publicApi,secure)
  const db=openDatabase(dataDir)
  const auth=createAuth(db,secure),bank=createBank(db,join(dataDir,'files'))
  const shared={db,auth:auth.mobile,bank,origin,read,json,serve}
  const studentApi=createStudentApi({...shared,publicApi})
  const studyPath=demo?'/ministudy/demo':'/ministudy'
  const studyApi=createStudentApi({...shared,reference:true,demo,publicApi:publicAddress(origin,origin+studyPath+'/api/v1/',secure)})
  let uploading=false
  async function route(req,res){
    const url=new URL(req.url,origin),path=url.pathname,method=req.method
    const get=method==='GET'||method==='HEAD'
    if(url.origin!==origin)miss()
    // The optional demo process has its own state directory and no web or admin API.
    if(demo){
      if(/^\/ministudy\/demo\/api\/v1(?:\/|$)/.test(path))return studyApi(req,res,url)
      if(get&&(path===studyPath||path===studyPath+'/'))return serve(req,res,join(root,'demo.html'))
      if(get&&/^\/ministudy\/demo\/static\/(?:favicon\.svg|app\.css|demo\.js)$/.test(path))
        return serve(req,res,join(root,'static',path.split('/').pop()))
      miss()
    }
    // Public reference pages and the student API only. No browser or admin routes.
    if(/^\/ministudy\/api\/v1(?:\/|$)/.test(path))return studyApi(req,res,url)
    if(get&&/^\/ministudy(?:\/(?:support|privacy))?\/?$/.test(path))return serve(req,res,join(root,'ministudy.html'))
    if(get&&/^\/ministudy\/static\/(?:favicon\.svg|app\.css|ministudy\.js)$/.test(path))
      return serve(req,res,join(root,'static',path.split('/').pop()))
    if(get&&/^\/minisat(?:\/(?:connect|support|privacy))?\/?$/.test(path))return serve(req,res,join(root,'index.html'))
    if(get&&path.startsWith(base+'/static/')){
      const key=path.slice((base+'/static/').length)
      if(!/^[a-z0-9_.\/-]+$/i.test(key)||key.includes('..')||key.startsWith('/'))miss()
      if(key.startsWith('reader/'))res.setHeader('Cache-Control','public, max-age=86400')
      return serve(req,res,join(root,'static',key))
    }
    if(path!==api&&!path.startsWith(api+'/'))miss()
    if(path===api+'/v1'||path.startsWith(api+'/v1/'))return studentApi(req,res,url)
    if(!get&&req.headers.origin!==origin)fail(403,'Origin mismatch.')
    if(req.headers['sec-fetch-site']==='cross-site')fail(403,'Sign in on Mini SAT.')
    const endpoint=path.slice(api.length)
    if(endpoint==='/auth'&&method==='POST')return json(res,await auth.handle(req,res,await read(req,4096)))
    const user=auth.current(req)
    if(endpoint==='/session'&&get)return json(res,{account:profile(user)})
    if(!user)fail(401,'Sign in required.')
    if(req.headers['x-practice-scope']!==user.id)fail(409,'Your account has changed. Reload the page.')
    const checked=async(max=4096,pdf=false)=>{
      const value=await read(req,max,pdf)
      if(auth.current(req)?.id!==user.id)fail(401,'Please sign in again.')
      return value
    }
    if(endpoint===''&&(get||method==='POST')){
      const body=get?null:await checked()
      return json(res,practice(db,user.id,bank.get(),body))
    }
    if(endpoint==='/bank'&&get)return serve(req,res,bank.locate(url.searchParams.get('file')))
    if(endpoint==='/markdown'&&get)return json(res,bank.markdown(url.searchParams.get('item'),url.searchParams.get('attempt'),user.id))
    if(endpoint==='/password'&&method==='POST')return json(res,await auth.change(req,res,user,await checked()))
    if((endpoint==='/username'||endpoint==='/recovery')&&method==='POST')
      return json(res,await auth.change(req,res,user,await checked(),false,endpoint.slice(1)))
    if(!user.admin)fail(403,'Administrator access required.')
    if(endpoint==='/markdown'&&method==='POST')return json(res,bank.publishMarkdown((await checked(13*1024*1024)).items))
    if(endpoint==='/reset'&&method==='POST')return json(res,auth.reset((await checked()).code))
    if(endpoint==='/admin'){
      if(get)return json(res,roster(db,bank.get()))
      if(method==='POST')return json(res,bank.publish(await checked(800000)))
      if(method==='PUT'){
        if(uploading)fail(429,'Another upload is in progress.')
        uploading=true
        try{return json(res,bank.stage(url.searchParams.get('file'),await checked(32*1024*1024,true)))}
        finally{uploading=false}
      }
    }
    miss()
  }
  const server=createServer({requestTimeout:95000,headersTimeout:10000},(req,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('X-Robots-Tag','noindex, nofollow')
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' blob: data:; img-src 'self' blob: data:; worker-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'")
    route(req,res).catch(e=>{
      if(res.headersSent)return res.destroy()
      if(e.status>=400&&e.status<600)return json(res,{message:e.message},e.status)
      console.error('Mini SAT request failed',e.code||e.name)
      json(res,{message:'Service unavailable. Please try again.'},500)
    })
  })
  return {server,db,close:()=>db.close()}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  process.umask(0o077)
  const production=process.env.LISTEN_FDS==='1'&&Number(process.env.LISTEN_PID)===process.pid
  const config=settings(production)
  const service=createService(config)
  if(production)service.server.listen({fd:3})
  else service.server.listen(config.port,'127.0.0.1',()=>console.log('Mini SAT '+config.origin+'/minisat'))
  process.on('SIGTERM',()=>service.server.close(()=>service.close()))
}
