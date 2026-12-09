'use strict';

const path = require('path');
const fs = require('fs');
const { scoreFindings } = require('./score');

const TOOL = { name: '嘉立创EDA 工程体检官', package: 'eda-inspector', version: '0.5.0' };
const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };
const SEVERITY_TEXT = { error: '错误', warning: '警告', info: '提示' };

function escapeHtml(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 汇总一次体检的完整结果。
 * @param {{project: object, design: object, findings: object[], options: object}} input
 * @returns {object}
 */
function buildReport({ project, design, findings, options = {} }) {
  const sorted = findings
    .slice()
    .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9));
  const score = scoreFindings(findings);

  return {
    tool: TOOL,
    generatedAt: new Date().toISOString(),
    engine: options.engine || 'file',
    project: {
      name: project.name,
      root: project.root,
      indexFile: project.indexFile,
      schematicFiles: project.schematicFiles.map((file) => project.relative(file)),
      pcbFiles: project.pcbFiles.map((file) => project.relative(file)),
      diagnostics: project.diagnostics || [],
    },
    bomFile: options.bom || null,
    stats: design.stats,
    score,
    findings: sorted,
    topFixes: sorted.filter((item) => item.severity !== 'info').slice(0, 5),
    pages: design.pages,
  };
}

/**
 * 控制台文本报告。
 * @param {object} report
 * @param {{color?: boolean}} options
 * @returns {string}
 */
function renderText(report, options = {}) {
  const color = options.color !== false;
  const paint = (code, text) => (color ? '\u001b[' + code + 'm' + text + '\u001b[0m' : text);
  const icon = { error: paint('31', '×'), warning: paint('33', '!'), info: paint('36', 'i') };
  const sep = '─'.repeat(62);
  const lines = [];

  lines.push('');
  lines.push(paint('1', '嘉立创EDA 工程体检官 · ' + TOOL.version));
  lines.push(sep);
  lines.push('工程    ' + (report.project.name || '(未命名)'));
  lines.push('路径    ' + report.project.root);
  lines.push(
    '规模    ' +
      report.stats.schematicFiles +
      ' 个原理图文件 / ' +
      report.stats.componentCount +
      ' 个器件 / ' +
      report.stats.netCount +
      ' 个网络' +
      (report.stats.pcbFiles ? ' / ' + report.stats.pcbFiles + ' 个 PCB' : '')
  );
  lines.push('引擎    ' + (report.engine === 'cli' ? '嘉立创EDA CLI（实时）' : '离线文件解析'));
  lines.push(sep);
  lines.push(
    paint('1', '健康分  ') +
      paint(report.score.score >= 90 ? '32' : report.score.score >= 60 ? '33' : '31', String(report.score.score)) +
      ' / 100    等级 ' +
      report.score.grade +
      '（' +
      report.score.gradeText +
      '）'
  );
  lines.push(
    '问题    ' +
      paint('31', '错误 ' + report.score.counts.error) +
      '   ' +
      paint('33', '警告 ' + report.score.counts.warning) +
      '   ' +
      paint('36', '提示 ' + report.score.counts.info)
  );
  lines.push(sep);

  if (!report.findings.length) {
    lines.push(paint('32', '未发现问题，工程状态良好。'));
  } else {
    for (const finding of report.findings) {
      lines.push(
        icon[finding.severity] +
          ' [' +
          finding.ruleId +
          ' ' +
          finding.ruleName +
          '] ' +
          finding.message
      );
      if (finding.detail) lines.push('    ' + finding.detail);
      if (finding.location) lines.push(paint('90', '    位置 ' + finding.location));
      if (finding.suggestion) lines.push(paint('90', '    建议 ' + finding.suggestion));
    }
  }

  lines.push(sep);
  if (report.topFixes.length) {
    lines.push(paint('1', '优先处理'));
    report.topFixes.forEach((item, index) => {
      lines.push('  ' + (index + 1) + '. ' + item.message + ' —— ' + item.suggestion);
    });
    lines.push(sep);
  }
  if (report.project.diagnostics.length) {
    lines.push(paint('33', '加载提示'));
    report.project.diagnostics.forEach((item) => lines.push('  - ' + item));
    lines.push(sep);
  }

  return lines.join('\n');
}

/**
 * 生成自包含 HTML 报告。
 * @param {object} report
 * @returns {string}
 */
function renderHtml(report) {
  const generated = new Date(report.generatedAt);
  const timeText = generated.toLocaleString('zh-CN', { hour12: false });
  const total = report.findings.length;
  const maxBar = Math.max(1, report.score.counts.error, report.score.counts.warning, report.score.counts.info);
  const ringColor =
    report.score.score >= 90 ? '#16a34a' : report.score.score >= 60 ? '#d97706' : '#dc2626';

  const rows = report.findings
    .map((finding) => {
      const cls = finding.severity === 'error' ? 'err' : finding.severity === 'warning' ? 'warn' : 'info';
      return (
        '<tr class="' +
        cls +
        '"><td><span class="tag ' +
        cls +
        '">' +
        SEVERITY_TEXT[finding.severity] +
        '</span></td>' +
        '<td class="mono">' +
        escapeHtml(finding.ruleId) +
        '</td>' +
        '<td>' +
        escapeHtml(finding.ruleName) +
        '</td>' +
        '<td><div class="msg">' +
        escapeHtml(finding.message) +
        '</div><div class="detail">' +
        escapeHtml(finding.detail) +
        '</div></td>' +
        '<td class="loc">' +
        escapeHtml(finding.location) +
        '</td>' +
        '<td class="fix">' +
        escapeHtml(finding.suggestion) +
        '</td></tr>'
      );
    })
    .join('\n');

  const fixes = report.topFixes
    .map(
      (item, index) =>
        '<li><span class="num">' +
        (index + 1) +
        '</span><div><div class="fix-title">' +
        escapeHtml(item.message) +
        '</div><div class="fix-note">' +
        escapeHtml(item.suggestion) +
        '</div></div></li>'
    )
    .join('\n');

  const bar = (label, count, cls) =>
    '<div class="bar-row"><span class="bar-label">' +
    label +
    '</span><div class="bar"><i class="' +
    cls +
    '" style="width:' +
    Math.max(3, Math.round((count / maxBar) * 100)) +
    '%"></i></div><span class="bar-count">' +
    count +
    '</span></div>';

  const fileList = report.project.schematicFiles.concat(report.project.pcbFiles);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>工程体检报告 · ${escapeHtml(report.project.name || '未命名工程')}</title>
<style>
:root{--bg:#f6f7f9;--card:#fff;--ink:#111827;--muted:#6b7280;--line:#e5e7eb;--brand:#0f766e;
--err:#dc2626;--warn:#d97706;--info:#0891b2;}
*{box-sizing:border-box;}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}
.wrap{max-width:1180px;margin:0 auto;padding:28px 20px 48px;}
header{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:16px;padding-bottom:18px;border-bottom:1px solid var(--line);}
h1{margin:0;font-size:24px;letter-spacing:.5px;}
h1 small{display:block;margin-top:6px;font-size:13px;font-weight:400;color:var(--muted);letter-spacing:0;}
.meta{text-align:right;font-size:12px;color:var(--muted);}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin:22px 0;}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px;}
.card .k{font-size:12px;color:var(--muted);letter-spacing:.4px;}
.card .v{font-size:26px;font-weight:700;margin-top:6px;}
.card .v small{font-size:13px;font-weight:400;color:var(--muted);margin-left:4px;}
.score-wrap{display:grid;grid-template-columns:220px 1fr;gap:20px;margin-bottom:22px;}
@media(max-width:760px){.score-wrap{grid-template-columns:1fr;}}
.panel{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px;}
.ring{width:170px;height:170px;border-radius:50%;margin:0 auto;display:grid;place-items:center;
background:conic-gradient(${ringColor} ${report.score.score * 3.6}deg,#e5e7eb 0deg);position:relative;}
.ring::after{content:"";position:absolute;inset:14px;background:var(--card);border-radius:50%;}
.ring div{position:relative;text-align:center;}
.ring .big{font-size:40px;font-weight:800;line-height:1;}
.ring .sub{font-size:12px;color:var(--muted);margin-top:6px;}
.grade{text-align:center;margin-top:12px;font-weight:600;color:${ringColor};}
.bar-row{display:flex;align-items:center;gap:10px;margin:10px 0;}
.bar-label{width:52px;font-size:13px;color:var(--muted);}
.bar{flex:1;height:10px;background:#eef1f4;border-radius:999px;overflow:hidden;}
.bar i{display:block;height:100%;border-radius:999px;}
.bar i.err{background:var(--err);} .bar i.warn{background:var(--warn);} .bar i.info{background:var(--info);}
.bar-count{width:34px;text-align:right;font-variant-numeric:tabular-nums;}
h2{font-size:16px;margin:30px 0 12px;letter-spacing:.4px;}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;font-size:13px;}
th,td{padding:11px 12px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line);}
th{background:#f9fafb;font-weight:600;color:#374151;white-space:nowrap;}
tr:last-child td{border-bottom:none;}
.mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--muted);}
.msg{font-weight:600;}
.detail{color:var(--muted);font-size:12px;margin-top:4px;word-break:break-word;}
.loc{color:var(--muted);font-size:12px;}
.fix{color:#0f766e;font-size:12px;}
.tag{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;color:#fff;white-space:nowrap;}
.tag.err{background:var(--err);} .tag.warn{background:var(--warn);} .tag.info{background:var(--info);}
ol.fix-list{list-style:none;padding:0;margin:0;display:grid;gap:10px;}
ol.fix-list li{display:flex;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px;}
ol.fix-list .num{flex:0 0 24px;height:24px;border-radius:50%;background:var(--brand);color:#fff;display:grid;place-items:center;font-size:12px;font-weight:700;}
.fix-title{font-weight:600;}
.fix-note{color:var(--muted);font-size:12px;margin-top:2px;}
.files{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;}
.files span{background:#eef2f7;color:#334155;border-radius:8px;padding:4px 10px;font-size:12px;font-family:ui-monospace,Consolas,monospace;}
footer{margin-top:36px;padding-top:14px;border-top:1px solid var(--line);color:var(--muted);font-size:12px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;}
.ok{padding:16px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;color:#065f46;}
</style>
</head>
<body>
<div class="wrap">
<header>
  <h1>工程体检报告<small>${escapeHtml(report.project.name || '未命名工程')}</small></h1>
  <div class="meta">生成时间 ${escapeHtml(timeText)}<br>检查引擎 ${report.engine === 'cli' ? '嘉立创EDA CLI（实时）' : '离线文件解析'}<br>${escapeHtml(report.project.root)}</div>
</header>

<div class="cards">
  <div class="card"><div class="k">原理图文件</div><div class="v">${report.stats.schematicFiles}</div></div>
  <div class="card"><div class="k">器件总数</div><div class="v">${report.stats.componentCount}</div></div>
  <div class="card"><div class="k">网络总数</div><div class="v">${report.stats.netCount}</div></div>
  <div class="card"><div class="k">PCB 文件</div><div class="v">${report.stats.pcbFiles}</div></div>
  <div class="card"><div class="k">问题总数</div><div class="v">${total}<small>项</small></div></div>
</div>

<div class="score-wrap">
  <div class="panel">
    <div class="ring"><div><div class="big">${report.score.score}</div><div class="sub">健康分 / 100</div></div></div>
    <div class="grade">等级 ${report.score.grade} · ${escapeHtml(report.score.gradeText)}</div>
  </div>
  <div class="panel">
    <h2 style="margin-top:0">问题分布</h2>
    ${bar('错误', report.score.counts.error, 'err')}
    ${bar('警告', report.score.counts.warning, 'warn')}
    ${bar('提示', report.score.counts.info, 'info')}
    <p style="color:var(--muted);font-size:12px;margin:16px 0 0">
      计分规则：每个错误扣 8 分，每个警告扣 3 分，提示不扣分。90 分以上视为可直接投产。
    </p>
  </div>
</div>

${report.topFixes.length ? '<h2>优先处理</h2><ol class="fix-list">' + fixes + '</ol>' : ''}

<h2>检查明细</h2>
${
  total
    ? '<table><thead><tr><th>级别</th><th>规则</th><th>检查项</th><th>问题</th><th>位置</th><th>修复建议</th></tr></thead><tbody>' +
      rows +
      '</tbody></table>'
    : '<div class="ok">未发现问题，工程状态良好，可以直接进入出图或投产流程。</div>'
}

<h2>本次扫描文件</h2>
<div class="files">${fileList.map((file) => '<span>' + escapeHtml(file) + '</span>').join('') || '<span>无</span>'}</div>

<footer>
  <span>${TOOL.name} v${TOOL.version} · 14 条静态规则 + 官方 DRC 汇总 · 覆盖位号、封装、网络、BOM 与 PCB 一致性</span>
  <span>报告文件：${escapeHtml(path.basename(report.outputHtml || 'report.html'))}</span>
</footer>
</div>
</body>
</html>`;
}

/**
 * 把报告写到磁盘。
 * @param {object} report
 * @param {{json?: string, html?: string}} targets
 * @returns {object}
 */
function writeReport(report, targets = {}) {
  const written = {};
  if (targets.json) {
    fs.mkdirSync(path.dirname(path.resolve(targets.json)), { recursive: true });
    fs.writeFileSync(targets.json, JSON.stringify(report, null, 2), 'utf8');
    written.json = path.resolve(targets.json);
  }
  if (targets.html) {
    fs.mkdirSync(path.dirname(path.resolve(targets.html)), { recursive: true });
    report.outputHtml = targets.html;
    fs.writeFileSync(targets.html, renderHtml(report), 'utf8');
    written.html = path.resolve(targets.html);
  }
  return written;
}

module.exports = {
  TOOL,
  buildReport,
  renderText,
  renderHtml,
  writeReport,
  escapeHtml,
};
