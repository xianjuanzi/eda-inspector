# 嘉立创EDA 工程体检官（eda-inspector）

#嘉立创EDA AI生态热身赛

> 面向嘉立创EDA专业版 `.eprj3` 工程的自动化体检工具：一条命令扫出位号重复、封装缺失、悬空导线、网络命名不规范、BOM 对不上、PCB 未同步等问题，并生成可直接发给同事的 HTML 报告。

- 参赛赛道：**工具生态赛道**
- 作品形态：**CLI 工具 + 规则引擎 + 可视化报告 + MCP Server**
- 依赖：**Node.js 18+，零第三方依赖**
- 数据来源：**直接解析 `.eprj3` 文件夹工程**，可选接入 **嘉立创EDA CLI** 执行官方 DRC
- AI Agent 接入：**`eda-inspector mcp`** 以 MCP Server 方式运行，Claude Code / Trae / Codex 等客户端可直接调用
- 演示视频：**[v0.5.0 演示视频](https://github.com/xianjuanzi/eda-inspector/releases/tag/v0.5.0)**

## 0. 评审材料索引

| 评审要点 | 材料位置 |
| --- | --- |
| 中文 README、安装步骤与运行命令 | 本文件「快速开始」「常用命令」 |
| 目标验收表 | **[docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)**（A01–A22，逐项通过标准与实测结果） |
| 测试案例（7 个，含运行命令与预期结果） | **[docs/CASES.md](docs/CASES.md)**，夹具位于 `demo/` 与 `test/fixtures/` |
| 自动化测试 | `node --test`，25 个用例 |
| 开发记录（真实连续 Commit） | **[docs/DEVLOG.md](docs/DEVLOG.md)** 与本仓库 Commit 历史 |
| MCP 接入说明 | **[docs/MCP.md](docs/MCP.md)** |
| 演示视频脚本与检查清单 | **[docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md)** |

安装步骤：装好 **Node.js 18+** 即可，**无需 `npm install`**（零第三方依赖），克隆后直接运行下面「快速开始」中的命令。

---

## 1. 为什么需要它

画完一张原理图只需几小时，找错却要一整天。真实的硬件项目里，下面这些问题几乎每个版本都会出现一次：

| 常见事故 | 后果 |
| --- | --- |
| 两个器件用了同一个位号 `U1` | BOM 合并、贴片错件，样板报废 |
| 器件忘了绑封装 | 转 PCB 时器件消失，出图缺件 |
| 导线没有网络名 | 电气连接断裂，板子回来才发现不通 |
| BOM 是三天前导出的 | 采购漏料，交期延误 |
| 改了原理图没同步 PCB | 封装尺寸对不上，焊盘错位 |

这些问题在编辑器里需要人工逐页翻找。**工程体检官把它们变成一条命令 + 一份报告**，适合放在每次出图前的自检环节，也可以直接接进 CI。

---

## 2. 功能一览

一次体检执行 **14 条静态规则**，实时模式下再叠加 **2 条官方 DRC 汇总**，覆盖工程结构、位号、封装、网络、BOM 与 PCB 一致性：

| 规则 | 检查项 | 级别 | 说明 |
| --- | --- | --- | --- |
| R001 | 工程索引完整 | 错误 | 缺少或损坏 `.eprj3` 索引文件 |
| R002 | 工程元数据 | 警告 | 工程名为空，影响归档与协作 |
| R003 | 原理图可用性 | 错误 | 找不到 `.esch2` 或工程内无器件 |
| R004 | 位号唯一性 | 错误 | 同一位号被多个器件使用 |
| R005 | 位号完整性 | 警告 | 器件缺位号，不会进入 BOM |
| R006 | 位号规范 | 警告 | 位号不是「字母 + 数字」形式 |
| R007 | 封装绑定 | 错误 | 器件未绑定封装，无法出 PCB |
| R008 | 器件值完整 | 警告 | 缺 Value / 型号，无法采购 |
| R009 | 悬空导线 | 错误 | 导线没有网络名，存在断连风险 |
| R010 | 网络命名规范 | 警告 | 含空格、数字开头、超长或非 ASCII |
| R011 | BOM 一致性 | 错误 | 传入 BOM 后，比对位号差异 |
| R012 | PCB 与原理图一致 | 警告 | 器件集合或封装不一致 |
| R013 | 文档语法 | 错误 | 日志记录行 JSON 语法损坏 |
| R014 | 工程规模概览 | 提示 | 输出本次体检覆盖范围 |
| R100 | 官方 DRC 错误 | 错误 | CLI 实时模式，`sch_Drc.check` 返回的 error / fatalError |
| R101 | 官方 DRC 告警 | 警告 | CLI 实时模式，悬空引脚、越界图元等告警 |

评分规则：每个错误扣 8 分，每个警告扣 3 分，提示不扣分。  
等级：**A ≥ 90 可直接投产 / B ≥ 75 轻微问题 / C ≥ 60 存在风险 / D < 60 不合格**。  
存在错误时最高只评 **B**，工程内没有可解析器件时直接标为 **D（无法评估）**，避免误给「可投产」结论。

---

## 2.1 多工程案例（通用性验证）

同一套规则已在 7 个相互独立的案例上验证，覆盖不同板型、不同缺陷组合、改版复验和异常输入，详见 **[docs/CASES.md](docs/CASES.md)**：

| 工程 | 类型 | 结果 |
| --- | --- | --- |
| `demo/starwing-board` | 3 页原理图 + PCB 控制板 | 81 分 B（缺封装、悬空导线、网络名不规范） |
| `demo/starwing-board-fixed` | 同类控制板的**修复版**，用于改版复验 | 100 分 A（3 项问题全部闭环） |
| `demo/power-board` | 2 页原理图 + 4 层 PCB 电源板 | 45 分 D（跨页位号重复、BOM 缺项/多项、PCB 未同步） |
| `test/fixtures/clean` | 健康对照板 | 100 分 A，无误报 |
| `test/fixtures/real` | 4.1.126 真实导出工程 | 离线 100 分 A；实时 97 分 A（5 条官方 DRC 告警） |
| `test/fixtures/broken` | 记录行损坏 | R013 定位到行号，不中断体检 |
| 仅含 `.eprj2` 的目录 | 不支持格式 | R001 + R003，等级 D「无法评估」 |

### 改版复验（diff）

```bash
node bin/eda-inspector.js diff demo/starwing-board demo/starwing-board-fixed
```

输出「已修复 / 新增 / 仍存在」三组问题与分数变化，用于确认改版是否闭环：

```
改版前  星翼控制板  81 / 100  B
改版后  星翼控制板（修复版）  100 / 100  A
分数变化  +19 分    错误 -2   警告 -1
结果    已修复 3   新增 0   仍存在 0
改版已闭环：上一轮检出的问题全部修复，未引入新问题。
```

### MCP Server（供 AI Agent 调用）

```bash
node bin/eda-inspector.js mcp
```

以 stdio 方式提供 3 个工具：`inspect_project`（体检并返回分数与问题明细）、`diff_projects`（改版复验）、`list_rules`（规则清单）。客户端配置示例见 [docs/MCP.md](docs/MCP.md)：

```json
{
  "mcpServers": {
    "eda-inspector": {
      "command": "node",
      "args": ["D:/tools/eda-inspector/bin/eda-inspector.js", "mcp"]
    }
  }
}
```

---

## 2.2 适用范围

- **支持**：专业版 `.eprj3` 文件夹工程（`.esch2` / `.epcb2` / `.epan2`）、可选 BOM CSV、可选 CLI 实时 DRC。
- **不支持但会明确提示**：`.eprj2` / `.epro2` 单文件工程、标准版云端工程、电气仿真与封装库几何校验。
- 详细边界与处理方式见 [docs/CASES.md](docs/CASES.md#3-异常与边界处理)。

---

## 3. 快速开始

```bash
# 1. 获取代码
git clone https://github.com/xianjuanzi/eda-inspector.git
cd eda-inspector

# 2. 无需 npm install，直接运行
node bin/eda-inspector.js --help

# 3. 体检内置演示工程并生成 HTML 报告
node bin/eda-inspector.js check demo/starwing-board --html demo/report.html

# 4. 换一块板验证同一套规则（含 BOM 比对）
node bin/eda-inspector.js check demo/power-board --bom demo/power-board/Bom.csv

# 5. 改版复验：确认修复版已闭环
node bin/eda-inspector.js diff demo/starwing-board demo/starwing-board-fixed

# 6. 作为 MCP Server 提供给 AI Agent
node bin/eda-inspector.js mcp

# 7. MCP 客户端示例：Agent 调用体检与改版复验
node demo/mcp-demo.js

# 录屏演示：按回车逐步执行全部命令，避免录制时敲错
powershell -ExecutionPolicy Bypass -File demo/run-demo.ps1
```

终端输出（节选）：

```
健康分  81 / 100    等级 B（轻微问题，建议修复后投产）
问题    错误 2   警告 1   提示 1
× [R007 封装绑定] 器件未绑定封装：R3
! [R010 网络命名规范] 网络名不规范：3V3 SYS
```

---

## 4. 常用命令

```bash
# 体检指定工程，输出 HTML + JSON
node bin/eda-inspector.js check D:/Project/MyBoard --html out/report.html --json out/report.json

# 同时检查 BOM 与原理图是否一致
node bin/eda-inspector.js check ./MyBoard --bom ./Bom.csv --html out/report.html

# 列出全部规则
node bin/eda-inspector.js rules

# 检测本机是否具备嘉立创EDA CLI（实时模式需要 4.1.60+）
node bin/eda-inspector.js doctor

# 接入编辑器实时数据（打开工程 → 执行官方 DRC → 关闭窗口）
node bin/eda-inspector.js check ./MyBoard --engine cli
```

退出码约定，便于接入 CI：

| 退出码 | 含义 |
| --- | --- |
| 0 | 未发现 `--fail-on` 指定级别的问题 |
| 1 | 命中问题（默认 `--fail-on error`） |
| 2 | 参数错误 / 工程不存在 / CLI 不可用 |

`--engine` 三种模式：

| 模式 | 行为 |
| --- | --- |
| `file`（默认） | 纯离线解析 `.eprj3`，不启动编辑器，速度最快 |
| `cli` | 通过 `lceda-pro invoke` 读取编辑器实时状态并执行官方 `sch_Drc.check` |
| `auto` | 检测到 CLI 就用实时模式，否则自动降级为 `file` |

---

## 5. 它如何"真实接入"工程数据

`.eprj3` 是文件夹化工程，核心是 V3 日志格式：每行一条记录，`{"type":...,"ticket":...}||{载荷}|`。

本工具完整实现了这套格式的读取链路：

1. **记录解析**：拆外壳与载荷，处理损坏行；
2. **最终一致性**：同 `type + id` 保留 `ticket` 最大者，`ticket` 相同比较 `client`；
3. **删除语义**：载荷为空字符串视为删除，`DELETE_DOC` 视为整份文档删除；
4. **多文档结构**：按 `DOCHEAD` 切分 `SYMBOL / FOOTPRINT / DEVICE / SCH_PAGE / PCB`；
5. **属性合并**：同时支持 `COMPONENT.attrs` 内嵌属性与独立 `ATTR` 子记录；
6. **器件库解析**：由 `DEVICE / FOOTPRINT` 文档的 `META.name` 反查封装名与型号名。

实时模式则调用编辑器官方接口：

```js
await eda.dmt_Project.getCurrentProjectInfo();
const tab = await eda.dmt_EditorControl.openDocument(page.uuid);
await eda.dmt_EditorControl.waitForDocumentReady(tab);
await eda.sch_Document.waitForAllDocsConsistent();
await eda.sch_Net.getAllNetsName();
await eda.sch_Drc.check(true, false, true);
```

已在 **嘉立创EDA专业版 4.1.126** 上实测通过：工具会短暂打开编辑器窗口（官方 DRC 依赖画布，无头会话会返回 `doctype` 错误），跑完立即关闭并销毁窗口。

`test/fixtures/real` 就是用该版本真实导出的文件夹工程，用于验证字段兼容性（`META.title`、`ATTR.parentId`、`Device`/`Footprint` 引用、JSON 字符串形式的 `DeviceName` 等）。

---

## 6. 目录结构

```
eda-inspector/
├── bin/eda-inspector.js        命令行入口
├── src/
│   ├── index.js                对外 API：inspect()
│   ├── core/
│   │   ├── records.js          .esch2 日志记录解析与最终一致性
│   │   ├── project.js          工程目录加载、索引识别
│   │   ├── extract.js          器件 / 导线 / 网络抽取
│   │   ├── rules.js            14 条体检规则
│   │   ├── score.js            评分与等级
│   │   ├── diff.js             改版复验：已修复 / 新增 / 仍存在
│   │   └── report.js           文本 / JSON / HTML 报告
│   ├── mcp/server.js           MCP Server（stdio，3 个工具）
│   └── cli/bridge.js           lceda-pro CLI 桥接（doctor/open/invoke/close）
├── demo/starwing-board/        演示工程（3 页原理图 + 1 块 PCB）
├── demo/starwing-board-fixed/  同上工程的修复版，用于改版复验
├── demo/power-board/           第二个案例：4 层电源板（不同缺陷组合）
├── test/                       25 个自动化测试 + 4 套夹具工程（含真实导出工程）
└── docs/                       验收表、多工程案例、设计说明、演示脚本、立项与提交文案
```

---

## 7. 测试

```bash
npm test
# 或
node --test
```

预期结果：**25 个测试全部通过（25 passed / 0 failed）**。

覆盖点：

- 记录解析、最终一致性、删除语义、语法校验；
- 内嵌 `attrs` 与独立 `ATTR` 两种属性写法；
- 缺陷工程能命中 9 条规则；
- 健康工程 0 错误 0 警告、得分 100；
- 评分公式、等级封顶与「无法评估」；
- 真实导出工程字段兼容；
- 损坏记录命中 R013；
- 不支持格式给出明确提示；
- HTML / JSON 报告产物；
- 改版复验：修复版 81 → 100 分、3 项已修复 0 项新增，提示类问题不产生噪声；
- MCP：握手、工具清单、体检调用、改版复验调用、错误路径、未知方法与非法 JSON 容错。

夹具工程：

- `test/fixtures/defective`：故意植入位号重复、缺封装、悬空导线、BOM 不一致等缺陷；
- `test/fixtures/clean`：全部合规，作为对照；
- `test/fixtures/real`：嘉立创EDA 4.1.126 真实导出的工程；
- `test/fixtures/broken`：包含损坏记录行，用于验证 R013 与容错。

---

## 8. 已知限制

- 当前以 `.eprj3` 文件夹工程为主；`.eprj2` / `.epro2` 单文件工程需先在编辑器内另存为文件夹工程。
- 实时模式依赖嘉立创EDA专业版 **4.1.60+**（该版本起内置 CLI）。低版本会自动降级为离线模式。
- 实时模式会短暂弹出编辑器窗口：官方 DRC 依赖画布，无头会话无法执行，属于客户端限制。
- 规则只做静态检查，不做电气仿真；官方 DRC 结果以编辑器为准。

---

## 9. 路线图

- [ ] 支持 `.eprj2` 单文件工程（zip + sqlite 解包）
- [ ] 规则配置文件 `.eda-inspector.json`，支持按项目开关规则
- [ ] Markdown / SARIF 报告，便于接入 GitHub Code Scanning
- [ ] 一键生成修复脚本（批量补封装、批量重编号）
- [x] 包装为 MCP Server，供 AI 编程助手直接调用
- [x] 改版复验：对比两个版本，输出已修复 / 新增 / 仍存在

---

## 10. 许可证

MIT，见 [LICENSE](LICENSE)。
