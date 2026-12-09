# 作品提交文案

用于赛事活动页「提交作品」，按页面字段复制即可。

## 基本信息

- 项目名称：嘉立创EDA 工程体检官
- 赛道：工具生态赛道（CLI / SDK / MCP 方向）
- 仓库：https://github.com/xianjuanzi/eda-inspector
- 演示视频：https://github.com/xianjuanzi/eda-inspector/releases/tag/v0.5.0
- 参赛话题：`#嘉立创EDA AI生态热身赛`

## 立项目标（重写版）

让 AI Agent 具备「看懂并校验嘉立创EDA工程」的能力：把 `.eprj3` 工程解析、设计规则检查、官方 DRC 调用、改版差异复验封装成零依赖的 CLI 与 MCP Server，Agent 只需传入工程路径，就能拿到结构化结论与修复建议，并且在用户改版后确认问题是否闭环。

目标是补齐 AI 参与硬件开发时最缺的一环——**可验证的工程事实**。没有它，Agent 生成的原理图/PCB 无法判断对错；有了它，生成、校验、改版复验可以形成闭环。

## 项目简介

一条命令解析 `.eprj3` 工程，检查位号重复、封装缺失、悬空导线、网络命名、BOM 一致性与 PCB 同步等 14 类问题，输出终端结论与可分享的 HTML 报告；可选接入嘉立创EDA CLI 执行官方 DRC；并可作为 MCP Server 供 Claude Code、Trae、Codex 等 Agent 直接调用。零第三方依赖，Node.js 18+ 直接运行。

## 解决的痛点

画完原理图容易，查错很慢。位号重复、忘记绑封装、导线没命名、BOM 是旧版本、改了原理图没同步 PCB，这些问题在编辑器里只能人工逐页翻。工具把它们变成一条命令和一份可核验的报告，适合放在每次出图或投产前，也可接入 CI（稳定退出码），更适合作为 Agent 的校验工具反复调用。

## 核心能力

- 完整解析 `.esch2` 日志格式：外壳/载荷拆分、ticket 最终一致性、删除语义、损坏行容错；
- 14 条静态规则 + 2 条官方 DRC 汇总规则，评分与等级封顶（有错误最高 B，无器件直接 D「无法评估」）；
- 三种引擎：`file` 离线 / `cli` 实时 / `auto` 自动降级；
- 改版复验 `diff`：输出「已修复 / 新增 / 仍存在」与分数变化，用于确认改版闭环；
- MCP Server：`inspect_project`、`diff_projects`、`list_rules` 三个工具，stdio 通信，不联网；
- 终端、JSON、HTML 三种输出；零依赖，Windows / macOS / Linux 一致。

## 通用性验证（7 个案例）

| 工程 | 类型 | 结果 |
| --- | --- | --- |
| `demo/starwing-board` | 3 页原理图 + PCB 控制板 | 81 分 B（缺封装、悬空导线、网络名不规范） |
| `demo/starwing-board-fixed` | 同类控制板修复版 | 100 分 A，改版闭环 |
| `demo/power-board` | 2 页原理图 + 4 层 PCB 电源板 | 45 分 D（跨页位号重复、BOM 缺项/多项、PCB 未同步） |
| `test/fixtures/clean` | 健康对照板 | 100 分 A，无误报 |
| `test/fixtures/real` | 4.1.126 真实导出工程 | 离线 100 分 A；实时 97 分 A（5 条官方 DRC 告警） |
| `test/fixtures/broken` | 记录行损坏 | R013 定位到行号，不中断体检 |
| 仅含 `.eprj2` 的目录 | 不支持格式 | R001 + R003，D「无法评估」 |

两块演示板的缺陷集合不重叠，说明规则与板型无关；`diff` 案例则证明改版后能确认闭环。详细命令、实测输出与异常处理见 `docs/CASES.md`。

## 完成情况对照立项目标

| 立项目标 | 完成情况 |
| --- | --- |
| 零依赖可运行 | 已实现，`node --test` 25 个用例全部通过 |
| 解析 `.eprj3` 工程 | 已实现，覆盖真实 4.1.126 导出工程 |
| 静态缺陷检查 | 14 条规则，两块不同板型均命中预期缺陷 |
| 官方 DRC 接入 | 已实现，4.1.126 实测返回 5 条告警 |
| 可视化报告 | 已实现，单文件 HTML，含分数、清单与修复建议 |
| CI 可用 | 已实现，退出码 0/1/2 区分结果与错误 |
| 改版闭环复验 | 已实现，81 B → 100 A，已修复 3、新增 0 |
| AI Agent 可调用 | 已实现，MCP Server 3 个工具，6 个集成测试覆盖 |

## 已知限制

- 实时模式需客户端 4.1.60+，官方 DRC 依赖画布，会短暂打开编辑器窗口；
- `.eprj2` / `.epro2` 单文件工程需先另存为文件夹工程；
- 只做静态规则与官方 DRC，不做电气仿真、热分析与封装库几何校验；
- MCP 层只提供工具调用，不内置大模型；模型侧由 Agent 自带，因此不限厂商。

## 复现命令

```bash
git clone https://github.com/xianjuanzi/eda-inspector.git
cd eda-inspector
node --test
node bin/eda-inspector.js check demo/starwing-board --html demo/report.html
node bin/eda-inspector.js check demo/power-board --bom demo/power-board/Bom.csv
node bin/eda-inspector.js diff demo/starwing-board demo/starwing-board-fixed
node bin/eda-inspector.js check test/fixtures/real --engine cli
node bin/eda-inspector.js mcp
```

预期：25 个测试通过；控制板 81 分 B；电源板 45 分 D；改版复验 81 B → 100 A（已修复 3、新增 0）；真实工程实时模式返回 5 条官方 DRC 告警。
