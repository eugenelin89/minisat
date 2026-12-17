import {build} from 'esbuild'
import {cpSync,copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
mkdirSync('dist/static',{recursive:true})
for(const name of ['ridge.svg','favicon.svg'])copyFileSync('public/'+name,'dist/static/'+name)
const reader='dist/static/reader/'
mkdirSync(reader,{recursive:true})
for(const name of ['pdf.min.mjs','pdf.worker.min.mjs'])copyFileSync('node_modules/pdfjs-dist/build/'+name,reader+name)
for(const name of ['LICENSE','standard_fonts','wasm'])cpSync('node_modules/pdfjs-dist/'+name,reader+name,{recursive:true})
copyFileSync('index.html','dist/index.html')
copyFileSync('ministudy.html','dist/ministudy.html')
writeFileSync('dist/demo.html',readFileSync('ministudy.html','utf8')
  .replaceAll('/ministudy/static/','/ministudy/demo/static/').replace('ministudy.js','demo.js')
  .replace('Connect your app','Practice demo').replace('the reference practice server','the isolated practice demo'))
writeFileSync('dist/demo.yaml',readFileSync('docs/openapi.yaml','utf8')
  .replaceAll('Mini SAT','Mini Study').replaceAll('/minisat/','/ministudy/demo/'))
await build({entryPoints:['app/demo.jsx'],bundle:true,jsx:'automatic',target:'es2022',
  format:'esm',minify:true,legalComments:'eof',define:{'process.env.NODE_ENV':'"production"'},
  outfile:'dist/static/demo.js'})
writeFileSync('dist/ministudy.yaml',readFileSync('docs/openapi.yaml','utf8')
  .replaceAll('Mini SAT','Mini Study').replaceAll('/minisat/','/ministudy/'))
await build({entryPoints:['app/ministudy.jsx'],bundle:true,jsx:'automatic',target:'es2022',
  format:'esm',minify:true,legalComments:'eof',define:{'process.env.NODE_ENV':'"production"'},
  outfile:'dist/static/ministudy.js'})
cpSync('node_modules/katex/dist/fonts','dist/static/fonts',{recursive:true})
copyFileSync('node_modules/katex/dist/katex.min.css','dist/static/katex.min.css')
await build({entryPoints:['app/main.jsx'],bundle:true,jsx:'automatic',target:'es2022',format:'esm',minify:true,
  legalComments:'eof',external:['/minisat/static/*'],define:{'process.env.NODE_ENV':'"production"'},outfile:'dist/static/app.js'})
const credits=['react','react-dom','lucide-react','scheduler','katex','markdown-it'].map(p=>p+'\n'+readFileSync('node_modules/'+p+'/LICENSE','utf8'))
// Include the QR encoder's copyright and the standard MIT grant with the web notices.
const grant=readFileSync('node_modules/react/LICENSE','utf8')
const start=grant.indexOf('Permission is hereby granted')
if(start<0)throw Error('MIT license text missing')
credits.push('qrcode-generator (MIT)\nCopyright (c) 2009 Kazuhiko Arase\n\n'+grant.slice(start))
writeFileSync('dist/static/notices.txt',credits.join('\n\n'))
