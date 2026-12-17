import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {identity,parseMarkdown} from '../app/markdown.js'
import {createBank} from '../bank.mjs'
import {createService} from '../server.mjs'

// Seed one original, private practice file. Never append to a different catalog.
export function openDemo(dataDir,origin,text){
  const items=[...parseMarkdown(text)]
  const ids=items.map(item=>createHash('sha256').update(identity(item)).digest('hex'))
  if(new Set(ids).size!==16||items.length!==16||items.filter(q=>q.part==='math').length!==8||
     items.some(q=>!q.explanation||!q.key))throw Error('Supply eight unique questions per section.')
  const service=createService({dataDir,origin,demo:true})
  try{
    const bank=createBank(service.db,join(dataDir,'files'))
    const existing=bank.get().questions
    if(existing.length&&(existing.length!==16||existing.some(q=>!ids.includes(q.id))))
      throw Error('Unexpected demo catalog. No questions added.')
    bank.publishMarkdown(items)
    return service
  }catch(error){
    service.close()
    throw error
  }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  process.umask(0o077)
  const env=process.env
  if(env.STATE_DIRECTORY!=='/var/lib/ministudy-demo'||env.LISTEN_FDS!=='1'||
     Number(env.LISTEN_PID)!==process.pid||!env.CREDENTIALS_DIRECTORY)
    throw Error('Start with the dedicated demo socket and state directory.')
  const origin=readFileSync(new URL('../origin.txt',import.meta.url),'utf8').trim()
  if(new URL(origin).origin!==origin||!origin.startsWith('https://'))throw Error('Expected an HTTPS origin.')
  const text=readFileSync(join(env.CREDENTIALS_DIRECTORY,'practice.md'),'utf8')
  const service=openDemo(env.STATE_DIRECTORY,origin,text)
  service.server.listen({fd:3})
  process.on('SIGTERM',()=>service.server.close(()=>service.close()))
}
