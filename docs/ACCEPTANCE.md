# 目标验收表

项目：嘉立创EDA 工程体检官（eda-inspector）
版本：0.5.0
验收环境：Windows 11 + Node.js 18+，嘉立创EDA专业版 4.1.126（实时模式）

| 编号 | 验收目标 | 验收方式 | 通过标准 | 当前结果 | 状态 |
| --- | --- | --- | --- | --- | --- |
| A01 | 零依赖可运行 | `node bin/eda-inspector.js --help` | 无需 `npm install` 即可输出帮助 | 帮助正常输出 | 通过 |
| A02 | 识别 `.eprj3` 工程 | `node bin/eda-inspector.js check demo/starwing-board` | 正确识别工程名、原理图数量、PCB 数量 | 星翼控制板 / 3 页 / 1 PCB | 通过 |
| A03 | 日志格式解析 | `npm test` 中“解析单行记录”“最终一致性”“删除记录”用例 | ticket 覆盖、client 决胜、删除语义均正确 | 25/25 通过 | 通过 |
| A04 | 器件与网络抽取 | 健康夹具工程 | 4 个器件、4 条网络、封装与型号完整 | 与预期一致 | 通过 |
| A05 | 缺陷检出能力 | 缺陷夹具工程 | 命中 R004/R005/R006/R007/R008/R009/R010/R011/R012 共 9 条规则 | 全部命中 | 通过 |
| A06 | 无误报 | 健康夹具工程 | 0 错误、0 警告、得分 100、等级 A | 100 分 A 级 | 通过 |
| A07 | 评分与等级 | `test/inspector.test.js` 评分用例 | 错误 -8、警告 -3、提示 0，等级阈值正确 | 通过 | 通过 |
| A08 | HTML 报告 | `node bin/eda-inspector.js check demo/starwing-board --html demo/report.html` | 生成自包含 HTML，含分数、问题明细、修复建议 | 生成成功，可直接双击打开 | 通过 |
| A09 | JSON 报告 | 同上 `--json demo/report.json` | 输出结构化结果，字段稳定可序列化 | 通过 | 通过 |
| A10 | BOM 一致性 | `check test/fixtures/defective --bom Bom.csv` | 报出 BOM 缺失位号与多余位号 | 两类问题均报出 | 通过 |
| A11 | 退出码可用于 CI | `--fail-on error` 分别在有/无错误工程运行 | 有错退出 1，无错退出 0 | 符合预期 | 通过 |
| A12 | CLI 实时模式 | `doctor` 后执行 `check <工程> --engine cli` | 打开工程、执行官方 DRC、关闭窗口并汇总结果 | 4.1.126 实测：返回 5 条 DRC 告警并生成 R101 | 通过 |
| A13 | 异常友好 | 传入不存在路径 | 中文提示，无堆栈 | 提示“工程路径不存在” | 通过 |
| A14 | 性能 | 14 器件演示工程体检 | 单次运行 < 1 秒 | 约 0.05 秒 | 通过 |
| A15 | 真实工程兼容 | `check test/fixtures/real` | 正确解析 4.1.126 导出的器件、封装、型号与图页标题 | R1 / PX9210K / BGA-96… / 10k / P1 | 通过 |
| A16 | 跨工程复用 | `check demo/power-board --bom demo/power-board/Bom.csv` | 无需改配置，同一套规则在另一块板命中断言缺陷 | 45 分 D，命中 R004/R005/R006/R007/R008/R009/R010/R011/R012 | 通过 |
| A17 | 损坏记录容错 | `check test/fixtures/broken` | 定位到具体行号，其余记录继续解析 | R013 命中，报告正常输出 | 通过 |
| A18 | 结论不误导 | `check` 含错误工程 / 0 器件工程 | 有错误时最高 B；0 器件标 D 无法评估 | 92 分显示 B（存在错误）；`.eprj2` 目录显示 D 无法评估 | 通过 |
| A19 | 改版闭环复验 | `diff demo/starwing-board demo/starwing-board-fixed` | 输出已修复/新增/仍存在三组问题与分数变化 | 81 B → 100 A，已修复 3、新增 0、仍存在 0 | 通过 |
| A20 | 改版对比抗噪 | 同上，观察提示类问题 | 行号变化与工程规模变化不产生假差异 | 按规则+描述+明细匹配，R014 已过滤 | 通过 |
| A21 | MCP 接入 | `node bin/eda-inspector.js mcp` + MCP 客户端 / `test/mcp.test.js` | 完成握手，暴露 3 个工具并可返回体检与差量结果 | 6 个集成测试全部通过 | 通过 |
| A22 | MCP 容错 | 传入不存在路径 / 非法 JSON / 未知方法 | 返回可读错误或 `-32601`，服务不退出 | 均符合预期 | 通过 |

## 复现步骤（评审可直接照做）

```bash
git clone https://github.com/xianjuanzi/eda-inspector.git
cd eda-inspector
node --test                     # 期望 25 个用例全部通过
node bin/eda-inspector.js check demo/starwing-board --html demo/report.html
node bin/eda-inspector.js check demo/power-board --bom demo/power-board/Bom.csv
node bin/eda-inspector.js check test/fixtures/defective --bom test/fixtures/defective/Bom.csv
node bin/eda-inspector.js check test/fixtures/broken
node bin/eda-inspector.js diff demo/starwing-board demo/starwing-board-fixed
node bin/eda-inspector.js mcp   # 供 MCP 客户端调用，Ctrl+C 退出
```

## 说明

- A12 已在嘉立创EDA专业版 4.1.126 上实测通过。实时模式会短暂弹出编辑器窗口，因为官方 DRC 依赖画布，无头会话会返回 doctype 错误。
- A15 使用 4.1.126 真实导出的工程，位于 `test/fixtures/real`；离线模式下所有核心检查不依赖客户端。
- 夹具工程中的缺陷均为刻意植入，用于验证规则；`test/fixtures/clean` 为对照组。
