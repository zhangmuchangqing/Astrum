#!/usr/bin/env node
/**
 * 文档治理检查（docs governance）。
 *
 * 目标：保证 GitHub 仓库只保存 ASTRUM 正式项目资产，
 * 不再收纳 Trae / AI Agent / 开发者的临时任务文档。
 *
 * 规则（deny-list，避免误伤正式 docs）：
 *   1) 禁止目录：tasks/ prompts/ execution-logs/ temporary-reports/
 *      screenshots/ research-notes/ agent-workspace/ task-docs/ trae-workspace/
 *   2) 禁止文件名：TASK-*.md PROMPT-*.md *-任务提示词.md *-执行提示词.md
 *      *-临时实施方案.md *-临时任务记录.md *.local-task.md
 *      *.execution-log.md *.temporary-report.md
 *   3) 绕过检测：已被 .gitignore 忽略却仍被 git 跟踪的文件（git add -f 绕过）。
 *
 * 容错基线：采用 tools/docs-governance-baseline.json，
 * 仅豁免「当前已存在」的文件；新违规文件不会被自动写入基线，
 * 因此 CI 不会因历史存量永久失败，但能拦截任何新增违规。
 *
 * 退出码：0 通过；1 违规；2 环境错误（非 git 仓库等）。
 * 用法：
 *   node tools/docs-governance-test.js                 # 执行检查
 *   node tools/docs-governance-test.js --selftest      # 仅跑分类逻辑自测
 *   node tools/docs-governance-test.js --write-baseline # 生成/更新基线
 */
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASELINE_PATH = path.join(__dirname, 'docs-governance-baseline.json');

const FORBIDDEN_DIRS = [
  'tasks', 'prompts', 'execution-logs', 'temporary-reports', 'screenshots',
  'research-notes', 'agent-workspace', 'task-docs', 'trae-workspace'
];
const FORBIDDEN_FILE_RES = [
  /^TASK-.*\.md$/i,
  /^PROMPT-.*\.md$/i,
  /-任务提示词\.md$/i,
  /-执行提示词\.md$/i,
  /-临时实施方案\.md$/i,
  /-临时任务记录\.md$/i,
  /\.local-task\.md$/i,
  /\.execution-log\.md$/i,
  /\.temporary-report\.md$/i
];

function norm(p) { return String(p).replace(/\\/g, '/').replace(/^\.\//, ''); }

/** 判断仓库相对路径是否违规；返回原因字符串或 null。 */
function violationReason(relPath) {
  const p = norm(relPath);
  const segs = p.split('/');
  const base = segs[segs.length - 1];
  /* 1) 禁止目录：任一路径段命中即违规（目录内文件一律禁止） */
  for (let i = 0; i < segs.length - 1; i++) {
    if (FORBIDDEN_DIRS.indexOf(segs[i]) >= 0) {
      return 'forbidden-dir:' + segs[i];
    }
  }
  /* 2) 禁止文件名 */
  for (const re of FORBIDDEN_FILE_RES) {
    if (re.test(base)) return 'forbidden-file:' + base;
  }
  return null;
}

function gitList(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
    .split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
}

function isGitRepo() {
  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: ROOT, stdio: 'ignore' });
    return true;
  } catch (e) { return false; }
}

function loadBaseline() {
  try {
    const arr = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
    return Array.isArray(arr) ? arr.map(norm) : [];
  } catch (e) { return []; }
}

function collectViolations() {
  const tracked = gitList(['ls-files']);
  const violations = [];
  const seen = {};
  const push = function (p, reason) {
    const k = norm(p);
    if (!seen[k]) { seen[k] = 1; violations.push({ path: k, reason: reason }); }
  };

  tracked.forEach(function (f) {
    const r = violationReason(f);
    if (r) push(f, r);
  });

  /* 3) 忽略绕过：被 gitignore 忽略却仍被跟踪（git add -f 绕过） */
  let trackedIgnored = [];
  try { trackedIgnored = gitList(['ls-files', '-ci', '--exclude-standard']); }
  catch (e) { trackedIgnored = []; }
  trackedIgnored.forEach(function (f) { push(f, 'tracked-but-ignored'); });

  return { tracked: tracked, violations: violations };
}

function selftest() {
  const cases = [
    ['tasks/foo.md', true],
    ['docs/architecture/01-x.md', false],
    ['TASK-abc.md', true],
    ['docs/PLAN-foo.md', false],
    ['prompts/x.txt', true],
    ['README.md', false],
    ['docs/audit/x-执行提示词.md', true],
    ['core/app.js', false],
    ['sub/temporary-reports/a.md', true],
    ['docs/logs/longrun-LR-01.jsonl', false]
  ];
  let bad = 0;
  cases.forEach(function (c) {
    const p = c[0], expect = c[1];
    const got = !!violationReason(p);
    if (got !== expect) { bad++; console.error('FAIL', p, 'expect', expect, 'got', got); }
  });
  if (bad) { console.error('selftest: ' + bad + ' failed'); process.exit(1); }
  console.log('selftest: PASS (' + cases.length + ' cases)');
}

function main() {
  const args = process.argv.slice(2);

  if (args.indexOf('--selftest') >= 0) { selftest(); return; }

  if (!isGitRepo()) { console.error('docs-governance: not a git repo'); process.exit(2); }

  if (args.indexOf('--write-baseline') >= 0) {
    const res = collectViolations();
    const list = res.violations.map(function (v) { return v.path; }).sort();
    fs.writeFileSync(BASELINE_PATH, JSON.stringify(list, null, 2) + '\n');
    console.log('baseline written: ' + list.length + ' file(s) -> ' + path.relative(ROOT, BASELINE_PATH));
    return;
  }

  const baseline = loadBaseline();
  const inBaseline = {};
  baseline.forEach(function (p) { inBaseline[p] = 1; });

  const res = collectViolations();
  const fresh = res.violations.filter(function (v) { return !inBaseline[v.path]; });

  if (!fresh.length) {
    console.log('docs-governance: PASS (' + res.violations.length + ' legacy exempt, 0 new violation)');
    return;
  }

  console.error('docs-governance: FAIL, ' + fresh.length + ' violation(s):');
  fresh.forEach(function (v) { console.error('  ' + v.path + '  <- ' + v.reason); });
  console.error('提示：临时任务文档请放到仓库外的 Astrum-local 工作区；确需正式归档请放入 docs/ 对应目录。');
  process.exit(1);
}

main();
