'use strict';

const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };
const SEVERITY_TEXT = { error: '错误', warning: '警告', info: '提示' };

/**
 * 问题的稳定标识。不使用行号，避免改版后行号变化被误判为新问题。
 * @param {object} finding
 * @returns {string}
 */
function findingKey(finding) {
  return [finding.ruleId, finding.message, finding.detail || ''].join('|');
}

/**
 * 按稳定标识聚合问题。
 * 提示类（R014 工程规模概览等）随工程规模天然变化，不参与改版对比。
 * @param {object[]} findings
 * @returns {Map<string, {key: string, finding: object, count: number}>}
 */
function groupFindings(findings) {
  const map = new Map();
  for (const finding of findings || []) {
    if (finding.severity === 'info') continue;
    const key = findingKey(finding);
    if (!map.has(key)) map.set(key, { key, finding, count: 0 });
    map.get(key).count += 1;
  }
  return map;
}

function sortItems(items) {
  return items.sort(
    (a, b) =>
      (SEVERITY_ORDER[a.finding.severity] ?? 9) - (SEVERITY_ORDER[b.finding.severity] ?? 9) ||
      a.finding.ruleId.localeCompare(b.finding.ruleId)
  );
}

/**
 * 对比改版前后的两份报告，得到「已修复 / 新增 / 仍存在」三组问题。
 * @param {object} before 改版前报告
 * @param {object} after 改版后报告
 * @returns {object}
 */
function compareReports(before, after) {
  const beforeMap = groupFindings(before.findings);
  const afterMap = groupFindings(after.findings);

  const fixed = [];
  const added = [];
  const remaining = [];

  for (const [key, entry] of beforeMap) {
    const now = afterMap.get(key);
    if (!now) {
      fixed.push(entry);
      continue;
    }
    if (now.count < entry.count) {
      fixed.push({ ...entry, count: entry.count - now.count });
    }
    const kept = Math.min(entry.count, now.count);
    if (kept > 0) remaining.push({ ...entry, count: kept });
  }
  for (const [key, entry] of afterMap) {
    const old = beforeMap.get(key);
    const previous = old ? old.count : 0;
    if (entry.count > previous) {
      added.push({ ...entry, count: entry.count - previous });
    }
  }

  return {
    before: {
      name: before.project.name,
      score: before.score.score,
      grade: before.score.grade,
      gradeText: before.score.gradeText,
      counts: before.score.counts,
    },
    after: {
      name: after.project.name,
      score: after.score.score,
      grade: after.score.grade,
      gradeText: after.score.gradeText,
      counts: after.score.counts,
      evaluable: after.score.evaluable !== false,
    },
    delta: {
      score: after.score.score - before.score.score,
      error: after.score.counts.error - before.score.counts.error,
      warning: after.score.counts.warning - before.score.counts.warning,
      info: after.score.counts.info - before.score.counts.info,
    },
    fixed: sortItems(fixed),
    added: sortItems(added),
    remaining: sortItems(remaining),
    summary: {
      fixed: fixed.reduce((sum, item) => sum + item.count, 0),
      added: added.reduce((sum, item) => sum + item.count, 0),
      remaining: remaining.reduce((sum, item) => sum + item.count, 0),
    },
  };
}

function formatDelta(value) {
  if (value > 0) return '+' + value;
  return String(value);
}

/**
 * 改版复验的终端文本。
 * @param {object} diff
 * @param {{color?: boolean}} options
 * @returns {string}
 */
function renderDiffText(diff, options = {}) {
  const color = options.color !== false;
  const paint = (code, text) => (color ? '\u001b[' + code + 'm' + text + '\u001b[0m' : text);
  const sep = '─'.repeat(62);
  const lines = [];

  lines.push('');
  lines.push(paint('1', '改版复验 · 同一工程两个版本'));
  lines.push(sep);
  lines.push('改版前  ' + diff.before.name + '  ' + diff.before.score + ' / 100  ' + diff.before.grade);
  lines.push('改版后  ' + diff.after.name + '  ' + diff.after.score + ' / 100  ' + diff.after.grade);
  lines.push(
    '分数变化  ' +
      paint(diff.delta.score >= 0 ? '32' : '31', formatDelta(diff.delta.score)) +
      ' 分    错误 ' +
      formatDelta(diff.delta.error) +
      '   警告 ' +
      formatDelta(diff.delta.warning)
  );
  lines.push(
    '结果    ' +
      paint('32', '已修复 ' + diff.summary.fixed) +
      '   ' +
      paint(diff.summary.added ? '31' : '90', '新增 ' + diff.summary.added) +
      '   ' +
      paint('33', '仍存在 ' + diff.summary.remaining)
  );
  lines.push(sep);

  const section = (title, items, paintCode) => {
    if (!items.length) return;
    lines.push(paint(paintCode, title));
    for (const item of items) {
      const finding = item.finding;
      lines.push(
        '  [' + SEVERITY_TEXT[finding.severity] + '] ' + finding.ruleId + ' ' + finding.message +
          (item.count > 1 ? '  ×' + item.count : '')
      );
      if (finding.suggestion) lines.push(paint('90', '      建议 ' + finding.suggestion));
    }
    lines.push(sep);
  };

  section('已修复', diff.fixed, '32');
  section('新增问题', diff.added, '31');
  section('仍存在', diff.remaining, '33');

  if (!diff.fixed.length && !diff.added.length && !diff.remaining.length) {
    lines.push(paint('32', '两个版本都没有检出问题。'));
  } else if (!diff.added.length && !diff.remaining.length) {
    lines.push(paint('32', '改版已闭环：上一轮检出的问题全部修复，未引入新问题。'));
  }

  return lines.join('\n');
}

module.exports = {
  compareReports,
  renderDiffText,
  findingKey,
};
