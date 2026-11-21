# Effect Studio

Console 主画布沿 `input` 展示进入 AST 的消费链，包括 alternative 的选择入口。点击消费链的节点或连线，资产面板会点亮整条链依赖的契约，并标出 `requests`、`requires`、`streams`。点击多个消费链共用的前缀时，可在资产面板选择终点。

点击右侧资产卡片，主画布会定位完整生产链，沿 Input 显示每个注册，包括中间的 Pure 与末端 Context。共线段复用原有消费链卡片，绿色虚线接出生产分支。资产面板同步列出各步骤，再点资产可收起分支并恢复原视野。查看生产节点的 Handler 时保留消费链的需求高亮。

点击注册可查看 Handler 绑定和源码。顶栏「添加注册」通过 SDK 校验后写入当前命名空间的 `Effects.hs`。尚未挂载、也不生产资产的注册可通过顶栏搜索查看。

Workflow 顶部的 `main` 卡片标记阅读起点，业务卡片对应 AST 的 Node 挂载。Chain 用向下的直箭头连接相邻步骤。Parallel 从上方横向分叉，后续步骤沿中线向下连接。Alternative 横向展示候选分支。

Lifelong 的入口方向取决于外层组合。Chain 中的 Lifelong 从主线向右接竖花括号，Parallel 中的 Lifelong 从分支向下接横花括号。`lifelong 作用域` 标在整组内容的上方，直接单元从左到右排列。LinesDemo 中，PrintLine 下方连接 TextCounter，ShowTotal 则位于它们右侧。悬停或用 Tab 聚焦连线可查看组合类型，点击业务卡片可查看挂载位置。

Workflow 优先展示与源码指纹一致的 `Generated/Workflow.json`。报告缺失或过期时，顶栏显示「AST 优化」，点击即可从当前源码预览规范树和诊断。只有 `AST.hs` 的命名空间也能预览。优化只读，编译成功后重新核对生成报告。

顶栏「编译」生成并构建当前命名空间，「执行」在构建成功后运行程序。底部输出面板实时显示生成日志、编译诊断、程序输出和退出码，最多保留最近 256 Ki 个字符。收起面板可继续查看画布，点击「停止」可结束正在运行的任务。

本地启动时先按后端 README 发布至少一个命名空间快照并启动 FastAPI，再运行 `npm ci` 和 `npm run dev`。页面通过 Next.js 的同源代理读取 `/api/v1/console/*`，默认后端为 `http://127.0.0.1:8000`。使用其他后端地址时，在启动开发服务器或生产构建之前设置 `EFFECT_API_URL`。

默认开发地址为 [Effect Studio](http://127.0.0.1:3000)。
