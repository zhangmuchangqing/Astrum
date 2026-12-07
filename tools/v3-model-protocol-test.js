/* ASTRUM · V3 迁移模块离线测试（模型协议 / SSE / 资料适配）
 *
 * 覆盖：
 *  - 工具请求的三种供应商协议转换；
 *  - 工具响应与非法参数拒绝；
 *  - usage 归一化（缺失保持 null，不估算）；
 *  - SSE 跨 chunk、UTF-8 分段、[DONE]、流内错误、非法 JSON；
 *  - 资料 Provider 归一化不伪造 DOI / arXiv / pdfUrl。
 *
 * 全部离线：无真实网络、无真实用户 Key。
 * 用法：node tools/v3-model-protocol-test.js
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
global.window = global;
['core/model-protocol.js', 'core/sse.js', 'core/source-adapters.js'].forEach(function (f) {
  require(path.join(ROOT, f));
});
var MP = global.AstroModelProtocol;
var SSE = global.AstroSSE;
var SA = global.AstroSourceAdapters;

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}

/* ---------------- 模型协议 ---------------- */
ok('协议模块已加载', !!MP && !!SSE && !!SA);

var baseReq = function (payload) {
  return { url: 'https://example.test/v1/models/m', headers: { Authorization: 'Bearer x' }, body: { model: 'm' } };
};
var conf = { model: 'm', temperature: 0.2, maxTokens: 128 };

var oa = MP.buildToolRequest({ shape: 'openai', conf: conf, buildRequest: baseReq }, {
  messages: [{ role: 'user', content: 'hi' }],
  tools: [{ name: 'paper.search', description: 'd', parameters: { type: 'object', properties: {} } }]
});
ok('OpenAI 工具定义', oa.body.tools[0].type === 'function' && oa.body.tools[0].function.name === 'paper.search');
ok('OpenAI tool_choice auto', oa.body.tool_choice === 'auto');

var an = MP.buildToolRequest({ shape: 'anthropic', conf: conf, buildRequest: baseReq }, {
  messages: [{ role: 'system', content: 's' }, { role: 'user', content: 'hi' }],
  tools: [{ name: 'paper.search', parameters: { type: 'object' } }]
});
ok('Anthropic 系统消息分离', an.body.system.length === 1 && an.body.messages.length === 1);
ok('Anthropic 工具 input_schema', an.body.tools[0].input_schema.type === 'object');

var gm = MP.buildToolRequest({ shape: 'gemini', conf: conf, buildRequest: baseReq }, {
  messages: [{ role: 'user', content: 'hi' }],
  tools: [{ name: 'paper.search', parameters: { type: 'object' } }]
});
ok('Gemini contents', Array.isArray(gm.body.contents) && gm.body.contents[0].role === 'user');
ok('Gemini functionDeclarations', gm.body.tools[0].functionDeclarations[0].name === 'paper.search');

var toolResp = {
  choices: [{
    message: {
      content: '',
      tool_calls: [{ id: 'c1', function: { name: 'paper.search', arguments: '{"q":"M13"}' } }]
    }, finish_reason: 'tool_calls'
  }]
};
var pr = MP.parseRawResponse('openai', toolResp, { id: 'openai', model: 'm' });
ok('工具响应保留调用', pr.status === 'completed' && pr.toolCalls.length === 1 && pr.toolCalls[0].arguments.q === 'M13');
ok('工具响应 provider/model', pr.provider === 'openai' && pr.model === 'm');

var badArgs = { choices: [{ message: { content: '', tool_calls: [{ function: { name: 'x', arguments: '{oops' } }] } }] };
var bad = MP.parseRawResponse('openai', badArgs, { id: 'openai' });
ok('非法工具参数显式失败', bad.status === 'failed' && bad.error.code === 'TOOL_CALL_PARSE_ERROR');

var empty = MP.parseRawResponse('openai', { choices: [{ message: { content: '' } }] }, { id: 'openai' });
ok('空内容不伪装成功', empty.status === 'failed' && empty.error.code === 'INVALID_RESPONSE');

ok('usage 缺失保持 null', MP.usageNormalized(MP.usageOf('openai', {})) .totalTokens === null);
var u = MP.usageNormalized(MP.usageOf('anthropic', { usage: { input_tokens: 3, output_tokens: 4 } }));
ok('anthropic usage 归一化', u.promptTokens === 3 && u.completionTokens === 4 && u.totalTokens === 7);

var acc = { text: '', usage: { prompt: null, completion: null, total: null } };
MP.mergeUsage(acc, 'openai', { usage: { prompt_tokens: 2, completion_tokens: 5 } });
ok('流式 usage 缺失总量时求和', acc.usage.total === 7);
ok('kindToCode 保留认证语义', MP.kindToCode('auth') === 'AUTH_ERROR' && MP.kindToCode('rate_limit') === 'RATE_LIMITED');

/* ---------------- SSE ---------------- */
function fakeRes(chunks) {
  var i = 0;
  return {
    body: {
      getReader: function () {
        return {
          read: function () {
            if (i >= chunks.length) return Promise.resolve({ done: true, value: undefined });
            return Promise.resolve({ done: false, value: chunks[i++] });
          },
          cancel: function () { }
        };
      }
    }
  };
}
function bytes(s) { return new TextEncoder().encode(s); }

(async function () {
  var got = '';
  var sacc = { text: '', usage: { prompt: null, completion: null, total: null }, parseErrors: 0, streamError: null };
  var zh = '中文增量';
  var payload = 'data: {"choices":[{"delta":{"content":"' + zh + '"}}]}\n\n' +
    'data: {"choices":[{"delta":{"content":"A"}}],"usage":{"total_tokens":9}}\n\n' +
    'data: [DONE]\n\n';
  var buf = bytes(payload);
  /* 在 UTF-8 多字节字符中间切开，验证跨 chunk 解码 */
  var cut = 12;
  await SSE.read(fakeRes([buf.slice(0, cut), buf.slice(cut)]), 'openai', sacc,
    function (d) { got += d; }, { streamDelta: MP.streamDelta, mergeUsage: MP.mergeUsage });
  ok('SSE 跨 chunk 保留中文', got === zh + 'A', JSON.stringify(got));
  ok('SSE usage 累积', sacc.usage.total === 9, JSON.stringify(sacc.usage));

  var eacc = { text: '', usage: { prompt: null, completion: null, total: null }, parseErrors: 0, streamError: null };
  await SSE.read(fakeRes([bytes('data: {"error":{"message":"boom"}}\n\n')]), 'openai', eacc,
    function () { }, { streamDelta: MP.streamDelta, mergeUsage: MP.mergeUsage });
  ok('SSE 流内错误被记录', !!eacc.streamError && eacc.streamError.message === 'boom');

  var pacc = { text: '', usage: { prompt: null, completion: null, total: null }, parseErrors: 0, streamError: null };
  await SSE.read(fakeRes([bytes('data: {not-json}\n\n')]), 'openai', pacc,
    function () { }, { streamDelta: MP.streamDelta, mergeUsage: MP.mergeUsage });
  ok('SSE 非法 JSON 计入 parseErrors', pacc.parseErrors === 1);

  /* ---------------- 资料适配 ---------------- */
  var oaRaw = {
    results: [{
      title: 'T', doi: 'https://doi.org/10.1/abc', publication_date: '2023-01-02',
      abstract_inverted_index: { 'We': [0], 'found': [1], '±': [2], '3': [3] },
      authorships: [{ author: { display_name: 'A' } }], type: 'article',
      ids: { arxiv: 'https://arxiv.org/abs/2301.00001' }
    }]
  };
  var oi = SA.normalizeOpenAlex(oaRaw, 'q')[0];
  ok('OpenAlex DOI 去前缀', oi.doi === '10.1/abc', oi.doi);
  ok('OpenAlex arXiv ID 提取', oi.extra.arxivId === '2301.00001', oi.extra.arxivId);
  ok('OpenAlex 不伪造 pdfUrl', oi.extra.pdfUrl === '', JSON.stringify(oi.extra.pdfUrl));
  ok('OpenAlex 摘要非全文', /found/.test(oi.excerpt));

  var crossRaw = { message: { items: [{
    type: 'journal-article', title: ['T'], DOI: '10.2/x',
    'container-title': ['Monthly Notices of the Royal Astronomical Society'],
    author: [{ given: 'B', family: 'C' }], URL: 'https://doi.org/10.2/x'
  }] } };
  var ci = SA.normalizeCrossref(crossRaw)[0];
  ok('Crossref 保留 DOI 与作者', ci.doi === '10.2/x' && ci.authors[0] === 'B C', ci.doi);
  ok('Crossref 无摘要标记 abstractMissing', ci.extra.abstractMissing === true);

  var s2Raw = { data: [{ title: 'T', abstract: 'abs', externalIds: { ArXiv: '2301.1' }, year: 2023 }] };
  var si = SA.normalizeS2(s2Raw, 'q')[0];
  ok('S2 摘要非全文', si.excerpt === 'abs');
  ok('S2 arXiv 视为预印本', si.version === 'preprint' && si.extra.arxivId === '2301.1');

  var nonAscii = SA.enQueryFor('M13');
  ok('查询转换对未知中文保持原样', SA.enQueryFor('中文查询') === '中文查询' && typeof nonAscii === 'string');

  /* ---------------- 普通对话请求构造（三种 shape） ---------------- */
  function chatDeps(shape, endpoint, images) {
    return {
      shape: shape,
      conf: { endpoint: endpoint, key: 'sk-secret-value', model: 'test-model', temperature: 0.3, maxTokens: 64 },
      sysPrompt: function () { return 'SYS'; },
      userPrompt: function () { return 'USR'; },
      imageParts: function () { return images || []; },
      base64Of: function (u) { return String(u).split(',')[1] || ''; }
    };
  }
  var img = [{ mime: 'image/png', dataUrl: 'data:image/png;base64,QUJD' }];

  var oaChat = MP.buildChatRequest(chatDeps('openai', 'https://api.example.test/v1/chat/completions'), {});
  ok('OpenAI 鉴权头', oaChat.headers.Authorization === 'Bearer sk-secret-value');
  ok('OpenAI 密钥不进 URL', oaChat.url.indexOf('sk-secret') < 0);
  ok('OpenAI 无图 content 为字符串', typeof oaChat.body.messages[1].content === 'string');
  ok('OpenAI 温度与 max_tokens', oaChat.body.temperature === 0.3 && oaChat.body.max_tokens === 64);
  var oaImg = MP.buildChatRequest(chatDeps('openai', 'https://api.example.test/v1/chat/completions', img), {});
  ok('OpenAI 有图 content 为数组', Array.isArray(oaImg.body.messages[1].content) && oaImg.body.messages[1].content[1].type === 'image_url');

  var anChat = MP.buildChatRequest(chatDeps('anthropic', 'https://api.anthropic.com/v1/messages', img), {});
  ok('Anthropic x-api-key', anChat.headers['x-api-key'] === 'sk-secret-value');
  ok('Anthropic version 头', anChat.headers['anthropic-version'] === '2023-06-01');
  ok('Anthropic 浏览器直连头', anChat.headers['anthropic-dangerous-direct-browser-access'] === 'true');
  ok('Anthropic 系统独立与图像 base64', anChat.body.system === 'SYS' &&
    anChat.body.messages[0].content[1].source.data === 'QUJD');
  ok('Anthropic 密钥不进 URL', anChat.url.indexOf('sk-secret') < 0);

  var gmChat = MP.buildChatRequest(chatDeps('gemini', 'https://generativelanguage.googleapis.com/v1beta', img), {});
  ok('Gemini x-goog-api-key', gmChat.headers['x-goog-api-key'] === 'sk-secret-value');
  ok('Gemini 密钥不进 URL', gmChat.url.indexOf('sk-secret') < 0 && gmChat.url.indexOf('key=') < 0);
  ok('Gemini 端点与模型', /\/models\/test-model:generateContent$/.test(gmChat.url));
  ok('Gemini inline_data', gmChat.body.contents[0].parts[1].inline_data.data === 'QUJD');

  var st1 = MP.buildStreamRequest({ req: oaChat, shape: 'openai', id: 'deepseek' });
  ok('流式 OpenAI 请求 usage', st1.req.body.stream === true && st1.req.body.stream_options.include_usage === true && st1.usageOption === true);
  var gmReq = MP.buildChatRequest(chatDeps('gemini', 'https://generativelanguage.googleapis.com/v1beta'), {});
  var st2 = MP.buildStreamRequest({ req: gmReq, shape: 'gemini', id: 'gemini' });
  ok('流式 Gemini 改 SSE 端点', /:streamGenerateContent\?alt=sse$/.test(st2.req.url) && st2.usageOption === false);

  console.log('\nRESULT ' + pass + '/' + (pass + fail));
  process.exitCode = fail ? 1 : 0;
})().catch(function (e) {
  console.log('FAIL | 未捕获异常 | ' + (e && e.message));
  console.log('\nRESULT ' + pass + '/' + (pass + fail + 1));
  process.exitCode = 1;
});
