# 多工程案例与适用范围

本工具的核心能力是「解析 `.eprj3` → 抽取器件/网络/PCB → 跑规则 → 出报告」，与具体板型无关。
下面用 **7 个相互独立的案例**验证同一套规则如何在不同板型、不同缺陷组合、异常输入下复用，其中 C7 演示改版后的闭环复验。

## 1. 案例总览

| 编号 | 工程 | 类型 | 主要缺陷 / 特征 | 实测结果 |
| --- | --- | --- | --- | --- |
| C1 | `demo/starwing-board` | 3 页原理图 + 1 块 PCB 控制板 | 缺封装、悬空导线、网络名含空格 | 81 分 B，2 错误 1 警告 |
| C2 | `demo/power-board` | 2 页原理图 + 4 层 PCB 电源板 | 跨页位号重复、中文位号、缺位号、BOM 缺项与多项、PCB 未同步 | 45 分 D，5 错误 5 警告 |
| C3 | `test/fixtures/clean` | 健康对照板 | 无缺陷 | 100 分 A，0 错误 0 警告 |
| C4 | `test/fixtures/real` | 嘉立创EDA 4.1.126 真实导出工程 | 真实字段结构、标题栏特殊器件 | 离线 100 分 A；实时 97 分 A（5 条官方 DRC 告警） |
| C5 | 临时目录 + `.eprj2` | 不支持的单文件工程 | 非 `.eprj3` 格式 | R001 + R003，等级 D「无法评估」 |
| C6 | `test/fixtures/broken` | 记录行损坏的工程 | 第 4 行外壳 JSON 缺括号 | R013，92 分但**不评为可投产** |
| C7 | `demo/starwing-board` → `demo/starwing-board-fixed` | 同一工程改版前后 | 3 个问题按建议修复后复验 | 81 分 B → 100 分 A，已修复 3、新增 0 |

C1 与 C2 的缺陷集合**完全不重叠**，说明规则不是为某一块板定制的；C7 则说明工具能在改版后确认问题已闭环。

## 2. 逐个案例的复现命令与结果

### C1 控制板：出图前的常规自检

```bash
node bin/eda-inspector.js check demo/starwing-board --html demo/report.html
```

实际输出：

```
规模    3 个原理图文件 / 14 个器件 / 8 个网络 / 1 个 PCB
健康分  81 / 100    等级 B（轻微问题，建议修复后投产）
问题    错误 2   警告 1   提示 1
× [R007 封装绑定] 器件未绑定封装：R3
× [R009 悬空导线] 存在 1 段未命名导线
! [R010 网络命名规范] 网络名不规范：3V3 SYS
```

### C2 电源板：另一块板、另一组缺陷

```bash
node bin/eda-inspector.js check demo/power-board \
  --bom demo/power-board/Bom.csv \
  --html demo/power-board-report.html
```

实际输出（节选）：

```
规模    2 个原理图文件 / 9 个器件 / 4 个网络 / 1 个 PCB
健康分  45 / 100    等级 D（不合格）
问题    错误 5   警告 5   提示 1
× [R004 位号唯一性] 位号 U1 重复出现 2 次（P1 的 TPS5430 与 P2 的 LM2596）
× [R007 封装绑定] 器件未绑定封装：R5
× [R009 悬空导线] 存在 1 段未命名导线
× [R011 BOM 一致性] BOM 缺少 3 个原理图位号：电阻2、R5、C3
× [R011 BOM 一致性] BOM 中有 1 个位号不在原理图内：C99
! [R005 位号完整性] 器件缺少位号：LED-GREEN
! [R006 位号规范] 位号格式不规范：电阻2
! [R008 器件值完整] 器件缺少型号或数值：C3
! [R010 网络命名规范] 网络名不规范：5V RAIL
! [R012 PCB 与原理图一致] 原理图有 5 个器件未出现在 PCB：R1、U1、电阻2、R5、C3
```

同一份代码、同一条命令，无需为电源板做任何配置。

### C3 健康对照：确认不误报

```bash
node bin/eda-inspector.js check test/fixtures/clean
```

```
健康分  100 / 100    等级 A（可直接投产）
问题    错误 0   警告 0   提示 1
```

### C4 真实导出工程：字段兼容 + 官方 DRC

```bash
# 离线解析真实工程
node bin/eda-inspector.js check test/fixtures/real

# 接入编辑器实时数据（需客户端 4.1.60+ 并已启动）
node bin/eda-inspector.js check test/fixtures/real --engine cli
```

离线：`100 分 A`。实时（4.1.126 实测）：

```
引擎    嘉立创EDA CLI（实时）
健康分  97 / 100    等级 A（可直接投产）
! [R101 官方 DRC 告警] 嘉立创EDA 官方 DRC 报告 5 个告警
    OBJECTOUTSIDESHEET ×1；CHECKFLOATPIN ×4；涉及 R1
```

### C5 不支持的单文件工程：明确降级，不乱给结论

```bash
# 目录内只有 旧工程.eprj2
node bin/eda-inspector.js check <该目录>
```

```
健康分  84 / 100    等级 D（无法评估：工程内没有可解析的器件）
× [R001 工程索引完整] 未找到 .eprj3 工程索引文件
× [R003 原理图可用性] 工程内没有找到 .esch2 原理图文件
加载提示
  - 未找到 .eprj3 索引文件，仅按目录结构扫描设计文件
```

### C6 记录行损坏：定位到行号，不中断体检

```bash
node bin/eda-inspector.js check test/fixtures/broken
```

```
健康分  92 / 100    等级 B（存在错误，需修复后投产）
× [R013 文档语法] 发现 1 行记录语法错误
    第 4 行：记录外壳不是合法 JSON：Expected ',' or '}' ...
    位置 sch/Schematic1/P1.esch2
```

其余合法记录仍会被解析，报告继续输出，不会因为一行损坏而整体失败。

### C7 改版复验：确认修复已闭环

按 C1 的修复建议改三处（R3 补封装、删除悬空导线、`3V3 SYS` 改名为 `VCC_3V3`），得到 `demo/starwing-board-fixed`，再对比两个版本：

```bash
node bin/eda-inspector.js diff demo/starwing-board demo/starwing-board-fixed
```

实际输出：

```
改版前  星翼控制板  81 / 100  B
改版后  星翼控制板（修复版）  100 / 100  A
分数变化  +19 分    错误 -2   警告 -1
结果    已修复 3   新增 0   仍存在 0
已修复
  [错误] R007 器件未绑定封装：R3
  [错误] R009 存在 1 段未命名导线
  [警告] R010 网络名不规范：3V3 SYS
改版已闭环：上一轮检出的问题全部修复，未引入新问题。
```

改版对比按「规则 + 问题描述 + 明细」识别同一问题，不使用行号，因此重新排版不会产生假的「新增/已修复」；
工程规模概览（R014）属于提示，随网络/器件数量天然变化，已在对比中过滤。

## 3. 异常与边界处理

| 场景 | 实际行为 | 退出码 |
| --- | --- | --- |
| 路径不存在 | 中文提示「工程路径不存在」，并给出目录结构要求，无堆栈 | 2 |
| 目录无 `.eprj3` 索引 | 降级为目录扫描，报告「加载提示」，同时报 R001 | 1（有错误时） |
| 原理图不在 `sch/` 下 | 回退全目录扫描，并在加载提示中说明 | 1 |
| 多个 `.eprj3` 索引 | 默认取第一个，并在加载提示中列出所用文件 | 1 |
| 单行记录损坏 | 该行计入 R013，其余记录正常解析 | 1 |
| 工程内 0 个器件 | 等级固定为 D「无法评估」，不输出「可投产」 | 1 |
| `--engine cli` 但未装 CLI | 明确报错并提示改用 `--engine file` | 2 |
| `--engine auto` 且 CLI 不可用 | 自动回退离线解析，并在加载提示中说明 | 按检查结果 |
| 有错误时 | 最高只给 B，绝不出现「A 可直接投产」 | 1 |
| 改版对比时两个路径有一个不存在 | 中文提示工程路径不存在，不输出差量 | 2 |
| 改版后仍有错误 | 正常输出差量，退出码 1，便于 CI 拦截 | 1 |
| MCP 客户端传入不存在的路径 | 返回 `isError: true` 与可读错误文本，服务不退出 | — |
| MCP 客户端发送非法 JSON | 返回 `-32700` 解析错误，后续请求继续处理 | — |

## 4. 适用范围

**支持**

- 嘉立创EDA专业版 `.eprj3` 文件夹工程（`.esch2` 原理图、`.epcb2` PCB、`.epan2` 面板）；
- 可选 BOM CSV（`位号,型号,封装,数量`），用于 R011 一致性比对；
- 可选嘉立创EDA CLI（4.1.60+）实时模式，执行官方 `sch_Drc.check`。

**部分支持**

- 原理图未放在 `sch/` 下的工程：可扫描，但会给出加载提示；
- 多板工程：按目录内全部 `.esch2` 体检，PCB 一致性规则以单个 PCB 文件为准。

**不支持（会明确提示，而不是静默给出错误结论）**

- `.eprj2` / `.epro2` 单文件工程：需先在编辑器内「另存为工程到本地」；
- 嘉立创EDA 标准版云端工程：需先导出为专业版文件夹工程；
- 电气仿真、热分析、EMC、封装库几何校验：不在本工具范围，实时模式以官方 DRC 结果为准。

## 5. 一键复现全部案例

```bash
git clone https://github.com/xianjuanzi/eda-inspector.git
cd eda-inspector
node --test
node bin/eda-inspector.js check demo/starwing-board --html demo/report.html
node bin/eda-inspector.js check demo/power-board --bom demo/power-board/Bom.csv
node bin/eda-inspector.js check test/fixtures/clean
node bin/eda-inspector.js check test/fixtures/real
node bin/eda-inspector.js check test/fixtures/broken
node bin/eda-inspector.js diff demo/starwing-board demo/starwing-board-fixed
node bin/eda-inspector.js mcp   # Ctrl+C 退出，供 MCP 客户端调用
```

预期：`node --test` 输出 **25 passed / 0 failed**；其余命令的分数、等级与差量结果与上表一致。
