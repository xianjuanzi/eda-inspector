'use strict';

const { SEVERITY_WEIGHT, SEVERITY_LABEL } = require('./rules');

/**
 * 计算体检得分与等级。
 * @param {object[]} findings
 * @returns {{score: number, grade: string, gradeText: string, counts: object, deductions: object}}
 */
function scoreFindings(findings) {
  const counts = { error: 0, warning: 0, info: 0 };
  for (const finding of findings) {
    if (counts[finding.severity] === undefined) continue;
    counts[finding.severity] += 1;
  }

  const deductions = {
    error: counts.error * SEVERITY_WEIGHT.error,
    warning: counts.warning * SEVERITY_WEIGHT.warning,
    info: counts.info * SEVERITY_WEIGHT.info,
  };
  const total = deductions.error + deductions.warning + deductions.info;
  const score = Math.max(0, 100 - total);

  let grade = 'D';
  let gradeText = '不合格';
  if (score >= 90) {
    grade = 'A';
    gradeText = '可直接投产';
    // 只要存在错误，就不给出「可直接投产」结论
    if (counts.error > 0) {
      grade = 'B';
      gradeText = '存在错误，需修复后投产';
    }
  } else if (score >= 75) {
    grade = 'B';
    gradeText = '轻微问题，建议修复后投产';
  } else if (score >= 60) {
    grade = 'C';
    gradeText = '存在风险，需修复后投产';
  }

  return { score, grade, gradeText, counts, deductions, labels: SEVERITY_LABEL };
}

module.exports = { scoreFindings };
