# 《裂岸行动》素材记录

游戏使用本地素材，运行时不需要联网下载。未使用商业游戏的代码、画面、音轨、台词或角色。

## 主菜单

使用内置 image_gen 工具生成原创背景 [public/assets/coast.webp](public/assets/coast.webp)。中文标题、英文副标题、菜单按钮和余烬效果由网页排版绘制。下列为完整生成提示。

> Use case: stylized-concept. Create an original widescreen 16:9 cinematic RTS game main-menu KEY ART, 2048x1152. NO letters, no UI, no typography or words or title or watermark. A beautifully crafted, epic, textured digital gouache painting of an alternate cold war armored assault on an island port, a premium illustrated strategy game cover. Strong graphic shapes, angular painterly brushwork, precise draftsmanship, rich detail with retro printed poster grain. The star is one enormous modernized industrial dark gunmetal and olive-grey tracked battle tank on the RIGHT, seen close, dramatic low front three-quarter view with broad tread and armored skirt, massive angular turret with a bold vermilion diagonal painted stripe, antennas and optics, chunky barrel in perspective pointing towards upper LEFT but confined to right 2/3. Tank hull dominates center-right and lower right, rolling towards viewer through flying grit. A small trio of original jet fighters climbing through the upper sky with long thin white contrails. A large bold fluttering tattered scarlet red military pennant on an antenna behind tank on right. A couple of tiny dark soldiers in helmets for scale. Distant hazy silhouettes of soaring harbor cranes, battleship, watchtowers, smoky mountains in backlight on the shore, orange impact spray, flying sparks and billowing towering dark storm smoke. Restrained deep slate teal blue, charcoal black and off-white clouds, sliced through by strong warm golden orange sunset light outlining tank and illuminating the atmospheric pale yellow horizon on right, intense vermilion red accents. High contrast. Carefully art-directed composition for overlaid menu: keep the entire LEFT THIRD a quiet atmospheric deep dark blue-black smoky negative space with no main objects for interface placement later, fades into the illustration on the right. Sky and ground go to edges, no borders. No lettering, no real-world insignia or emblems or recognizable flags, no logos.

## 游戏内美术

建筑、步兵、战车、飞机、地貌、植被与河道用 Canvas 绘制。操作按钮使用手写 SVG 路径，阵营徽章与分类图标见下方署名表。应用图标由 [crest.svg](public/assets/crest.svg) 导出。

## 声音

使用 Sound 生成原创器乐配乐、自动武器与爆炸音效。项目保留配套的原始音频，发行包只含游戏所用版本。为缩小局域网传输体积，配乐转为 24 kHz 双声道 WAV，两种战斗音效转为 24 kHz 单声道 WAV。界面提示音用 Web Audio 合成。

- [战场配乐](public/assets/battle.wav) · 48 秒
- [自动武器](public/assets/fire.wav) · 1.4 秒
- [爆炸](public/assets/blast.wav) · 2.4 秒

## 模型与电台

[基础图集](public/assets/machines.webp)与[扩展单位图集](public/assets/machines-extra.webp)由 [模型源码](public/sprites.js) 通过 [烘焙脚本](tools/bake-machines.cjs) 生成。两军各有 32 个模型。[缩略图](public/assets/miniatures.webp)供装备图鉴使用。合作和同阵营对战额外加载与玩家阵营匹配的涂装，共 10 组图集、4,785 个姿态键。炮管、旗帜、阴影、旋翼、尾流和射击效果使用分层绘制。运行游戏无需重建。安装烘焙脚本开头列出的依赖后，可用 `node tools/bake-machines.cjs --sheet` 重建两军图鉴大图。

[战场电台](public/lines.js)保留了 Sound 制作的[指挥中心通报](public/assets/audio/ops.wav)，为 24 kHz 单声道。旧版前线队长的通用中文应答已经停止使用。部署、柴油引擎、重炮、无线电与火箭音效来自 Sound，飞机掠过声通过程序合成。完整配套原始音频仅保留在制作工作区。

[生产和电台插图](public/assets/portraits.webp)使用内置 image_gen 工具生成。原始提示如下。

> An original fully painted military RTS video game production-icon atlas. A precise regular 4x4 square grid of SIXTEEN DIFFERENT BORDERLESS SQUARE PAINTINGS, equal squares edge to edge, each scene goes all the way to its edges. Square canvas. Absolutely no text, letters, numerals, logos, watermarks, decorative frames, UI labels, lines, margins or gutters anywhere. Each cell is an individual beautiful close-up icon with a SINGLE CENTRAL READABLE SUBJECT that fills the square, a unique dramatic sky or smoky environment, unmistakable bulky silhouettes for tiny thumbnail readability, high contrast, rich shadows, painterly crisp details, realistic hand-painted retro military box-art, brush texture, cinematic light. Original fictional dieselpunk technology, gunmetal navy and olive steel with azure turquoise painted details, warm fire and a little yellow hazard paint in the machinery. No real or familiar insignia, no recognizable characters. Each subject centered vertically, leave the bottom fifth of each square for darker shadow. Do not merge any squares.
> Strict left-to-right row order:
> TOP ROW four separate building close-ups 1 chunky ELECTRIC POWER PLANT with one big cement cooling tower and steam and yellow lightning bolt emblem, 2 infantry BARRACKS low blue-gray curved quonset huts with flag pole, 3 industrial metal ORE SMELTER with two tall striped red brick chimneys and glowing orange lava furnace, 4 VEHICLE FACTORY with open tank hangar and yellow overhead crane.
> SECOND ROW four separate structure close-ups 1 automatic twin-gun CANNON TURRET on armored pedestal, 2 large white parabolic RADAR DISH against clear blue sky, 3 concrete HELIPAD beside an air traffic control tower, 4 bulky gray interlocking METAL BARRICADE WALL section blue trim with yellow black hazard markings.
> THIRD ROW four separate portraits of 1 a very close-up original male INFANTRYMAN in steel helmet shouldering a rifle, 2 a different soldier with dark goggles and TUBULAR ROCKET LAUNCHER on shoulder, 3 fast four wheel armored SCOUT BUGGY with turret, 4 imposing heavy tracked BATTLE TANK with long barrel and blue paint.
> BOTTOM ROW four separate portraits of 1 armored yellow and dark metal six wheeled MINING DUMP TRUCK full of golden ore, 2 a tracked SELF PROPELLED ARTILLERY with one huge elevated howitzer barrel firing upwards, 3 an armored military ATTACK HELICOPTER with spinning rotors, 4 close up portrait of original fictional adult female military radio dispatcher wearing headset with boom mic, dark hair, navy uniform, soft green screen glow.
> Precisely four columns and four rows. No captions.

## 二维码

[本地二维码生成器](public/assets/qrcode.js) 来自 qrcode-generator，由 Kazuhiko Arase 提供，附 [MIT 许可](public/assets/LICENSE-qrcode.txt)。

## 3.0 界面图标与参考资料

以下九个 SVG 取自 [Game-icons.net 的图标仓库](https://github.com/game-icons/icons/tree/82d948812bfe3f269ef8f731dcdb07b08160edc4)，采用 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) 许可，附带[上游作者与许可清单](public/assets/insignia/license.txt)。图标文件未修改。显示时使用 CSS 缩放、混色及滤镜着色。

| 作者 | 上游图标 | 本地文件 |
| --- | --- | --- |
| Delapouite | [factory](https://github.com/game-icons/icons/blob/82d948812bfe3f269ef8f731dcdb07b08160edc4/delapouite/factory.svg) | [factory.svg](public/assets/insignia/factory.svg) |
| Delapouite | [coins-pile](https://github.com/game-icons/icons/blob/82d948812bfe3f269ef8f731dcdb07b08160edc4/delapouite/coins-pile.svg) | [coins-pile.svg](public/assets/insignia/coins-pile.svg) |
| Delapouite | [hammer-sickle](https://github.com/game-icons/icons/blob/82d948812bfe3f269ef8f731dcdb07b08160edc4/delapouite/hammer-sickle.svg) | [hammer-sickle.svg](public/assets/insignia/hammer-sickle.svg) |
| Lorc | [eagle-emblem](https://github.com/game-icons/icons/blob/82d948812bfe3f269ef8f731dcdb07b08160edc4/lorc/eagle-emblem.svg) | [eagle-emblem.svg](public/assets/insignia/eagle-emblem.svg) |
| Lorc | [battle-tank](https://github.com/game-icons/icons/blob/82d948812bfe3f269ef8f731dcdb07b08160edc4/lorc/battle-tank.svg) | [battle-tank.svg](public/assets/insignia/battle-tank.svg) |
| Skoll | [brodie-helmet](https://github.com/game-icons/icons/blob/82d948812bfe3f269ef8f731dcdb07b08160edc4/skoll/brodie-helmet.svg) | [brodie-helmet.svg](public/assets/insignia/brodie-helmet.svg) |
| Skoll | [stahlhelm](https://github.com/game-icons/icons/blob/82d948812bfe3f269ef8f731dcdb07b08160edc4/skoll/stahlhelm.svg) | [stahlhelm.svg](public/assets/insignia/stahlhelm.svg) |
| Delapouite | [military-fort](https://github.com/game-icons/icons/blob/82d948812bfe3f269ef8f731dcdb07b08160edc4/delapouite/military-fort.svg) | [military-fort.svg](public/assets/insignia/military-fort.svg) |
| Lorc | [crystal-cluster](https://github.com/game-icons/icons/blob/82d948812bfe3f269ef8f731dcdb07b08160edc4/lorc/crystal-cluster.svg) | [crystal-cluster.svg](public/assets/insignia/crystal-cluster.svg) |

多座工厂协同加速的玩法参考 [OpenRA 的 ClassicProductionQueue](https://github.com/OpenRA/OpenRA/blob/bleed/OpenRA.Mods.Common/Traits/Player/ClassicProductionQueue.cs)。本项目自行编写 JavaScript 模拟和联机逻辑，独立设定加速倍率与供电规则。电弧炮塔的放电声由 Web Audio 合成。

## 3.0 苏联生产与电台插图

[红色生产图集](public/assets/portraits-red.webp)使用内置 image_gen 工具生成。完整提示如下。

> Create a new original asset sheet for our tactical game: a precise regular 4 by 4 square grid of SIXTEEN DIFFERENT BORDERLESS SQUARE PAINTINGS, equal squares edge to edge, each scene fills the entire square, square canvas. No frames, no lines, no gutters, no labels, no logo, no text. Use authentic beautifully illustrated military production icons like late 1990s hand-painted box art. Each picture a close-up hero shot of a separate object, high impact detailed realistic painterly shading, physical armored steel textures, glowing sparks with smoke, distinctive strong silhouettes, retro industrial alternate-history armored army design. Dramatic low angle hero lighting, sunset vibrant scarlet, warm light ivory haze and near-black gunmetal, splashes of red painted metal in every square. Occasional warm gold accents. No recognizable franchise designs / characters or preexisting game assets. Keep main subject highly readable at tiny scale, leave bottom 15% for darker shadow only. All designs unique, Eastern European armored industrial aesthetic, concrete, dark steel plate, heavy chunky riveted shapes, red flags with no logos.
> Strict row order from LEFT to RIGHT:
> ROW ONE: 1. twin tall squat red and white chimneys and reactor cooling tower of ELECTRIC POWER PLANT, electricity. 2. Red-brick BARRACKS with sloped steel roof, tall watchtower and fluttering red pennant. 3. Smelting plant, enormous orange molten gold pouring out of industrial mining FURNACE glowing in the dusk. 4. TANK FACTORY with wide metal hangar door, bright yellow overhead crane and tank emerging.
> ROW TWO: 1. Electrical ARC TURRET with a thick base of graphite insulator fins and glowing copper electrodes firing electric blue lightning. 2. RADAR station with a big tilted metallic network parabolic antenna against the glowing sky. 3. Concrete HELIPAD with red perimeter lights beside tall airfield control tower. 4. Metallic fortified BARRICADE WALL segments with a bold red stripe.
> ROW THREE: 1. Close up original soldier in dark buckled steel helmet, red scarf, stern, holding machine gun. 2. Different soldier with red goggles and green rocket launcher tube on his shoulder, firing. 3. Rugged dark armored 6 wheeled SCOUT CAR with light autocannon, red front bumper. 4. Ominous heavy military tank with TWO PARALLEL GUN BARRELS, wide treads, red armor details.
> ROW FOUR: 1. Massive armored ore dump truck with giant wheels carrying chunky yellow gold stones. 2. Truck with elevated multiple rocket launcher BOX RACK firing missiles against the smoky sky. 3. Menacing dark armored gunship helicopter with blades spinning, red markings and rocket pods. 4. Headshot of original female dark-haired military radio operator with headset and microphone, weathered leather cap, red lighting, looking at us.
> FOUR rows, FOUR columns, exactly 16 equal square artworks. No lettering.

## 4.0 海军、基地车、科研与超武

新添的 32 张生产插画使用内置 image_gen 生成。根据物理单元格用 CSS 精灵图定位。新战场的焦土、弹坑、烧毁车体、海面和道路由 Canvas 绘制。两军新式武器的电弧、热焰、冲击波、舰笛等声音使用 Web Audio 合成。源文件位于 [audio.js](public/audio.js)。

[盟军扩展图集](public/assets/reinforce-blue.webp)的完整生成提示如下。

> Create an ORIGINAL game inventory asset atlas, perfectly square 1:1 image, precision grid of FOUR columns and FOUR rows of sixteen different edge-to-edge military thumbnail paintings for an alternate-history tactical game. 4X4 square grid. No gutters, no lines, no borders, no labels, no typography, no logos or UI. Each of the 16 paintings is a separate square, sharp and legible at 72 px, one dramatically framed dominant subject in the center upper 70 percent, unobtrusive dark ground at the bottom 25%. Classic late 90s detailed box art, high contrast realistic painted steel, sparks, smoke, dramatic shafts of light. Original fictional units and structures, no franchise imagery or familiar characters. Color scheme ice blue, cyan light, steel-blue armour, white and graphite high-tech, golden dawn glints on edges, a visually cohesive set. Exact square cells, LEFT TO RIGHT in each row as follows.
> ROW 1. 1 Naval shipyard with cranes at a ship slipway near blue sea. 2 gleaming domed research lab with glass and antennas. 3 giant vertical futuristic orbital cannon glowing charged electric cyan into sky, open emitter petals. 4 tower with upward facing rocket launcher pods aiming at planes.
> ROW 2. 1 concrete armored gun bunker with machine guns firing horizontally from slit. 2 repair bay with mechanical arm welding an armored vehicle, showers of sparks. 3 portrait of a veteran sniper in hood and night scope holding long sniper rifle. 4 futuristic armored rifleman with a glowing blue railgun wearing armored goggles.
> ROW 3. 1 portrait of commando woman in black tactical uniform and blue beret with compact SMG. 2 enormous multiwheel amphibious folded command vehicle with packed crane and cargo boxes. 3 futuristic tank with shining cyan laser lens for main weapon firing bright beam. 4 mobile vehicle with surface to air twin missile launchers.
> ROW 4. 1 steel gray sleek fighter jet banking. 2 small speedy navy patrol boat bouncing through waves. 3 modern guided missile destroyer with a white radar mast launching a vertical missile. 4 huge broadside heavy warship firing streaks of blue light in rough sea.
> IMPORTANT: precisely sixteen equal sized different squares in a 4 by 4 formation. Fill entire canvas. No text or markings anywhere.

[苏联扩展图集](public/assets/reinforce-red.webp)的完整生成提示如下。

> Create an ORIGINAL game inventory asset atlas, perfectly square 1:1 image, precision grid of FOUR columns and FOUR rows of sixteen different edge-to-edge military thumbnail paintings for an alternate-history tactical game. 4X4 square grid. No gutters, no lines, no borders, no labels, no typography, no logos or UI. Each of the 16 paintings is a separate square, sharp and legible at 72 px, one dramatically framed dominant subject in the center upper 70 percent, unobtrusive dark ground at the bottom 25%. Classic late 90s detailed box art, high contrast realistic painted steel, sparks, smoke, dramatic shafts of light. Original fictional units and structures, no franchise imagery or familiar characters. Color scheme red baked enamel, red flags without symbols, dark steel, gold fiery rim light reflected in smoke. Heavy industrial and brutalist concrete technology. Exact square cells, LEFT TO RIGHT within each row.
> ROW 1. 1 massive red dockyards at sea with heavy red shipyard crane. 2 fortified brick factory research institute with golden dome, radio antennas. 3 huge red-tipped strategic missile rising from silo amid hot smoke. 4 turret with four upward facing long-barrel anti-aircraft guns firing.
> ROW 2. 1 heavily riveted fortified bunker spitting flames. 2 industrial army armored truck repair shop, overhead crane and shower of sparks. 3 helmeted rugged mortar soldier leaning next to a thick upright mortar tube. 4 veteran infantryman in gasmask and red tank backpack wielding flamethrower.
> ROW 3. 1 intimidating commando in red power armour with lightning arcs on gauntlets. 2 massive heavy tracked mobile construction vehicle with huge folded gantry crane on rear. 3 intimidating wide heavy tank with gigantic short fat siege howitzer muzzle. 4 tracked anti-air vehicle with twin very long cannons aiming upwards into smoky sky.
> ROW 4. 1 dark red heavy swept wing jet bomber hurtling through clouds. 2 angry small red armoured gunboat crossing waves at speed. 3 riveted missile destroyer launching lots of missiles up from sloped pods. 4 huge heavy battleship with broadside triple-barrel cannons firing fireballs over ocean.
> IMPORTANT: precisely sixteen equal sized different squares in a 4 by 4 formation. Fill entire canvas. No text or markings anywhere.


## 5.0 大型海图与新舰艇

地形、桥梁、舰载机和两军六种新舰的模型由本项目的程序绘制。每艘舰艇有 16 个朝向。运输船会随装载状态切换甲板。舰艇图集按标准对战、同阵营和合作配色分别烘焙，按需载入。运行 `node tools/bake-machines.cjs --fleet` 可重建新舰图集。潜艇的声呐提示由 Web Audio 合成。

海军生产栏的 [六格舰艇图集](public/assets/fleet.webp) 使用内置 image_gen 工具生成。完整提示如下。

> Use case: stylized-concept. Create ONE ORIGINAL naval inventory texture atlas for a strategy video game, landscape 3:2 canvas, exactly THREE equal columns by TWO equal rows for SIX square edge-to-edge paintings. No gaps, borders, labels, text, lettering, insignia, flags, numbers or logos. Each cell a tight dynamic close-up 3/4 angle of a fictional military ship, painterly classic 1990s military box art style, highly legible thumbnail silhouettes, detailed metal and foam, distinct backgrounds. Upper row all steel and cyan accents in cool morning light on a deep teal sea. Lower row all dark industrial grey and red accents under a dramatic sunset sky, orange rim light and smoke. Keep ship subjects centered, prominently filling the middle of their own square.
> Upper left: amphibious military hovercraft transport charging onto a beach, front ramp lowered, turquoise railings, small tank inside, black inflatable skirt with huge twin circular fans at back. Upper middle: sleek dark stealth submarine surfacing diagonally out of the water, high angular sail and periscope thrashing through white sea spray. Upper right: giant high-tech aircraft carrier with flat long runway deck and small modern jets on deck, one departing the deck.
> Lower left: heavy red armored landing craft, big steel ramp at the front and tank mounted in its cargo hold, tracked sides breaking through waves. Lower middle: long black round nuclear submarine, red banded sail and antennae, surges out of the sunset water at a steep angle through white foam. Lower right: massive dark red aircraft carrier at sea with angular deck and island tower, aircraft departing in the fiery sunset.
> Six individual square scenes, 3 columns times 2 rows, no gutters, edge-to-edge painted imagery, dramatic shadows and highlights.

## 6.0 四人海战

铁血群港、冰封十字、珊瑚天堑由本项目地图和地形代码绘制。新增的紫色席位使用本项目程序模型重新烘焙两种阵营的建筑、陆军、飞机和舰艇，共 1,738 个姿态。只更新紫色图集可运行 `node tools/bake-machines.cjs --violet`。本版沿用项目原有的中文电台、音效和音乐。

## 7.0 陆战与防线

焦土防线、荒原围城和雪松前线的地形、树木破坏、桥梁断口及修理状态均由本项目绘制。联光塔、两军的单格地堡、工程师和七种国家特色装备由 `public/sprites.js` 中的程序建模，战场的联射、辐射、伞降与爆炸效果由 `public/world.js` 绘制。本版沿用已有的原创音效和中文电台。

`previews/v71` 中的七国专属装备图鉴和 `previews/v7` 中的旧版装备图鉴均取自游戏模型。7.1 版新增山地掷弹兵，沿用本项目的程序化建模和绘制方式。在已有 Playwright 和 Chrome 的环境下运行 `CHANNEL=chrome node tools/specialists.cjs` 可重建 7.1 版图鉴。战场预览包含为验证建造、交战、过桥、伞降和抢修而在浏览器测试页中布置的场景。

## 8.0 战役插画及声音

内置 ImageGen 文生图模式原创生成两张四联画，每张包含四章场景。游戏通过 CSS 选择每章对应的画面。战役画面是剧情插画。下列提示词对应 [盟军原图](public/assets/story/west.webp) 和 [苏军原图](public/assets/story/east.webp)。德国与古巴新单位由本项目的程序模型绘制。

盟军四段剧情简报使用 Sound 和本项目原有的虚构中文声线。海岸、引擎、风雪和废墟的四段环境音使用 Sound 制作。经分段、单声道转换、淡入淡出和音量调整后，随游戏保存在 `public/assets/story` 的 `west0.wav` 到 `west3.wav`、`front0.wav` 到 `front3.wav`。Sound 拦截了苏军线的新配音请求，苏军线使用文字剧情、已有的中文战斗通报和环境音。

### 盟军「灯塔频率」生成提示词

An original 2-by-2 grid atlas of FOUR equally sized, perfectly aligned landscape paintings, edge to edge, full bleed, 50% vertical and horizontal split with zero border, no separators, no typography, no numbers, no insignia, no text, no logos or watermarks. Overall canvas landscape 3:2, each quadrant an independent dramatic panoramic key art for a serious historically inspired World War II strategy game chapter. Premium vintage war-illustration gouache, dramatic realistic scale, cinematic wide lens, confident brush marks, beautifully detailed military vehicles, moody muted colors, textured paper grain, chiaroscuro, amber fires against deep petrol blue shadows. Unrecognizable anonymous soldiers seen from behind, no gore. Each quadrant has its own different light, weather and subject; keep key subjects centered horizontally in the upper-middle of each panel. Top left: Dunkirk 1940, inky columns of black smoke, British soldiers lined in the blue surf at sunset watching a small civilian fishing boat with mast coming to rescue them, silhouette of destroyer in distance. Top right: El Alamein 1942, sand-painted British desert tanks charging left to right raising golden dust past coils of wire in the Sahara, distant cannon flashes at dawn. Bottom left: Normandy June 1944 as seen from just behind a soldier on a steel landing craft, ramp open toward landing troops on the stormy beach, cross shaped obstacles, cliffs, invasion ships and aircraft in cloudy skies. Bottom right: the Ardennes in December 1944, American olive Sherman tank and infantry on a winding snowy forest road through tall fir trees with a lantern-lit village at dusk, warm distant fires and flecks of falling snow.

### 苏军「雪线以东」生成提示词

An original 2-by-2 grid atlas of FOUR equally sized, perfectly aligned landscape paintings, edge to edge, full bleed, 50% vertical and horizontal split with zero border, no separators, no typography, no numbers, no insignia, no text, no logos or watermarks. Overall canvas landscape 3:2, each quadrant an independent dramatic panoramic key art for a serious historically inspired World War II strategy game chapter. Premium vintage war-illustration gouache, dramatic realistic scale, cinematic wide lens, confident brush marks, beautifully detailed military vehicles, moody muted colors, textured paper grain, chiaroscuro, amber fires against deep petrol blue shadows. Unrecognizable anonymous soldiers seen from behind, no gore. Each quadrant has its own different light, weather and subject; keep key subjects centered horizontally in the upper-middle of each panel. Top left: December 1941, outskirts of Moscow. Screen of steel anti-tank obstacles across a snowy plain, bundled Red Army soldiers with white winter camouflage capes, a camouflaged tank, cold lavender twilight. Top right: Stalingrad, late 1942, a long wooden supply boat full of soldiers crossing the Volga in front of an inferno of red-orange burning skeletal factories, cranes and chimneys, shimmering firelight reflected in ripples. Bottom left: Kursk, summer 1943, a large dark green T-34 with its crew in the foreground surges through a golden wheat field, ranks of tanks behind, black oily plumes against rolling clouds, strong green and gold light. Bottom right: Berlin spring 1945, from the ruins of a bombed out building, weary Soviet scouts seen from behind with a small plain red cloth signal flag surveying ruined Reichstag and battered dome, a tank on a rubble street, peach light breaking through smoke. No lettering or banners.

## 9.0 单位肖像、模型与电台

内置 ImageGen 文生图模式生成一张 [16 格插画图集](public/assets/corps.webp)。游戏用 CSS 选取 13 个生产肖像和两个电台头像。新增肖像包含两个阵营各自的工程师、各国特色装备与两种防御建筑。战场模型沿用本项目的程序化绘制，改善步兵骨架、专属武器及八类建筑的轮廓和地标。通过 `node tools/bake-machines.cjs --field` 生成 14 组地面和航空模型缓存。

单位应答采用经授权保存的两套虚构普通话电台声线。Sound 分四组录制，按单句核听后截取，调整停顿、淡入淡出和增益。游戏在 `public/assets/audio/allies.wav` 与 `public/assets/audio/soviet.wav` 两份 24 kHz 单声道录音中按时间索引选择 51 句独立台词，部分兵种另有语速和音高处理。`public/respond.js` 记录字幕和每句起止位置。语音、音效和音乐可独立调音。

### 生产插画生成提示词

A single SQUARE, flat game-production texture atlas. EXACT 4 by 4 equal square grid of 16 FULL BLEED original RTS cinematic painted portraits. No frame or gutters, no lines, no text, no letters, no numbers, no logos. Edges perfectly touching on exact quarters. Each cell is its own scene, independent even across rows. Dramatic realist military oil illustration, fine scuffed metal, epic backlit smoke and sparks, rich black shadows, vivid orange highlights and blue steel reflections. Extremely legible silhouettes for a tiny strategy game. Close hero crop, main subject dominates center, equipment or face in upper 65 percent of its own cell, since lower 30 percent will be covered by UI. No side borders. Original fictional characters; no real insignia. Different face, equipment and pose in each cell.
ROW ONE from left to right, cold blue skies: (1) determined adult allied female engineer in mustard yellow hardhat and blue work coat, welding goggles, holding large wrench near cheek (2) rugged alpine grenadier with navy beret, thick collar, large tube grenade launcher on shoulder in snow (3) elite sniper in green shaggy ghillie hood looking intently into long sniper scope, foggy forest (4) airborne paratrooper in olive helmet and crossed tan harness with round deployed white parachutes behind him.
ROW TWO left to right cool blue sky: (1) dark swept-wing futuristic jet banking through clouds toward viewer (2) heavy forest camo tracked low casemate tank destroyer with exceptionally long gun, side three-quarter approaching view (3) enormous long naval cannon on a circular fixed stone artillery bunker on a hill, dramatic low angle (4) futuristic tall faceted prism laser tower with cyan crystal at summit emitting bright beam to sky.
ROW THREE left to right warm red sunset skies: (1) burly mustached repair foreman in orange safety helmet and dark welding glasses, red shoulder pads, huge silver wrench (2) masked fast commando in dark red beret, orange headscarf and dark webbing running, dynamic motion (3) huge armored tracked red striped demolition tank with heavy plow and glowing orange cylindrical canisters instead of a cannon (4) fast desert improvised offroad buggy with large red barrels strapped to back speeding through sand.
ROW FOUR left to right (1) imposing hazard specialist in yellow protective suit with black rubber respirator, twin luminous green goggles and green tanks on his back, green mist (2) stern adult dark-haired female field radio dispatcher wearing blue headset in cool map room (3) grizzled male armored crew radio leader in padded leather headset against orange smoke (4) steel field radio set and coiled handset on a military map.
Exactly 16 different square illustrations in a regular four-column by four-row grid. Keep all boundaries precisely straight edge to edge.

## 10.0 原创战役插画与电台

战役新增两幅四格场景画，均通过内置 ImageGen 文生图生成。游戏按场景取景，叠加天气、字幕、音效和操作控件。以下是文件位置和实际提示词。

### [public/assets/story/west10.webp](public/assets/story/west10.webp)

Original historical-scene illustration for a WWII strategy game's cinematic prologue. Generate a 2048x1152 landscape TWO BY TWO contact sheet of four independent dramatic wide cinematic stills, hard cuts at exact horizontal and vertical midlines. All four panels equal size and 16:9. No gutters gaps borders lettering numbers watermark flags or text. Full bleed. Rich high-end digitally painted historical realism, film grain, muted weathered colours, sharp atmospheric perspective, strong silhouette, harrowing scale, exhausted human faces and poignant quiet moments, expressive volumetric light and smoky backlighting. No gore. No famous person, recognizable franchise character or film frame. Each scene holds its own focus in the middle or right, no text. Top left: southern England 1940, exhausted young British ground crew woman in overalls on a coastal airfield looking up at three tiny dogfighting prop planes and contrails in the pale blue sky, burning hangar and tall steel lattice radar towers. Top right: Sicily 1943 shortly before dawn, a misdropped Allied paratrooper in khaki untangling his white canopy from a gnarled olive tree looking out toward a single stone arch bridge, flares lighting an indigo sky. Bottom left: Arnhem 1944 British airborne soldier with a field radio in a ruined apartment, beyond the shattered window the huge arch of a steel road bridge over the Rhine is silhouetted against a burning town at sunset. Bottom right: March 1945 Remagen, close to the water, American combat engineers securing the damaged girder of a massive iron truss railway bridge, towers at far end, cables, cold water spray, flat overcast silver light and a shaft of sunlight.

### [public/assets/story/east10.webp](public/assets/story/east10.webp)

Original historical-scene illustration for a WWII strategy game's cinematic prologue. Generate a 2048x1152 landscape TWO BY TWO contact sheet of four independent dramatic wide cinematic stills, hard cuts at exact horizontal and vertical midlines. All four panels equal size and 16:9. No gutters gaps borders lettering numbers watermark flags or text. Full bleed. Rich high-end digitally painted historical realism, film grain, muted weathered colours, sharp atmospheric perspective, strong silhouette, harrowing scale, exhausted human faces and poignant quiet moments, expressive volumetric light and smoky backlighting. No gore. No famous person, recognizable franchise character or film frame. Each scene holds its own focus in the middle or right, no text. Top left: Brest Fortress June 1941, a young Soviet messenger in olive clutching a roll of wire running through a crumbling red brick archway as dust billows through dawn sunlight, comrades retreat. Top right: January 1943 lake Ladoga ice, a worn Soviet mechanic in thick sheepskin ushanka and a wartime supply truck convoy on a frozen lake stretching to the horizon under blinding snow, blue shadow. Bottom left: Crossing the Dnieper in September 1943, men in wooden rowboats in a cold black river under a flare, line of steep silhouetted bluffs, burning reflections. Bottom right: outskirts of Minsk July 1944, sunlit birch forest, weary Soviet soldiers in olive crouched near railway tracks watching a column of fleeing military trucks winding into a smouldering industrial city on the horizon. Strong green foliage and rusty tracks.

上版采用的中文兵种应答已归档在旧版发布包。

## 11.0 英文兵种配音与剧情插画

兵种语音使用 Sound 的原创英文声线，按角色混成独立的单声道 WAV 供游戏按需载入。原始素材、续作文件和工作区声线标识不随项目发布。选择、移动、攻击与特殊作业的文本及各句时间位于 public/callbook.js。参见[语音清单](VOICES.md)以及[战役分镜图与提示词](ART11.md)。

## 12.0 战场特效

- [体积素材生成器](tools/volumes.cpp) 用三维噪声、体积光线步进和热辐射色阶生成 [40 帧蘑菇云](public/assets/mushroom.webp)及[烟、尘、雾和火](public/assets/vapor.webp)。重新生成时需 C++17 编译器和 libwebp，命令见源码首行注释。游戏直接使用预渲染图集。
- 运输机、悬挂伞具、支援徽图、闪电分枝和瞄准刻度均在项目内绘制。代码分别见 [airlift.js](public/airlift.js)、[payloads.js](public/payloads.js)、[lightning.js](public/lightning.js) 与 [designator.js](public/designator.js)。[detonations.js](public/detonations.js) 按模拟时间合成冲击波、抛射物和烟柱。
- [战场预览](previews/v12/skills.mp4)使用本项目的游戏引擎输出测试对局，未添加音乐或音轨。该文件不计入网页下载和离线资源包。

## 13.0 常规武器与战损

- [常规武器](public/ordnance.js)、[空袭](public/airpower.js)与[建筑及车辆战损](public/ruins.js)由游戏引擎绘制。建筑碎片和坦克炮塔使用现有模型在被击毁时的朝向，烟雾与碎片由对局时钟驱动。
- [战斗混音器](public/combat-sound.js)在本机合成 19 种音效。[音画时序](public/engagement.js)随播放速度切换，保留单独的发射与命中位置。战役配乐和角色录音沿用已有资源。
- 游戏内 13 张场景与头像图集使用 WebP 格式，保留原始尺寸。对应的 PNG 源图在 [12.0 的素材目录](https://github.com/zewei94yomi/rift-coast/tree/e746e90/public/assets)。
- [16 秒演示](previews/v13/combat.mp4)使用引擎的测试场景和战斗音效，以每秒 30 帧输出。测试场景安排了射击顺序和致命命中，用于逐帧检查效果。视频只用于展示，网页游戏不会下载。

## 15.0 磁暴坦克和九国装备

磁暴坦克的线圈、履带与底盘由 `public/sprites.js` 的原创几何模型生成。`tools/bake-machines.cjs` 导出四种基础涂装和十六个朝向的图集 `machines-tesla.webp` 及生产肖像 `tesla.webp`。放电和分叉由 Canvas 绘制，电击音效由 `public/combat-sound.js` 合成。电台沿用苏军车组已有的英文录音。九国装备图鉴可用 `tools/specialists.cjs` 从游戏模型导出。
