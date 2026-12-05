'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const CANDIDATE_NAMES = ['lceda-pro', 'lceda-pro.exe', 'easyeda-pro', 'easyeda-pro.exe'];
const CANDIDATE_DIRS = [
  'C:/Program Files/LCEDA-Pro',
  'C:/Program Files/EasyEDA-Pro',
  'C:/Program Files (x86)/LCEDA-Pro',
  'D:/jialichuangEDA/lceda-pro',
  path.join(os.homedir(), 'AppData/Local/Programs/LCEDA-Pro'),
  path.join(os.homedir(), 'AppData/Local/Programs/EasyEDA-Pro'),
  '/Applications/LCEDA-Pro.app/Contents/MacOS',
  '/opt/LCEDA-Pro',
];

function isExecutable(file) {
  try {
    const stat = fs.statSync(file);
    return stat.isFile();
  } catch (err) {
    return false;
  }
}

/**
 * 读取客户端内置的 package.json，判断是否支持 CLI（4.1.60+）。
 * @param {string} executable
 * @returns {{version: string, supported: boolean}}
 */
function readClientVersion(executable) {
  const packageFile = path.join(path.dirname(executable), 'resources', 'app', 'package.json');
  try {
    const pkg = JSON.parse(fs.readFileSync(packageFile, 'utf8'));
    const version = String(pkg.version || '');
    const match = version.match(/^(\d+)\.(\d+)\.(\d+)/);
    if (!match) return { version, supported: true };
    const [, major, minor, patch] = match.map(Number);
    const supported =
      major > 4 || (major === 4 && (minor > 1 || (minor === 1 && patch >= 60)));
    return { version, supported };
  } catch (err) {
    // 无法读取版本时不做拦截，交给 CLI 自身报错
    return { version: '', supported: true };
  }
}

/**
 * 定位嘉立创EDA专业版命令行客户端。
 * @returns {{path: string|null, source: string, version: string, supported: boolean}}
 */
function detectCli() {
  if (process.env.LCEDA_CLI && isExecutable(process.env.LCEDA_CLI)) {
    return { path: process.env.LCEDA_CLI, source: '环境变量 LCEDA_CLI', ...readClientVersion(process.env.LCEDA_CLI) };
  }

  for (const dir of CANDIDATE_DIRS) {
    for (const name of CANDIDATE_NAMES) {
      const candidate = path.join(dir, name);
      if (isExecutable(candidate)) {
        return { path: candidate, source: '常见安装目录', ...readClientVersion(candidate) };
      }
    }
  }

  for (const name of CANDIDATE_NAMES) {
    try {
      const which = execFileSync(process.platform === 'win32' ? 'where' : 'which', [name], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .split(/\r?\n/)[0]
        .trim();
      if (which && isExecutable(which)) {
        return { path: which, source: '系统 PATH', ...readClientVersion(which) };
      }
    } catch (err) {
      // 未找到，继续尝试下一个
    }
  }

  return { path: null, source: '未找到', version: '', supported: false };
}

/**
 * 调用 CLI 并解析 JSON 返回值。
 * @param {string} cli
 * @param {string[]} args
 * @param {number} timeout
 * @returns {{ok: boolean, value?: any, error?: object, raw?: string}}
 */
function runCli(cli, args, timeout = 120000) {
  try {
    const stdout = execFileSync(cli, args, {
      encoding: 'utf8',
      timeout,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const start = stdout.indexOf('{');
    const end = stdout.lastIndexOf('}');
    if (start < 0 || end < start) {
      return { ok: false, error: { message: 'CLI 未返回 JSON' }, raw: stdout.slice(0, 500) };
    }
    try {
      return JSON.parse(stdout.slice(start, end + 1));
    } catch (err) {
      return { ok: false, error: { message: 'CLI 返回的 JSON 无法解析' }, raw: stdout.slice(0, 500) };
    }
  } catch (err) {
    const stderr = err.stderr ? String(err.stderr) : '';
    const stdout = err.stdout ? String(err.stdout) : '';
    const snippet = (stdout + stderr).trim().split(/\r?\n/).slice(-3).join(' ');
    return {
      ok: false,
      error: { message: err.killed ? 'CLI 调用超时' : 'CLI 调用失败', detail: snippet },
    };
  }
}

const PROBE_CODE = `
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const out = { project: null, drc: null, nets: null, pages: null, errors: [] };

// 工程加载是异步的，轮询等待当前工程就绪
for (let i = 0; i < 20; i += 1) {
  try { out.project = await eda.dmt_Project.getCurrentProjectInfo(); } catch (e) { out.errors.push('project: ' + e.message); }
  if (out.project) break;
  await sleep(500);
}

// 图页列表同样需要等待工程树构建完成
for (let i = 0; i < 20; i += 1) {
  try { out.pages = await eda.dmt_Schematic.getAllSchematicPagesInfo(); }
  catch (e) { out.errors.push('pages: ' + e.message); }
  if (out.pages && out.pages.length) break;
  await sleep(500);
}

// DRC 依赖"已打开并激活"的图页，失败时重新打开再试一次
const activateFirstPage = async () => {
  const tabId = await eda.dmt_EditorControl.openDocument(out.pages[0].uuid);
  if (!tabId) throw new Error('openDocument 未返回 tabId');
  await eda.dmt_EditorControl.waitForDocumentReady(tabId);
  const activated = await eda.dmt_EditorControl.activateDocument(tabId);
  if (!activated) throw new Error('activateDocument 返回 false');
  await sleep(800);
  return tabId;
};

for (let attempt = 0; attempt < 3; attempt += 1) {
  try {
    if (out.pages && out.pages.length) await activateFirstPage();
    try { await eda.sch_Document.waitForAllDocsConsistent(); }
    catch (e) { out.errors.push('consistent: ' + e.message); }
    out.nets = await eda.sch_Net.getAllNetsName();
    out.drc = await eda.sch_Drc.check(true, false, true);
    break;
  } catch (e) {
    out.errors.push('attempt' + (attempt + 1) + ': ' + e.message);
    await sleep(1500);
  }
}

return out;
`;

/**
 * 在指定会话中执行探针脚本。
 * @param {string} cliPath
 * @param {string} sessionId
 * @returns {object|null}
 */
function probeSession(cliPath, sessionId) {
  const tmpFile = path.join(os.tmpdir(), 'eda-inspector-probe-' + process.pid + '.js');
  try {
    fs.writeFileSync(tmpFile, PROBE_CODE, 'utf8');
    const probe = runCli(
      cliPath,
      ['invoke', '--session', sessionId, '--ext-uuid', 'eda', '--code-file', tmpFile],
      180000
    );
    if (!probe.ok) return { ok: false, errors: ['invoke 调用失败：' + (probe.error && probe.error.message)] };
    const value = probe.value || {};
    return {
      ok: true,
      drcItems: normalizeDrc(value.drc),
      projectInfo: value.project || null,
      errors: value.errors || [],
      pages: value.pages || [],
    };
  } finally {
    try {
      fs.unlinkSync(tmpFile);
    } catch (err) {
      // 临时文件清理失败不影响结果
    }
  }
}

/**
 * 打开工程并执行一次探针。
 * @param {string} cliPath
 * @param {string} projectFile
 * @param {boolean} headless
 * @returns {object}
 */
function openAndProbe(cliPath, projectFile, headless) {
  const opened = runCli(
    cliPath,
    ['open', '--path', projectFile, '--headless', String(headless)],
    120000
  );
  const sessionId =
    (opened.ok && opened.value && (opened.value.sessionId || opened.value.id)) ||
    (opened.value && opened.value.session && opened.value.session.sessionId) ||
    null;
  if (!opened.ok || !sessionId) {
    return {
      ok: false,
      drcItems: [],
      projectInfo: null,
      errors: [
        '打开工程失败：' +
          ((opened.error && opened.error.message) || '未返回 sessionId') +
          (opened.error && opened.error.detail ? '（' + opened.error.detail + '）' : ''),
      ],
    };
  }

  try {
    // 工程树与画布首帧是异步构建的，落一小段等待再执行探针
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2500);
    return probeSession(cliPath, sessionId);
  } finally {
    runCli(cliPath, ['session', 'close', '--session', sessionId, '--destroy'], 60000);
    // 等待窗口真正释放，避免下次打开时端口占用
    execFileSync(process.platform === 'win32' ? 'powershell' : 'sh',
      process.platform === 'win32'
        ? ['-Command', 'Start-Sleep -Milliseconds 1200']
        : ['-c', 'sleep 1.2'],
      { windowsHide: true });
  }
}

/**
 * 通过 CLI 打开工程、读取实时信息并执行官方 DRC。
 * 无头会话缺少画布，官方 DRC 会报 doctype 错误，因此失败时自动改用可见窗口重试一次。
 * @param {object} project
 * @returns {{ok: boolean, drcItems: object[], projectInfo: any, errors: string[], message?: string}}
 */
function inspectWithCli(project) {
  const cli = detectCli();
  if (!cli.path) {
    return {
      ok: false,
      drcItems: [],
      projectInfo: null,
      errors: ['未找到 lceda-pro 命令行客户端（需要 4.1.60 及以上版本）'],
    };
  }
  if (!cli.supported) {
    return {
      ok: false,
      drcItems: [],
      projectInfo: null,
      errors: [
        '当前客户端版本 ' +
          (cli.version || '未知') +
          ' 不支持 CLI，请升级到 4.1.60 及以上版本',
      ],
    };
  }

  const doctor = runCli(cli.path, ['doctor'], 30000);
  if (!doctor.ok) {
    return {
      ok: false,
      drcItems: [],
      projectInfo: null,
      errors: ['doctor 调用失败：' + (doctor.error && doctor.error.message)],
    };
  }

  const projectFile = project.indexFile || path.join(project.root, project.name + '.eprj3');

  // 官方 DRC 依赖画布，无头会话会报 doctype 错误，因此实时模式使用可见窗口，
  // 探针结束后立即关闭并销毁窗口。
  return openAndProbe(cli.path, projectFile, false);
}

/**
 * 把官方 DRC 返回值归一化为问题列表。
 * @param {any} drc
 * @returns {object[]}
 */
function normalizeDrc(drc) {
  if (!drc) return [];
  if (Array.isArray(drc)) return drc;
  if (Array.isArray(drc.items)) return drc.items;
  if (Array.isArray(drc.errors) || Array.isArray(drc.warnings)) {
    return [].concat(drc.errors || [], drc.warnings || []);
  }
  return [];
}

/**
 * 把 CLI 的 DRC 结果转成本报告的 finding。
 * 官方返回值形如 { type: 'warn'|'error'|'fatalError', rule, primitives: [...] }。
 * @param {object[]} items
 * @returns {object[]}
 */
function drcFindings(items) {
  if (!items.length) return [];

  const groups = { error: [], warning: [] };
  for (const item of items) {
    if (typeof item === 'string') {
      groups.error.push({ rule: item, refs: [] });
      continue;
    }
    const type = item.type === 'warn' ? 'warning' : 'error';
    const refs = (item.primitives || [])
      .map((primitive) => primitive.designator || primitive.name || '')
      .filter(Boolean);
    groups[type].push({ rule: item.rule || item.message || 'DRC', refs });
  }

  const describe = (list) => {
    const counter = new Map();
    const refs = new Set();
    for (const entry of list) {
      counter.set(entry.rule, (counter.get(entry.rule) || 0) + 1);
      entry.refs.forEach((ref) => refs.add(ref));
    }
    const rules = Array.from(counter.entries())
      .map(([rule, count]) => rule + ' ×' + count)
      .join('；');
    const refText = refs.size ? '；涉及 ' + Array.from(refs).slice(0, 12).join('、') : '';
    return rules + refText;
  };

  const findings = [];
  if (groups.error.length) {
    findings.push({
      ruleId: 'R100',
      ruleName: '官方 DRC 结果',
      category: '网络与连接',
      severity: 'error',
      message: '嘉立创EDA 官方 DRC 报告 ' + groups.error.length + ' 个错误',
      detail: describe(groups.error),
      location: 'sch_Drc.check()',
      suggestion: '在编辑器内打开「设计 - 检查 DRC」逐条定位并修复后再出图。',
    });
  }
  if (groups.warning.length) {
    findings.push({
      ruleId: 'R101',
      ruleName: '官方 DRC 告警',
      category: '网络与连接',
      severity: 'warning',
      message: '嘉立创EDA 官方 DRC 报告 ' + groups.warning.length + ' 个告警',
      detail: describe(groups.warning),
      location: 'sch_Drc.check()',
      suggestion: '逐条确认是否为预期设计；悬空引脚、越界图元建议处理后再投产。',
    });
  }
  return findings;
}

module.exports = {
  detectCli,
  runCli,
  inspectWithCli,
  normalizeDrc,
  drcFindings,
};
