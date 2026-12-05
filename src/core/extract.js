'use strict';

const fs = require('fs');
const { parseLogFile } = require('./records');

const ATTR_ALIASES = {
  designator: ['Designator', 'designator', '位号', 'Reference', 'RefDes'],
  device: ['DeviceName', 'Device', 'devicename', '器件名'],
  deviceUuid: ['Devices', 'Device', 'DeviceUuid', 'deviceUuid'],
  footprint: ['FootprintName', 'Footprint', 'Package', 'footprint', '封装'],
  footprintUuid: ['Footprints', 'Footprint', 'FootprintUuid', 'footprintUuid'],
  value: ['Value', 'value', '值', 'PartNumber', '型号', 'Name'],
  symbol: ['SymbolName', 'Symbol', 'symbol'],
  symbolUuid: ['Symbols', 'Symbol', 'SymbolUuid'],
  net: ['Net', 'NET', 'net', 'NetName', 'netName', '网络'],
  netFlag: ['NetFlag', 'GlobalNetName', 'NetFlagName'],
};

/**
 * 真实工程里部分属性值会被序列化成 JSON 字符串，
 * 例如 "{\"name\":\"XXX\",\"uuid\":\"...\"}" 或 "[]"。
 * 这里把它还原为对象/数组，取不到时返回原值。
 * @param {any} value
 * @returns {any}
 */
function normalizeAttrValue(value) {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  if (!text || (text[0] !== '{' && text[0] !== '[')) return value;
  try {
    return JSON.parse(text);
  } catch (err) {
    return value;
  }
}

/**
 * 从可能为对象、JSON 字符串或普通字符串的值里取出 name / uuid。
 * @param {any} value
 * @returns {{name: string, uuid: string}}
 */
function describeRef(value) {
  const normalized = normalizeAttrValue(value);
  if (normalized && typeof normalized === 'object' && !Array.isArray(normalized)) {
    return {
      name: normalized.name ? String(normalized.name) : '',
      uuid: normalized.uuid ? String(normalized.uuid) : '',
    };
  }
  if (Array.isArray(normalized)) return { name: '', uuid: '' };
  if (typeof normalized === 'string') return { name: normalized, uuid: '' };
  return { name: '', uuid: '' };
}

/**
 * 从若干属性来源里按别名取第一个有效值。
 * 会跳过 "[]" / "{}" / null 这类空引用。
 * @param {object} source
 * @param {string[]} aliases
 * @returns {string}
 */
function pick(source, aliases) {
  if (!source) return '';
  for (const key of aliases) {
    const raw = source[key];
    if (raw === undefined || raw === null) continue;
    const value = normalizeAttrValue(raw);
    if (value && typeof value === 'object') continue;
    const text = String(value).trim();
    if (!text || text === '[]' || text === '{}' || text === 'null') continue;
    return text;
  }
  return '';
}

/**
 * 取引用型属性的 uuid：优先对象里的 uuid，其次字符串本体。
 * @param {object} source
 * @param {string[]} aliases
 * @returns {string}
 */
function pickRefUuid(source, aliases) {
  if (!source) return '';
  for (const key of aliases) {
    const ref = describeRef(source[key]);
    if (ref.uuid) return ref.uuid;
    if (ref.name && /^[0-9a-f]{8,32}$/i.test(ref.name)) return ref.name;
  }
  return '';
}

/**
 * 把 ATTR 子记录按 parentId 归组，得到 key -> value。
 * 真实工程中 parentId 指向 COMPONENT 的 id，key 为 Designator / Value / Device / Footprint 等。
 * @param {Array} records
 * @returns {Map<string, object>}
 */
function groupChildAttrs(records) {
  const groups = new Map();
  for (const record of records) {
    if (record.type !== 'ATTR') continue;
    const payload = record.payload || {};
    const parentId = payload.parentId || payload.parent || '';
    if (!parentId) continue;
    const key = payload.key || payload.name || '';
    if (!key) continue;
    if (!groups.has(parentId)) groups.set(parentId, {});
    const value = payload.value !== undefined ? payload.value : payload.data;
    if (value === null || value === undefined || value === '') {
      if (!(key in groups.get(parentId))) groups.get(parentId)[key] = value;
      continue;
    }
    groups.get(parentId)[key] = value;
  }
  return groups;
}

/**
 * 收集文档内的库对象：DEVICE / FOOTPRINT / SYMBOL。
 * 真实工程的 META 用 title 表示名称，DEVICE 还会在 attributes 里挂 Footprint 引用。
 * @param {Array} documents
 * @param {{devices: Map, footprints: Map, symbols: Map}} target
 */
function collectLibraryNames(documents, target) {
  for (const doc of documents) {
    const bucket =
      doc.docType === 'DEVICE'
        ? target.devices
        : doc.docType === 'FOOTPRINT'
          ? target.footprints
          : doc.docType === 'SYMBOL'
            ? target.symbols
            : null;
    if (!bucket) continue;

    const metaRecord = doc.records.find((record) => record.type === 'META');
    const meta = (metaRecord && metaRecord.payload) || {};
    const name = meta.title || meta.name || '';
    if (!name || bucket.has(doc.uuid)) continue;

    const attributes = meta.attributes && typeof meta.attributes === 'object' ? meta.attributes : {};
    bucket.set(doc.uuid, {
      name: String(name),
      footprintUuid: pickRefUuid(attributes, ['Footprint', 'FootprintUuid']),
      supplierFootprint: attributes['Supplier Footprint'] ? String(attributes['Supplier Footprint']) : '',
      attributes,
    });
  }
}

/**
 * 标题栏里的 Drawing-Symbol 是特殊器件，没有位号也不参与 BOM，需要豁免位号与封装检查。
 * @param {object} component
 * @returns {boolean}
 */
function isDrawingSymbol(component) {
  if (!component) return false;
  const text = (component.deviceName || '') + ' ' + (component.symbolName || '');
  return /Drawing-Symbol/i.test(text);
}

/**
 * 抽取单个设计文件中的器件与导线。
 * @param {string} file
 * @param {string} displayName
 * @param {object} options
 * @returns {{documents: Array, components: Array, wires: Array, libraries: object}}
 */
function extractFile(file, displayName, options = {}) {
  const content = fs.readFileSync(file, 'utf8');
  const documents = parseLogFile(content);
  const libraries = {
    devices: options.devices || new Map(),
    footprints: options.footprints || new Map(),
    symbols: options.symbols || new Map(),
  };
  collectLibraryNames(documents, libraries);

  const components = [];
  const wires = [];

  for (const doc of documents) {
    if (doc.deleted) continue;
    const childAttrs = groupChildAttrs(doc.records);
    const metaRecord = doc.records.find((record) => record.type === 'META');
    const meta = (metaRecord && metaRecord.payload) || {};
    const pageName = meta.title || meta.name || doc.uuid;

    for (const record of doc.records) {
      const payload = record.payload || {};

      if (record.type === 'COMPONENT') {
        const attrs = Object.assign({}, payload.attrs || {}, childAttrs.get(record.id) || {});
        const deviceUuid =
          pickRefUuid(attrs, ATTR_ALIASES.deviceUuid) ||
          (payload.partId && payload.partId.endsWith('.1') ? '' : '');
        const footprintUuid = pickRefUuid(attrs, ATTR_ALIASES.footprintUuid);
        const symbolUuid = pickRefUuid(attrs, ATTR_ALIASES.symbolUuid);

        const deviceInfo = deviceUuid ? libraries.devices.get(deviceUuid) : null;
        const effectiveFootprintUuid =
          footprintUuid || (deviceInfo && deviceInfo.footprintUuid) || '';
        const footprintInfo = effectiveFootprintUuid
          ? libraries.footprints.get(effectiveFootprintUuid)
          : null;
        const deviceRef = describeRef(attrs.DeviceName);
        const footprintRef = deviceInfo ? describeRef(deviceInfo.attributes.FootprintName) : { name: '' };

        const deviceName =
          deviceRef.name ||
          (deviceInfo && deviceInfo.name) ||
          pick(attrs, ATTR_ALIASES.device) ||
          '';

        const footprint =
          footprintRef.name ||
          (footprintInfo && footprintInfo.name) ||
          (deviceInfo && (deviceInfo.supplierFootprint || '')) ||
          pick(attrs, ATTR_ALIASES.footprint) ||
          '';

        const component = {
          id: record.id,
          file: displayName,
          page: pageName,
          pageUuid: doc.uuid,
          docType: doc.docType,
          designator: pick(attrs, ATTR_ALIASES.designator),
          deviceName,
          deviceUuid,
          footprint,
          footprintUuid: effectiveFootprintUuid,
          symbolName:
            (symbolUuid && libraries.symbols.get(symbolUuid) && libraries.symbols.get(symbolUuid).name) ||
            pick(attrs, ATTR_ALIASES.symbol),
          symbolUuid,
          value: pick(attrs, ATTR_ALIASES.value),
          netFlag: pick(attrs, ATTR_ALIASES.netFlag),
          partId: payload.partId || '',
          attrs,
        };
        component.isDrawingSymbol = isDrawingSymbol(component);
        components.push(component);
        continue;
      }

      if (record.type === 'WIRE') {
        const attrs = Object.assign({}, payload.attrs || {}, childAttrs.get(record.id) || {});
        const net = pick(payload, ATTR_ALIASES.net) || pick(attrs, ATTR_ALIASES.net);
        wires.push({
          id: record.id,
          file: displayName,
          page: pageName,
          pageUuid: doc.uuid,
          net,
        });
      }
    }
  }

  return { documents, components, wires, libraries };
}

/**
 * 对整份工程做抽取，汇总器件、导线与网络。
 * @param {object} project loadProject 的返回值
 * @returns {object}
 */
function extractDesign(project) {
  const libraries = { devices: new Map(), footprints: new Map(), symbols: new Map() };
  const components = [];
  const wires = [];
  const pages = [];

  for (const file of project.schematicFiles) {
    const displayName = project.relative(file);
    const result = extractFile(file, displayName, libraries);
    const pageDocs = result.documents.filter(
      (doc) => !doc.deleted && (doc.docType === 'SCH_PAGE' || doc.docType === 'UNKNOWN')
    );
    const pageNames = pageDocs
      .map((doc) => {
        const metaRecord = doc.records.find((record) => record.type === 'META');
        const meta = (metaRecord && metaRecord.payload) || {};
        return meta.title || meta.name || doc.uuid;
      })
      .filter(Boolean);

    pages.push({
      file: displayName,
      path: file,
      pages: pageNames,
      documentCount: pageDocs.length,
      componentCount: result.components.length,
      wireCount: result.wires.length,
    });
    components.push(...result.components);
    wires.push(...result.wires);
  }

  const nets = new Map();
  for (const wire of wires) {
    if (!wire.net) continue;
    if (!nets.has(wire.net)) nets.set(wire.net, { name: wire.net, wires: [], pages: new Set() });
    const entry = nets.get(wire.net);
    entry.wires.push(wire);
    entry.pages.add(wire.page);
  }

  const pcbComponents = [];
  for (const file of project.pcbFiles) {
    const result = extractFile(file, project.relative(file), libraries);
    pcbComponents.push(...result.components);
  }

  return {
    components,
    wires,
    nets,
    pages,
    pcbComponents,
    libraries,
    stats: {
      schematicFiles: project.schematicFiles.length,
      pcbFiles: project.pcbFiles.length,
      pageCount: pages.reduce((sum, page) => sum + Math.max(page.documentCount, 1), 0),
      componentCount: components.length,
      wireCount: wires.length,
      netCount: nets.size,
      pcbComponentCount: pcbComponents.length,
    },
  };
}

module.exports = {
  extractDesign,
  extractFile,
  pick,
  pickRefUuid,
  describeRef,
  normalizeAttrValue,
  isDrawingSymbol,
  ATTR_ALIASES,
};
