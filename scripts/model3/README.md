# Model 3 网页资源构建

GitHub Pages 直接发布 `docs/model3-five-domains`。编辑该目录下的源模块、样式表，以及本目录的 `template.html` 和 `worker.js`。通过下列命令生成入口、渲染模块、缓存脚本和启动数据。

```sh
cd scripts/model3
npm install
npm run build
```

使用 Node.js 22 或更高版本。在同一工作区仅修改了前端代码时，可以执行 `npm run bundle`，复用本机上次构建的 `.cache`。修改了装配数据、原模型、照明或材料时应完整重建。生成物与源码一同提交。

## 资源与精度

- `assets/assembly.json` 和 `assets/studio/manifest.json` 定义装配层次与空间锚点。
- `generate-lod.mjs` 从现有 Blender 导出的高精度 GLB 生成逐网格简化版本。它使用本项目的单图元、归一化坐标、20 字节交错顶点、平移实例和 meshoptimizer 布局。
- `detail.mjs` 只选取镜头所需的原始网格，检查顶点和三角形索引逐字节一致。运行时根据实际出镜的几何对象选用覆盖全部可见零件的最小文件。若已保存完整资源，则直接复用。
- `build.mjs` 将目录、课程、照明和简化模型按使用范围分包，保留全部原始 GLB。更换模型导出格式时，同时检查 `geometry-stream.js` 的属性布局和数组顺序。
- `assets/start-v2` 与 `vehicle-v2.min.js` 配套。预览顶点按字节分组，保留坐标和法线精度，只有显示屏需要预览纹理坐标。全精度数据仍由原始 GLB 和局部包提供。装配数据按列压缩后在构建时逐字段还原比对。`assets/quick` 内的旧版四个启动包与 `vehicle.min.js` 供已打开的旧页面过渡使用，新页面只使用其中的局部高清模型。
- `media/domain-*.webp` 为本车五域入口图。驾驶辅助域和座舱域分别选取智驾计算板和前排触摸屏作为代表，其余三域使用各自总成视图。
- `model-cache.js` 使用本项目路径限定缓存范围。页面缓存随发行版本更新，模型缓存按文件内容标识复用。没有缓存支持时使用普通 HTTP 请求。

## 验收

在 HTTP 或 HTTPS 服务下打开首页、`?case=cutin`、`?view=tree`、`?lesson=overview` 和 `?node=computer&shot=twin`。在网络限速下检查首屏、时间轴拖动、镜头旋转和高清回填。可从浏览器性能面板读取 `first:home`、`first:catalogue`、`first:motion`、`model:interactive` 和 `model:detail` 标记。它们记录页面状态切换，屏幕实际绘制应另测下一帧。
