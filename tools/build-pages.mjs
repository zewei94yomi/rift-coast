// Build a static release from the game entry point. Never copy the project root.
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,readdirSync,writeFileSync,existsSync,lstatSync,unlinkSync} from 'node:fs'
import {join,sep,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {recordings} from '../public/callbook.js'

const root=fileURLToPath(new URL('../',import.meta.url)),source=join(root,'public'),dist=join(root,'dist')
const files=[],modules=new Set(),output=new Map()
const sha=bytes=>'sha256-'+createHash('sha256').update(bytes).digest('base64')
function emit(path,bytes){
  output.set(path,bytes)
  files.push({path,size:bytes.length,integrity:sha(bytes)})
}
function load(path){
  const input=join(source,path)
  if(!lstatSync(input).isFile())throw Error('Expected a regular source file at '+path)
  const bytes=readFileSync(input)
  emit(path,bytes)
  return bytes
}
function addModule(name){
  if(modules.has(name))return
  modules.add(name)
  const code=load(name).toString()
  for(const [,dependency] of code.matchAll(/(?:\bfrom|\bimport)\s*['"]\.\/([\w-]+\.js)['"]/g))addModule(dependency)
}

let html=readFileSync(join(source,'index.html'),'utf8')
addModule('app.js')
for(const [,name] of html.matchAll(/<link rel="stylesheet" href="([\w-]+\.css)"/g))load(name)
load('game.webmanifest')
for(const folder of ['assets','assets/insignia','assets/audio','assets/story']){
  if(!lstatSync(join(source,folder)).isDirectory())throw Error('Invalid source '+folder)
  for(const filename of readdirSync(join(source,folder)).sort()){
    if(!/^[\w-]+\.(?:svg|png|webp|wav)$|^machines[\w-]*\.json$|^license\.txt$/.test(filename))continue
    if(folder==='assets/audio'&&['soviet.wav','allies.wav','field.wav'].includes(filename))continue
    load(folder+'/'+filename)
  }
}
if(!lstatSync(join(source,'assets/radio')).isDirectory())throw Error('Invalid voice directory')
for(const role of Object.keys(recordings).sort()){
  if(!/^[\w-]+$/.test(role))throw Error('Unknown voice key')
  load('assets/radio/'+role+'.mp3')
}

const preload=Array.from(modules).map(m=>'<link rel="modulepreload" href="'+m+'">').join('\n  ')
const megabytes=Math.ceil(files.reduce((sum,f)=>sum+f.size,0)/1000000)
html=html.replace('<link rel="preload" href="assets/portraits.webp" as="image">',preload+'\n  <link rel="preload" href="assets/portraits.webp" as="image" fetchpriority="high">')
  .replace('  <script src="assets/qrcode.js" defer></script>\n','')
  .replace('局域网联机','离线与联机')
  .replace('系统就绪','正在载入')
  .replace('<nav>','<nav inert>')
  .replace('<span>剧情战役</span>','<span>正在载入</span>')
const worker=readFileSync(join(root,'tools/pages-worker.js'))
const version=createHash('sha256').update(html).update(worker).update(JSON.stringify(files)).digest('hex').slice(0,24)
html=html.replace('<html lang="zh-CN">','<html lang="zh-CN" data-pack="'+version+'" data-megabytes="'+megabytes+'">')
emit('index.html',Buffer.from(html))
output.set('.nojekyll','')
output.set('sw.js',worker)
output.set('offline-pack.json',JSON.stringify({version,files}))

// Rebuild in place only when dist is our own generated directory. Refuse
// symlinks, extra files, or unrelated content rather than publishing them.
if(existsSync(dist)){
  if(!lstatSync(dist).isDirectory())throw Error('Invalid dist directory')
  const existing=readdirSync(dist,{recursive:true,withFileTypes:true})
  if(existing.length){
    const previous=JSON.parse(readFileSync(join(dist,'offline-pack.json')))
    const allowed=new Set(['.nojekyll','offline-pack.json','sw.js',...previous.files.map(f=>f.path)])
    for(const entry of existing){
      const full=join(entry.parentPath,entry.name)
      const key=full.slice(dist.length+1).split(sep).join('/')
      if(!entry.isDirectory()&&(!entry.isFile()||!allowed.has(key)))throw Error('Unexpected entry in dist: '+key)
    }
    // Only discard obsolete assets from the previous generated manifest.
    for(const entry of existing){
      const full=join(entry.parentPath,entry.name)
      const key=full.slice(dist.length+1).split(sep).join('/')
      if(entry.isFile()&&!output.has(key))unlinkSync(full)
    }
  }
}
for(const [path,data] of output){
  const target=join(dist,path)
  mkdirSync(dirname(target),{recursive:true})
  writeFileSync(target,data)
}
console.log('GitHub Pages · dist/ · '+files.length+' game files · '+megabytes+' MB · '+version)
