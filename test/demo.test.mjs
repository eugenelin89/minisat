import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'
import {createService} from '../server.mjs'
import {openDemo} from '../ops/demo.mjs'

const origin='https://example.org'
const prefix='/ministudy/demo'
const source=['Reading and Writing','Math'].flatMap(part=>Array.from({length:8},(_,i)=>
  '### '+part+' '+(i+1)+'\n\nFixture '+i+'\n\n**Answer** A\n\n**Explanation**\n\nExample '+i)).join('\n\n')

test('demo isolation, private account boundaries, fixed catalog and API paths',async t=>{
  const root=mkdtempSync(join(tmpdir(),'demo-test-'))
  const data=join(root,'demo')
  const live=createService({dataDir:join(root,'site'),origin})
  const demo=openDemo(data,origin,source)
  t.after(async()=>{
    for(const service of [demo,live]){
      if(service.server.listening)await new Promise(done=>service.server.close(done))
      service.close()
    }
    rmSync(root,{recursive:true,force:true})
  })
  async function start(service){
    service.server.listen(0,'127.0.0.1')
    await once(service.server,'listening')
    return 'http://127.0.0.1:'+service.server.address().port
  }
  const a=await start(live), b=await start(demo), api=b+prefix+'/api/v1/'
  assert.equal((await fetch(a+prefix+'/api/v1/')).status,404)
  for(const path of ['/minisat/api/admin','/minisat/api/v1/','/ministudy/api/v1/',prefix+'/api/admin',prefix+'/practice.md'])
    assert.equal((await fetch(b+path)).status,404)
  for(const suffix of ['','/']){
    const page=await fetch(b+prefix+suffix)
    assert.equal(page.status,200)
    assert.match(await page.text(),/ministudy\/demo\/static\/demo\.js/)
  }
  assert.deepEqual(await (await fetch(api)).json(),{version:'v1',apiBaseURL:origin+prefix+'/api/v1/',openapi:prefix+'/api/v1/openapi.yaml'})
  assert.match(await (await fetch(api+'openapi.yaml')).text(),/ministudy\/demo\/api\/v1/)
  assert.equal((await fetch(api+'me')).status,401)
  const password=randomBytes(18).toString('hex')
  const session=await fetch(api+'accounts',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({username:'DemoStudent',password,confirmPassword:password})})
  assert.equal(session.status,201)
  assert.equal(session.headers.get('location'),prefix+'/api/v1/me')
  const headers={Authorization:'Bearer '+(await session.json()).accessToken}
  const tests=await (await fetch(api+'tests',{headers})).json()
  assert.deepEqual([tests.tests.length,tests.rw,tests.math],[1,8,8])
  assert.equal((await fetch(a+'/ministudy/api/v1/me',{headers})).status,401)
  for(const table of ['users','markdown_items','question_batches','logins'])
    assert.equal(live.db.prepare('SELECT count(*) AS n FROM '+table).get().n,0)
  assert.throws(()=>openDemo(data,origin,source.replace('Fixture 0','Changed')),/Unexpected demo catalog/)
  assert.throws(()=>openDemo(data,origin,source+source),/unique/)
  const restart=openDemo(data,origin,source)
  try{assert.equal(restart.db.prepare('SELECT count(*) AS n FROM question_batches').get().n,1)}
  finally{restart.close()}
})
