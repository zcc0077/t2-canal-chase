# 河道追逐 · Concrete Run

一局受《终结者 2》河道追逐启发的伪 3D 街机游戏。用浏览器打开 `dist/river-chase.html` 即可离线游玩。河道和车辆实时渲染，画面、音频和按键提示均包含在成品中。

## 怎么玩

- 开场里，卡车在横跨河道的桥面上对准渠口，撞开护栏，沿河道中线落入渠底。切入追逐后，用 **A / D** 或 **← / →** 控制约翰转向，骑过发光油桶补油。
- 约翰先在渠底骑约 35 秒。T‑800 在高处沿自己的路线支援，卡车掉到约半血时镜头才切到哈雷，再沿隔堤追约 10 秒后起跳。
- 落地后观察卡车左右摆位。通道变绿且出现「现在按 Shift」时加速越过。错过一次可等下一个空档，经过桥梁时从中柱旁绕行。
- 接上约翰后，横移对准后方卡车，按住**空格**持续开火。**Esc** 或 **P** 暂停，失败后可以从当前章节重试。
- 触屏显示转向、加速和开火按钮。点顶部「驾驶室」可查看 T‑1000 的挡风玻璃近景，追逐会暂停，关掉近景后继续。

## 从源码运行

```sh
npm ci
npm test
npm run build
```

也可以在项目目录运行 `python3 -m http.server 18766`，从浏览器打开本机 18766 端口预览源码版。

## 电影参考

电影里的小型越野摩托、并行服务道、飞入渠底、并车接人和桥下收尾用于组织镜头。油桶、血条、择机超车和带约翰回头反击是这个游戏的玩法调整。

- [STUDIOCANAL 发布的追逐片段](https://www.youtube.com/watch?v=fXDHQtsReWM)
- [Honda 官方对约翰 XR100R 的介绍](https://global.honda/en/stories/163-2505-honda-motorcycle-entertainment.html)
- [IMCDb 里的拖车剧照](https://www.imcdb.org/v006433.html)
- [拍摄回顾与车辆资料](https://www.film89.co.uk/behind-the-scenes-of-the-making-of-t2s-iconic-canal-chase-scene/)
- [剧本中的河道追逐，第 47A–47K 场](https://assets.scriptslug.com/live/pdf/scripts/terminator-2-judgement-day-1991.pdf#page=24)
- [Ars Technica 对成片追逐段落的回顾](https://arstechnica.com/features/2026/08/our-10-favorite-scenes-from-t2-judgment-day/)

## 美术素材

- `assets/valley.webp` 是用内置 ImageGen 生成的远景，提示以 1991 年圣费尔南多谷、夕照、尘霭、棕榈和低矮建筑为主题。河道、桥梁与角色运动由 Canvas 实时绘制。
- `assets/truck-atlas.webp` 包含 Freightliner 拖车的正面、背面转向和车头俯冲图集。挡风玻璃和 `assets/driver-cab.webp` 中的近景使用同一个低多边形驾驶员。约翰和摩托车由 Canvas 绘制。
- `assets/chase-mix.mp3` 包含本地电影追逐片段的配乐选段和独立撞击声，并避开约翰的喊叫片段。配乐按接近隔堤尽头、起跳和落地接续，铁网门和其他撞击声随游戏事件触发。
- [罗伯特·帕特里克饰演 T‑1000 驾驶拖车的剧照参考](https://www.gettyimages.co.uk/detail/news-photo/the-movie-terminator-2-judgment-day-directed-by-james-news-photo/1203004143)
