/* ASTRUM · 运行模式与附件投影离线测试（UX-03 T1/T2） */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
global.window = global;
require(path.join(ROOT, 'core/run-mode-view.js'));
var V = global.AstroRunModeView;

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}
function src(type, extra) {
  return Object.assign({ name: type === 'cloud' ? 'OpenAI' : (type === 'device' ? 'Device LM' : 'Local'), type: type, vision: false }, extra || {});
}

ok('AstroRunModeView 已加载', !!V && typeof V.configured === 'function' && typeof V.planned === 'function');

/* configured：三种状态区分 */
var cLocal = V.configured({ source: src('local'), mode: 'single', agentRuntime: false, llmPlanner: false });
ok('本地来源：本地/知识库可用，联网与模型未选择', cLocal.local === true && cLocal.knowledge === true &&
  cLocal.online.configured === false && cLocal.model.configured === false && cLocal.agent.configured === false);
var cCloud = V.configured({ source: src('cloud', { hasKey: true }), mode: 'single', modelAvailable: true });
ok('云端模型已配置且可用', cCloud.model.configured === true && cCloud.model.available === true);
var cNoKey = V.configured({ source: src('cloud', { hasKey: false }), mode: 'single', modelAvailable: false });
ok('云端模型已选但缺 Key：配置与可用分开', cNoKey.model.configured === true && cNoKey.model.available === false);
var cWebOff = V.configured({ source: src('web'), mode: 'single', networkDisabled: true });
ok('联网来源但离线：已选不等于可用', cWebOff.online.configured === true && cWebOff.online.available === false);
var cAgent = V.configured({ source: src('cloud', { hasKey: true }), mode: 'single', agentRuntime: true, agentReady: false, llmPlanner: true });
ok('Agent/LLM 规划全局开启但未就绪：区分 configured/available', cAgent.agent.configured === true &&
  cAgent.agent.available === false && cAgent.planner.configured === true && cAgent.planner.available === false);

/* planned：本地、联网、模型、Agent、规划、取消 */
var pLocal = V.planned({ source: src('local'), mode: 'single', route: { mode: 'single', signals: { research: false } }, control: false });
ok('本地简单问题：不联网、不调用模型、不可取消', pLocal.online.planned === false && pLocal.model.planned === false &&
  pLocal.agent.planned === false && pLocal.cancelable === false && pLocal.fallbackLocal === true);
var pResearch = V.planned({ source: src('local'), mode: 'single', route: { mode: 'research', signals: { research: true } }, control: true });
ok('研究路由：计划联网，不调用模型', pResearch.online.planned === true && pResearch.model.planned === false &&
  pResearch.knowledge === true);
var pCloud = V.planned({ source: src('cloud', { hasKey: true }), mode: 'single', modelAvailable: true,
  route: { mode: 'single' }, control: false });
ok('云端单轮：计划调用模型，非 Control 不可中途取消', pCloud.model.planned === true && pCloud.cancelable === false);
var pControl = V.planned({ source: src('cloud', { hasKey: true }), mode: 'single', modelAvailable: true,
  agentRuntime: true, agentReady: true, llmPlanner: true, route: { mode: 'research', signals: { research: true } }, control: true });
ok('Control + Agent 开启 + 就绪：计划使用 Agent 与 LLM 规划，可取消', pControl.agent.planned === true &&
  pControl.planner.planned === true && pControl.cancelable === true && /可取消/.test(pControl.cancelNote));
var pAgentOffUnused = V.planned({ source: src('local'), mode: 'single', agentRuntime: true, agentReady: false,
  route: { mode: 'single' }, control: true });
ok('Agent 开启但未就绪：计划不使用且保留 configured 标记', pAgentOffUnused.agent.configured === true && pAgentOffUnused.agent.planned === false);
var pCompare = V.planned({ source: src('local'), mode: 'compare', readyCloud: true });
ok('compare：计划联网与可用模型，不可取消', pCompare.kind === 'compare' && pCompare.online.planned === true &&
  pCompare.model.planned === true && pCompare.cancelable === false);
var pPlannerOnly = V.planned({ source: src('local'), mode: 'single', llmPlanner: true, agentReady: false,
  route: { mode: 'single' }, control: true });
ok('LLM 规划开启但无可用模型：计划不使用', pPlannerOnly.planner.configured === true && pPlannerOnly.planner.planned === false);

/* attachmentView：逐项状态与数据去向 */
var aReady = V.attachmentView({ id: 'a1', name: 'notes.txt', kind: 'text', sizeText: '12 KB', status: 'ready', text: 'hello' },
  { sourceType: 'local' });
ok('附件成功：本机解析且本地来源不发送模型', aReady.statusLabelKey === '解析成功（本机）' && aReady.summary === '12 KB · 5 字' &&
  aReady.localOnly === true && aReady.maySendToModel === false && /不会发送给模型/.test(aReady.modelUseKey));
var aReadyCloud = V.attachmentView({ name: 'notes.txt', kind: 'text', sizeText: '12 KB', status: 'ready', chars: 5 },
  { sourceType: 'cloud', sourceVision: false });
ok('附件成功 + 云端：条件式可能发送摘要', aReadyCloud.status === 'ready' && aReadyCloud.maySendToModel === true &&
  /可能随本次模型请求发送/.test(aReadyCloud.modelUseKey));
var aPartial = V.attachmentView({ name: 'data.fits', kind: 'fits', sizeText: '2 MB', status: 'partial', fits: { hasCoords: true } },
  { sourceType: 'cloud', sourceVision: true });
ok('附件部分成功：如实状态与 FITS 不发送', aPartial.statusLabelKey === '部分成功（本机）' && /含可解析坐标/.test(aPartial.summary) &&
  aPartial.maySendToModel === false && /不会作为附件发送/.test(aPartial.modelUseKey));
var aUnsup = V.attachmentView({ name: 'x.bin', kind: 'other', status: 'unparsed', note: '不支持' }, { sourceType: 'cloud' });
ok('不支持/未解析：不发送且标注可继续', aUnsup.statusLabelKey === '暂不支持解析' && aUnsup.maySendToModel === false &&
  aUnsup.canContinueWithout === true && /未成功解析/.test(aUnsup.modelUseKey));
var aToo = V.attachmentView({ name: 'big.pdf', kind: 'paper', status: 'too-large', sizeText: '99 MB' }, { sourceType: 'cloud' });
ok('超限：明确状态且不发送', aToo.statusLabelKey === '超出上限' && aToo.maySendToModel === false && /未成功解析/.test(aToo.modelUseKey));
var aErr = V.attachmentView({ name: 'bad.pdf', kind: 'paper', status: 'error', note: '解析失败' }, { sourceType: 'device' });
ok('失败：不能继续使用但允许本地提问由 UI 说明', aErr.statusLabelKey === '解析失败' && aErr.canContinueWithout === true);
var aImgNoVision = V.attachmentView({ name: 'm.jpg', kind: 'image', status: 'ready', width: 100, height: 50, sizeText: '8 KB' },
  { sourceType: 'cloud', sourceVision: false });
ok('图片 + 不支持视觉：仅本机预览', /不支持图像输入/.test(aImgNoVision.modelUseKey) && aImgNoVision.maySendToModel === false &&
  /100×50/.test(aImgNoVision.summary));
var aImgVision = V.attachmentView({ name: 'm.jpg', kind: 'image', status: 'ready', width: 100, height: 50 },
  { sourceType: 'cloud', sourceVision: true });
ok('图片 + 支持视觉：可能发送图像输入', aImgVision.maySendToModel === true && /图像输入/.test(aImgVision.modelUseKey));
var aUnknown = V.attachmentView({ name: 'x.txt', kind: 'text', status: 'ready' }, { sourceType: 'local' });
ok('未知字段不伪造（无 chars/宽度即不显示）', aUnknown.summary === '');

/* actual：只读已有证据 */
var aLocal = V.actual({ answer: { meta: { execution: { runtimeEnabled: false, mode: 'legacy', executedAgents: [] },
  sourcePlan: { rows: [{ key: 'user', status: 'hit', detail: '已匹配' }, { key: 'external', status: 'skipped', detail: '未调用' }, { key: 'system', status: 'hit', detail: '已引用' }] } } } });
ok('实际执行：本地答案显示外部未调用/模型未调用/Agent 未使用', aLocal.external.recorded === true &&
  aLocal.external.attempted === false && aLocal.model.recorded === false && aLocal.agent.used === false &&
  aLocal.fallback === false && aLocal.planner.recorded === false);
var aCloudOk = V.actual({ answer: { meta: {
  execution: { runtimeEnabled: true, mode: 'agent', executedAgents: ['literature'], planner: { source: 'llm' } },
  sourcePlan: { rows: [{ key: 'external', status: 'ok' }] },
  cloudExpression: { sourceId: 'openai', code: 'ok', fallback: false },
  attachmentsRequest: { texts: ['notes.txt'], images: [], status: 'sent' }
} } });
ok('实际执行：成功模型/Agent/LLM 规划/附件有证据才标已提交', aCloudOk.external.attempted === true &&
  aCloudOk.model.status === 'ok' && aCloudOk.agent.used === true && aCloudOk.planner.source === 'llm' &&
  aCloudOk.attachments.recorded === true && aCloudOk.attachments.status === 'sent' &&
  aCloudOk.attachments.names.join(',') === 'notes.txt' && aCloudOk.fallback === false);
var aFallback = V.actual({ answer: { meta: {
  execution: { runtimeEnabled: false, mode: 'legacy', executedAgents: [] },
  sourcePlan: { rows: [{ key: 'external', status: 'failed' }] },
  llmExecution: { provider: 'openai', requestStatus: 'sent', responseStatus: 'failed', errorCode: 'rate_limit' }
} } });
ok('实际执行：失败回退有标注，不伪装模型成功', aFallback.model.status === 'failed' && aFallback.fallback === true &&
  aFallback.external.attempted === true);
var aNoReq = V.actual({ answer: { meta: { execution: { runtimeEnabled: true, mode: 'agent', executedAgents: [] } } }, agentRuntime: true });
ok('Agent 配置开启但未实际执行不标为已使用', aNoReq.agent.configured === true && aNoReq.agent.used === false &&
  aNoReq.agent.runtimeEnabled === true);

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
