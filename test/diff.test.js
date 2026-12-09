'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const { diffProjects, compareReports } = require('../src/index');

const DEMO = path.join(__dirname, '..', 'demo', 'starwing-board');
const DEMO_FIXED = path.join(__dirname, '..', 'demo', 'starwing-board-fixed');

test('改版复验：控制板两版对比得到 3 项已修复、0 项新增', () => {
  const diff = diffProjects(DEMO, DEMO_FIXED);
  assert.strictEqual(diff.before.score, 81);
  assert.strictEqual(diff.before.grade, 'B');
  assert.strictEqual(diff.after.score, 100);
  assert.strictEqual(diff.after.grade, 'A');
  assert.strictEqual(diff.delta.score, 19);
  assert.strictEqual(diff.summary.fixed, 3);
  assert.strictEqual(diff.summary.added, 0);
  assert.strictEqual(diff.summary.remaining, 0);

  const fixedRules = diff.fixed.map((item) => item.finding.ruleId).sort();
  assert.deepStrictEqual(fixedRules, ['R007', 'R009', 'R010']);
});

test('改版复验：没有改动的版本对比结果为 0 变化', () => {
  const diff = diffProjects(DEMO, DEMO);
  assert.strictEqual(diff.summary.fixed, 0);
  assert.strictEqual(diff.summary.added, 0);
  assert.strictEqual(diff.delta.score, 0);
});

test('改版复验：提示类问题不参与对比，避免工程规模变化造成噪声', () => {
  const before = {
    project: { name: 'A' },
    score: { score: 100, grade: 'A', gradeText: '', counts: { error: 0, warning: 0, info: 1 } },
    findings: [{ ruleId: 'R014', severity: 'info', message: '共检查 8 个网络' }],
  };
  const after = {
    project: { name: 'B' },
    score: { score: 100, grade: 'A', gradeText: '', counts: { error: 0, warning: 0, info: 1 } },
    findings: [{ ruleId: 'R014', severity: 'info', message: '共检查 7 个网络' }],
  };
  const diff = compareReports(before, after);
  assert.strictEqual(diff.summary.fixed, 0);
  assert.strictEqual(diff.summary.added, 0);
});

test('改版复验：同一问题数量减少按差量计入已修复', () => {
  const before = {
    project: { name: 'A' },
    score: { score: 60, grade: 'C', gradeText: '', counts: { error: 5, warning: 0, info: 0 } },
    findings: Array.from({ length: 5 }, () => ({
      ruleId: 'R011',
      severity: 'error',
      message: 'BOM 缺少位号：R9',
      detail: 'BOM 与原理图不一致',
    })),
  };
  const after = {
    project: { name: 'B' },
    score: { score: 76, grade: 'B', gradeText: '', counts: { error: 3, warning: 0, info: 0 } },
    findings: Array.from({ length: 3 }, () => ({
      ruleId: 'R011',
      severity: 'error',
      message: 'BOM 缺少位号：R9',
      detail: 'BOM 与原理图不一致',
    })),
  };
  const diff = compareReports(before, after);
  assert.strictEqual(diff.summary.fixed, 2);
  assert.strictEqual(diff.summary.remaining, 3);
  assert.strictEqual(diff.summary.added, 0);
});
