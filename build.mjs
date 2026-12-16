import {build} from 'esbuild'
import {cpSync,copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
mkdirSync('dist/static',{recursive:true})
for(const name of ['ridge.svg','favicon.svg'])copyFileSync('public/'+name,'dist/static/'+name)
const reader='dist/static/reader/'
mkdirSync(reader,{recursive:true})
for(const name of ['pdf.min.mjs','pdf.worker.min.mjs'])copyFileSync('node_modules/pdfjs-dist/build/'+name,reader+name)
for(const name of ['LICENSE','standard_fonts','wasm'])cpSync('node_modules/pdfjs-dist/'+name,reader+name,{recursive:true})
copyFileSync('index.html','dist/index.html')
cpSync('node_modules/katex/dist/fonts','dist/static/fonts',{recursive:true})
copyFileSync('node_modules/katex/dist/katex.min.css','dist/static/katex.min.css')
await build({entryPoints:['app/main.jsx'],bundle:true,jsx:'automatic',target:'es2022',format:'esm',minify:true,
  legalComments:'eof',external:['/minisat/static/*'],define:{'process.env.NODE_ENV':'"production"'},outfile:'dist/static/app.js'})
const credits=['react','react-dom','lucide-react','scheduler','katex','markdown-it'].map(p=>p+'\n'+readFileSync('node_modules/'+p+'/LICENSE','utf8'))
writeFileSync('dist/static/notices.txt',credits.join('\n\n'))
