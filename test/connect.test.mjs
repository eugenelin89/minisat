import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {publicAddress} from '../settings.mjs'
import {createService} from '../server.mjs'
import {drawQR} from '../app/qr.js'
test('public API uses configured origin and optional proxy prefix',()=>{
  const home='https://school.example'
  assert.equal(publicAddress(home),home+'/minisat/api/v1/')
  assert.equal(publicAddress(home,'https://campus.example:8443/class/v1//'),'https://campus.example:8443/class/v1/')
  for(const value of ['http://school.example','https://name:pw@example.org','file:/x','https://example.org/?token','https://example.org/#x']){
    assert.throws(()=>publicAddress(home,value))
  }
})
test('QR uses an opaque white four-module quiet zone and integer scaling',()=>{
  const boxes=[]
  const canvas={getContext(){return {fillRect(...rect){boxes.push([this.fillStyle,...rect])}}}}
  drawQR(canvas,'https://class.example/exams/api/v1/')
  assert.equal(canvas.width,canvas.height)
  assert.ok(canvas.width>=1200)
  assert.deepEqual(boxes.shift(),['#fff',0,0,canvas.width,canvas.height])
  for(const [color,x,y,w,h] of boxes){
    assert.equal(color,'#081e30')
    assert.equal(w,h)
    assert.ok(x>=4*w&&y>=4*w&&x+w<=canvas.width-4*w&&y+w<=canvas.height-4*w)
  }
  assert.throws(()=>drawQR(canvas,'https://bad.example/?token=x'))
})
test('discovery ignores request host and public pages need no student session',async t=>{
  const dataDir=mkdtempSync(join(tmpdir(),'connect-test-'))
  const origin='https://school.example',publicApi='https://practice.example/class/v1/'
  const {server,close}=createService({dataDir,origin,publicApi})
  t.after(async()=>{await new Promise(done=>server.close(done));close();rmSync(dataDir,{recursive:true,force:true})})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const home='http://127.0.0.1:'+server.address().port+'/minisat/'
  const info=await fetch(home+'api/v1/',{headers:{'x-forwarded-host':'other.example'}})
  assert.deepEqual(await info.json(),{version:'v1',openapi:'/minisat/api/v1/openapi.yaml',apiBaseURL:publicApi})
  for(const name of ['connect','privacy','support']){
    const response=await fetch(home+name)
    assert.equal(response.status,200)
    assert.equal(response.headers.get('set-cookie'),null)
    assert.match(await response.text(),/Mini SAT/)
  }
})
