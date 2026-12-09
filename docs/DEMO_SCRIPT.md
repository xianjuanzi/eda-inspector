# 演示视频脚本（v0.5.0，1 分 37 秒）

> 成片由真实终端录屏、HTML 报告与嘉立创EDA客户端操作组成，配中文旁白与片头/片尾卡片。无需露脸。
> 视频文件：`eda-inspector-demo-v0.5.0.mp4`，发布在 GitHub Release v0.5.0。

## 0:00–0:11.3 片头：定位与新能力

**画面**：深色标题卡。

- 主标题：嘉立创EDA 工程体检官
- v0.5.0；改版复验 · MCP 接入 · 25 个自动化测试
- 一行说明：一条命令校验 `.eprj3` 工程，也能被 AI Agent 直接调用
- 话题：`#嘉立创EDA AI生态热身赛`

**旁白**：

> 嘉立创EDA工程体检官，版本零点五。新增改版复验与 MCP 接入，让 AI Agent 可以直接调用工程校验能力。

## 0:11.3–1:14.0 工具、规则、异常与报告（沿用 v0.4.0 实拍）

**画面与旁白**（原片 0:00–1:02.7）：

1. 使用场景：面向出图和投产前自检，减少位号、封装、网络与 BOM 漏检；
2. 运行演示脚本，展示 14 条静态规则；
3. 体检 `demo/starwing-board`：81 分 B，定位缺封装、悬空导线与命名问题；
4. 浏览器打开 HTML 报告：健康分、优先处理清单、逐条修复建议；
5. 嘉立创EDA专业版 4.1.126 短暂打开工程，执行官方 `sch_Drc.check`，返回 5 条告警后自动关闭，证明不是模拟数据。

## 1:14.0–1:26.3 改版复验与 MCP 接入（v0.5.0 新录）

**画面**：终端实拍，按提示粘贴三条命令。

```powershell
cd d:\TRAEwork2\eda-inspector
node bin/eda-inspector.js diff demo/starwing-board demo/starwing-board-fixed
node demo/mcp-demo.js
```

终端依次显示：

- 改版前 81 分 B → 改版后 100 分 A，分数 +19，错误 -2，警告 -1；
- 已修复 3、新增 0、仍存在 0，提示「改版已闭环」；
- MCP：initialize 握手（协议 2024-11-05）、tools/list 列出三个工具、inspect_project 返回 81 分 B、diff_projects 返回闭环结论。

**旁白**：

> 改版复验列出已修复的三项、新增零项，确认闭环。再通过 MCP 把能力交给 Agent：握手、列出工具、传入工程路径，就拿到分数和修复建议。

## 1:26.3–1:37.2 片尾：完成情况、限制与复现

**画面**：片尾卡列出能力、实测分数、复现命令与限制。

**旁白**：

> 二十五个测试全部通过。同一套规则在控制板和四层电源板上复用。克隆仓库，运行命令即可复现。

复现命令：

```bash
git clone https://github.com/xianjuanzi/eda-inspector.git
cd eda-inspector
node --test
node bin/eda-inspector.js diff demo/starwing-board demo/starwing-board-fixed
node demo/mcp-demo.js
```

## 发布检查清单

- [x] 说明目标用户、使用场景和需要解决的问题
- [x] 展示真实输入、操作过程和可核验结果
- [x] 演示异常的定位与处理方式
- [x] 说明已实现功能、现有限制和复现方法
- [x] 展示改版复验与 MCP 接入（v0.5.0 新增）
- [x] README 与视频简介包含 `#嘉立创EDA AI生态热身赛`
- [x] 视频短于 3 分钟，评审期间可通过 GitHub Release 查看
