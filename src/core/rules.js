'use strict';

const fs = require('fs');
const { validateLogContent } = require('./records');

const SEVERITY_WEIGHT = { error: 8, warning: 3, info: 0 };
const SEVERITY_LABEL = { error: '错误', warning: '警告', info: '提示' };

/**
 * 网络符号（GND/VCC 等）本身没有位号，属于正常情况。
 * @param {object} component
 * @returns {boolean}
 */
function isNetFlagComponent(component) {
  if (!component) return false;
  if (component.isDrawingSymbol) return true;
  if (component.netFlag) return true;
  if (component.footprint) return false;
  const name = (component.deviceName || '').toUpperCase();
  return /^(GND|AGND|DGND|PGND|VCC|VDD|VBUS|VSS|3V3|5V|PWR|EARTH)/.test(name);
}

/**
 * 解析 BOM CSV，提取位号集合。支持逗号 / 制表符分隔。
 * @param {string} file
 * @returns {{designators: Set<string>, header: string[]}}
 */
function parseBom(file) {
  const content = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const lines = content.split(/\r?\n/).filter((line) => line.trim() !== '');
  const designators = new Set();
  if (!lines.length) return { designators, header: [] };

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const header = lines[0].split(delimiter).map((cell) => cell.trim().replace(/^"|"$/g, ''));
  const column = header.findIndex((cell) => /位号|designator|refdes|reference/i.test(cell));

  for (let i = 1; i < lines.length; i += 1) {
    const cells = lines[i].split(delimiter).map((cell) => cell.trim().replace(/^"|"$/g, ''));
    const raw = column >= 0 ? cells[column] : cells[0];
    if (!raw) continue;
    raw
      .split(/[,;\s]+/)
      .map((item) => item.trim())
      .filter(Boolean)
      .forEach((item) => designators.add(item));
  }

  return { designators, header };
}

/**
 * 规则清单。每条规则独立可测，run(ctx) 返回问题数组。
 * ctx = { project, design, options }
 */
const RULES = [
  {
    id: 'R001',
    name: '工程索引完整',
    category: '工程结构',
    severity: 'error',
    description: '工程目录必须包含 .eprj3 索引文件，否则编辑器与脚本无法正确识别工程。',
    run(ctx) {
      const findings = [];
      if (!ctx.project.indexFile) {
        findings.push({
          message: '未找到 .eprj3 工程索引文件',
          detail: '工程目录：' + ctx.project.root,
          location: '工程根目录',
          suggestion: '在嘉立创EDA专业版中执行「文件 - 另存为 - 工程到本地」，或补回缺失的索引文件。',
        });
      } else if (!ctx.project.index || !ctx.project.index.parsed) {
        findings.push({
          message: '.eprj3 索引文件无法解析',
          detail: '索引文件：' + ctx.project.indexFile,
          location: ctx.project.relative(ctx.project.indexFile),
          suggestion: '索引可能被手工改动或截断，建议用编辑器重新保存一次工程。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R002',
    name: '工程元数据',
    category: '工程结构',
    severity: 'warning',
    description: '工程名称等元数据缺失会影响归档、版本管理与协作识别。',
    run(ctx) {
      const findings = [];
      if (!ctx.project.name) {
        findings.push({
          message: '工程名称为空',
          detail: '索引与目录名均未提供有效工程名',
          location: '工程根目录',
          suggestion: '在工程属性中补充工程名称，并保持与目录名一致。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R003',
    name: '原理图可用性',
    category: '工程结构',
    severity: 'error',
    description: '工程必须包含可解析的原理图与器件，否则后续检查无意义。',
    run(ctx) {
      const findings = [];
      if (!ctx.project.schematicFiles.length) {
        findings.push({
          message: '工程内没有找到 .esch2 原理图文件',
          detail: '已扫描目录：' + ctx.project.root,
          location: '工程根目录',
          suggestion: '确认工程为 .eprj3 文件夹格式，原理图应位于 sch/<原理图名>/ 下。',
        });
      } else if (!ctx.design.components.length) {
        findings.push({
          message: '原理图中未解析到任何器件',
          detail: '原理图文件数：' + ctx.project.schematicFiles.length,
          location: 'sch/',
          suggestion: '检查原理图是否为空，或确认文件是否为 V3 日志格式。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R004',
    name: '位号唯一性',
    category: '位号与器件',
    severity: 'error',
    description: '同一位号出现在多个器件上会导致 BOM 合并错误与贴片错件。',
    run(ctx) {
      const findings = [];
      const groups = new Map();
      for (const component of ctx.design.components) {
        if (!component.designator) continue;
        if (!groups.has(component.designator)) groups.set(component.designator, []);
        groups.get(component.designator).push(component);
      }
      for (const [designator, list] of groups) {
        if (list.length < 2) continue;
        findings.push({
          message: '位号 ' + designator + ' 重复出现 ' + list.length + ' 次',
          detail: list
            .map((item) => item.file + ' / ' + item.page + '（' + (item.deviceName || '未知器件') + '）')
            .join('；'),
          location: list.map((item) => item.file).join('、'),
          suggestion: '为重复器件重新编号（工具 - 标注），确保每个器件位号唯一。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R005',
    name: '位号完整性',
    category: '位号与器件',
    severity: 'warning',
    description: '缺少位号的器件不会进入 BOM，容易在采购与贴片环节被遗漏。',
    run(ctx) {
      const findings = [];
      const missing = ctx.design.components.filter(
        (component) => !component.designator && !isNetFlagComponent(component)
      );
      for (const component of missing) {
        findings.push({
          message: '器件缺少位号',
          detail:
            '器件：' +
            (component.deviceName || component.value || component.id) +
            '，所在页面：' +
            component.page,
          location: component.file + '#' + component.page,
          suggestion: '执行「工具 - 标注」为器件分配位号；若为网络符号可忽略。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R006',
    name: '位号规范',
    category: '位号与器件',
    severity: 'warning',
    description: '位号应为「字母前缀 + 数字」的形式，便于排序、分组与 BOM 统计。',
    run(ctx) {
      const findings = [];
      const pattern = /^[A-Za-z]{1,4}\d+[A-Z]?$/;
      for (const component of ctx.design.components) {
        if (!component.designator) continue;
        if (pattern.test(component.designator)) continue;
        findings.push({
          message: '位号格式不规范：' + component.designator,
          detail: '所在页面：' + component.page,
          location: component.file + '#' + component.page,
          suggestion: '改为 C1、R10、U3A 这类「前缀 + 数字」形式，避免使用中文或特殊符号。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R007',
    name: '封装绑定',
    category: '封装与PCB',
    severity: 'error',
    description: '器件未绑定封装时无法生成 PCB 与贴片文件。',
    run(ctx) {
      const findings = [];
      for (const component of ctx.design.components) {
        if (isNetFlagComponent(component)) continue;
        if (component.footprint) continue;
        findings.push({
          message: '器件未绑定封装' + (component.designator ? '：' + component.designator : ''),
          detail:
            '器件：' +
            (component.deviceName || component.value || component.id) +
            '，所在页面：' +
            component.page,
          location: component.file + '#' + component.page,
          suggestion: '在器件属性中为它指定封装；若为测试点或安装孔，请使用机械类封装并加入 BOM 例外。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R008',
    name: '器件值完整',
    category: '位号与器件',
    severity: 'warning',
    description: '缺少型号 / 阻容值的器件无法采购，也无法做替代料判断。',
    run(ctx) {
      const findings = [];
      for (const component of ctx.design.components) {
        if (isNetFlagComponent(component)) continue;
        if (component.value) continue;
        findings.push({
          message: '器件缺少型号或数值' + (component.designator ? '：' + component.designator : ''),
          detail: '器件：' + (component.deviceName || component.id),
          location: component.file + '#' + component.page,
          suggestion: '在属性中补充 Value / 型号字段，便于 BOM 与立创商城选型。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R009',
    name: '悬空导线',
    category: '网络与连接',
    severity: 'error',
    description: '没有网络名的导线通常意味着漏连或误删，是典型的电气隐患。',
    run(ctx) {
      const findings = [];
      const byPage = new Map();
      for (const wire of ctx.design.wires) {
        if (wire.net) continue;
        const key = wire.file + '#' + wire.page;
        byPage.set(key, (byPage.get(key) || 0) + 1);
      }
      for (const [key, count] of byPage) {
        const [file, page] = key.split('#');
        findings.push({
          message: '存在 ' + count + ' 段未命名导线',
          detail: '所在页面：' + page,
          location: key,
          suggestion: '为导线命名网络，或删除多余的悬空线段；跨页连接请使用网络标签。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R010',
    name: '网络命名规范',
    category: '网络与连接',
    severity: 'warning',
    description: '网络名含空格、以数字开头或过长，会影响网表导出与脚本处理。',
    run(ctx) {
      const findings = [];
      for (const net of ctx.design.nets.values()) {
        const problems = [];
        if (/\s/.test(net.name)) problems.push('包含空格');
        if (/^\d/.test(net.name)) problems.push('以数字开头');
        if (net.name.length > 32) problems.push('长度超过 32 字符');
        if (/[^\x00-\x7f]/.test(net.name)) problems.push('包含非 ASCII 字符');
        if (!problems.length) continue;
        findings.push({
          message: '网络名不规范：' + net.name,
          detail: problems.join('、') + '；涉及 ' + net.wires.length + ' 段导线',
          location: Array.from(net.pages).join('、'),
          suggestion: '使用 VCC_3V3、USB_DP 这类大写字母与下划线组合的命名。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R011',
    name: 'BOM 一致性',
    category: 'BOM 与采购',
    severity: 'error',
    description: 'BOM 与原理图位号不一致会造成漏贴或错贴。',
    run(ctx) {
      if (!ctx.options.bom) return [];
      const bom = parseBom(ctx.options.bom);
      const schematic = new Set(
        ctx.design.components.map((component) => component.designator).filter(Boolean)
      );
      const missingInBom = Array.from(schematic).filter((item) => !bom.designators.has(item));
      const extraInBom = Array.from(bom.designators).filter((item) => !schematic.has(item));
      const findings = [];
      if (missingInBom.length) {
        findings.push({
          message: 'BOM 缺少 ' + missingInBom.length + ' 个原理图位号',
          detail: missingInBom.slice(0, 30).join('、') + (missingInBom.length > 30 ? ' 等' : ''),
          location: 'BOM 文件',
          suggestion: '重新导出 BOM，或检查这些器件是否被设为不加入 BOM。',
        });
      }
      if (extraInBom.length) {
        findings.push({
          message: 'BOM 中有 ' + extraInBom.length + ' 个位号不在原理图内',
          detail: extraInBom.slice(0, 30).join('、') + (extraInBom.length > 30 ? ' 等' : ''),
          location: 'BOM 文件',
          suggestion: '确认 BOM 是否来自旧版本工程，删除已移除器件的行。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R012',
    name: 'PCB 与原理图一致',
    category: '封装与PCB',
    severity: 'warning',
    description: 'PCB 与原理图器件集合或封装不一致，通常意味着未同步更新。',
    run(ctx) {
      const findings = [];
      if (!ctx.project.pcbFiles.length) return findings;
      if (!ctx.design.pcbComponents.length) return findings;

      const schByDesignator = new Map(
        ctx.design.components
          .filter((component) => component.designator)
          .map((component) => [component.designator, component])
      );
      const pcbByDesignator = new Map(
        ctx.design.pcbComponents
          .filter((component) => component.designator)
          .map((component) => [component.designator, component])
      );

      const onlyInSch = Array.from(schByDesignator.keys()).filter(
        (key) => !pcbByDesignator.has(key)
      );
      const onlyInPcb = Array.from(pcbByDesignator.keys()).filter(
        (key) => !schByDesignator.has(key)
      );

      if (onlyInSch.length) {
        findings.push({
          message: '原理图有 ' + onlyInSch.length + ' 个器件未出现在 PCB',
          detail: onlyInSch.slice(0, 30).join('、'),
          location: 'pcb/',
          suggestion: '执行「设计 - 更新/转换 PCB」，把新增器件同步到 PCB。',
        });
      }
      if (onlyInPcb.length) {
        findings.push({
          message: 'PCB 有 ' + onlyInPcb.length + ' 个器件在原理图中不存在',
          detail: onlyInPcb.slice(0, 30).join('、'),
          location: 'pcb/',
          suggestion: '确认是否为手工添加的器件，或清理已删除器件。',
        });
      }

      for (const [designator, schComponent] of schByDesignator) {
        const pcbComponent = pcbByDesignator.get(designator);
        if (!pcbComponent) continue;
        if (!schComponent.footprint || !pcbComponent.footprint) continue;
        if (schComponent.footprint === pcbComponent.footprint) continue;
        findings.push({
          message: '位号 ' + designator + ' 的封装不一致',
          detail: '原理图：' + schComponent.footprint + '；PCB：' + pcbComponent.footprint,
          location: 'pcb/',
          suggestion: '确认封装变更后重新同步 PCB，避免贴片尺寸错误。',
        });
      }

      return findings;
    },
  },
  {
    id: 'R013',
    name: '文档语法',
    category: '工程结构',
    severity: 'error',
    description: '设计文件每行必须是「外壳 JSON + || + 载荷 JSON + |」，语法错误会导致编辑器忽略整行数据。',
    run(ctx) {
      const findings = [];
      const files = [
        ...ctx.project.schematicFiles,
        ...ctx.project.pcbFiles,
        ...ctx.project.panelFiles,
      ];
      for (const file of files) {
        let content;
        try {
          content = fs.readFileSync(file, 'utf8');
        } catch (err) {
          findings.push({
            message: '文件读取失败',
            detail: err.message,
            location: ctx.project.relative(file),
            suggestion: '检查文件权限或是否被其他程序占用。',
          });
          continue;
        }
        const errors = validateLogContent(content);
        if (!errors.length) continue;
        findings.push({
          message: '发现 ' + errors.length + ' 行记录语法错误',
          detail: errors
            .slice(0, 5)
            .map((item) => '第 ' + item.line + ' 行：' + item.message)
            .join('；'),
          location: ctx.project.relative(file),
          suggestion: '用编辑器的「版本控制」回滚该文件，或手工修复对应行。',
        });
      }
      return findings;
    },
  },
  {
    id: 'R014',
    name: '工程规模概览',
    category: '概览',
    severity: 'info',
    description: '输出本次体检覆盖的工程规模，便于判断报告是否完整。',
    run(ctx) {
      const stats = ctx.design.stats;
      return [
        {
          message:
            '共检查 ' +
            stats.schematicFiles +
            ' 个原理图文件、' +
            stats.componentCount +
            ' 个器件、' +
            stats.netCount +
            ' 个网络',
          detail:
            'PCB 文件 ' +
            stats.pcbFiles +
            ' 个，PCB 器件 ' +
            stats.pcbComponentCount +
            ' 个，导线 ' +
            stats.wireCount +
            ' 段',
          location: '工程概览',
          suggestion: '若数量与预期不符，请确认工程是否为最新版本。',
        },
      ];
    },
  },
];

/**
 * 执行全部规则。
 * @param {{project: object, design: object, options: object}} ctx
 * @returns {object[]}
 */
function runRules(ctx) {
  const findings = [];
  for (const rule of RULES) {
    let items = [];
    try {
      items = rule.run(ctx) || [];
    } catch (err) {
      items = [
        {
          message: '规则执行异常',
          detail: err.message,
          location: '规则引擎',
          suggestion: '请把该工程的目录结构反馈给工具作者。',
        },
      ];
    }
    for (const item of items) {
      findings.push({
        ruleId: rule.id,
        ruleName: rule.name,
        category: rule.category,
        severity: rule.severity,
        ...item,
      });
    }
  }
  return findings;
}

module.exports = {
  RULES,
  SEVERITY_WEIGHT,
  SEVERITY_LABEL,
  runRules,
  parseBom,
  isNetFlagComponent,
};
