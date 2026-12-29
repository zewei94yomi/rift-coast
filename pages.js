// Only the static build sets data-pack. LAN sessions never use offline storage.
const {pack,megabytes}=document.documentElement.dataset
export const pagesMode=!!pack
const root=new URL('./',import.meta.url).href
const prefix='rift-coast:'+root
const name=prefix+pack
const manifest=root+'offline-pack.json'
let state='idle',progress=0

function render(){
  const button=document.getElementById('saveGame')
  if(!button)return
  button.disabled=!['idle','error'].includes(state)
  button.textContent={
    idle:'保存离线版 · 约 '+megabytes+' MB',
    busy:'正在保存 · '+progress+'%',
    ready:'已保存 · 可离线游玩',
    error:'重试保存 · 约 '+megabytes+' MB',
    unavailable:'此浏览器仅支持在线游玩'
  }[state]
  document.getElementById('saveHelp').textContent={
    idle:'保存全部关卡和音画资源，以后可在本浏览器离线打开原网址。',
    busy:'请保持此页面开启。可返回主菜单继续游玩。',
    ready:'离线时请在本设备用同一浏览器打开这个网址。清除网站数据后需要重新保存。',
    error:'保存未完成，请检查网络和可用空间后重试。已下载的文件会保留。',
    unavailable:'离线保存需要 HTTPS 和浏览器存储权限。你仍可以在线游玩。'
  }[state]
}

async function save(){
  if(state==='busy'||state==='ready')return
  state='busy'
  progress=0
  render()
  try{
    await navigator.serviceWorker.register(root+'sw.js',{scope:root,updateViaCache:'none'})
    await navigator.serviceWorker.ready
    const response=await fetch(manifest,{cache:'no-store'})
    if(!response.ok)throw Error('Offline manifest unavailable')
    const {version,files}=await response.json()
    if(version!==pack)throw Error('Release changed')
    const cache=await caches.open(name)
    let bytes=0,failed=false
    const total=files.reduce((sum,file)=>sum+file.size,0)
    async function download(){
      while(files.length&&!failed){
        const {path,integrity,size}=files.pop()
        const url=new URL(path,root).href
        if(!url.startsWith(root))throw Error('Invalid pack URL')
        if(!await cache.match(url)){
          const item=await fetch(url,{integrity,cache:'no-cache'})
          if(!item.ok)throw Error('Asset unavailable')
          await cache.put(url,item)
        }
        bytes+=size
        progress=Math.floor(bytes*100/total)
        render()
      }
    }
    try{await Promise.all([download(),download(),download()])}
    finally{failed=true}
    // Publish only complete snapshots. An interrupted update leaves the last one intact.
    const catalog=await caches.open(prefix)
    await catalog.put(manifest,new Response(pack))
    state='ready'
    for(const key of await caches.keys()){
      if(key!==name&&key.startsWith(prefix)&&/^[a-f0-9]{24}$/.test(key.slice(prefix.length)))await caches.delete(key)
    }
  }catch{if(state!=='ready')state='error'}
  render()
}

export async function showDownloads(show){
  show('downloads','离线与联机',`<h3>单人游戏</h3>
    <p>可直接玩战役和遭遇战。通关记录保存在当前浏览器。</p>
    <button class="action hot" type="button" id="saveGame" disabled>检查离线资源…</button>
    <p id="saveHelp" role="status"></p>
    <h3>局域网联机</h3>
    <p>联机需要一台房主电脑。下载项目并解压，安装 Node.js 22 或更高版本，在项目目录运行 <code>npm start</code>。</p>
    <p>所有人连接同一局域网，打开房主终端显示的网址（端口 8088），再创建或加入房间。</p>
    <a class="new-host" href="https://github.com/zewei94yomi/rift-coast" target="_blank" rel="noopener noreferrer">前往 GitHub 下载联机版</a>`)
  document.getElementById('saveGame').onclick=save
  if(state==='idle'){
    try{
      if(!navigator.serviceWorker||!window.caches)state='unavailable'
      else{
        const saved=await caches.match(manifest,{cacheName:prefix})
        if(saved&&await saved.text()===pack&&await caches.has(name)&&
          (await navigator.serviceWorker.getRegistration(root))?.scope===root)state='ready'
      }
    }catch{state='unavailable'}
  }
  render()
}
