import {sceneFor,chapters,fronts,carryOver} from './story.js'
import {playReel,plate} from './reel.js'
import {dispatches} from './ledger.js'

// Fictional fragments from the operators' log. The clock starts only when
// the reel finishes. Keep the captions legible with reduced motion, too.
const log={
 dunkirk:['防波堤上，船长收起了跳板。','艾琳的耳机里，两支失联小队正轮流报数。','她按住发报键，只发出一个字。等。'],
 britain:['艾琳在海图上画了九道粉笔印。下一轮，四十一道。','弟弟麦克的呼号夹在里面。「你再把茶泡浓点。我很快就到。」','她擦掉手心的粉笔灰，把最后两架飞机派向雷达站。'],
 alamein:['两年了。那盏黄铜灯的凹痕里，还有敦刻尔克的盐。','一辆油车在沙暴里反复呼叫灯塔。','「我来接你了。」艾琳听出了当年最后登船的工兵。'],
 sicily:['风把滑翔机送到了海面。橄榄树上挂满了白伞。','捡到话筒的人听不懂艾琳的英语。','他反复说着同一个数字。三。三座桥，还是三个人？'],
 normandy:['交接电台时，艾琳把那盏灯也交给了乔。','第一艘船沉下去的时候，后面的船还在向它靠拢。','乔爬上滩头。现在，得有人告诉他们往哪儿开。'],
 arnhem:['北岸说，弹药只够再撑半小时。','电话里传来玻璃碎裂的声音。军医在分最后一支止痛药。','乔拆开撤退令，从头读到尾。上面没写担架怎么过河。'],
 ardennes:['医务站今天报了两次口令。','一个声音求乔快来。另一个用了同样的口令，要他掉头。','他下车看了一眼。雪地里只有去程的车辙。'],
 rhine:['五年前，英吉利海峡的另一头有人替他们等了一分钟。','如今，桥腹的钢梁一根接着一根发出断裂声。','桥中央的工兵举起一盏黄铜灯。乔认出了那道凹痕。'],
 brest:['第一声炮响时，米沙正替弟弟校准父亲留下的怀表。','表玻璃碎了。秒针还在走。','科利亚跑来借扳手。南门卡死了，门后全是担架。'],
 moscow:['米沙故意把车间的钟拨快了五分钟。','他想赶在换岗前，给弟弟送去一双手套。','钟响了。先从雪雾里出来的，是一排陌生的履带。'],
 stalingrad:['厂房烧了一夜。河两岸的钟，早就停在不同的时刻。','米沙捡起铁盒，用扳手在上面敲了两下。','电台里也传来两下。弟弟还在对岸。两翼可以对表了。'],
 ladoga:['运粮人的指印留在收据上。米沙凑近火光才看清，那是面粉。','整支车队没开一盏灯。车轮底下，冰开始响了。','「别停。城里的面包房已经生火了。」'],
 kursk:['一个月前，路边的麦子还齐腰高。','今天早晨，田里多出两条一直通到地平线的路。','米沙把吊钩放下来。「只要能拖回来，我就能让它再开出去。」'],
 dnieper:['为了不出声，科利亚在心里数着船桨。','第十七下。左边那条船突然安静了。','照明弹升起的时候，米沙看见弟弟一直望着上游。'],
 minsk:['车站还在。米沙回到了他认得的地方。','列车时刻表上贴满了寻人的纸条。最下面一行写着他的姓。','三辆通信车正驶离林区。也许车上的名单能给他一个回答。'],
 berlin:['停火广播改了六遍。第七遍，喇叭没有响。','科利亚在铁盒上敲了两下，等着哥哥像往常那样回答。','这次米沙打开了盒子。他要用最后一根铜线，把整条街接通。']
}
export function prologue(show,id,launch){
  const c=chapters[id],side=fronts.west.ids.includes(id)?'west':'east',f=fronts[side]
  const n=f.ids.indexOf(id),photo=sceneFor(id),previous=f.ids[n-1],echo=carryOver(id)
  const cues=[['horn','impact','radio'],['diesel','blast','radio'],['diesel','impact','radio'],['flyby','blast','radio']][c.weather]
  const frames=log[id].map((text,i)=>({
    text,label:f.callsign+'　/　'+['战地手记','现场记录','通信日志'][i],cue:cues[i],
    photo:i===1?plate(side,dispatches[id].photo):photo,effect:i===1?'memory':'field'
  }))
  if(echo)frames.unshift({text:echo.text,photo:sceneFor(previous),label:'上次行动　/　'+chapters[previous].place+'　·　'+echo.route+'　'+echo.rescued+' 人归队',effect:'memory',cue:'radio'})
  frames.push({text:c.order,photo,label:'第一阶段命令　/　保住初始指挥中心',cue:'order',effect:'orders'})
  playReel(show,launch,{frames,weather:c.weather,title:c.name,
    slate:f.title+'　/　'+String(n+1).padStart(2,'0')+'　　'+c.date+'　'+c.place})
}
