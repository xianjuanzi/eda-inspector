# 作品提交文案

用于赛事活动页「提交作品」，按页面字段复制即可。

## 基本信息

- 项目名称：嘉立创EDA 工程体检官（eda-inspector）
- 赛道：工具生态赛道（CLI / 脚本 / 插件方向）
- 仓库：https://github.com/xianjuanzi/eda-inspector
- 演示视频：https://github.com/xianjuanzi/eda-inspector/releases/tag/v0.4.0
- 参赛话题：`#嘉立创EDA AI生态热身赛`

## 项目简介

面向嘉立创EDA专业版硬件工程师的工程体检工具。一条命令解析 `.eprj3` 工程，检查位号重复、封装缺失、悬空导线、网络命名、BOM 一致性与 PCB 同步等 14 类问题，输出终端结论与可分享的 HTML 报告；可选接入嘉立创EDA CLI 执行官方 DRC。零第三方依赖，Node.js 18+ 直接运行。

## 解决的痛点

画完原理图容易，查错很慢。位号重复、忘记绑封装、导线没命名、BOM 是旧版本、改了原理图没同步 PCB，这些问题在编辑器里只能人工逐页翻。工具把它们变成一条命令和一份可核验的报告，适合放在每次出图或投产前的自检环节，也可接入 CI（提供稳定退出码）。

## 核心能力

- 完整解析 `.esch2` 日志格式：外壳/载荷拆分、ticket 最终一致性、删除语义、损坏行容错；
- 14 条静态规则 + 2 条官方 DRC 汇总规则，评分与等级封顶（有错误最高 B，无器件直接 D 无法评估）；
- 三种引擎：`file` 离线 / `cli` 实时 / `auto` 自动降级；
- 终端、JSON、HTML 三种输出；
- 零依赖，Windows / macOS / Linux 一致。

## 通用性验证（6 个独立案例）

| 工程 | 类型 | 结果 |
| --- | --- | --- |
| `demo/starwing-board` | 3 页原理图 + PCB 控制板 | 81 分 B（缺封装、悬空导线、网络名不规范） |
| `demo/power-board` | 2 页原理图 + 4 层 PCB 电源板 | 45 分 D（跨页位号重复、BOM 缺项/多项、PCB 未同步） |
| `test/fixtures/clean` | 健康对照板 | 100 分 A，无误报 |
| `test/fixtures/real` | 4.1.126 真实导出工程 | 离线 100 分 A；实时 97 分 A（5 条官方 DRC 告警） |
| `test/fixtures/broken` | 记录行损坏 | R013 定位到行号，不中断体检 |
| 仅含 `.eprj2` 的目录 | 不支持格式 | R001 + R003，D「无法评估」 |

两块演示板的缺陷集合不重叠，说明规则与板型无关。详细命令、实测输出与异常处理见 `docs/CASES.md`。

## 完成情况对照立项目标

| 立项目标 | 完成情况 |
| --- | --- |
| 零依赖可运行 | 已实现，`node --test` 15 个用例全部通过 |
| 解析 `.eprj3` 工程 | 已实现，覆盖真实 4.1.126 导出工程 |
| 静态缺陷检查 | 14 条规则，两块不同板型均命中预期缺陷 |
| 官方 DRC 接入 | 已实现，4.1.126 实测返回 5 条告警 |
| 可视化报告 | 已实现，单文件 HTML，含分数、清单与修复建议 |
| CI 可用 | 已实现，退出码 0/1/2 区分结果与错误 |

## 已知限制

- 实时模式需客户端 4.1.60+，官方 DRC 依赖画布，会短暂打开编辑器窗口；
- `.eprj2` / `.epro2` 单文件工程需先另存为文件夹工程；
- 只做静态规则与官方 DRC，不做电气仿真、热分析与封装库几何校验。

## 复现命令

```bash
git clone https://github.com/xianjuanzi/eda-inspector.git
cd eda-inspector
node --test
node bin/eda-inspector.js check demo/starwing-board --html demo/report.html
node bin/eda-inspector.js check demo/power-board --bom demo/power-board/Bom.csv
node bin/eda-inspector.js check test/fixtures/real --engine cli
```

预期：15 个测试通过；控制板 81 分 B；电源板 45 分 D；真实工程实时模式返回 5 条官方 DRC 告警。
