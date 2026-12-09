'use strict';

/**
 * MCP 客户端最小示例：启动体检官的 MCP Server，依次完成
 * initialize → tools/list → inspect_project → diff_projects，
 * 并把结果打印成便于演示与核验的形式。
 *
 * 用法：node demo/mcp-demo.js
 */

const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');

const REPO = path.resolve(__dirname, '..');
const SERVER = path.join(REPO, 'bin', 'eda-inspector.js');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const line = (text) => console.log(text || '');

function startServer() {
  const child = spawn(process.execPath, [SERVER, 'mcp'], {
    cwd: REPO,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const rl = readline.createInterface({ input: child.stdout });
  const queue = [];
  const waiters = [];

  rl.on('line', (text) => {
    if (!text.trim()) return;
    const message = JSON.parse(text);
    if (waiters.length) waiters.shift()(message);
    else queue.push(message);
  });

  const next = () => (queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => waiters.push(r)));

  return {
    child,
    call(payload) {
      child.stdin.write(JSON.stringify(payload) + '\n');
      return next();
    },
    stop() {
      rl.close();
      child.kill();
    },
  };
}

function unwrap(response) {
  const block = response.result && response.result.content && response.result.content[0];
  return block ? JSON.parse(block.text) : response.result;
}

async function main() {
  line('== MCP 客户端示例：让 AI Agent 调用工程体检官 ==');
  line('');

  const server = startServer();
  try {
    line('[1] initialize  建立连接');
    const init = await server.call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    line('    协议版本 ' + init.result.protocolVersion + '，服务 ' + init.result.serverInfo.name + ' v' + init.result.serverInfo.version);
    await delay(400);

    line('');
    line('[2] tools/list  查看可用工具');
    const list = await server.call({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    list.result.tools.forEach((tool) => line('    - ' + tool.name + '：' + tool.description.split('。')[0]));
    await delay(400);

    line('');
    line('[3] tools/call  inspect_project 体检控制板');
    const report = unwrap(
      await server.call({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'inspect_project', arguments: { path: 'demo/starwing-board' } },
      })
    );
    line('    ' + report.project + '：' + report.score + ' 分 ' + report.grade + '，错误 ' +
      report.counts.error + ' / 警告 ' + report.counts.warning);
    report.findings
      .filter((item) => item.severity === 'error')
      .forEach((item) => line('    × [' + item.ruleId + '] ' + item.message));
    await delay(400);

    line('');
    line('[4] tools/call  diff_projects 改版复验');
    const diff = unwrap(
      await server.call({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'diff_projects',
          arguments: { before: 'demo/starwing-board', after: 'demo/starwing-board-fixed' },
        },
      })
    );
    line('    改版前 ' + diff.before.score + ' 分 ' + diff.before.grade + ' → 改版后 ' + diff.after.score + ' 分 ' + diff.after.grade);
    line('    已修复 ' + diff.summary.fixed + '，新增 ' + diff.summary.added + '，仍存在 ' + diff.summary.remaining);
    await delay(300);

    line('');
    line('Agent 只传工程路径，就能拿到可核验的分数、问题定位与改版闭环结论。');
  } finally {
    server.stop();
  }
}

main().catch((err) => {
  console.error('示例运行失败：' + err.message);
  process.exitCode = 1;
});
