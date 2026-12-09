'use strict';

const path = require('path');
const readline = require('readline');
const { inspect, compareReports, RULES } = require('../index');
const { TOOL } = require('../core/report');

const PROTOCOL_VERSION = '2024-11-05';
const SERVER_INFO = { name: 'eda-inspector', version: TOOL.version };

const TOOLS = [
  {
    name: 'inspect_project',
    description:
      '体检一个嘉立创EDA专业版工程（.eprj3 目录），返回健康分、等级与每条问题的定位和修复建议。' +
      '适用于原理图出图前自检、BOM 与 PCB 一致性核对。',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: '工程目录或 .eprj3 索引文件的路径，例如 ./MyBoard',
        },
        bom: {
          type: 'string',
          description: '可选，BOM CSV 路径；提供后会核对 BOM 与原理图的位号一致性',
        },
        engine: {
          type: 'string',
          enum: ['file', 'auto', 'cli'],
          description: 'file=离线解析（默认）；auto=有客户端则调用官方 DRC；cli=强制实时模式',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'diff_projects',
    description:
      '对比同一工程改版前后的两个版本，返回已修复、新增和仍存在的问题，用于改版后的闭环复验。',
    inputSchema: {
      type: 'object',
      properties: {
        before: { type: 'string', description: '改版前工程路径' },
        after: { type: 'string', description: '改版后工程路径' },
        bom: { type: 'string', description: '可选，BOM CSV 路径' },
      },
      required: ['before', 'after'],
    },
  },
  {
    name: 'list_rules',
    description: '列出内置的全部检查规则及其级别、说明，便于 Agent 判断工具覆盖范围。',
    inputSchema: { type: 'object', properties: {} },
  },
];

/**
 * 把完整报告压缩成 Agent 易读的摘要，避免一次返回上兆数据。
 * @param {object} report
 * @returns {object}
 */
function summarize(report) {
  return {
    project: report.project.name,
    root: report.project.root,
    engine: report.engine,
    score: report.score.score,
    grade: report.score.grade,
    gradeText: report.score.gradeText,
    evaluable: report.score.evaluable !== false,
    counts: report.score.counts,
    stats: report.stats,
    findings: report.findings.map((item) => ({
      ruleId: item.ruleId,
      ruleName: item.ruleName,
      severity: item.severity,
      message: item.message,
      detail: item.detail,
      location: item.location,
      suggestion: item.suggestion,
    })),
    diagnostics: report.project.diagnostics || [],
  };
}

function summarizeDiff(diff) {
  return {
    before: diff.before,
    after: diff.after,
    delta: diff.delta,
    summary: diff.summary,
    fixed: diff.fixed.map((item) => ({ ...item.finding, count: item.count })),
    added: diff.added.map((item) => ({ ...item.finding, count: item.count })),
    remaining: diff.remaining.map((item) => ({ ...item.finding, count: item.count })),
  };
}

function textResult(payload) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
  };
}

function errorResult(message) {
  return { content: [{ type: 'text', text: '错误：' + message }], isError: true };
}

/**
 * 执行 MCP 工具调用。
 * @param {string} name
 * @param {object} args
 * @returns {object}
 */
function callTool(name, args = {}) {
  if (name === 'inspect_project') {
    if (!args.path) return errorResult('缺少必填参数 path');
    try {
      const report = inspect(path.resolve(args.path), {
        engine: args.engine || 'file',
        bom: args.bom ? path.resolve(args.bom) : undefined,
      });
      return textResult(summarize(report));
    } catch (err) {
      return errorResult(err.message);
    }
  }

  if (name === 'diff_projects') {
    if (!args.before || !args.after) return errorResult('缺少必填参数 before / after');
    try {
      const before = inspect(path.resolve(args.before), { engine: 'file' });
      const after = inspect(path.resolve(args.after), {
        engine: 'file',
        bom: args.bom ? path.resolve(args.bom) : undefined,
      });
      return textResult(summarizeDiff(compareReports(before, after)));
    } catch (err) {
      return errorResult(err.message);
    }
  }

  if (name === 'list_rules') {
    return textResult({
      total: RULES.length,
      rules: RULES.map((rule) => ({
        id: rule.id,
        name: rule.name,
        category: rule.category,
        severity: rule.severity,
        description: rule.description,
      })),
    });
  }

  return errorResult('未知工具：' + name);
}

/**
 * 处理一条 JSON-RPC 消息。
 * @param {object} message
 * @returns {object|null} 通知类消息返回 null
 */
function handleMessage(message) {
  const { id, method, params } = message;

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
        instructions:
          '嘉立创EDA 工程体检官：可对 .eprj3 工程做位号、封装、网络、BOM 与 PCB 一致性检查，' +
          '并对比改版前后两个版本确认问题已闭环。',
      },
    };
  }
  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    return { jsonrpc: '2.0', id, result: callTool(name, args) };
  }
  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }
  if (method === 'resources/list') {
    return { jsonrpc: '2.0', id, result: { resources: [] } };
  }
  if (method === 'prompts/list') {
    return { jsonrpc: '2.0', id, result: { prompts: [] } };
  }
  if (method && method.indexOf('notifications/') === 0) {
    return null;
  }

  return {
    jsonrpc: '2.0',
    id: typeof id === 'undefined' ? null : id,
    error: { code: -32601, message: '不支持的方法：' + method },
  };
}

/**
 * 启动基于 stdio 的 MCP Server。
 * stdout 只输出 JSON-RPC，日志一律走 stderr。
 * @param {{input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream}} [io]
 */
function startServer(io = {}) {
  const input = io.input || process.stdin;
  const output = io.output || process.stdout;

  const send = (payload) => {
    output.write(JSON.stringify(payload) + '\n');
  };

  const rl = readline.createInterface({ input });
  rl.on('line', (line) => {
    const text = line.trim();
    if (!text) return;
    let message;
    try {
      message = JSON.parse(text);
    } catch (err) {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: '无法解析 JSON：' + err.message } });
      return;
    }
    try {
      const response = handleMessage(message);
      if (response) send(response);
    } catch (err) {
      send({
        jsonrpc: '2.0',
        id: message.id === undefined ? null : message.id,
        error: { code: -32603, message: '内部错误：' + err.message },
      });
    }
  });

  process.stderr.write(
    '[' + SERVER_INFO.name + '] MCP Server 已就绪（stdio），共 ' + TOOLS.length + ' 个工具\n'
  );
  return rl;
}

module.exports = { startServer, handleMessage, callTool, TOOLS };
