'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawn } = require('node:child_process');
const readline = require('node:readline');

const BIN = path.join(__dirname, '..', 'bin', 'eda-inspector.js');
const DEFECTIVE = path.join(__dirname, 'fixtures', 'defective');
const DEMO = path.join(__dirname, '..', 'demo', 'starwing-board');
const DEMO_FIXED = path.join(__dirname, '..', 'demo', 'starwing-board-fixed');

/**
 * 启动真实的 MCP Server 子进程，按行收发 JSON-RPC。
 */
function startMcp() {
  const child = spawn(process.execPath, [BIN, 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const rl = readline.createInterface({ input: child.stdout });
  const queue = [];
  const waiters = [];

  rl.on('line', (line) => {
    if (!line.trim()) return;
    const message = JSON.parse(line);
    if (waiters.length) waiters.shift()(message);
    else queue.push(message);
  });

  const next = () =>
    queue.length ? Promise.resolve(queue.shift()) : new Promise((resolve) => waiters.push(resolve));

  return {
    child,
    next,
    request(payload) {
      child.stdin.write(JSON.stringify(payload) + '\n');
      return next();
    },
    close() {
      rl.close();
      child.kill();
    },
  };
}

test('MCP：完成 initialize 握手并返回服务器信息', { timeout: 20000 }, async () => {
  const mcp = startMcp();
  try {
    const res = await mcp.request({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    assert.strictEqual(res.jsonrpc, '2.0');
    assert.ok(res.result.protocolVersion);
    assert.strictEqual(res.result.serverInfo.name, 'eda-inspector');
    assert.ok(res.result.capabilities.tools);
  } finally {
    mcp.close();
  }
});

test('MCP：暴露体检、改版复验与规则清单三个工具', { timeout: 20000 }, async () => {
  const mcp = startMcp();
  try {
    const res = await mcp.request({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const names = res.result.tools.map((tool) => tool.name).sort();
    assert.deepStrictEqual(names, ['diff_projects', 'inspect_project', 'list_rules']);
    const inspectTool = res.result.tools.find((tool) => tool.name === 'inspect_project');
    assert.deepStrictEqual(inspectTool.inputSchema.required, ['path']);
  } finally {
    mcp.close();
  }
});

test('MCP：Agent 调用 inspect_project 得到分数与问题明细', { timeout: 20000 }, async () => {
  const mcp = startMcp();
  try {
    const res = await mcp.request({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'inspect_project',
        arguments: { path: DEFECTIVE, bom: path.join(DEFECTIVE, 'Bom.csv') },
      },
    });
    assert.ok(!res.result.isError, '调用不应返回错误');
    const payload = JSON.parse(res.result.content[0].text);
    assert.strictEqual(payload.project, '缺陷演示板');
    assert.ok(payload.counts.error >= 4);
    assert.notStrictEqual(payload.grade, 'A');
    assert.ok(payload.findings.some((item) => item.ruleId === 'R004'));
  } finally {
    mcp.close();
  }
});

test('MCP：diff_projects 返回改版前后的闭环结果', { timeout: 20000 }, async () => {
  const mcp = startMcp();
  try {
    const res = await mcp.request({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'diff_projects', arguments: { before: DEMO, after: DEMO_FIXED } },
    });
    const payload = JSON.parse(res.result.content[0].text);
    assert.strictEqual(payload.before.score, 81);
    assert.strictEqual(payload.after.score, 100);
    assert.strictEqual(payload.summary.fixed, 3);
    assert.strictEqual(payload.summary.added, 0);
  } finally {
    mcp.close();
  }
});

test('MCP：路径不存在时返回可读错误而不是崩溃', { timeout: 20000 }, async () => {
  const mcp = startMcp();
  try {
    const res = await mcp.request({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'inspect_project', arguments: { path: path.join(DEFECTIVE, '不存在的工程') } },
    });
    assert.strictEqual(res.result.isError, true);
    assert.match(res.result.content[0].text, /错误/);
  } finally {
    mcp.close();
  }
});

test('MCP：未知方法返回 -32601，非法 JSON 不会中断服务', { timeout: 20000 }, async () => {
  const mcp = startMcp();
  try {
    const res = await mcp.request({ jsonrpc: '2.0', id: 6, method: 'unknown/method' });
    assert.strictEqual(res.error.code, -32601);

    mcp.child.stdin.write('这不是 JSON\n');
    const parseError = await mcp.next();
    assert.strictEqual(parseError.error.code, -32700);

    const ping = await mcp.request({ jsonrpc: '2.0', id: 7, method: 'ping' });
    assert.deepStrictEqual(ping.result, {});
  } finally {
    mcp.close();
  }
});
