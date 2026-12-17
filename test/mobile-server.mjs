// Isolated loopback server for iOS tests. No production configuration or data paths.
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createService} from '../server.mjs'
import {createBank} from '../bank.mjs'

const dataDir=mkdtempSync(join(tmpdir(),'minisat-mobile-'))
const origin='http://127.0.0.1:5191'
const {db,server,close}=createService({
  dataDir,origin,secure:false,
  publicApi:process.env.MINISAT_PUBLIC_API_URL || 'https://school.example/english/api/v1/'
})
const bank=createBank(db,join(dataDir,'files'))
const items=[]
const birds=['herons','gulls','ravens','sandpipers','swallows','finches','sparrows','warblers']
for(let i=0;i<42;i++){
  const n=i+3
  const bird=birds[i%birds.length]
  items.push({
    part:'rw',
    prompt:'For '+n+' weeks, volunteers counted '+bird+' along the coast. The number of birds stayed the same, but their feeding grounds shifted toward the river mouth.\n\n**Which statement best summarizes the observations?**\n\nA. More birds arrived each week.\n\nB. The birds changed where they fed.\n\nC. The river began to dry up.\n\nD. The volunteers counted several species.',
    key:String.fromCharCode(66),
    explanation:'The count stayed constant. The shift toward the river mouth describes a change in **location**, without an increase in the number of birds.'
  })
  items.push({
    part:'math',prompt:'A line passes through the two points in the table.\n\n| $x$ | $y$ |\n|---|---|\n| 0 | 2 |\n| 2 | '+(n+2)+' |\n\nIf the equation of the line is $y=mx+2$, what is the value of $m$?',
    key:String(n/2),explanation:'Divide the change in $y$ by the change in $x$.\n\n$m=\\frac{'+(n+2)+'-2}{2-0}=\\frac{'+n+'}{2}='+n/2+'$'
  })
}
bank.publishMarkdown(items)
server.listen(5191,'127.0.0.1',()=>console.log('Synthetic test service ready at '+origin+'/minisat'))
function stop(){
  server.close(()=>{close();rmSync(dataDir,{recursive:true,force:true})})
  server.closeIdleConnections()
}
process.once('SIGINT',stop)
process.once('SIGTERM',stop)
