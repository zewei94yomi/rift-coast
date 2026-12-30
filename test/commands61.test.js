import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {setImmediate as next, setTimeout as sleep} from 'node:timers/promises'
import {createLanServer} from '../server.js'
import {LanClient} from '../public/net.js'
import {canPlace, defFor} from '../public/sim.js'

// Only advance the simulation clock manually. Orders, validation and the
// per-player filtered views still go through the live HTTP server.
async function room(t) {
  let tick
  const timer=t.mock.method(globalThis,'setInterval',fn=>{
    tick=fn
    return {unref(){}}
  })
  const server=createLanServer()
  timer.mock.restore()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port
  const clients=Array.from({length:4},()=>{
    const p=new LanClient({base,onState:g=>p.game=g})
    return p
  })
  t.after(async()=>{
    await Promise.all(clients.map(c=>c.leave()))
    const closed=once(server,'close')
    server.close()
    server.closeAllConnections()
    await closed
  })
  const [host,leaving,ally,rival]=clients
  const {code}=await host.create({mode:'custom'})
  for(const p of [leaving,ally,rival])await p.join(code)
  await leaving.leave()
  await host.configure({team:2,seed:8})
  await ally.configure({team:2,faction:'soviet'})
  await rival.configure({team:1,faction:'allies'})
  await host.start()
  async function advance(seconds) {
    const until=(host.game?.time||0)+seconds-.001
    for(let i=0;i<Math.round(seconds*20);i++){
      tick()
      if(i%6===5)await next()
    }
    const limit=Date.now()+4000
    while([host,ally,rival].some(p=>!p.game || p.game.time<until)){
      if(Date.now()>limit)assert.fail('LAN snapshots did not reach time '+until)
      await sleep(10)
    }
  }
  await advance(0)
  // P3 is army 1 on team C. No part of the order may trust seat=army=team.
  assert.deepEqual(host.game.seats,[0,2,3])
  assert.deepEqual(host.game.teams,[2,2,1])
  assert.equal(ally.info.owner,1)
  return {host,ally,rival,advance}
}

const own=(p,type)=>p.game.entities.find(e=>e.owner===p.info.owner && e.type===type)
const find=(p,id)=>p.game.entities.find(e=>e.id===id)

test('LAN force attack is explicit and uses only the issuing army’s weapons, with no kill or rank credit',async t=>{
  const {host,ally,rival,advance}=await room(t)
  const tank=own(host,'tank'), rifle=own(host,'rifle'), hq=own(host,'hq')
  const force={kind:'forceAttack',ids:[tank.id],target:rifle.id}
  assert.equal(await host.send({...force,kind:'attack'}),false)
  assert.equal(await host.send({...force,kind:'attack',force:true}),false)
  assert.equal(await host.send({...force,target:tank.id}),false)
  assert.equal(await host.send({...force,target:own(ally,'rifle').id}),true)
  assert.equal(await host.send({...force,target:own(ally,'hq').id}),true)
  assert.equal(await host.send({kind:'stop',ids:[tank.id]}),true)
  assert.equal(await host.send({...force,target:undefined}),false)
  assert.equal(await host.send({...force,target:String(rifle.id)}),false)
  assert.equal(await ally.send(force),false)
  assert.equal(await rival.send(force),false)
  await advance(.2)
  assert.equal(find(host,rifle.id).hp,rifle.hp)

  // The target can be part of a box selection. Only the other unit fires.
  assert.equal(await host.send({...force,ids:[tank.id,rifle.id]}),true)
  await advance(.2)
  assert.ok(find(host,rifle.id).hp<rifle.hp)
  assert.equal(find(host,rifle.id).order,'guard')
  assert.equal(find(ally,rifle.id).hp,find(host,rifle.id).hp)
  assert.equal(find(rival,rifle.id),undefined)
  await advance(5)
  assert.equal(find(host,rifle.id),undefined)
  assert.equal(find(ally,rifle.id),undefined)
  assert.equal(find(host,tank.id).hp,tank.hp)
  assert.equal(find(host,tank.id).rank,0)
  assert.equal(host.game.players[0].stats.destroyed,0)
  assert.equal(host.game.players[0].stats.lost,1)

  assert.equal(await host.send({...force,target:hq.id}),true)
  await advance(2)
  const damaged=find(host,hq.id).hp
  assert.ok(damaged<hq.hp)
  assert.equal(await host.send({kind:'stop',ids:[tank.id]}),true)
  await advance(2)
  assert.equal(find(host,hq.id).hp,damaged)
})

function barracksSite(p) {
  const hq=own(p,'hq')
  for(let x=hq.x-6;x<=hq.x+6;x++)for(let y=hq.y-6;y<=hq.y+6;y++){
    if(canPlace(p.game,p.info.owner,'barracks',x,y))return {x,y}
  }
  assert.fail('No clear site by HQ')
}

test('LAN allies share placement reach but keep ownership, technology and power separate',async t=>{
  const {host,ally,rival,advance}=await room(t)
  const owner=ally.info.owner, before=ally.game.players[owner].used
  assert.equal(await ally.send({kind:'build',type:'barracks'}),true)
  await advance(8)
  const friendly=barracksSite(host), hostile=barracksSite(rival)
  const base=own(ally,'hq')
  assert.ok(Math.hypot(base.x-friendly.x,base.y-friendly.y)>50)
  assert.equal(canPlace(ally.game,owner,'barracks',friendly.x,friendly.y),true)
  assert.equal(canPlace(ally.game,owner,'barracks',hostile.x,hostile.y),false)
  assert.equal(await ally.send({kind:'place',...hostile}),false)
  assert.equal(await ally.send({kind:'place',...friendly}),true)
  await advance(.2)
  const site=own(ally,'barracks'), d=defFor(ally.game,owner,'barracks')
  assert.deepEqual({x:site.x,y:site.y},friendly)
  assert.equal(site.hp,d.hp)
  assert.equal(find(host,site.id).owner,owner)
  assert.equal(ally.game.players[owner].used,before-d.power)
  assert.equal(host.game.players[0].stats.built,0)
  assert.equal(ally.game.players[owner].stats.built,1)
  assert.equal(await host.send({kind:'forceAttack',ids:[own(host,'tank').id],target:site.id}),true)
  assert.equal(await host.send({kind:'sell',ids:[site.id]}),false)
  assert.equal(await host.send({kind:'train',type:'rifle'}),false)
  assert.equal(await ally.send({kind:'train',type:'rifle'}),true)
})

test('LAN production exits are private, respect seat ownership and can switch across allied bases',async t=>{
  const {host,ally,advance}=await room(t)
  const owner=ally.info.owner
  for(const near of [ally,host]){
    assert.equal(await ally.send({kind:'build',type:'barracks'}),true)
    await advance(8)
    assert.equal(await ally.send({kind:'place',...barracksSite(near)}),true)
    await advance(.2)
  }
  const exits=ally.game.entities.filter(e=>e.owner===owner&&e.type==='barracks')
  assert.equal(exits.length,2)
  const site=exits[1]
  const order={kind:'primary',ids:[site.id]}
  assert.equal(await host.send(order),false)
  assert.equal(await ally.send({kind:'train',type:'rifle'}),true)
  assert.equal(await ally.send(order),true)
  await advance(.2)
  assert.equal(ally.game.players[owner].primary.barracks,site.id)
  assert.equal(host.game.players[owner].primary,undefined)
  await advance(3)
  assert.ok(ally.game.entities.some(u=>u.owner===owner&&u.type==='rifle'&&Math.hypot(u.x-site.x,u.y-site.y)<5))
})

test('LAN wall orders preserve single mode, validate the quote and settle each extra section once',async t=>{
  const {host,ally,advance}=await room(t),g=host.game
  const me=host.info.owner,p=()=>host.game.players[me],hq=own(host,'hq')
  assert.equal(await host.send({kind:'stop',ids:[own(host,'harvester').id]}),true)
  let start
  for(let y=Math.floor(hq.y)-7;y<hq.y+7&&!start;y++)for(let x=Math.floor(hq.x)-7;x<hq.x+7;x++){
    if([0,1,2,3,4,5,6].every(i=>canPlace(g,me,'wall',x+i+.5,y+.5))){start={x:x+.5,y:y+.5};break}
  }
  assert.ok(start)
  const initial=p().money
  const place=(i,params)=>host.send({kind:'place',queue:'defense',x:start.x+i,y:start.y,...params})
  for(const offset of [0,6,3]){
    assert.equal(await host.send({kind:'build',type:'wall'}),true)
    await advance(1.2)
    if(offset===3){
      assert.equal(await place(3,{single:'yes'}),false)
      assert.equal(await place(3,{wallLinks:'0000'}),false)
      assert.equal(await place(3,{wallLinks:'2200'}),true)
    }else assert.equal(await place(offset,{single:true,wallLinks:'0000'}),true)
    await advance(.2)
  }
  assert.equal(p().money,initial-385)
  for(const client of [host,ally])assert.equal(client.game.entities.filter(e=>e.owner===me&&e.type==='wall').length,7)
})

test('LAN burst purchases report exact shortfalls for the refused items without charging twice',async t=>{
  const {host,advance}=await room(t)
  const owner=host.info.owner
  assert.equal(await host.send({kind:'stop',ids:[own(host,'harvester').id]}),true)
  assert.equal(await host.send({kind:'build',type:'barracks'}),true)
  await advance(8)
  assert.equal(await host.send({kind:'place',...barracksSite(host)}),true)
  await advance(.2)
  const {money}=host.game.players[owner],orders=[],errors=[]
  host.onError=(err,cmd)=>errors.push([cmd.type,err])
  let left=money
  for(const [type,kind] of [['refinery','build'],['rifle','train']]){
    const {cost}=defFor(host.game,owner,type)
    while(left>=cost){orders.push({kind,type});left-=cost}
  }
  const extra=[{kind:'train',type:'rifle'},{kind:'build',type:'refinery'}]
  const replies=await Promise.all([...orders,...extra].map(order=>host.send(order)))
  assert.deepEqual(replies,[...orders.map(()=>true),false,false])
  assert.deepEqual(errors,extra.map(({type})=>{
    const d=defFor(host.game,owner,type)
    return [type,'资金不足 · '+d.name+'还差 $'+(d.cost-left)]
  }))
  await advance(.2)
  assert.equal(host.game.players[owner].money,left)
})

test('LAN allies can sponsor repair without affecting the owner’s funds or cancelling on duplicate clicks',async t=>{
  const {host,ally,rival,advance}=await room(t)
  const tank=own(host,'tank'),base=own(host,'hq')
  await host.send({kind:'forceAttack',ids:[tank.id],target:base.id})
  await advance(1.6)
  await host.send({kind:'stop',ids:[tank.id]})
  await advance(.4)
  const order={kind:'repair',ids:[base.id],active:true}
  const before=find(ally,base.id).hp
  assert.ok(before<defFor(host.game,0,'hq').hp)
  const wallet=p=>p.game.players[p.info.owner].money
  const cash=[wallet(host),wallet(ally)]
  assert.equal(await rival.send(order),false)
  assert.equal(await ally.send({...order,active:'no'}),false)
  assert.equal(await ally.send(order),true)
  assert.equal(await ally.send(order),true)
  await advance(.2)
  assert.equal(find(host,base.id).hp,before+16)
  assert.equal(wallet(host),cash[0])
  assert.ok(wallet(ally)<cash[1])
  assert.equal(await ally.send({...order,active:false}),true)
  await advance(.6)
  assert.equal(find(ally,base.id).hp,before+16)
  assert.equal(find(host,base.id).repairing,false)
})
