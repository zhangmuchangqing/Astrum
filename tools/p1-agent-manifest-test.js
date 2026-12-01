/* ASTRUM · P1-01 Agent 能力边界测试
 * 覆盖：能力清单(manifest) 以真实执行定义为准；executable 判定；
 *       capability() 对不可执行/未注册返回不可执行；executedAgents 只认真实结果。
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
global.window = global;
require(path.join(ROOT, 'core/agent-executor.js'));

var E = global.AstroAgentExecutor;
var pass = 0, fail = 0;
function ok(n, c, x) { if (c) { pass++; console.log('PASS | ' + n + (x ? ' | ' + x : '')); } else { fail++; console.log('FAIL | ' + n + (x ? ' | ' + x : '')); } }

/* 1. 能力清单 */
var m = E.manifest();
ok('manifest 返回数组', Array.isArray(m) && m.length >= 3, String(m && m.length));
var scholar = m.filter(function (x) { return x.agent === 'scholar'; })[0];
var curator = m.filter(function (x) { return x.agent === 'curator'; })[0];
var muse = m.filter(function (x) { return x.agent === 'muse'; })[0];
ok('scholar.executable=true', scholar && scholar.executable === true);
ok('scholar.evidenceRequired=true', scholar && scholar.evidenceRequired === true);
ok('scholar 工具含 paper.search/evidence.search',
  scholar && scholar.tools.indexOf('paper.search') >= 0 && scholar.tools.indexOf('evidence.search') >= 0);
ok('curator/muse 不可执行', curator && curator.executable === false && muse && muse.executable === false);
ok('清单含职责与失败处理', m.every(function (x) { return !!x.responsibility && !!x.failureHandling; }));

/* 2. capability 判定 */
ok('capability(scholar).executable=true', E.capability('scholar').executable === true);
ok('capability(curator).executable=false', E.capability('curator').executable === false);
var unk = E.capability('nonexistent');
ok('未注册 Agent 不可执行且给原因', unk.executable === false && !!unk.reason, unk.reason);

/* 3. executedAgents 只认真实结果 */
ok('空结果 -> 空数组', E.executedAgents([]).length === 0);
var ex = E.executedAgents([
  { agentId: 'scholar', status: 'completed', toolCalls: [{ tool: 'paper.search' }, { tool: 'evidence.search' }], findings: ['f'] },
  { agentId: 'curator', status: 'skipped' }
]);
ok('只统计真实完成 Agent', ex.length === 1 && ex[0].agentId === 'scholar', JSON.stringify(ex));
ok('推导出真实工具调用', ex[0].tools.indexOf('paper.search') >= 0 && ex[0].tools.indexOf('evidence.search') >= 0, (ex[0].tools || []).join(','));
ok('未完成/无产物 Agent 不计入', ex.every(function (a) { return a.agentId !== 'curator'; }));

/* 4. 无 agentId 或全空不计入 */
ok('无 agentId 忽略', E.executedAgents([{ status: 'completed' }]).length === 0);
ok('非 completed 且无产物忽略', E.executedAgents([{ agentId: 'x', status: 'failed' }]).length === 0);

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
