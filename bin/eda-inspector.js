#!/usr/bin/env node
'use strict';

const path = require('path');
const { inspect, diffProjects, RULES, detectCli } = require('../src/index');
const { renderText, writeReport, TOOL } = require('../src/core/report');
const { renderDiffText } = require('../src/core/diff');

const HELP = `
${TOOL.name} v${TOOL.version}

用法：
  eda-inspector check <工程目录|.eprj3> [选项]   体检指定工程
  eda-inspector diff <改版前工程> <改版后工程>   对比两个版本，确认问题已闭环
  eda-inspector mcp                             以 MCP Server 方式运行，供 AI Agent 调用
  eda-inspector rules                           列出全部检查规则
  eda-inspector doctor                          检测嘉立创EDA CLI 是否可用
  eda-inspector demo                            体检内置演示工程

check 选项：
  --html <文件>     输出 HTML 可视化报告
  --json <文件>     输出 JSON 结构化结果
  --bom <文件>      参与 BOM 与原理图一致性检查
  --engine <模式>   file（默认）| cli | auto
  --fail-on <级别>  error（默认）| warning | none，决定退出码
  --no-color        关闭终端颜色

diff 选项：
  --bom <文件>      参与 BOM 一致性检查
  --json <文件>     输出差量 JSON
  --no-color        关闭终端颜色

示例：
  eda-inspector check ./MyBoard --html report.html
  eda-inspector check ./MyBoard --bom Bom.csv --engine auto
  eda-inspector diff ./MyBoard-v1 ./MyBoard-v2
  eda-inspector mcp
`;

/**
 * 极简参数解析，避免引入第三方依赖。
 * @param {string[]} argv
 * @returns {{command: string, target: string, flags: object}}
 */
function parseArgs(argv) {
  const args = argv.slice(2);
  const command = args[0] || 'help';
  const flags = {};
  const rest = [];

  for (let i = 1; i < args.length; i += 1) {
    const token = args[i];
    if (!token.startsWith('--')) {
      rest.push(token);
      continue;
    }
    const key = token.slice(2);
    if (key === 'no-color') {
      flags.color = false;
      continue;
    }
    const value = args[i + 1];
    if (value === undefined || value.startsWith('--')) {
      flags[key] = true;
    } else {
      flags[key] = value;
      i += 1;
    }
  }

  return { command, target: rest[0], rest, flags };
}

function printRules() {
  const width = Math.max(...RULES.map((rule) => rule.name.length * 2));
  console.log('');
  console.log(TOOL.name + ' 共内置 ' + RULES.length + ' 条规则：');
  console.log('');
  for (const rule of RULES) {
    const label = { error: '错误', warning: '警告', info: '提示' }[rule.severity];
    console.log('  ' + rule.id + '  [' + label + ']  ' + rule.name + '  —  ' + rule.description);
  }
  console.log('');
}

function printDoctor() {
  const cli = detectCli();
  if (cli.path && cli.supported) {
    console.log('已找到嘉立创EDA命令行客户端：' + cli.path + '（来源：' + cli.source + '）');
    if (cli.version) console.log('客户端版本：' + cli.version);
    console.log('可使用 --engine cli 或 --engine auto 启用官方 DRC 实时检查。');
    return;
  }
  if (cli.path && !cli.supported) {
    console.log('已找到嘉立创EDA客户端：' + cli.path);
    console.log('当前版本：' + (cli.version || '未知') + '，低于 CLI 所需的 4.1.60。');
    console.log('请升级到最新版嘉立创EDA专业版后再使用 --engine cli。');
    return;
  }
  console.log('未找到 lceda-pro 命令行客户端。');
  console.log('请安装 / 升级嘉立创EDA专业版到 4.1.60 及以上版本，然后重新运行本命令。');
}

function runCheck(target, flags) {
  if (!target) {
    console.error('缺少工程路径。用法：eda-inspector check <工程目录|.eprj3>');
    return 2;
  }

  let report;
  try {
    report = inspect(path.resolve(target), {
      engine: flags.engine || 'file',
      bom: flags.bom ? path.resolve(flags.bom) : undefined,
    });
  } catch (err) {
    const message =
      err.code === 'PROJECT_NOT_FOUND'
        ? err.message
        : err.code === 'CLI_NOT_FOUND' || err.code === 'CLI_FAILED'
          ? err.message
          : '体检过程中出现异常：' + err.message;
    console.error(message);
    if (err.code === 'PROJECT_NOT_FOUND') {
      console.error('请确认路径是否正确，目录内应包含 sch/ 与 <工程名>.eprj3。');
    }
    return 2;
  }

  console.log(renderText(report, { color: flags.color !== false && !!process.stdout.isTTY }));

  const written = writeReport(report, { html: flags.html, json: flags.json });
  if (written.html) console.log('HTML 报告：' + written.html);
  if (written.json) console.log('JSON 报告：' + written.json);

  const failOn = flags['fail-on'] || 'error';
  if (failOn === 'none') return 0;
  if (failOn === 'warning' && (report.score.counts.error || report.score.counts.warning)) return 1;
  if (failOn === 'error' && report.score.counts.error) return 1;
  return 0;
}

function runDiff(positionals, flags) {
  const [before, after] = positionals;
  if (!before || !after) {
    console.error('缺少工程路径。用法：eda-inspector diff <改版前工程> <改版后工程>');
    return 2;
  }

  let diff;
  try {
    diff = diffProjects(path.resolve(before), path.resolve(after), {
      engine: flags.engine || 'file',
      bom: flags.bom ? path.resolve(flags.bom) : undefined,
    });
  } catch (err) {
    console.error(
      err.code === 'PROJECT_NOT_FOUND' ? err.message : '改版复验过程中出现异常：' + err.message
    );
    return 2;
  }

  console.log(renderDiffText(diff, { color: flags.color !== false && !!process.stdout.isTTY }));

  if (flags.json) {
    const target = path.resolve(flags.json);
    require('fs').mkdirSync(path.dirname(target), { recursive: true });
    require('fs').writeFileSync(target, JSON.stringify(diff, null, 2), 'utf8');
    console.log('差量 JSON：' + target);
  }

  return diff.after.counts.error ? 1 : 0;
}

function main() {
  const { command, target, rest, flags } = parseArgs(process.argv);

  if (command === 'help' || command === '--help' || command === '-h' || flags.help) {
    console.log(HELP);
    return 0;
  }
  if (command === 'rules') {
    printRules();
    return 0;
  }
  if (command === 'doctor') {
    printDoctor();
    return 0;
  }
  if (command === 'mcp') {
    require('../src/mcp/server').startServer();
    return 0;
  }
  if (command === 'demo') {
    const demo = path.resolve(__dirname, '..', 'demo', 'starwing-board');
    return runCheck(demo, { ...flags, html: flags.html || path.resolve('demo-report.html') });
  }
  if (command === 'check') {
    return runCheck(target, flags);
  }
  if (command === 'diff') {
    return runDiff(rest, flags);
  }

  console.log(HELP);
  return 2;
}

process.exitCode = main();
