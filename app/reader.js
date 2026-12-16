let reader
export async function pdf(data){
  if(!reader){
    const path='/minisat/static/reader/pdf.min.mjs'
    reader=await new Promise((resolve,reject)=>{
      const script=document.createElement('script')
      script.type='module'
      script.src=path
      script.onload=()=>resolve(globalThis.pdfjsLib)
      script.onerror=reject
      document.head.appendChild(script)
    })
    reader.GlobalWorkerOptions.workerSrc='/minisat/static/reader/pdf.worker.min.mjs'
  }
  return reader.getDocument({data:new Uint8Array(data),isEvalSupported:false,enableXfa:false,
    standardFontDataUrl:location.origin+'/minisat/static/reader/standard_fonts/',wasmUrl:location.origin+'/minisat/static/reader/wasm/'}).promise
}
