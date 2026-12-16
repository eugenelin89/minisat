import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'

export function settings(production=false){
  if(production){
    const origin=readFileSync(new URL('./origin.txt',import.meta.url),'utf8').trim()
    const url=new URL(origin)
    if(url.protocol!=='https:'||url.origin!==origin)throw Error('Set origin.txt to your HTTPS origin without a path or trailing slash.')
    return {dataDir:'/var/lib/minisat',secure:true,origin}
  }
  const port=Number(process.env.PORT||5187)
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT')
  return {dataDir:resolve(process.env.MINISAT_DATA||'local-data'),secure:false,origin:'http://127.0.0.1:'+port,port}
}
