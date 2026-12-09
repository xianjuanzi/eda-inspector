'use strict';

const { loadProject } = require('./core/project');
const { extractDesign } = require('./core/extract');
const { runRules, RULES } = require('./core/rules');
const { buildReport } = require('./core/report');
const { compareReports } = require('./core/diff');
const { detectCli, inspectWithCli, drcFindings } = require('./cli/bridge');

/**
 * 对单个工程执行体检。
 * @param {string} projectPath 工程目录或 .eprj3 索引文件
 * @param {object} options
 * @param {'file'|'cli'|'auto'} [options.engine='file']
 * @param {string} [options.bom] BOM CSV 路径
 * @returns {object} 报告对象
 */
function inspect(projectPath, options = {}) {
  const engine = options.engine || 'file';
  const project = loadProject(projectPath);
  const design = extractDesign(project);
  const findings = runRules({ project, design, options });

  let usedEngine = 'file';
  if (engine === 'cli' || engine === 'auto') {
    const cli = detectCli();
    if (!cli.path) {
      if (engine === 'cli') {
        const error = new Error(
          '未找到嘉立创EDA命令行客户端（lceda-pro）。请升级到 4.1.60 及以上版本，或改用 --engine file。'
        );
        error.code = 'CLI_NOT_FOUND';
        throw error;
      }
      project.diagnostics.push('未找到 lceda-pro，已回退为离线文件解析');
    } else {
      const result = inspectWithCli(project);
      if (result.ok) {
        usedEngine = 'cli';
        findings.push(...drcFindings(result.drcItems));
        if (result.errors.length) {
          project.diagnostics.push('CLI 探针提示：' + result.errors.join('；'));
        }
      } else if (engine === 'cli') {
        const error = new Error('CLI 实时检查失败：' + result.errors.join('；'));
        error.code = 'CLI_FAILED';
        throw error;
      } else {
        project.diagnostics.push(
          'CLI 实时检查未成功，已使用离线结果：' + result.errors.join('；')
        );
      }
    }
  }

  const report = buildReport({
    project,
    design,
    findings,
    options: { ...options, engine: usedEngine },
  });

  // 工程内没有任何可解析器件时，不给出「可投产」类结论
  if (!design.stats.componentCount) {
    report.score.grade = 'D';
    report.score.gradeText = '无法评估：工程内没有可解析的器件';
    report.score.evaluable = false;
  }

  return report;
}

/**
 * 对比同一工程的两个版本，用于改版后复验。
 * @param {string} beforePath 改版前工程
 * @param {string} afterPath 改版后工程
 * @param {object} [options] 同 inspect 的选项
 * @returns {object} 差量结果
 */
function diffProjects(beforePath, afterPath, options = {}) {
  return compareReports(inspect(beforePath, options), inspect(afterPath, options));
}

module.exports = {
  inspect,
  diffProjects,
  loadProject,
  extractDesign,
  runRules,
  compareReports,
  RULES,
  detectCli,
};
