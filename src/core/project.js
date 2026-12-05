'use strict';

const fs = require('fs');
const path = require('path');

const SCHEMATIC_EXT = '.esch2';
const PCB_EXT = '.epcb2';
const PANEL_EXT = '.epan2';

/**
 * 递归列出目录下的文件，返回绝对路径。
 * @param {string} dir
 * @param {(file: string) => boolean} filter
 * @returns {string[]}
 */
function walk(dir, filter) {
  const result = [];
  if (!fs.existsSync(dir)) return result;

  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (err) {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile() && filter(full)) {
        result.push(full);
      }
    }
  }
  return result.sort();
}

/**
 * 尝试解析工程索引文件。索引可能为 JSON，也可能是日志记录格式。
 * @param {string} file
 * @returns {{raw: string, parsed: any, format: string}}
 */
function readIndex(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const trimmed = raw.trim();

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return { raw, parsed: JSON.parse(trimmed), format: 'json' };
    } catch (err) {
      // 继续尝试日志格式
    }
  }

  // 日志格式：逐行解析记录，取 META 载荷
  try {
    const { parseLogFile } = require('./records');
    const docs = parseLogFile(raw);
    const meta = {};
    for (const doc of docs) {
      for (const record of doc.records) {
        if (record.type === 'META' && record.payload && typeof record.payload === 'object') {
          Object.assign(meta, record.payload);
        }
      }
    }
    return { raw, parsed: meta, format: docs.length ? 'log' : 'unknown' };
  } catch (err) {
    return { raw, parsed: null, format: 'unknown' };
  }
}

/**
 * 载入一个 .eprj3 工程目录。
 * @param {string} inputPath 工程目录，或 .eprj3 索引文件路径
 * @returns {object}
 */
function loadProject(inputPath) {
  const resolved = path.resolve(inputPath);
  const diagnostics = [];

  if (!fs.existsSync(resolved)) {
    const err = new Error('工程路径不存在：' + resolved);
    err.code = 'PROJECT_NOT_FOUND';
    throw err;
  }

  let root = resolved;
  let indexFile = null;

  const stat = fs.statSync(resolved);
  if (stat.isFile()) {
    if (!resolved.toLowerCase().endsWith('.eprj3')) {
      diagnostics.push('传入的路径不是 .eprj3 索引文件，按工程目录的父目录处理');
    }
    indexFile = resolved;
    root = path.dirname(resolved);
  } else {
    const candidates = fs
      .readdirSync(root)
      .filter((name) => name.toLowerCase().endsWith('.eprj3'))
      .map((name) => path.join(root, name));
    if (candidates.length) {
      indexFile = candidates[0];
      if (candidates.length > 1) {
        diagnostics.push('根目录存在多个 .eprj3 索引文件，默认使用 ' + path.basename(indexFile));
      }
    } else {
      diagnostics.push('未找到 .eprj3 索引文件，仅按目录结构扫描设计文件');
    }
  }

  let index = null;
  if (indexFile) {
    try {
      index = readIndex(indexFile);
    } catch (err) {
      diagnostics.push('工程索引读取失败：' + err.message);
    }
  }

  const schematicFiles = walk(path.join(root, 'sch'), (file) =>
    file.toLowerCase().endsWith(SCHEMATIC_EXT)
  );
  const pcbFiles = walk(path.join(root, 'pcb'), (file) => file.toLowerCase().endsWith(PCB_EXT));
  const panelFiles = walk(path.join(root, 'panel'), (file) =>
    file.toLowerCase().endsWith(PANEL_EXT)
  );

  if (!schematicFiles.length) {
    // 兼容工程目录未按 sch/ 分层的导出方式
    const fallback = walk(root, (file) => file.toLowerCase().endsWith(SCHEMATIC_EXT));
    if (fallback.length) {
      diagnostics.push('原理图未放在 sch/ 子目录，已回退为全目录扫描');
      schematicFiles.push(...fallback);
    }
  }

  const indexName =
    (index && index.parsed && (index.parsed.name || index.parsed.projectName)) ||
    (indexFile ? path.basename(indexFile, '.eprj3') : path.basename(root));

  return {
    root,
    indexFile,
    index,
    name: String(indexName || '').trim(),
    schematicFiles,
    pcbFiles,
    panelFiles,
    diagnostics,
    relative(file) {
      return path.relative(root, file).split(path.sep).join('/');
    },
  };
}

module.exports = {
  loadProject,
  walk,
};
