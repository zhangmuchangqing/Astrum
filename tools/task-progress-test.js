/* ASTRUM · 研究任务进度视图模型离线测试（UX-02）
 *
 * 覆盖：
 *  - 步骤 started/ok/failed/skipped/retry/paused/cancelled 状态累积；
 *  - 暂停语义：requested → boundary → paused / pause_failed；
 *  - task.paused 与 task.persist_failed 同批到达时最终必须是 pause_failed；
 *  - 取消中不冒充已取消；等待审批单独表达。
 *
 * 用法：node tools/task-progress-test.js
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');

global.window = global;
require(path.join(ROOT, 'core/task-progress.js'));
var TP = global.AstroTaskProgress;

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}
function ev(type, stepId, payload) { return { type: type, stepId: stepId || null, payload: payload || {} }; }

ok('AstroTaskProgress 已加载', !!TP && typeof TP.create === 'function' && typeof TP.push === 'function');

/* 步骤累积 */
var v = TP.create();
TP.push(v, ev('step.started', 's1'));
TP.push(v, ev('step.ok', 's1'));
TP.push(v, ev('step.started', 's2'));
TP.push(v, ev('step.failed', 's2', { reason: 'timeout' }));
TP.push(v, ev('step.skipped', 's3', { reason: 'budget' }));
var snap = TP.snapshot(v);
ok('初始/普通步骤状态累积', snap.phase === 'running' && snap.steps.length === 3 &&
  snap.steps[0].status === 'ok' && snap.steps[1].status === 'failed' && snap.steps[2].status === 'skipped',
  JSON.stringify(snap.steps));
ok('步骤标签可读', snap.steps[0].label === '已完成' && snap.steps[1].label === '失败' && snap.steps[2].label === '已跳过');
ok('普通步骤事件不冒充已暂停', TP.isPausedConfirmed(v) === false);

/* 暂停请求 → 安全边界 → 已暂停 */
v = TP.create();
TP.push(v, ev('step.started', 's1'));
TP.push(v, ev('task.pause_requested', null, { reason: 'user' }));
snap = TP.snapshot(v);
ok('暂停请求态不等于已暂停', snap.phase === 'pause_requested' && !TP.isPausedConfirmed(v) &&
  /等待安全边界/.test(snap.status.key), snap.status.key);
TP.push(v, ev('step.ok', 's1'));
snap = TP.snapshot(v);
ok('暂停请求后步骤完成不覆盖主状态', snap.phase === 'pause_requested' && snap.steps[0].status === 'ok');
TP.push(v, ev('step.paused', 's1', { reason: 'pause' }));
snap = TP.snapshot(v);
ok('步骤停在安全边界仍是等待保存', snap.phase === 'pause_boundary' && !TP.isPausedConfirmed(v) &&
  /等待暂停保存确认/.test(snap.status.key), snap.status.key);
TP.push(v, ev('task.paused', null, { reason: 'user' }));
snap = TP.snapshot(v);
ok('持久化确认事件后才可显示已暂停', snap.phase === 'paused' && TP.isPausedConfirmed(v) &&
  /已暂停/.test(snap.status.key), snap.status.key);

/* 同批 paused + persist_failed：最终以失败为准，不闪“已暂停” */
v = TP.create();
TP.push(v, ev('task.pause_requested'));
TP.push(v, ev('step.paused', 's1'));
TP.push(v, ev('task.paused', null, { reason: 'user' }));
TP.push(v, ev('task.persist_failed', null, { reason: 'pause' }));
snap = TP.snapshot(v);
ok('暂停保存失败覆盖已暂停事件', snap.phase === 'pause_failed' && !TP.isPausedConfirmed(v) &&
  /暂停保存失败/.test(snap.status.key), snap.status.key + ' / ' + snap.phase);

/* 取消与审批 */
v = TP.create();
TP.push(v, ev('task.cancelled', null, { reason: 'user' }));
snap = TP.snapshot(v);
ok('取消后不再冒充运行中', snap.phase === 'cancelled' && /已取消/.test(snap.status.key) && /不再启动新步骤/.test(snap.status.key),
  snap.status.key);
TP.push(v, ev('step.ok', 's9'));
snap = TP.snapshot(v);
ok('取消后步骤事件不覆盖主状态', snap.phase === 'cancelled');

v = TP.create();
TP.push(v, ev('task.waiting_approval', 's1'));
snap = TP.snapshot(v);
ok('审批等待单独表达', snap.phase === 'waiting_approval' && /人工确认/.test(snap.status.key), snap.status.key);

/* Agent / Critic 真实事件 */
v = TP.create();
TP.push(v, ev('agent.started', null, { agentId: 'literature' }));
TP.push(v, ev('agent.result.created', null, { agentId: 'literature', toolCalls: 2, evidence: 3 }));
snap = TP.snapshot(v);
ok('Agent 事件带真实计数', /Agent 完成/.test(snap.status.key) && /literature/.test(snap.status.params[0]) &&
  snap.status.params[0].indexOf('工具 2') >= 0 &&
  snap.status.params[0].indexOf('证据 3') >= 0, snap.status.params.join('|'));
TP.push(v, ev('critic.reviewed', null, { verdict: 'PARTIAL' }));
snap = TP.snapshot(v);
ok('Critic 评审事件', /独立评审/.test(snap.status.key) && snap.status.params[0] === 'PARTIAL');

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
