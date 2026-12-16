/* ASTRUM · TypeScript 类型检查入口（仅开发使用）
 * 用途：校验 src/types.d.ts 与 core/task.js 的 JSDoc 契约，并在可用时运行 tsc --noEmit。
 * 零依赖：未安装 TypeScript 的离线环境执行结构校验并明确标注，不伪装已执行 tsc。
 *
 * 用法：node tools/check-types.js
 */
'use strict';

var fs = require('fs');
var path = require('path');
var cp = require('child_process');

var ROOT = path.resolve(__dirname, '..');
var TYPES = path.join(ROOT, 'src', 'types.d.ts');
var TASK = path.join(ROOT, 'core', 'task.js');
var pass = 0, fail = 0;

function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}

function findTsc() {
  var exe = process.platform === 'win32' ? 'tsc.cmd' : 'tsc';
  var local = path.join(ROOT, 'node_modules', '.bin', exe);
  if (fs.existsSync(local)) return local;
  var localJs = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  if (fs.existsSync(localJs)) return localJs;
  try {
    var out = cp.execFileSync(process.platform === 'win32' ? 'where' : 'which', ['tsc'], {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000
    }).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean)[0];
    if (out) return out;
  } catch (e) { /* 未安装 */ }
  return null;
}

function main() {
  ok('src/types.d.ts 存在', fs.existsSync(TYPES), TYPES);
  ok('core/task.js 存在', fs.existsSync(TASK), TASK);
  if (!fs.existsSync(TYPES)) {
    console.log('\nRESULT ' + pass + '/' + (pass + fail));
    process.exitCode = 1;
    return;
  }

  var types = fs.readFileSync(TYPES, 'utf8');
  ['TaskState', 'Evidence', 'Plan', 'SourcesConfig', 'Window', 'Global'].forEach(function (name) {
    ok('types.d.ts 声明 ' + name, new RegExp('declare\\s+interface\\s+' + name + '\\b').test(types));
  });
  ok('types.d.ts 含 TaskState.budget', /TaskState[\s\S]*?\bbudget\s*:/.test(types));
  ok('types.d.ts 含 Evidence.verificationStatus', /Evidence[\s\S]*?verificationStatus\s*:/.test(types));

  var task = fs.readFileSync(TASK, 'utf8');
  ok('core/task.js 含 create JSDoc', /@param\s+\{TaskState\}/.test(task) && /@returns\s+\{TaskState\}/.test(task));
  ok('core/task.js 含 canAfford JSDoc', /@param\s+\{[^}]*budget[^}]*\}/i.test(task) && /@returns\s+\{boolean\}/.test(task));
  var jdocs = (task.match(/\/\*\*[\s\S]*?@(param|returns)\b[\s\S]*?\*\//g) || []).length;
  var fns = (task.match(/function\s+[A-Za-z_$][\w$]*\s*\(/g) || []).length;
  ok('core/task.js JSDoc 覆盖', jdocs > 0, 'annotated=' + jdocs + ' functions=' + fns);

  if (fail) {
    console.log('\nRESULT ' + pass + '/' + (pass + fail));
    process.exitCode = 1;
    return;
  }

  var tsc = findTsc();
  if (!tsc) {
    console.log('SKIP | 未检测到本地/全局 tsc，跳过编译检查；已通过结构契约校验');
    console.log('     需要编译器检查时请执行: npm install --no-save typescript@5 && node tools/check-types.js');
    console.log('\nRESULT ' + pass + '/' + (pass + fail));
    process.exitCode = 0;
    return;
  }
  try {
    var res = cp.spawnSync(tsc, ['--noEmit'], {
      cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32'
    });
    var out = String((res.stdout || '') + (res.stderr || '')).trim();
    if (res.status === 0) {
      pass++;
      console.log('PASS | tsc --noEmit 通过（Found 0 errors）');
      console.log('\nRESULT ' + pass + '/' + (pass + fail));
      process.exitCode = 0;
    } else {
      fail++;
      console.log('FAIL | tsc --noEmit 失败');
      if (out) console.log(out);
      console.log('\nRESULT ' + pass + '/' + (pass + fail));
      process.exitCode = 1;
    }
  } catch (e) {
    fail++;
    console.log('FAIL | tsc 执行异常: ' + String(e && e.message || e));
    console.log('\nRESULT ' + pass + '/' + (pass + fail));
    process.exitCode = 1;
  }
}

main();
