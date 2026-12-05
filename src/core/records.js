'use strict';

/**
 * 嘉立创EDA专业版 V3 日志记录解析。
 *
 * 一行一条记录，形如：
 *   {"type":"COMPONENT","ticket":3,"id":"a1b2c3d4e5f60718"}||{"x":100,"y":200}|
 *
 * 外壳（head）用于最终一致性：同 type 同 id 保留 ticket 最大者；
 * ticket 相同则比较文档头的 client，client 更小者胜出；
 * 载荷为空字符串表示该原子数据被删除。
 */

const RECORD_SEPARATOR = '||';

/**
 * 拆出一行记录。
 * @param {string} line
 * @returns {{head: object, payload: any} | null}
 */
function splitRecordLine(line) {
  const text = String(line).trim();
  if (!text) return null;
  const sep = text.indexOf(RECORD_SEPARATOR);
  if (sep < 0) return null;

  const headText = text.slice(0, sep).trim();
  let payloadText = text.slice(sep + RECORD_SEPARATOR.length).trim();
  if (payloadText.endsWith('|')) {
    payloadText = payloadText.slice(0, -1).trim();
  }

  let head;
  try {
    head = JSON.parse(headText);
  } catch (err) {
    return null;
  }
  if (!head || typeof head !== 'object') return null;

  let payload = null;
  if (payloadText !== '' && payloadText !== '""') {
    try {
      payload = JSON.parse(payloadText);
    } catch (err) {
      // 载荷损坏时保留外壳，载荷置空，避免整份文档解析失败
      payload = null;
    }
  }

  return { head, payload };
}

/**
 * 合并同 type + id 的重复记录，实现最终一致性。
 * @param {Array} records
 * @returns {Array}
 */
function mergeRecords(records) {
  const kept = new Map();
  for (const record of records) {
    const key = record.type + '\u0000' + record.id;
    const prev = kept.get(key);
    if (!prev) {
      kept.set(key, record);
      continue;
    }
    const prevTicket = Number(prev.ticket) || 0;
    const nextTicket = Number(record.ticket) || 0;
    if (nextTicket > prevTicket) {
      kept.set(key, record);
    } else if (nextTicket === prevTicket && String(record.client) < String(prev.client)) {
      kept.set(key, record);
    }
  }

  return Array.from(kept.values())
    .filter((record) => record.payload !== null && record.payload !== '')
    .map((record) => {
      const { client, ...rest } = record;
      return rest;
    });
}

/**
 * 解析一整份 .esch2 / .epcb2 / .epan2 文件。
 * @param {string} content
 * @returns {Array<{docType: string, uuid: string, client: string, records: Array}>}
 */
function parseLogFile(content) {
  const documents = [];
  let current = null;

  for (const line of String(content).split(/\r?\n/)) {
    const parsed = splitRecordLine(line);
    if (!parsed) continue;

    const { head, payload } = parsed;
    const type = head.type || 'UNKNOWN';

    if (type === 'DOCHEAD') {
      current = {
        docType: (payload && payload.docType) || 'UNKNOWN',
        uuid: (payload && payload.uuid) || '',
        client: payload && payload.client !== undefined ? String(payload.client) : '0',
        records: [],
      };
      documents.push(current);
      continue;
    }

    if (!current) {
      current = { docType: 'UNKNOWN', uuid: '', client: '0', records: [] };
      documents.push(current);
    }

    current.records.push({
      type,
      id: head.id || '',
      ticket: Number(head.ticket) || 0,
      client: current.client,
      payload,
    });
  }

  for (const doc of documents) {
    const merged = mergeRecords(doc.records);
    const deleted = merged.some(
      (record) => record.type === 'DELETE_DOC' && record.payload && record.payload.isDelete
    );
    doc.deleted = deleted;
    doc.records = merged;
  }

  return documents;
}

/**
 * 仅做语法检查，返回可读的错误列表。
 * @param {string} content
 * @returns {{line: number, message: string}[]}
 */
function validateLogContent(content) {
  const errors = [];
  const lines = String(content).split(/\r?\n/);
  lines.forEach((line, index) => {
    const text = line.trim();
    if (!text) return;
    const sep = text.indexOf(RECORD_SEPARATOR);
    if (sep < 0) {
      errors.push({ line: index + 1, message: '缺少 || 分隔符' });
      return;
    }
    try {
      JSON.parse(text.slice(0, sep));
    } catch (err) {
      errors.push({ line: index + 1, message: '记录外壳不是合法 JSON：' + err.message });
      return;
    }
    let payloadText = text.slice(sep + RECORD_SEPARATOR.length).trim();
    if (payloadText.endsWith('|')) payloadText = payloadText.slice(0, -1).trim();
    if (!payloadText) return;
    try {
      JSON.parse(payloadText);
    } catch (err) {
      errors.push({ line: index + 1, message: '记录载荷不是合法 JSON：' + err.message });
    }
  });
  return errors;
}

module.exports = {
  splitRecordLine,
  mergeRecords,
  parseLogFile,
  validateLogContent,
};
