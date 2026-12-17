import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'

// Never derive a sign-in destination from a request's Host or forwarding headers.
export function publicAddress(origin,override,secure=true){
  const raw=override??(origin+'/minisat/api/v1/')
  const url=new URL(raw)
  if((url.protocol!=='https:'&&(secure||url.protocol!=='http:'))||
     url.username||url.password||/[?#@\\\s]/.test(raw)||url.href.length>1800)
    throw Error('Use a public HTTPS API URL without credentials, query or fragment.')
  url.pathname=url.pathname.replace(/\/+$/,'')+'/'
  return url.href
}

export function settings(production=false){
  if(production){
    const origin=readFileSync(new URL('./origin.txt',import.meta.url),'utf8').trim()
    const url=new URL(origin)
    if(url.protocol!=='https:'||url.origin!==origin)throw Error('Set origin.txt to your HTTPS origin without a path or trailing slash.')
    return {dataDir:'/var/lib/minisat',secure:true,origin,publicApi:process.env.MINISAT_PUBLIC_API_URL}
  }
  const port=Number(process.env.PORT||5187)
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT')
  return {dataDir:resolve(process.env.MINISAT_DATA||'local-data'),secure:false,publicApi:process.env.MINISAT_PUBLIC_API_URL,origin:'http://127.0.0.1:'+port,port}
}
