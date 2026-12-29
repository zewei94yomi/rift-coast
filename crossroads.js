// The choice is a field order, not a difficulty switch. Both routes have
// their own terrain, opponents, reinforcements and closing lines.
export const crossroads={
  britain:{
    call:'机务员说，东边跑道上还有三架飞机，缺汽油。西边的女报务员在要一根电话线。两支抢修队共用一辆车。',
    paths:[{
      name:'接通电话',task:'控制山顶接线盒 22 秒，调来截击机。',kind:'hold',seconds:22,
      sites:[[43,89,'接线盒']],raid:[71,63,'fighter fighter heli'],help:'fighter fighter',
      end:'第一句不是坐标。报务员轻声说，「谢谢，我现在能听见海了。」'
    },{
      name:'抢出油料',task:'先守油库，再接通备用跑道，各 14 秒。装甲分队前来支援。',kind:'relay',seconds:14,
      sites:[[35,141,'油库'],[73,142,'备用跑道']],raid:[106,103,'fighter heli'],help:'tank aa arty',
      end:'油桶底最后一层汽油被倒入拖车，牵引绳上挂了一串写着姓名的钥匙。'
    }]
  },
  sicily:{
    call:'桥栏下压着一只折断的机翼。桥北两处火力点正在瞄准，磨坊里的人却说，还有一个滑翔机组没被找到。',
    paths:[{
      name:'救出机组',task:'同时守住磨坊和谷仓 18 秒，救出机组并获得两辆战车。',kind:'twin',seconds:18,
      sites:[[99,124,'磨坊'],[67,146,'谷仓']],raid:[125,93,'tank scout rocket'],help:'tank tank',
      end:'破布上还系着一张行李牌。飞行员把它解下，挂在记不清名字的伤员手腕上。'
    },{
      name:'压制桥北',task:'打掉两处炮位，炮兵班将跟随工兵过桥。',kind:'breach',
      sites:[[81,76,'北炮位'],[125,88,'东炮位']],raid:[134,55,'tank rocket rifle'],help:'arty rocket',
      end:'桥北终于安静下来。四个工兵坐在橄榄树下，听了整整一分钟的蝉鸣。'
    }]
  },
  arnhem:{
    call:'电台改了口令。「把伤员留给医护人员，能走的现在就走。」北岸的医生要一卷纱布，南岸的工兵在等灯号。',
    paths:[{
      name:'掩护救护所',task:'在救护所旁坚守 24 秒，获得侦察车与火箭兵。',kind:'hold',seconds:24,
      sites:[[72,89,'救护所']],raid:[90,54,'tank rocket rifle'],help:'scout rocket',
      end:'医生拆下门板铺在路边，又把床单翻过来。今夜只能用干净的那一面。'
    },{
      name:'接通河岸',task:'先守北桥头，再接应南岸工兵，各 12 秒。获得装甲掩护。',kind:'relay',seconds:12,
      sites:[[72,91,'北桥头'],[72,128,'南桥头']],raid:[102,136,'scout rifle rocket'],help:'tank engineer',
      end:'手电筒在对面闪了两下。工兵留下那盏灯，自己又折回了桥上。'
    }]
  },
  rhine:{
    call:'乔在枕木下发现一卷电缆，一端连着北坡，另一端埋在河滩。拆弹班要人带路，电台也在催问炮兵阵地的位置。',
    paths:[{
      name:'追踪电缆',task:'依次守住北岸与山坡接线盒，各 15 秒。获得工兵和坦克。',kind:'relay',seconds:15,
      sites:[[65,88,'北岸'],[44,77,'山坡']],raid:[65,39,'tank rifle scout'],help:'engineer tank tank',
      end:'线头没有接上。工兵松了一口气，才发觉咬着的那支铅笔已经断成两截。'
    },{
      name:'清除观察哨',task:'拔掉两座观察哨，获得远程火力。',kind:'breach',
      sites:[[45,77,'西哨'],[104,69,'东哨']],raid:[111,42,'tank scout rocket'],help:'arty arty rocket',
      end:'观察哨的笔记写满了过桥时刻。乔翻到最后一页，铅笔线停在今早六点。'
    }]
  },
  brest:{
    call:'要塞蓄水池已经空了。门边的木箱里剩下两只水壶，一只装水，另一只塞满写给家人的字条。',
    paths:[{
      name:'守住水井',task:'在井边坚守 25 秒，掩护伤员登车，获得步兵增援。',kind:'hold',seconds:25,
      sites:[[58,97,'水井']],raid:[58,53,'rifle rifle rocket scout'],help:'rocket rocket rifle rifle',
      end:'一个战士刚抿了一口水就把壶盖旋紧。他说，后面还有人。'
    },{
      name:'封闭东门',task:'同时守住东门和南门 16 秒，获得装甲增援。',kind:'twin',seconds:16,
      sites:[[84,96,'东门'],[58,117,'南门']],raid:[107,83,'scout rifle rocket'],help:'tank tank',
      end:'南门的守卫把一只水壶扔进最后一辆车。铁皮碰撞的声音很轻，里面装的全是字条。'
    }]
  },
  ladoga:{
    call:'引路人报来两个地点。旧灯塔下面埋着一卷铁路图，结冰的浅滩旁还停着几辆能发动的卡车。',
    paths:[{
      name:'取回铁路图',task:'守住旧灯塔 27 秒，装甲预备队沿路赶来。',kind:'hold',seconds:27,
      sites:[[83,108,'旧灯塔']],raid:[118,140,'tank tankHunter rocket'],help:'tank tank',
      end:'图纸背面有一句小字，「这里以前有卖面包的。」'
    },{
      name:'接通车队',task:'守住冰岸和装粮站各 13 秒，迎来火箭炮。',kind:'relay',seconds:13,
      sites:[[109,88,'冰岸'],[53,108,'装粮站']],raid:[64,138,'tank scout rocket'],help:'arty rocket rocket',
      end:'出发前，司机把两扇车门都打开了。他说，那是在湖上开车留下的习惯。'
    }]
  },
  dnieper:{
    call:'炮火把渡河用的缆索割成两段。山口的观察员带着最后一台电台，滩头的木工带着一捆新绳。先救哪边？',
    paths:[{
      name:'守住观察员',task:'守住山口 22 秒，换取远程炮火支援。',kind:'hold',seconds:22,
      sites:[[57,65,'观察哨']],raid:[78,37,'tank rifle rocket'],help:'arty arty',
      end:'电台收到了第一份坐标，末尾多了一句，「别往河边打，那儿还有人。」'
    },{
      name:'重拉渡索',task:'同时守住两处滩头 16 秒，第二批渡河坦克到达。',kind:'twin',seconds:16,
      sites:[[37,85,'渡索西端'],[84,84,'渡索东端']],raid:[106,68,'scout tank rocket'],help:'tank tank rocket',
      end:'绳子的另一头突然紧了。河对岸的人用力拉了两下。'
    }]
  },
  minsk:{
    call:'截下的电文说，信号来自两列不同的火车。一列已经出发，另一列还停在站台。科利亚决定试试老办法。',
    paths:[{
      name:'寻找回声',task:'依次控制两处道岔各 14 秒，获得远程火力。',kind:'relay',seconds:14,
      sites:[[51,68,'北道岔'],[84,84,'东道岔']],raid:[101,56,'tank scout rocket'],help:'arty rocket',
      end:'科利亚把扳手抵住铁轨敲了两下。远方的回音中间，还隔着许多别的敲击。'
    },{
      name:'夹击车站',task:'摧毁两座信号房，获得重型装甲。',kind:'breach',
      sites:[[63,118,'南信号房'],[109,110,'东信号房']],raid:[138,105,'tank tankHunter scout'],help:'assault tank',
      end:'纸条从信号房窗口飞了出来。有人把它们收进一顶钢盔，准备留给来认领的人。'
    }]
  },
  dunkirk:{
    call:'「灯塔，港口的灯灭了。」船长认不出入口。西堤还有盏旧灯，东桥外的修灯车也在呼救。潮水只够跑一趟。',
    paths:[{
      name:'点亮西堤',task:'派一队守住旧灯 24 秒，狙击手沿灯光归队。',kind:'hold',seconds:24,
      sites:[[14,105,'旧灯台']],raid:[47,88,'scout rifle rocket'],help:'sharpshooter rocket',
      end:'船长说，第一眼看见的光只有针尖大。天亮后，守灯人还攥着那根烧得发黑的灯芯。'
    },{
      name:'接回修灯车',task:'去东桥接应，护送修灯车回港，获得坦克与工程师。车毁则失败。',kind:'escort',
      sites:[[70,100,'修灯车'],[16,142,'码头']],raid:[81,137,'scout rifle rocket'],help:'tank engineer',
      end:'靠岸的是最后一艘拖船。修灯车的司机跳上甲板，第一件事是把湿透的灯罩擦干净。'
    }]
  },
  alamein:{
    call:'工兵捡到一卷残缺的底片。敌军炮位在北，失联的油罐车在南。艾琳按着电键，等你先报一个方位。',
    paths:[{
      name:'敲掉观测所',task:'摧毁两处炮兵观测所，接收一门榴炮和护卫。',kind:'breach',
      sites:[[56,64,'西观测所'],[104,68,'东观测所']],raid:[128,31,'tank tankHunter scout'],help:'arty rocket',
      end:'沙丘背后的炮声戛然而止。战地记者将底片洗了出来，背面有一行铅笔字。「拍摄者无名。」'
    },{
      name:'引导油车',task:'分两队同时守住两盏路灯 18 秒，引入两辆满油坦克。',kind:'twin',seconds:18,
      sites:[[58,116,'西路灯'],[104,112,'东路灯']],raid:[128,97,'tank scout rifle'],help:'tank tank',
      end:'油罐车熄灯滑进山坳。最后一辆车的司机把水壶交给工兵，壶上还留着敦刻尔克港的盐渍。'
    }]
  },
  normandy:{
    call:'「灯塔，我是乔。海上的兄弟看见两串完全相同的灯号。」有人在给后续船队引错路。乔只带了一节备用电池。',
    paths:[{
      name:'换频接力',task:'依次守住两处信号点各 14 秒，让伞兵听到新频率。',kind:'relay',seconds:14,
      sites:[[45,57,'西引航台'],[114,77,'东引航台']],raid:[129,47,'tank rifle scout rocket'],help:'para para para para',
      end:'最后一艇上岸才听见乔的问话。艇长答道，「你总把第三个短音拖长一点。我认得。」'
    },{
      name:'拔掉假灯',task:'端掉两座发射台，沿岸装甲分队随后增援。',kind:'breach',
      sites:[[60,62,'西发射台'],[99,50,'东发射台']],raid:[115,39,'tankHunter tank scout'],help:'tank rocket para',
      end:'假灯熄灭了。后续艇队一艘一艘调转航向。乔在反光镜里看见，自己的手还在发抖。'
    }]
  },
  ardennes:{
    call:'医务站的回音断断续续。「别走正门，有人在用你们的口令。」一个司机听见北边有履带声，另一个说是林中的回音。',
    paths:[{
      name:'护住林道',task:'守住林中路口 28 秒，让护送坦克先行到位。',kind:'hold',seconds:28,
      sites:[[30,135,'林中路口']],raid:[14,112,'tank scout tankHunter rocket'],help:'tank scout',
      end:'路口幸存的那棵松树上，多了一条白布。每当有新车开来，司机都会向它按一下喇叭。'
    },{
      name:'查明口令',task:'截停带着密码本的敌车。漏网会招来伏兵，成功获得榴炮。',kind:'intercept',
      sites:[[39,88,'密码车'],[21,143,'林道出口']],raid:[60,140,'scout tank rifle'],help:'arty rocket',
      end:'密码本里没有新的口令，只有一张手绘的地图。仓库旁的小楼上有个歪斜的十字。乔认出了那间医务站。'
    }]
  },
  moscow:{
    call:'米沙的弟弟科利亚在前哨接通了电话。「哥哥，他们往雪地里铺了电缆。」话音刚落，听筒里只剩一阵扳手敲击声。',
    paths:[{
      name:'接通前哨',task:'前出守住抢修点 25 秒，请来破城坦克和工程师。',kind:'hold',seconds:25,
      sites:[[54,105,'抢修点']],raid:[80,117,'tank rocket scout'],help:'assault engineer',
      end:'前哨找到一只裹着毛毡的听筒。米沙敲了两下，远处有人同样敲了两下。这是兄弟俩小时候的暗号。'
    },{
      name:'跟踪电缆',task:'依次控制两处接线箱各 13 秒，给火箭炮班带路。',kind:'relay',seconds:13,
      sites:[[49,151,'南接线箱'],[57,111,'北接线箱']],raid:[81,134,'tank tankHunter rifle'],help:'arty arty',
      end:'电缆末端拴着一只手套，里面塞了张字条。「哥，你的钟又快了。」米沙笑出了声。'
    }]
  },
  stalingrad:{
    call:'合围的最后一刻，一辆电台车冲进河雾。科利亚报来路线，随即又补了一句，「桥那头还有我们的人。」',
    paths:[{
      name:'接回渡河队',task:'护送通信车从东岸返回。车辆损失则失败，成功获得重装增援。',kind:'escort',
      sites:[[101,128,'通信车'],[50,68,'北岸车站']],raid:[79,51,'scout rocket tank'],help:'assault rocket',
      end:'车门打开时，科利亚一只手还举着天线。他说车上十个人一路替他数秒，谁也没落下。'
    },{
      name:'截住敌电台',task:'封堵逃往南线的敌车。截停可调来两门火箭炮，漏网则有援军。',kind:'intercept',
      sites:[[104,40,'敌电台车'],[105,138,'南线出口']],raid:[126,81,'tankHunter tank scout'],help:'arty arty',
      end:'关掉敌台之前，米沙听见科利亚在另一个频道里报平安。河两边的钟终于走到了同一刻。'
    }]
  },
  kursk:{
    call:'散落的履带间还有五盏示位灯在闪。修理班的拖车只够出动一次。米沙摘下耳机，「给他们选条能回来的路。」',
    paths:[{
      name:'两头接应',task:'在两条撤离路上同时驻军 22 秒，两辆修复的重坦归队。',kind:'twin',seconds:22,
      sites:[[28,110,'北收容点'],[58,134,'东收容点']],raid:[61,107,'scout tankHunter tank rocket'],help:'tank tank',
      end:'最后两辆车吹着黑烟回到工棚。驾驶员在钢板上写了五个名字，逐个打勾。'
    },{
      name:'拆掉封锁线',task:'拆除挡住拖车的两个火力点，换取一辆破城坦克和护卫。',kind:'breach',
      sites:[[32,98,'北路炮位'],[60,132,'东路炮位']],raid:[59,91,'tank tankHunter arty'],help:'assault rocket rocket',
      end:'拖车绕过最后一道封锁，米沙捡起一盏沾满泥浆的灯，挂在工棚外。明天还会有车循光归队。'
    }]
  },
  berlin:{
    call:'一位市民顺着断线找到电台，摊开一张城区图。地下室里的人听不到广播。架起天线，或是把发报车送到他们窗下？',
    paths:[{
      name:'接上双塔',task:'同时守住两座天线 26 秒。取得城区指引和两辆破城坦克。',kind:'twin',seconds:26,
      sites:[[80,49,'北天线'],[119,81,'南天线']],raid:[130,59,'tank tankHunter rocket tank scout'],help:'assault assault',
      end:'两座天线先后亮起。地下室里，有人把收音机举到通风口，让邻街也能听见。'
    },{
      name:'穿街送达',task:'接应发报车，护至广场。车毁则失败，送达会合远程火力。',kind:'escort',
      sites:[[81,89,'发报车'],[117,43,'广场']],raid:[130,58,'tank tankHunter scout arty'],help:'arty arty commando',
      end:'发报车在广场上停下。科利亚没念准备好的开场词，只说，「可以出来了。」第一扇门打开，接着是第二扇。'
    }]
  }
}
