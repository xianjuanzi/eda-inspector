# 演示录制辅助脚本：按回车逐步执行，方便录屏时不出错
# 用法：在项目根目录执行  powershell -ExecutionPolicy Bypass -File demo/run-demo.ps1

param(
    [string]$RealProject = "D:/jialichuangEDA/projict/体检官测试工程"
)

$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

function Pause-Step {
    param([string]$Text)
    Write-Host ""
    Write-Host ("=" * 60) -ForegroundColor DarkGray
    Write-Host ("▶ " + $Text) -ForegroundColor Cyan
    Write-Host ("=" * 60) -ForegroundColor DarkGray
    Read-Host "按回车执行" | Out-Null
}

Pause-Step "1/4 查看内置规则（14 条静态规则）"
node bin/eda-inspector.js rules

Pause-Step "2/4 体检演示工程，生成 HTML 报告（预期 81 分 B 级）"
node bin/eda-inspector.js check demo/starwing-board --html demo/report.html

Pause-Step "3/4 打开 HTML 报告（浏览器）"
Start-Process (Resolve-Path "demo/report.html").Path

Pause-Step "4/4 实时模式：调用嘉立创EDA 官方 DRC（需要客户端 4.1.60+ 并已启动）"
if (Test-Path $RealProject) {
    node bin/eda-inspector.js check $RealProject --engine cli
} else {
    Write-Host "未找到真实工程：$RealProject" -ForegroundColor Yellow
    Write-Host "已跳过实时模式，可改用离线模式演示：" -ForegroundColor Yellow
    node bin/eda-inspector.js check test/fixtures/real
}

Write-Host ""
Write-Host "演示结束。按回车退出。" -ForegroundColor Green
Read-Host | Out-Null

