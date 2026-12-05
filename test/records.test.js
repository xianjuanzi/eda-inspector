'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { parseLogFile, validateLogContent, mergeRecords } = require('../src/core/records');

test('解析单行记录：外壳与载荷分离', () => {
  const docs = parseLogFile(
    '{"type":"DOCHEAD","ticket":1}||{"docType":"SCH_PAGE","uuid":"p1","client":"0"}|\n' +
      '{"type":"COMPONENT","ticket":2,"id":"c1"}||{"x":10,"y":20}|'
  );
  assert.strictEqual(docs.length, 1);
  assert.strictEqual(docs[0].docType, 'SCH_PAGE');
  assert.strictEqual(docs[0].uuid, 'p1');
  const component = docs[0].records.find((record) => record.type === 'COMPONENT');
  assert.deepStrictEqual(component.payload, { x: 10, y: 20 });
});

test('最终一致性：ticket 更大的记录覆盖旧值', () => {
  const merged = mergeRecords([
    { type: 'ATTR', id: 'a1', ticket: 1, client: '0', payload: { value: 'old' } },
    { type: 'ATTR', id: 'a1', ticket: 5, client: '0', payload: { value: 'new' } },
  ]);
  assert.strictEqual(merged.length, 1);
  assert.strictEqual(merged[0].payload.value, 'new');
});

test('最终一致性：ticket 相同时 client 更小者胜出', () => {
  const merged = mergeRecords([
    { type: 'ATTR', id: 'a1', ticket: 2, client: '9', payload: { value: 'client9' } },
    { type: 'ATTR', id: 'a1', ticket: 2, client: '1', payload: { value: 'client1' } },
  ]);
  assert.strictEqual(merged[0].payload.value, 'client1');
});

test('删除记录：载荷为空字符串时该数据被移除', () => {
  const merged = mergeRecords([
    { type: 'COMPONENT', id: 'c1', ticket: 1, client: '0', payload: { x: 1 } },
    { type: 'COMPONENT', id: 'c1', ticket: 2, client: '0', payload: '' },
  ]);
  assert.strictEqual(merged.length, 0);
});

test('语法校验能定位损坏的行', () => {
  const errors = validateLogContent(
    '{"type":"META","ticket":1}||{"name":"ok"}|\n' + '{"type":"META",bad json||{"name":"x"}|'
  );
  assert.strictEqual(errors.length, 1);
  assert.strictEqual(errors[0].line, 2);
});
