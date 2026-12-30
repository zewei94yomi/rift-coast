# 兵种电台 · 17.0 英文版

共 49 个兵种角色，459 个短句位，接入 438 条录音。每种操作至少有两句不同的英语回令。录音由 Sound 生成。16.0 补充了 8 组编队与护送语境的短句，去掉了明显错读和过长停顿。使用了原有角色声线，部分苏军角色的俄语口音偏淡。

17.0 随开局卡面一起准备首支战斗单位的回令，沿用原有的 3 秒等待上限。游戏从 `public/assets/radio/` 加载 24 kHz 单声道 48 kbps MP3。音频包约 3.3 MB。下表链接到源码中的原始 WAV，静态发布包仅包含压缩版兵种回令。

磁暴坦克沿用了原苏军车组的英文台词。下表显示每项操作已接入的录音数与台词数。每种动作分别随机轮换，避免连续重复。有足够录音时优先播放已配音的短句。没有可用声音时保留英文字幕。工程师的攻击栏对应抢修。点击试听可以听到该兵种的整段成品。

| 阵营 | 兵种 | 选中 | 移动 | 攻击或抢修 | 作业 | 录音 |
| --- | --- | --- | --- | --- | --- | --- |
| 盟军 | 工程师 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliesengineer.wav) |
| 盟军 | 狙击手 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliessharpshooter.wav) |
| 盟军 | 伞兵 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliespara.wav) |
| 盟军 | 玄鹰战机 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliesfalcon.wav) |
| 盟军 | 坦克杀手 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliestankHunter.wav) |
| 盟军 | 磁轨枪兵 | 3 / 3 | 3 / 3 | 2 / 3 | — | [试听](public/assets/calls/alliesheavy.wav) |
| 盟军 | 特工 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliescommando.wav) |
| 盟军 | 基地车 | 3 / 3 | 3 / 3 | 3 / 3 | 2 / 3 | [试听](public/assets/calls/alliesmcv.wav) |
| 盟军 | 棱光战车 | 3 / 3 | 2 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliesassault.wav) |
| 盟军 | 导弹车 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliesaa.wav) |
| 盟军 | 截击机 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliesfighter.wav) |
| 盟军 | 快艇 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliescutter.wav) |
| 盟军 | 驱逐舰 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliesdestroyer.wav) |
| 盟军 | 巡洋舰 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliescruiser.wav) |
| 盟军 | 运输船 | 3 / 3 | 3 / 3 | 3 / 3 | 2 / 3 | [试听](public/assets/calls/alliestransport.wav) |
| 盟军 | 潜艇 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliessubmarine.wav) |
| 盟军 | 航母 | 2 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliescarrier.wav) |
| 盟军 | 游骑兵 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliesrifle.wav) |
| 盟军 | 导弹兵 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliesrocket.wav) |
| 盟军 | 侦察车 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliesscout.wav) |
| 盟军 | 主战坦克 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliestank.wav) |
| 盟军 | 榴炮 | 3 / 3 | 3 / 3 | 2 / 3 | — | [试听](public/assets/calls/alliesarty.wav) |
| 盟军 | 矿车 | 3 / 3 | 3 / 3 | 3 / 3 | 2 / 3 | [试听](public/assets/calls/alliesharvester.wav) |
| 盟军 | 直升机 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/alliesheli.wav) |
| 苏军 | 工程师 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietengineer.wav) |
| 苏军 | 自爆兵 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietsaboteur.wav) |
| 苏军 | 磁暴坦克 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietteslaTank.wav) |
| 苏军 | 自爆车 | 3 / 3 | 3 / 3 | 2 / 3 | — | [试听](public/assets/calls/sovietblastCar.wav) |
| 苏军 | 辐射兵 | 3 / 3 | 3 / 3 | 2 / 3 | — | [试听](public/assets/calls/sovietradTrooper.wav) |
| 苏军 | 迫击炮兵 | 3 / 3 | 3 / 3 | 2 / 3 | — | [试听](public/assets/calls/sovietmortar.wav) |
| 苏军 | 喷火卫兵 | 3 / 3 | 2 / 3 | 2 / 3 | — | [试听](public/assets/calls/sovietheavy.wav) |
| 苏军 | 电弧禁卫 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietcommando.wav) |
| 苏军 | 基地车 | 3 / 3 | 3 / 3 | 3 / 3 | 3 / 3 | [试听](public/assets/calls/sovietmcv.wav) |
| 苏军 | 破城坦克 | 3 / 3 | 3 / 3 | 2 / 3 | — | [试听](public/assets/calls/sovietassault.wav) |
| 苏军 | 高炮车 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietaa.wav) |
| 苏军 | 轰炸机 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietfighter.wav) |
| 苏军 | 炮艇 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietcutter.wav) |
| 苏军 | 导弹舰 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietdestroyer.wav) |
| 苏军 | 战列舰 | 3 / 3 | 3 / 3 | 2 / 3 | — | [试听](public/assets/calls/sovietcruiser.wav) |
| 苏军 | 登陆船 | 3 / 3 | 3 / 3 | 3 / 3 | 2 / 3 | [试听](public/assets/calls/soviettransport.wav) |
| 苏军 | 重潜艇 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietsubmarine.wav) |
| 苏军 | 重航母 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietcarrier.wav) |
| 苏军 | 卫兵 | 3 / 3 | 2 / 3 | 2 / 3 | — | [试听](public/assets/calls/sovietrifle.wav) |
| 苏军 | 火箭兵 | 3 / 3 | 3 / 3 | 2 / 3 | — | [试听](public/assets/calls/sovietrocket.wav) |
| 苏军 | 机炮车 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietscout.wav) |
| 苏军 | 重坦 | 3 / 3 | 3 / 3 | 2 / 3 | — | [试听](public/assets/calls/soviettank.wav) |
| 苏军 | 火箭炮 | 3 / 3 | 3 / 3 | 2 / 3 | — | [试听](public/assets/calls/sovietarty.wav) |
| 苏军 | 装甲矿车 | 3 / 3 | 3 / 3 | 3 / 3 | 2 / 3 | [试听](public/assets/calls/sovietharvester.wav) |
| 苏军 | 武直 | 3 / 3 | 3 / 3 | 3 / 3 | — | [试听](public/assets/calls/sovietheli.wav) |

具体文本和各句在成品 WAV 中的偏移秒数、时长见[台词与时间表](public/callbook.js)。
