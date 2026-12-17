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
ok('联网来源但离线：仅表达浏览器报告离线且 Provider 未验证', cWebOff.online.configured === true &&
  cWebOff.online.browserOnline === false && cWebOff.online.providerVerified === false);
var cWebOn = V.configured({ source: src('web'), mode: 'single', networkDisabled: false });
ok('联网来源且浏览器在线：不推导 Provider 可用', cWebOn.online.configured === true &&
  cWebOn.online.browserOnline === true && cWebOn.online.providerVerified === false &&
  Object.prototype.hasOwnProperty.call(cWebOn.online, 'available') === false);
var cAgent = V.configured({ source: src('cloud', { hasKey: true }), mode: 'single', agentRuntime: true, agentReady: false, llmPlanner: true });
ok('Agent/LLM 规划全局开启但未就绪：区分 configured/available', cAgent.agent.configured === true &&
  cAgent.agent.available === false && cAgent.planner.configured === true && cAgent.planner.available === false);

/* planned：本地、联网、模型、Agent、规划、取消 */
var pLocal = V.planned({ source: src('local'), mode: 'single', route: { mode: 'single', signals: { research: false } }, control: false });
ok('本地简单问题：不联网、不调用模型、不可取消', pLocal.online.planned === false && pLocal.model.planned === false &&
  pLocal.agent.planned === false && pLocal.cancelable === false && pLocal.fallbackLocal === true);
var pResearch = V.planned({ source: src('local'), mode: 'single', route: { mode: 'research', signals: { research: true } }, control: true });
ok('研究路由：计划联网，不调用模型，离线仅作条件说明', pResearch.online.planned === true && pResearch.model.planned === false &&
  pResearch.knowledge === true && pResearch.online.browserOnline === true && pResearch.online.providerVerified === false);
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
  attachmentsRequest: { texts: ['notes.txt'], images: [], status: 'returned', payloadIncluded: true,
    requestAttempted: true, responseReceived: true }
} } });
ok('实际执行：成功模型/Agent/LLM 规划/附件有证据才标已成功返回', aCloudOk.external.attempted === true &&
  aCloudOk.model.status === 'ok' && aCloudOk.agent.used === true && aCloudOk.planner.source === 'llm' &&
  aCloudOk.attachments.recorded === true && aCloudOk.attachments.status === 'returned' &&
  aCloudOk.attachments.payloadIncluded === true && aCloudOk.attachments.requestAttempted === true &&
  aCloudOk.attachments.responseReceived === true &&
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

/* T1 规划来源：模板 / LLM 开启未执行 / LLM 成功 / LLM 失败回退 / 历史缺失 */
function actualWithPlanner(planner, extraMeta) {
  return V.actual({ answer: { meta: Object.assign({
    execution: { runtimeEnabled: false, mode: 'control', executedAgents: [], planner: planner }
  }, extraMeta || {}) } });
}
var pTemplate = actualWithPlanner({ template: 'T-E', steps: 3, source: 'template', llmConfigured: false, llmAttempted: false });
ok('规划：模板成功来源明确记录', pTemplate.planner.listed === true && pTemplate.planner.recorded === true &&
  pTemplate.planner.source === 'template' && pTemplate.planner.fallback === false);
var pLlmOff = actualWithPlanner({ template: 'T-E', steps: 3, source: 'template', llmConfigured: true, llmAttempted: false, llmFallback: false });
ok('规划：LLM 开启但未执行仍标模板并保留未执行事实', pLlmOff.planner.source === 'template' &&
  pLlmOff.planner.configured === true && pLlmOff.planner.attempted === false);
var pLlmOk = actualWithPlanner({ template: 'T-E', steps: 3, source: 'llm', llmConfigured: true, llmAttempted: true, llmFallback: false });
ok('规划：LLM 调用成功并采用才标 llm', pLlmOk.planner.recorded === true && pLlmOk.planner.source === 'llm' &&
  pLlmOk.planner.attempted === true && pLlmOk.planner.fallback === false);
var pLlmFb = actualWithPlanner({ template: 'T-E', steps: 3, source: 'template', llmConfigured: true,
  llmAttempted: true, llmFallback: true, llmReason: 'planner_invalid_json' });
ok('规划：LLM 输出非法/失败后回退模板可区分', pLlmFb.planner.recorded === true && pLlmFb.planner.source === 'template' &&
  pLlmFb.planner.attempted === true && pLlmFb.planner.fallback === true && pLlmFb.planner.reason === 'planner_invalid_json');
var pHist = actualWithPlanner({ template: 'T-E', steps: 3 });
ok('规划：历史答案缺少 source 不默认模板', pHist.planner.listed === true && pHist.planner.recorded === false &&
  pHist.planner.source === null);
var pReplannedOnly = V.actual({ answer: { meta: {
  execution: { runtimeEnabled: false, mode: 'control', executedAgents: [], planner: { template: 'T-E', steps: 3 },
    events: [{ type: 'task.replanned', payload: { reason: 'llm_plan' } }] }
} } });
ok('规划：task.replanned 不能单独推断 LLM 生成', pReplannedOnly.planner.recorded === false &&
  pReplannedOnly.planner.source === null);

/* T2 附件请求生命周期：构造 → 尝试 → 成功/失败/取消；未记录不推断未发送 */
var reqEmpty = V.attachmentRequestRecord({ attachments: [], images: [] });
ok('附件构造：无附件不创建请求记录', reqEmpty === null);
var reqRec = V.attachmentRequestRecord({
  attachments: [{ name: 'a.txt' }, { name: 'b.txt' }], images: [{ name: 'c.jpg' }]
});
ok('附件构造：仅记录实际进入 payload 的文件名，处于未尝试阶段', !!reqRec && reqRec.status === 'included' &&
  reqRec.payloadIncluded === true && reqRec.requestAttempted === false && reqRec.responseReceived === false &&
  reqRec.texts.join(',') === 'a.txt,b.txt' && reqRec.images.join(',') === 'c.jpg');
V.markAttachmentAttempted(reqRec);
ok('附件请求：发起后记录 attempted 但未宣称响应成功', reqRec.status === 'attempted' &&
  reqRec.requestAttempted === true && reqRec.responseReceived === false);
V.markAttachmentOutcome(reqRec, { ok: true, code: 'ok', text: 'ok' });
ok('附件请求：成功返回记录 returned（仍不推断模型采用）', reqRec.status === 'returned' &&
  reqRec.responseReceived === true);
var reqFail = V.attachmentRequestRecord({ attachments: [{ name: 'x.pdf' }] });
V.markAttachmentAttempted(reqFail); V.markAttachmentOutcome(reqFail, { ok: false, code: 'timeout' });
ok('附件请求：超时/失败不标成功', reqFail.status === 'failed' && reqFail.responseReceived === false);
var reqAbort = V.attachmentRequestRecord({ attachments: [{ name: 'y.png' }] });
V.markAttachmentAttempted(reqAbort); V.markAttachmentOutcome(reqAbort, { ok: false, code: 'cancelled', aborted: true });
ok('附件请求：取消记录 aborted 且不标成功', reqAbort.status === 'aborted' && reqAbort.responseReceived === false);
var aHistAtt = V.actual({ answer: { meta: { execution: { runtimeEnabled: false, mode: 'legacy', executedAgents: [] } } } });
ok('附件：历史答案无 attachmentsRequest 显示未记录状态', aHistAtt.attachments.recorded === false &&
  aHistAtt.attachments.status === 'not-recorded' && aHistAtt.attachments.requestAttempted === false);
var aAttIncluded = V.actual({ answer: { meta: { execution: { runtimeEnabled: false }, attachmentsRequest: {
  texts: ['a.txt'], images: [], status: 'included', payloadIncluded: true, requestAttempted: false
} } } });
var aAttAttempted = V.actual({ answer: { meta: { execution: { runtimeEnabled: false }, attachmentsRequest: {
  texts: ['a.txt'], images: [], status: 'attempted', payloadIncluded: true, requestAttempted: true
} } } });
ok('附件投影：included 与 attempted 区分', aAttIncluded.attachments.status === 'included' &&
  aAttIncluded.attachments.requestAttempted === false && aAttAttempted.attachments.status === 'attempted' &&
  aAttAttempted.attachments.requestAttempted === true && aAttAttempted.attachments.responseReceived === false);

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
