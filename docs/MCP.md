# MCP Server 接入说明

工程体检官除了命令行，还可以作为 **MCP Server**（Model Context Protocol）运行，让 AI Agent 直接调用体检能力：
Agent 不需要理解 `.eprj3` 的内部格式，只要传入工程路径，就能拿到分数、问题定位和修复建议；改版后还能让它对比两个版本，确认问题已经闭环。

```
AI Agent（Claude Code / Trae / Codex / 任意 MCP 客户端）
        │  MCP over stdio（JSON-RPC 2.0）
        ▼
eda-inspector mcp  ──►  解析 .eprj3  ──►  14 条规则  ──►  分数 / 问题 / 建议
```

## 1. 启动

```bash
node bin/eda-inspector.js mcp
```

- 走 **stdio**，`stdout` 只输出 JSON-RPC 消息，日志一律写 `stderr`；
- 不监听端口、不联网，所有解析都在本机完成；
- 一条请求一行 JSON，服务持续运行到客户端关闭管道或按 `Ctrl+C`。

## 2. 客户端配置

### Claude Code

```bash
claude mcp add eda-inspector -- node /绝对路径/eda-inspector/bin/eda-inspector.js mcp
```

### Trae / Cursor / 其他支持 `mcp.json` 的客户端

在项目或个人配置中加入（Windows 路径用正斜杠或双反斜杠）：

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

### 代码中直接使用（SDK 方式）

```js
const { inspect, diffProjects } = require('./src/index');

const report = inspect('./MyBoard', { bom: './Bom.csv' });
console.log(report.score.score, report.score.grade, report.score.counts);
```

### 最小可运行示例

```bash
node demo/mcp-demo.js
```

脚本会启动 MCP Server，依次完成握手、列出工具、体检控制板、改版复验，输出：

```
[1] initialize  建立连接
    协议版本 2024-11-05，服务 eda-inspector v0.5.0
[2] tools/list  查看可用工具
    - inspect_project：体检一个嘉立创EDA专业版工程…
    - diff_projects：对比同一工程改版前后的两个版本…
    - list_rules：列出内置的全部检查规则…
[3] tools/call  inspect_project 体检控制板
    星翼控制板：81 分 B，错误 2 / 警告 1
    × [R007] 器件未绑定封装：R3
    × [R009] 存在 1 段未命名导线
[4] tools/call  diff_projects 改版复验
    改版前 81 分 B → 改版后 100 分 A
    已修复 3，新增 0，仍存在 0
```

## 3. 提供的工具

| 工具 | 入参 | 返回 |
| --- | --- | --- |
| `inspect_project` | `path`（必填）、`bom`、`engine` | 工程名、健康分、等级、错误/警告/提示数量、逐条问题（规则、位置、修复建议） |
| `diff_projects` | `before`、`after`（必填）、`bom` | 改版前/后分数、分数变化、已修复/新增/仍存在的问题 |
| `list_rules` | 无 | 14 条静态规则的编号、级别与说明 |

`engine` 可选 `file`（默认，纯离线）、`auto`（有嘉立创EDA客户端则调用官方 DRC）、`cli`（强制实时）。

### 调用示例

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"inspect_project","arguments":{"path":"./demo/starwing-board"}}}
```

返回（节选，`content[0].text` 是 JSON 字符串）：

```json
{
  "project": "星翼控制板",
  "score": 81,
  "grade": "B",
  "gradeText": "轻微问题，建议修复后投产",
  "evaluable": true,
  "counts": { "error": 2, "warning": 1, "info": 1 },
  "findings": [
    {
      "ruleId": "R007",
      "ruleName": "封装绑定",
      "severity": "error",
      "message": "器件未绑定封装：R3",
      "location": "sch/Schematic1/P3.esch2#P3 接口与保护",
      "suggestion": "在器件属性中为它指定封装；若为测试点或安装孔，请使用机械类封装并加入 BOM 例外。"
    }
  ]
}
```

改版复验：

```json
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"diff_projects","arguments":{"before":"./demo/starwing-board","after":"./demo/starwing-board-fixed"}}}
```

```json
{
  "before": { "name": "星翼控制板", "score": 81, "grade": "B" },
  "after": { "name": "星翼控制板（修复版）", "score": 100, "grade": "A" },
  "delta": { "score": 19, "error": -2, "warning": -1, "info": 0 },
  "summary": { "fixed": 3, "added": 0, "remaining": 0 }
}
```

## 4. 一个典型协作流程

1. Agent 拿到用户工程路径，调用 `inspect_project` 体检；
2. 按返回的 `findings[].suggestion` 给出修复清单，用户在设计里逐条修改；
3. 用户重新导出工程到新目录，Agent 调用 `diff_projects` 对比；
4. 若 `added` 为 0、`remaining` 为 0，即可确认改版闭环，可以进入出图/投产。

工具只做判定与建议，不修改用户的工程文件，避免误操作。

## 5. 兼容性说明

- 协议版本：`2024-11-05`，标准 `initialize` / `tools/list` / `tools/call`；
- 未实现采样、资源订阅、提示词模板（对应方法返回空列表或 `-32601`），不影响客户端调用工具；
- 不依赖任何模型 API：Agent 用哪个厂商的模型都能调用本工具，工具本身是确定性的本地规则引擎；
- 已用 `test/mcp.test.js` 的 6 个集成测试覆盖握手、工具清单、体检、改版复验、错误路径与非法 JSON 容错。

## 6. 排查

| 现象 | 处理 |
| --- | --- |
| 客户端显示 server 启动失败 | 先用 `node bin/eda-inspector.js mcp` 手动运行，确认能打印「MCP Server 已就绪」 |
| 工具返回「工程路径不存在」 | 传绝对路径，或确认客户端工作目录 |
| 返回 `isError: true` | 看 `content[0].text` 中的中文错误信息，例如 `.eprj2` 不支持的提示 |
