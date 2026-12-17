import qrcode from 'qrcode-generator'

// The server serializes URLs to ASCII (including punycode and percent escapes).
export function drawQR(canvas,value){
  const url=new URL(value)
  if(url.href!==value||!/^https?:$/.test(url.protocol)||url.username||url.password||/[?#@]/.test(value))
    throw Error('Check the public API URL in the server configuration.')
  const qr=qrcode(0,'M')
  qr.addData(value,'Byte')
  qr.make()
  const n=qr.getModuleCount(),scale=Math.max(8,Math.ceil(1200/(n+8)))
  canvas.width=canvas.height=(n+8)*scale
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle='#081e30'
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    if(qr.isDark(y,x))ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale)
  }
}
