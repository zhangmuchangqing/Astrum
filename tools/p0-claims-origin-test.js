/* ASTRUM · P0-03 Claim 真实性与证据映射测试
 * 覆盖：真实 Claim 标记 p3-generated、FIXTURE 保持 p0-fixture、缺省 origin 兼容、
 *       无证据 Claim 标记 FAIL、数值匹配≠支持、numeric 不得给强支持。
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
global.window = global;
global.localStorage = { _d: {}, getItem: function (k) { return this._d[k] || null; }, setItem: function (k, v) { this._d[k] = v; }, removeItem: function (k) { delete this._d[k]; } };
require(path.join(ROOT, 'core/claims.js'));

var C = global.AstroClaims;
var pass = 0, fail = 0;
function ok(n, c, x) { if (c) { pass++; console.log('PASS | ' + n + (x ? ' | ' + x : '')); } else { fail++; console.log('FAIL | ' + n + (x ? ' | ' + x : '')); } }

/* 1. 真实证据驱动 Claim 标记为 p3-generated */
var evPaper = {
  evidenceId: 'ev_p1', sourceType: 'paper', title: 'Distance to M42',
  content: { excerpt: 'We measure the distance to M42 to be 414 ± 7 pc using parallax.', contentLevel: 'abstract' },
  provenance: { query: 'M42' }
};
var claims = C.buildClaimsFromEvidence([evPaper], { query: 'M42 的距离' });
ok('buildClaims 产出非空', claims.length > 0, String(claims.length));
ok('真实 Claim origin=p3-generated', claims.length > 0 && claims.every(function (c) { return c.origin === 'p3-generated'; }), claims.map(function (c) { return c.origin; }).join(','));
ok('Claim 关联真实 evidenceId', claims.length > 0 && claims.every(function (c) { return c.support.length && c.support[0].eid === 'ev_p1'; }));

/* 2. 静态 FIXTURE 保持 p0-fixture */
ok('FIXTURE 保持 p0-fixture', C.FIXTURE.C1.claim.origin === 'p0-fixture');

/* 3. makeClaim 缺省 origin 兼容为 p0-fixture（不破坏历史） */
var d = C.makeClaim({ id: 'x', text: 't', type: 'qualitative', source: 'kb', support: [] });
ok('makeClaim 缺省 origin 兼容 p0-fixture', d.origin === 'p0-fixture');

/* 4. 无证据 Claim 必须标记 FAIL/SUPPORT_EMPTY */
var j0 = C.judgeClaim(C.makeClaim({ id: 'y', text: 'y', type: 'qualitative', source: 'llm', support: [], required: true }));
ok('无证据 Claim -> FAIL/SUPPORT_EMPTY', j0.verdict === 'FAIL' && j0.rule === 'SUPPORT_EMPTY', j0.rule);

/* 5. 数值匹配 ≠ 科学支持 -> PARTIAL/NUMERIC_ONLY */
var jn = C.judgeClaim(C.makeClaim({
  id: 'z', text: 'M42 视高度 43.2', type: 'quantitative', source: 'kepler',
  numbers: [{ value: 43.2, unit: 'deg' }],
  support: [{ eid: 'e', strength: 'weak', basis: 'numeric' }],
  uncertainty: { kind: 'measurement', value: 0.3, basis: 'x' },
  calc: { value: 43.2, unit: 'deg', epoch: 'J2000', frame: 'topocentric', source: 'k', method: 'm', inputs: {}, uncertainty: 0.3, computedAt: '2026-10-30T00:00:00Z' }
}));
ok('数值匹配≠支持 -> PARTIAL/NUMERIC_ONLY', jn.verdict === 'PARTIAL' && jn.rule === 'NUMERIC_ONLY', jn.rule);

/* 6. numeric 支持不得给强强度（结构层拒绝） */
var threw = false;
try { C.makeClaim({ id: 'w', text: 'w', type: 'qualitative', source: 'kb', support: [{ eid: 'e', strength: 'strong', basis: 'numeric' }] }); }
catch (e) { threw = e && e.code === 'E_CLAIM_NUMERIC_STRENGTH'; }
ok('numeric+strong 被拒绝', threw);

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
