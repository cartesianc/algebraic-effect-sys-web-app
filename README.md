# aged donkey

这是 aged donkey 的 React 工作台。业务编辑用于编写 Haskell 声明和 Workflow，业务分析用于查看 SDK 编译后的 Effect 图、资产生产路径和工作流。两个视图均从 FastAPI 后端读取框架 LSP 的解析结果。[Haskell 框架与 SDK](https://github.com/cartesianc/algebraic-effect-sys-in-haskell) · [FastAPI / LSP 后端](https://github.com/cartesianc/algebraic-effect-sys-server)

## 本地启动

先启动 FastAPI，再在本仓库运行以下命令。后端默认监听 `127.0.0.1:8000`。[后端启动指南](https://github.com/cartesianc/algebraic-effect-sys-server#启动开发服务器)

```sh
npm ci
npm run dev
```

打开工作台后，可在侧栏导入已有框架项目或新建项目。页面通过 Next.js 同源代理访问 `/api/v1/console/*`。要更换后端地址，在启动开发服务器或生产构建前设置 `EFFECT_API_URL`。[打开本地工作台](http://127.0.0.1:3000)

## 业务编辑

侧栏的「新建项目」只需选择工作区文件夹。首个命名空间默认取自文件夹名，也可自行填写，项目以首个命名空间命名。同一文件夹内的命名空间并列显示、共用 SDK。侧栏「命名空间」右侧的加号可添加程序。选择已有工作树时可用「导入已有项目」。刷新后恢复当前项目与选中的命名空间。

业务编辑顶栏的「新建」可添加 Effect 注册、资产和 Handler。「业务编辑 → Workflow」从手写的 `AST.hs` 及其引用的 Workflow 模块绘图。点击 main 可编辑根分支，点击节点可选择其所属分支，追加节点、新建组合或给匿名分支命名。具名分支可保存在原模块，也可抽出为 `Workflow/*.hs`。「业务分析 → Workflow」展示生成或优化后的报告。

业务编辑的「注册卡片」(`#cards`) 和声明图共用 LSP 返回的卡片模型。展开一项可查看 Input、demands、各角色绑定的手写实现及复用它的注册，并跳到对应源码。helper 构造的显式列表也能定位到相应列表项。

业务编辑默认打开手写声明图（`#facade`）。SDK 的 `read-effects` 读取当前 Effects.hs，图展示声明的 Input 和各类 demand。在画布上点击资产可展开生产链，已有节点保持原位。Context 与对应资产以水平短箭头相连。业务分析的生成图另有资产底栏，可多选资产并查看译文与使用方。添加注册从 JSON 生成并校验模板，手写源码页可以直接编辑已有模块。保存时校验文件版本。

手写源码页可连接后端按需启动的 Haskell Language Server（HLS），在编辑时查看诊断、悬停查询类型、跳转到定义。

## 业务分析

工作台和业务分析默认打开「生成 Effect 图」(`#plan`)。在业务编辑中保存源码、添加注册或新建命名空间后，进入该命名空间的业务分析会自动编译，成功后刷新生成结果。「业务分析」旁的问号提供自动编译说明和状态，顶栏的输出按钮可查看日志。

画布使用 LSP 从磁盘上的 `Generated/Prototype.hs` 解析出的关系。点击消费节点会点亮链上依赖的资产。在底栏勾选多个资产，画布会同时绘出它们的生产分支、共享步骤和读取方。取消其中一项后，其余路径仍然可见。勾选时保持当前视野，点击「定位所选资产路径」可将这些路径一起移入视野。方法详情按 Effect 分卡展示入口方法和调用方，点击方法名可跳转到生成源码。

使用闭包模型的 SDK 时，工作台还读取 `Generated/Program.hs` 的实际挂载。资产连线可以同时标出触发条件和取值方式。例如 LinesDemo 的 `TextLine → TextCounter` 每次发布都触发，计数时读取截至本次的行历史。底栏详情按挂载位置列出这些关系，便于比较同一节点在不同 Workflow 分支中的行为。旧版生成产物沿用其声明的访问方式。

缺少 `Prototype.hs` 时，点「生成图分析」会调用 SDK 的 `effect-codegen compiler <Namespace>` 生成标准模块。原型已存在时，画布直接读取该文件。「生成源码」(`#gened`) 展示磁盘上的 Generated 模块及其定义范围、模块内同名引用和语法诊断。点击定义可定位到源码行。

## Workflow 与运行

Workflow 顶部的 `main` 卡片标记阅读起点，业务卡片对应 AST 的 Node 挂载。Chain 用向下的直箭头连接相邻步骤。Parallel 从上方横向分叉，后续步骤沿中线向下连接。Alternative 横向展示候选分支。

Lifelong 的入口方向取决于外层组合。Chain 中的 Lifelong 从主线向右接竖花括号，Parallel 中的 Lifelong 从分支向下接横花括号。「持续监听」标在整组内容的上方，直接单元从左到右排列。LinesDemo 中，PrintLine 下方连接 TextCounter，ShowTotal 则位于它们右侧。悬停或用 Tab 聚焦连线可查看组合类型，点击业务卡片可查看挂载位置。

业务分析的 Workflow 默认展示与源码指纹一致的 `Generated/Workflow.json`。两个 Workflow 页的顶栏都可点「优化」，从已保存的源码预览规范树和诊断。业务编辑中再次点「优化」即可返回手写图。优化只读，编译成功后重新核对生成报告。

顶栏「编译」生成并构建当前命名空间，「执行」在构建成功后运行程序。底部输出面板实时显示生成日志、编译诊断、程序输出和退出码，最多保留最近 256 Ki 个字符。收起面板可继续查看画布，点击「停止」可结束正在运行的任务。
