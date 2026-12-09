# 开发记录

赛事要求保留从启动阶段开始的真实、连续开发记录。本文件按日期记录每次实质性开发，提交时同步更新。

记录格式：

```
## YYYY-MM-DD
- 目标：
- 完成：
- 验证：
- 下一步：
```

---

## 2026-12-04

- 目标：完成立项方案与技术选型，跑通最小解析链路。
- 完成：
  - 确定选题「嘉立创EDA 工程体检官」，赛道为工具生态；
  - 实现 `.esch2` 日志解析（外壳/载荷拆分、ticket 最终一致性、删除语义、`DELETE_DOC`）；
  - 实现工程加载（`.eprj3` 索引识别、`sch/` `pcb/` 目录扫描）；
  - 实现器件 / 导线 / 网络抽取，兼容内嵌 `attrs` 与独立 `ATTR` 两种写法；
  - 落地 14 条规则、评分体系、终端 / JSON / HTML 三种报告；
  - 编写 2 套夹具工程与 12 个自动化测试，全部通过；
  - 完成演示工程 `demo/starwing-board` 与 3 分钟演示脚本。
- 验证：
  - `node --test` → 12 passed / 0 failed；
  - `node bin/eda-inspector.js check demo/starwing-board` → 81 分 B 级，命中 2 错误 1 警告；
  - `check test/fixtures/clean` → 100 分 A 级，0 错误 0 警告。
- 下一步：
  - 升级嘉立创EDA专业版到 4.1.60+，验证 `--engine cli` 实时模式与官方 DRC；
  - 用真实工程做回归，补充字段兼容；
  - 录制演示视频，提交报名立项。

---

## 2026-12-05

- 目标：升级客户端后完成实时模式验证，并用真实工程校准解析器。
- 完成：
  - 客户端升级到 4.1.126，`doctor` 显示 bridge 已连接；
  - 用 CLI `dmt_Project.createProject` + `sch_SourcePrimitiveComponent.add` 生成真实 `.eprj3` 工程，确认盘上字段；
  - 修正解析器：`META.title`、`ATTR.parentId`、`Device`/`Footprint` 引用、`DeviceName` 的 JSON 字符串形态、`FootprintName` 来自器件库；
  - 增加标题栏 `Drawing-Symbol` 特殊器件豁免，消除位号/封装误报；
  - 实时模式改为可见窗口执行官方 DRC（无头会话会报 `doctype(0)` 不支持），完成后自动关闭窗口；
  - 新增 R100/R101 两条官方 DRC 汇总规则，按 error / warn 分别计分。
- 验证：
  - `node --test` → 13 passed / 0 failed（新增真实工程用例）；
  - `check test/fixtures/real` → R1 / PX9210K / BGA-96_L9.5-W9.5_AMCBGA_PX9210K / 10k / P1，全部正确；
  - `check <真实工程> --engine cli` → 引擎显示「嘉立创EDA CLI（实时）」，官方 DRC 返回 5 条告警并汇总为 R101。
- 下一步：
  - 用更多真实工程补回归样本；
  - 录制演示视频（建议补一段实时 DRC 片段）；
  - 整理提交材料，报名立项。

---

## 2026-12-06

- 目标：按赛事要求补齐统一参赛话题与开源源材料，发布演示视频。
- 完成：
  - README、Release 说明加入 `#嘉立创EDA AI生态热身赛`；
  - 基于真实录屏制作 81 秒演示视频，增加使用场景片头、异常处理解说、限制与复现片尾；
  - 视频上传 GitHub Release，README 增加视频入口；
  - 补充真实克隆地址与测试预期输出。
- 验证：
  - Release 附件可公开下载，README 与 Release 均含参赛话题；
  - `node --test` → 13 passed / 0 failed。
- 下一步：
  - 强化「通用性」证据：补充不同板型、不同缺陷组合的独立案例；
  - 完善异常与不支持场景的处理说明。

---

## 2026-12-07

- 目标：立项通过后，按评审对「通用性」的关注补充多工程验证。
- 完成：
  - 新增第二个独立案例 `demo/power-board`：4 层电源板、2 页原理图，缺陷组合与演示工程完全不重叠（跨页位号重复、中文位号、缺位号、BOM 缺项与多项、PCB 未同步），实测 45 分 D；
  - 新增 `test/fixtures/broken`：包含损坏记录行，用于验证 R013 定位到行号且不中断体检；
  - 新增 `docs/CASES.md`：6 个独立案例的复现命令、实际输出、适用范围与异常处理表；
  - 评分体系补两条硬约束：存在错误时最高只评 B；工程内 0 个器件时标为 D「无法评估」，避免误给可投产结论；
  - 测试从 13 个增加到 15 个。
- 验证：
  - `node --test` → 15 passed / 0 failed；
  - `check demo/power-board --bom ...` → 45 分 D，命中 R004/R005/R006/R007/R008/R009/R010/R011/R012；
  - `check test/fixtures/broken` → R013 命中，等级 B 且不出现「可直接投产」；
  - 仅含 `.eprj2` 的目录 → R001 + R003，等级 D「无法评估」，退出码 1；路径不存在 → 中文提示，退出码 2。
- 下一步：
  - 同步更新演示视频中的测试数量与片头片尾；
  - 整理作品提交文案，在赛事页提交。

---

## 2026-12-09

- 目标：按赛事「AI 驱动硬件开发工具生态」定位补强能力，让工具能被 AI Agent 直接调用，并支持改版后的闭环复验。
- 完成：
  - 新增 `diff` 子命令与 `src/core/diff.js`：对比同一工程改版前后两个版本，输出「已修复 / 新增 / 仍存在」与分数变化；按「规则 + 问题描述 + 明细」匹配，不使用行号，避免重新排版产生假差异；提示类（R014 工程规模）不参与对比；
  - 新增 `src/mcp/server.js`：基于 stdio 的 MCP Server，暴露 `inspect_project`、`diff_projects`、`list_rules` 三个工具，stdout 仅输出 JSON-RPC，错误以 `isError` 返回而不退出进程；
  - 新增 `demo/starwing-board-fixed`：把控制板的 3 个问题按建议修复，用于演示 81 分 B → 100 分 A 的改版闭环；
  - 新增 `docs/MCP.md`：客户端配置、工具说明、真实调用示例与排查表；
  - 新增 `demo/mcp-demo.js`：可直接运行的最小 MCP 客户端示例（握手 → 工具清单 → 体检 → 改版复验）；
  - README、CASES、验收表同步补充 MCP 与改版复验，版本号升到 0.5.0。
- 验证：
  - `node --test` → 25 passed / 0 failed（新增 10 个：4 个改版对比 + 6 个 MCP 集成）；
  - `node bin/eda-inspector.js diff demo/starwing-board demo/starwing-board-fixed` → 81 B → 100 A，已修复 3、新增 0、仍存在 0，退出码 0；
  - MCP 实测：`initialize` 返回协议 2024-11-05，`tools/list` 返回 3 个工具，`inspect_project` 返回 81 分 B 与逐条建议，非法 JSON 返回 -32700 后服务继续可用。
- 下一步：
  - 更新演示视频，加入改版复验与 MCP 片段；
  - 发布 v0.5.0 Release 并在赛事页提交。

  （已完成）新版演示视频 1 分 37 秒：片头 + 原 CLI/DRC 实拍 + 改版复验与 MCP 终端实拍 + 片尾，已上传 v0.5.0 Release。
