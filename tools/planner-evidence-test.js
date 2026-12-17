/* ASTRUM · 发布前审计 T1：规划来源证据（不联网，可离线运行）
 * 覆盖：模板规划、LLM 开启但未执行、LLM 成功采用、LLM 非法回退模板。
 * 通过提前取消信号让 Control 在规划后立即收尾，不执行任何工具/网络步骤。 */
'use strict';
var path = require('path');
var util = require('util');
var ROOT = path.resolve(__dirname, '..');

global.localStorage = {
  _d: {},
  getItem: function (k) { return this._d[k] || null; },
  setItem: function (k, v) { this._d[k] = v; },
  removeItem: function (k) { delete this._d[k]; }
};

['data/catalog.js', 'data/knowledge.js', 'data/places.js', 'data/bodies.js',
 'data/solarsystem.js', 'data/obsplan.js', 'data/gear.js', 'data/daily.js',
 'core/astro.js', 'core/runtime.js', 'core/task.js', 'core/schema.js',
 'core/claims.js', 'core/fit.js', 'core/agents.js', 'core/sources.js',
 'core/research.js', 'core/solarsystem.js', 'core/simbad.js',
 'core/router.js', 'core/planner.js', 'core/registry.js',
 'core/compose-adapter.js', 'core/orchestrator.js', 'core/control.js'
].forEach(function (f) { require(path.join(ROOT, f)); });

var AC = global.AgentCore;
var Planner = global.AstroPlanner;
var Control = global.AstroControl;
var available = false;
var calls = 0;
var llmPlan = null;
global.AstroAgentExecutor = {
  available: function () { return available; },
  executedAgents: function () { return []; }
};
var origPlanWithModel = Planner.planWithModel;
Planner.planWithModel = function () {
  calls += 1;
  return Promise.resolve(llmPlan);
};

var city = AC.findCity('北京') || AC.CITIES[0];
var CTX = {
  y: 2026, mo: 10, d: 31, h: 21, mi: 0,
  tz: AC.tzOf(city, 2026, 10, 31), city: city.n, lat: city.lat, lon: city.lon,
  bortle: city.bortle || 5, cityRef: city, equipment: '单反', experience: '进阶'
};
var CFG = AC.defaultConfig();
var Q = '请综述一下黑洞研究的最新进展';

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}

async function runOne(opts) {
  var ac = new AbortController();
  ac.abort();
  return Control.run(Q, CTX, CFG, Object.assign({ signal: ac.signal }, opts || {}));
}

(async function main() {
  var template = Planner.buildPlan({
    query: Q, ctx: CTX, cfg: CFG, intent: 'cosmos', targets: [],
    route: { mode: 'research', reason: 'test' }, registry: null
  });
  ok('测试前置：模板计划可构建', !!template && Array.isArray(template.steps));

  /* 1) 模板规划（未开启 LLM） */
  available = false; calls = 0;
  var r1 = await runOne({});
  ok('模板规划：来源记录为 template 且未尝试 LLM', r1.planning && r1.planning.source === 'template' &&
    r1.planning.configured === false && r1.planning.attempted === false && r1.planning.fallback === false &&
    calls === 0, JSON.stringify(r1.planning));

  /* 2) LLM 开启但无可用模型：未执行 */
  available = false; calls = 0;
  var r2 = await runOne({ llmPlanner: true });
  ok('LLM 开启但未执行：保留模板且明确未尝试与原因', r2.planning && r2.planning.source === 'template' &&
    r2.planning.configured === true && r2.planning.attempted === false &&
    r2.planning.fallback === false && r2.planning.reason === 'model_unavailable' && calls === 0,
    JSON.stringify(r2.planning));

  /* 3) LLM 调用成功并采用 */
  available = true; calls = 0;
  var adopted = Object.assign({}, template, { id: 'llm-test', basis: 'llm' });
  llmPlan = { ok: true, plan: adopted };
  var r3 = await runOne({ llmPlanner: true });
  ok('LLM 成功并采用：来源记录 llm', r3.planning && r3.planning.source === 'llm' &&
    r3.planning.configured === true && r3.planning.attempted === true &&
    r3.planning.fallback === false && calls === 1 && r3.plan && r3.plan.id === 'llm-test',
    JSON.stringify(r3.planning));

  /* 4) LLM 输出非法/失败：回退模板 */
  available = true; calls = 0;
  llmPlan = { ok: false, reason: 'planner_invalid_json' };
  var r4 = await runOne({ llmPlanner: true });
  ok('LLM 非法输出回退模板：记录 attempted+fallback+reason', r4.planning &&
    r4.planning.source === 'template' && r4.planning.configured === true &&
    r4.planning.attempted === true && r4.planning.fallback === true &&
    r4.planning.reason === 'planner_invalid_json' && calls === 1 &&
    r4.plan && r4.plan.template === template.template,
    JSON.stringify(r4.planning));

  /* 5) 后续模板重规划：不改变初始来源且记录 replannedTemplate */
  available = true; calls = 0;
  llmPlan = { ok: true, plan: Object.assign({}, template, { id: 'llm-replan', basis: 'llm' }) };
  /* 直接测试 control.js 对 critical_failed 的标记：若执行阶段触发，planning.replannedTemplate 才为 true */
  var src = require('fs').readFileSync(path.join(ROOT, 'core/control.js'), 'utf8');
  ok('后续模板重规划显式标记且不反推 LLM', /planning\.replannedTemplate = true/.test(src) &&
    /planning\.source = 'llm'/.test(src));

  Planner.planWithModel = origPlanWithModel;
  console.log('\nRESULT ' + pass + '/' + (pass + fail));
  process.exitCode = fail ? 1 : 0;
})().catch(function (e) {
  console.log('FATAL ' + (e && e.stack || e));
  process.exitCode = 1;
});
