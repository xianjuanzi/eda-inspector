'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');

const { inspect } = require('../src/index');
const { loadProject } = require('../src/core/project');
const { extractDesign } = require('../src/core/extract');
const { buildReport, renderHtml } = require('../src/core/report');
const { scoreFindings } = require('../src/core/score');

const DEFECTIVE = path.join(__dirname, 'fixtures', 'defective');
const CLEAN = path.join(__dirname, 'fixtures', 'clean');
const REAL = path.join(__dirname, 'fixtures', 'real');
const BROKEN = path.join(__dirname, 'fixtures', 'broken');

test('工程加载：识别 .eprj3 索引与设计文件', () => {
  const project = loadProject(DEFECTIVE);
  assert.ok(project.indexFile, '应找到 .eprj3 索引文件');
  assert.strictEqual(project.name, '缺陷演示板');
  assert.strictEqual(project.schematicFiles.length, 2);
  assert.strictEqual(project.pcbFiles.length, 1);
});

test('器件抽取：同时支持内嵌 attrs 与独立 ATTR 记录', () => {
  const design = extractDesign(loadProject(CLEAN));
  assert.strictEqual(design.components.length, 4);
  const u1 = design.components.find((component) => component.designator === 'U1');
  assert.strictEqual(u1.deviceName, 'STM32F103C8T6');
  assert.strictEqual(u1.footprint, 'LQFP-48');
  assert.strictEqual(u1.value, 'STM32F103C8T6');
  assert.strictEqual(design.nets.size, 4);
  assert.strictEqual(design.wires.length, 4);
});

test('缺陷工程：命中位号、封装、网络、BOM、PCB 一致性规则', () => {
  const report = inspect(DEFECTIVE, { bom: path.join(DEFECTIVE, 'Bom.csv') });
  const ids = new Set(report.findings.map((finding) => finding.ruleId));
  for (const expected of ['R004', 'R005', 'R006', 'R007', 'R008', 'R009', 'R010', 'R011', 'R012']) {
    assert.ok(ids.has(expected), '应命中规则 ' + expected);
  }
  assert.ok(report.score.counts.error >= 4, '错误数应不少于 4');
  assert.notStrictEqual(report.score.grade, 'A');
});

test('健康工程：无错误与警告，得分 100', () => {
  const report = inspect(CLEAN);
  assert.strictEqual(report.score.counts.error, 0);
  assert.strictEqual(report.score.counts.warning, 0);
  assert.strictEqual(report.score.score, 100);
  assert.strictEqual(report.score.grade, 'A');
});

test('真实工程：解析 v4.1 导出的器件、封装、型号与图页标题', () => {
  const design = extractDesign(loadProject(REAL));
  assert.strictEqual(design.stats.schematicFiles, 1);
  const r1 = design.components.find((component) => component.designator === 'R1');
  assert.ok(r1, '应解析到位号 R1');
  assert.strictEqual(r1.deviceName, 'PX9210K');
  assert.strictEqual(r1.footprint, 'BGA-96_L9.5-W9.5_AMCBGA_PX9210K');
  assert.strictEqual(r1.value, '10k');
  assert.strictEqual(r1.page, 'P1');

  const titleSymbol = design.components.find((component) => component.isDrawingSymbol);
  assert.ok(titleSymbol, '应识别标题栏特殊器件');

  const report = inspect(REAL);
  const falsePositive = report.findings.filter(
    (finding) =>
      ['R005', 'R007', 'R008'].includes(finding.ruleId) &&
      /Drawing-Symbol/.test(String(finding.detail))
  );
  assert.strictEqual(falsePositive.length, 0, '标题栏特殊器件不应触发位号/封装类告警');
});

test('损坏工程：命中 R013，且存在错误时不会给出可直接投产等级', () => {
  const report = inspect(BROKEN);
  const ids = new Set(report.findings.map((finding) => finding.ruleId));
  assert.ok(ids.has('R013'), '应命中文档语法规则 R013');
  assert.strictEqual(report.score.counts.error, 1);
  assert.notStrictEqual(report.score.grade, 'A', '存在错误时不应评为 A');
});

test('不支持的单文件工程：给出明确提示，且不评为可投产', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eda-unsupported-'));
  fs.writeFileSync(path.join(dir, '旧工程.eprj2'), 'PK dummy', 'utf8');
  const report = inspect(dir);
  const ids = new Set(report.findings.map((finding) => finding.ruleId));
  assert.ok(ids.has('R001'), '应提示缺少 .eprj3 索引');
  assert.ok(ids.has('R003'), '应提示没有可解析的原理图');
  assert.strictEqual(report.score.grade, 'D');
  assert.strictEqual(report.score.evaluable, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('评分规则：错误扣 8 分、警告扣 3 分', () => {
  const result = scoreFindings([
    { severity: 'error' },
    { severity: 'error' },
    { severity: 'warning' },
    { severity: 'info' },
  ]);
  assert.strictEqual(result.score, 100 - 8 * 2 - 3);
  assert.strictEqual(result.counts.error, 2);
  assert.strictEqual(result.counts.warning, 1);
});

test('HTML 报告：包含工程名、分数与问题明细', () => {
  const report = inspect(DEFECTIVE);
  const html = renderHtml(report);
  assert.ok(html.includes('工程体检报告'));
  assert.ok(html.includes('缺陷演示板'));
  assert.ok(html.includes(String(report.score.score)));
  assert.ok(html.includes('R004'));

  const tmp = path.join(os.tmpdir(), 'eda-inspector-report-test.html');
  fs.writeFileSync(tmp, html, 'utf8');
  assert.ok(fs.statSync(tmp).size > 2000);
  fs.unlinkSync(tmp);
});

test('JSON 报告：结构稳定且可序列化', () => {
  const report = inspect(CLEAN);
  const json = JSON.parse(JSON.stringify(report));
  assert.strictEqual(json.tool.package, 'eda-inspector');
  assert.ok(Array.isArray(json.findings));
  assert.ok(json.stats.componentCount > 0);
});
