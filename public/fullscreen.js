// Keep the request inside the user gesture. A macOS browser in window
// fullscreen may still expose tabs, so don't infer API state from a media query.
export const isFull=()=>!!(document.fullscreenElement||document.webkitFullscreenElement)
export const isAppleDesktop=()=>/Mac/i.test(navigator.platform)&&navigator.maxTouchPoints<2
export const isAppleMobile=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||/Mac/i.test(navigator.platform)&&navigator.maxTouchPoints>1
let pending=false

export async function toggleScreen(fallback){
  if(pending)return
  const doc=document, root=doc.documentElement
  pending=true
  let timeout
  try{
    if(isFull()){
      await (doc.exitFullscreen||doc.webkitExitFullscreen).call(doc)
      return
    }
    const request=root.requestFullscreen||root.webkitRequestFullscreen
    if(!request)return fallback('浏览器未提供网页全屏')
    if(doc.fullscreenEnabled===false)return fallback('浏览器或嵌入窗口未开放全屏权限')
    const deadline=new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('timeout')),3000)})
    let result
    try{result=request.call(root,{navigationUI:'hide'})}
    catch {result=request.call(root)}
    if(result?.then)await Promise.race([result,deadline])
    if(!isFull())await new Promise(r=>setTimeout(r,450))
    if(!isFull())return fallback('未能进入网页全屏')
    if(matchMedia('(any-pointer: coarse)').matches){
      try{screen.orientation?.lock?.('landscape')?.catch(()=>{})}catch{}
    }
  }catch(err){
    if(!isFull())fallback(err.name==='NotAllowedError'?'浏览器拒绝了全屏请求':'全屏请求未成功')
  }finally{clearTimeout(timeout);pending=false}
}
