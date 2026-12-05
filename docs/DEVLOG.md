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
