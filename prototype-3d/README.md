# 河道追逐 3D

## 完整追逐

`dist/river-chase-3d.html` 是完整的单文件游戏。双击用支持 WebGL 2 的浏览器打开，页面内已封装引擎、模型及音频。`assets/pursuit.blend` 是包含完整和破损卡车、两辆摩托及两个人物的可编辑模型工程，`assets/pursuit.glb` 供浏览器加载。

- A / D 或左右方向键转向。先控制约翰，沿途拾取发光油桶。
- 接管 T‑800 后驶过高架隔堤、撞开网门，从两渠汇流口跃下。
- 卡车让出空档后按 Shift 超车。并排提示亮起时按空格接人，接人后按住空格攻击后方卡车。
- Esc 暂停或继续，R 从头开始。失败后可以从最近的检查点重试。触控屏显示对应控件。

重建完整版

```sh
npm ci
blender -b --factory-startup --python-exit-code 1 --python prototype-3d/blender/export_scene.py -- full
npm run build:chase-3d
npm test
```

## 独立救援样片

`dist/canal-rescue-3d.html` 是单文件成品。用支持 WebGL 2 的浏览器直接打开即可。Three.js、模型和音频都随文件封装。

- A / D 转向，W / S 调整速度。
- 靠到约翰身边，等提示变绿后按空格接人。
- Esc 暂停或继续，R 重来。触控屏可使用屏幕按钮。

样片对照本地参考视频约 05:22–05:28 的并排接人、越野车侧倒和三轴碾压。模型、人物网格以及关节由 Blender Python 源码生成。`assets/rescue.blend` 是可编辑模型工程，`assets/rescue.glb` 用于网页。游戏循环和动作在 `src/`。

从仓库根目录重建

```sh
npm ci
blender -b --factory-startup --python-exit-code 1 --python prototype-3d/blender/export_scene.py
npm run build:3d
npm test
```

手动编辑 Blender 工程时，把修改后的资产导出到 `prototype-3d/assets/rescue.glb`。各模型根节点应位于原点，保留轮组、乘骑定位点及关节的节点名称。
