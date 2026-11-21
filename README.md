# aged donkey

代码编辑端的「注册卡片」(`#cards`) 和声明图共用 LSP 返回的卡片模型。展开一项可查看 Input、demands、各角色绑定的手写实现及复用它的注册，并跳到对应源码。helper 构造的显式列表也能定位到相应列表项。

Facade 编译端默认打开手写声明图（`#facade`）。SDK 的 `read-effects` 读取当前 Effects.hs，图展示声明的 Input 和各类 demand。点击资产可以查看它声明的生产链和使用方。添加注册从 JSON 生成并校验模板，手写源码页可以直接编辑已有模块。保存时校验文件版本。

代码分析端的「生成源码」(`#gened`) 读取磁盘上的 Generated 模块。模块索引、定义范围、模块内同名引用与语法诊断来自 Haskell 语法树。点击定义可定位到源码行。编辑 Facade 后，已经生成的代码仍可审阅。

工作台和 Gen 审阅端默认打开「Effect 图」(`#plan`)。LSP 直接解析磁盘上的 `Generated/Prototype.hs`。点击消费节点会点亮链上依赖的资产，点击资产展开生产分支及其读取方。方法详情取自原型的方法图，可以查看可达方法并跳转到生成源码。修改 Facade 后，Gen 图继续展示上一次生成的版本。

缺少 `Prototype.hs` 时，点「生成图分析」会运行框架原有的 `workflow` 命令，生成该命名空间的标准模块后打开画布。已有原型的读取和刷新只需本地文件。

Workflow 顶部的 `main` 卡片标记阅读起点，业务卡片对应 AST 的 Node 挂载。Chain 用向下的直箭头连接相邻步骤。Parallel 从上方横向分叉，后续步骤沿中线向下连接。Alternative 横向展示候选分支。

Lifelong 的入口方向取决于外层组合。Chain 中的 Lifelong 从主线向右接竖花括号，Parallel 中的 Lifelong 从分支向下接横花括号。`lifelong 作用域` 标在整组内容的上方，直接单元从左到右排列。LinesDemo 中，PrintLine 下方连接 TextCounter，ShowTotal 则位于它们右侧。悬停或用 Tab 聚焦连线可查看组合类型，点击业务卡片可查看挂载位置。

Workflow 优先展示与源码指纹一致的 `Generated/Workflow.json`。报告缺失或过期时，顶栏显示「AST 优化」，点击即可从当前源码预览规范树和诊断。只有 `AST.hs` 的命名空间也能预览。优化只读，编译成功后重新核对生成报告。

顶栏「编译」生成并构建当前命名空间，「执行」在构建成功后运行程序。底部输出面板实时显示生成日志、编译诊断、程序输出和退出码，最多保留最近 256 Ki 个字符。收起面板可继续查看画布，点击「停止」可结束正在运行的任务。

本地启动时先按后端 README 绑定框架工作树并启动 FastAPI，再运行 `npm ci` 和 `npm run dev`。页面通过 Next.js 的同源代理读取 `/api/v1/console/*`，默认后端为 `http://127.0.0.1:8000`。使用其他后端地址时，在启动开发服务器或生产构建之前设置 `EFFECT_API_URL`。

默认开发地址为 [aged donkey](http://127.0.0.1:3000)。
