import {test} from 'node:test'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {portrait} from '../public/portraits.js'
import {DEFS} from '../public/sim.js'
import {MINIATURES,muzzle} from '../public/sprites.js'

const dir=new URL('../public/assets/',import.meta.url)
const sheets=readdirSync(dir).filter(name=>/^machines.*\.json$/.test(name))
function size(name){
  const bytes=readFileSync(new URL(name,dir))
  assert.equal(bytes.toString('ascii',0,4),'RIFF')
  assert.equal(bytes.toString('ascii',8,16),'WEBPVP8X')
  assert.equal(bytes.readUInt32LE(4)+8,bytes.length)
  return [1+bytes.readUIntLE(24,3),1+bytes.readUIntLE(27,3)]
}

test('all baked poses and cast shadows are inside phone-safe texture bounds',()=>{
  const poses=new Set()
  assert.equal(sheets.length,19)
  for(const name of sheets){
    const [width,height]=size(name.replace('.json','.webp'))
    assert.ok(width<=4096&&height<=4096,name)
    const data=JSON.parse(readFileSync(new URL(name,dir)))
    for(const [key,f] of Object.entries(data)){
      assert.ok(!poses.has(key),key)
      poses.add(key)
      assert.ok(f.w>0&&f.h>0&&f.sw>0&&f.sh>0,key)
      for(const [u,v,w,h] of [[f.u,f.v,f.w0,f.h0],[f.su,f.sv,f.sw0,f.sh0]]){
        assert.ok(w>0&&h>0&&u>=1&&v>=1&&u+w<width&&v+h<height,key)
      }
    }
  }
  assert.deepEqual(size('miniatures.webp'),[8*224,10*160])
  assert.ok(MINIATURES.length<=40)
})

test('every playable type has matching meshes in each livery, including moving and loaded variants',()=>{
  const entries=new Map()
  for(const filename of sheets){
    for(const [key,f] of Object.entries(JSON.parse(readFileSync(new URL(filename,dir))))){
      const [side,type,color,dir,variant,version]=key.split('/')
      assert.equal(version,'10',key)
      if(['dish','arrayPanel','relay'].includes(type))continue
      const kind=type==='sniper-field'&&side==='soviet'?'mortar':type.replace(/-field$|-1x1$/,'')
      const id=[side,kind,+dir,+variant].join('/')
      const mesh=entries.get(id)||new Map()
      mesh.set(color,[f.x,f.y,f.w,f.h,f.w0,f.h0])
      entries.set(id,mesh)
    }
  }
  for(const [id,mesh] of entries){
    assert.equal(mesh.size,4,id)
    for(const shape of mesh.values())assert.deepEqual(shape,mesh.get('#28c8db'),id)
  }
  for(const [type,d] of Object.entries(DEFS)){
    for(const faction of ['allies','soviet']){
      if(d.faction&&faction!==d.faction)continue
      const facings=d.kind==='unit'?16:['turret','flak'].includes(type)?24:1
      const poses=d.infantry?[0,1,-1]:['transport','harvester'].includes(type)?[0,1,2]:[0]
      for(let n=0;n<facings;n++)for(const pose of poses){
        const key=[faction,type,n,pose].join('/')
        assert.ok(entries.has(key),key)
        const p=muzzle(type,n*2*Math.PI/facings,faction==='soviet')
        assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y),key)
      }
    }
  }
})

test('magnetic tank discharge is anchored on the coil in all directions and liveries',()=>{
  const frames=JSON.parse(readFileSync(new URL('machines-tesla.json',dir)))
  assert.equal(Object.keys(frames).length,64)
  for(const [key,f] of Object.entries(frames)){
    const [faction,type,,sector]=key.split('/')
    assert.equal(faction,'soviet')
    assert.equal(type,'teslaTank')
    const [kind,x,y,tips]=f.fx[0]
    assert.equal(kind,'inductor')
    const tip=muzzle(type,+sector*Math.PI/8,true)
    assert.ok(tip.x===x&&tip.y===y,key)
    assert.equal(tips.length,2)
    for(const [u,v] of [[x,y],...tips]){
      assert.ok(u>=f.x&&u<f.x+f.w&&v>=f.y&&v<f.y+f.h,key)
    }
  }
  assert.match(portrait('teslaTank','soviet'),/assets\/tesla\.webp/)
  assert.equal(readFileSync(new URL('tesla.webp',dir)).toString('ascii',8,12),'WEBP')
})
