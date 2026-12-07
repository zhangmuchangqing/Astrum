/* ASTRUM · 模型协议层（纯转换，无网络、无状态）
 *
 * 从 core/sources.js 分离出的职责：
 *  - 请求正文/工具定义的供应商转换（OpenAI / Anthropic / Gemini）；
 *  - 普通响应、工具响应、原始响应的解析；
 *  - 供应商 usage 归一化；
 *  - SSE 增量文本/用量的 shape 解析（由 sse.js 驱动读取）。
 *
 * 约束：
 *  - 不读 localStorage、不查 REGISTRY、不发请求；
 *  - 供应商私有字段只在本层解读，研究控制与 UI 不直接依赖；
 *  - 无法解析时显式失败，不猜测参数、不伪造 token。
 */
(function (root) {
  'use strict';

  function textParts(x) {
    if (!x) return '';
    if (typeof x === 'string') return x;
    if (Array.isArray(x)) {
      return x.map(function (p) {
        if (typeof p === 'string') return p;
        if (!p) return '';
        return p.text != null ? String(p.text) : (p.content != null ? String(p.content) : '');
      }).join('');
    }
    return '';
  }

  function streamDelta(shape, obj) {
    if (!obj) return '';
    if (shape === 'anthropic') {
      if (obj.type === 'content_block_delta' && obj.delta) return String(obj.delta.text || '');
      if (obj.type === 'content_block_start' && obj.content_block) return String(obj.content_block.text || '');
      return '';
    }
    if (shape === 'gemini') {
      var cand = (obj.candidates || [])[0];
      if (!cand) return '';
      return ((cand.content && cand.content.parts) || []).map(function (p) {
        return p && p.text != null ? String(p.text) : '';
      }).join('');
    }
    var ch = (obj.choices || [])[0];
    if (!ch) return '';
    /* reasoning_content 属内部思考，不进入正文 */
    if (ch.delta) return textParts(ch.delta.content);
    return textParts(ch.text);
  }

  function readNum() {
    for (var i = 0; i < arguments.length; i++) {
      var v = arguments[i];
      if (v != null && typeof v === 'number' && isFinite(v)) return v;
    }
    return null;
  }

  /* 把不同 shape 的 usage 累加成一个统一结构；缺失字段保持 null，不估算。 */
  function mergeUsage(acc, shape, obj) {
    var u = null;
    if (shape === 'anthropic') {
      if (obj.type === 'message_start' && obj.message && obj.message.usage) u = obj.message.usage;
      else if (obj.type === 'message_delta' && obj.usage) u = obj.usage;
    } else if (shape === 'gemini') {
      u = obj.usageMetadata || null;
    } else {
      u = obj.usage || null;
    }
    if (!u) return false;
    var p = readNum(u.prompt_tokens, u.input_tokens, u.promptTokenCount);
    var c = readNum(u.completion_tokens, u.output_tokens, u.candidatesTokenCount);
    var t = readNum(u.total_tokens, u.totalTokenCount);
    if (p != null) acc.usage.prompt = p;
    if (c != null) acc.usage.completion = c;
    if (t != null) acc.usage.total = t;
    else if (acc.usage.prompt != null && acc.usage.completion != null) {
      acc.usage.total = acc.usage.prompt + acc.usage.completion;
    }
    return true;
  }

  function parseResponse(shape, data) {
    if (!data) return '';
    if (shape === 'anthropic') {
      return (data.content || []).map(function (c) { return c.text || ''; }).join('').trim();
    }
    if (shape === 'gemini') {
      var cand = (data.candidates || [])[0];
      if (!cand) return '';
      return ((cand.content && cand.content.parts) || []).map(function (p) { return p.text || ''; }).join('').trim();
    }
    var ch = (data.choices || [])[0];
    if (!ch) return '';
    return ((ch.message && ch.message.content) || ch.text || '').trim();
  }

  /* 服务商真实 usage；缺失字段保留 null，绝不按字符数估算冒充。 */
  function usageOf(shape, data) {
    if (!data) return null;
    if (shape === 'anthropic' && data.usage) {
      var ai = data.usage.input_tokens, ao = data.usage.output_tokens;
      return {
        prompt: ai == null ? null : ai,
        completion: ao == null ? null : ao,
        total: (ai == null && ao == null) ? null : (ai || 0) + (ao || 0)
      };
    }
    if (shape === 'gemini' && data.usageMetadata) {
      var gu = data.usageMetadata;
      return {
        prompt: gu.promptTokenCount == null ? null : gu.promptTokenCount,
        completion: gu.candidatesTokenCount == null ? null : gu.candidatesTokenCount,
        total: gu.totalTokenCount == null ? null : gu.totalTokenCount
      };
    }
    if (data.usage) {
      return {
        prompt: data.usage.prompt_tokens == null ? null : data.usage.prompt_tokens,
        completion: data.usage.completion_tokens == null ? null : data.usage.completion_tokens,
        total: data.usage.total_tokens == null ? null : data.usage.total_tokens
      };
    }
    return null;
  }

  function tokensOf(shape, data) {
    var u = usageOf(shape, data);
    return u && typeof u.total === 'number' ? u.total : 0;
  }

  function usageNormalized(u) {
    if (!u) return { promptTokens: null, completionTokens: null, totalTokens: null };
    var p = typeof u.prompt === 'number' ? u.prompt : null;
    var c2 = typeof u.completion === 'number' ? u.completion : null;
    var t = typeof u.total === 'number' ? u.total : (p == null && c2 == null ? null : (p || 0) + (c2 || 0));
    return { promptTokens: p, completionTokens: c2, totalTokens: t };
  }

  function toolParamsOf(t) {
    return (t && t.parameters) || (t && t.parametersSchema) || { type: 'object', properties: {} };
  }

  /* 供应商工具定义。tools 必须是已映射为供应商合法名称的数组。 */
  function toolDefsPayload(shape, tools) {
    var list = (tools || []).filter(function (t) { return t && t.name; });
    if (shape === 'anthropic') {
      return list.map(function (t) {
        return { name: t.name, description: t.description || '', input_schema: toolParamsOf(t) };
      });
    }
    if (shape === 'gemini') {
      return [{
        functionDeclarations: list.map(function (t) {
          return { name: t.name, description: t.description || '', parameters: toolParamsOf(t) };
        })
      }];
    }
    return list.map(function (t) {
      return { type: 'function', function: { name: t.name, description: t.description || '', parameters: toolParamsOf(t) } };
    });
  }

  function toAnthropicMessages(messages) {
    var system = [];
    var out = [];
    function push(role, blocks) {
      if (!blocks.length) return;
      var last = out[out.length - 1];
      if (last && last.role === role) last.content = last.content.concat(blocks);
      else out.push({ role: role, content: blocks });
    }
    (messages || []).forEach(function (m) {
      m = m || {};
      if (m.role === 'system') {
        if (m.content) system.push({ type: 'text', text: String(m.content) });
        return;
      }
      if (m.role === 'tool') {
        push('user', [{
          type: 'tool_result',
          tool_use_id: m.toolCallId || m.id || '',
          content: String(m.content == null ? '' : m.content)
        }]);
        return;
      }
      if (m.role === 'assistant') {
        var blocks = [];
        if (m.content) blocks.push({ type: 'text', text: String(m.content) });
        (m.toolCalls || []).forEach(function (tc) {
          blocks.push({
            type: 'tool_use',
            id: tc.id || ('toolu_' + Math.random().toString(36).slice(2, 10)),
            name: tc.name,
            input: tc.arguments && typeof tc.arguments === 'object' ? tc.arguments : {}
          });
        });
        push('assistant', blocks);
        return;
      }
      push('user', [{ type: 'text', text: m.content == null ? '' : String(m.content) }]);
    });
    if (!out.length) out.push({ role: 'user', content: [{ type: 'text', text: '（无输入）' }] });
    return { system: system, messages: out };
  }

  function toGeminiContents(messages) {
    var system = [];
    var out = [];
    function push(role, parts) {
      if (!parts.length) return;
      var last = out[out.length - 1];
      if (last && last.role === role) last.parts = last.parts.concat(parts);
      else out.push({ role: role, parts: parts });
    }
    (messages || []).forEach(function (m) {
      m = m || {};
      if (m.role === 'system') {
        if (m.content) system.push({ text: String(m.content) });
        return;
      }
      if (m.role === 'tool') {
        push('user', [{
          functionResponse: {
            name: m.name || '',
            response: { content: String(m.content == null ? '' : m.content) }
          }
        }]);
        return;
      }
      if (m.role === 'assistant') {
        var parts = [];
        if (m.content) parts.push({ text: String(m.content) });
        (m.toolCalls || []).forEach(function (tc) {
          parts.push({
            functionCall: {
              name: tc.name,
              args: tc.arguments && typeof tc.arguments === 'object' ? tc.arguments : {}
            }
          });
        });
        push('model', parts);
        return;
      }
      push('user', [{ text: m.content == null ? '' : String(m.content) }]);
    });
    if (!out.length) out.push({ role: 'user', parts: [{ text: '（无输入）' }] });
    return { system: system, contents: out };
  }

  function parseToolArgs(raw) {
    if (raw == null || raw === '') return { ok: true, value: {} };
    if (typeof raw === 'object') return { ok: true, value: raw };
    try { return { ok: true, value: JSON.parse(String(raw)) }; }
    catch (e) { return { ok: false, value: null }; }
  }

  function clean(text, max) {
    /* V1.14：不再按 maxChars 截断。max 只作为调用方提示词长度目标，
     * 最终答案必须完整交付；这里只做展示级清理并保留段落结构。 */
    return String(text || '')
      .replace(/```[^\n]*\n?/g, '')
      .replace(/^#+\s*/gm, '')
      .replace(/\*\*/g, '')
      .replace(/^\s*[-*•▪]\s+/gm, '· ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function kindToCode(kind) {
    return ({
      auth: 'AUTH_ERROR', rate_limit: 'RATE_LIMITED', timeout: 'TIMEOUT',
      network: 'NETWORK_ERROR', cors: 'NETWORK_ERROR', csp: 'NETWORK_ERROR',
      server: 'PROVIDER_ERROR', notfound: 'INVALID_REQUEST', parse: 'INVALID_RESPONSE',
      stream: 'PROVIDER_ERROR', empty: 'INVALID_RESPONSE'
    })[kind] || 'UNKNOWN';
  }

  /* 工具请求正文：只负责协议转换；url/headers 与模型配置由调用方传入。
   * deps: { shape, conf, buildRequest(payload) } */
  function buildToolRequest(deps, payload) {
    payload = payload || {};
    var shape = deps.shape;
    var c = deps.conf || {};
    var req = deps.buildRequest(payload);
    var temperature = payload.temperature != null ? payload.temperature : c.temperature;
    var maxTokens = payload.maxTokens != null ? payload.maxTokens : c.maxTokens;
    var tools = payload.tools && payload.tools.length ? toolDefsPayload(shape, payload.tools) : null;

    if (shape === 'anthropic') {
      var a = toAnthropicMessages(payload.messages);
      var abody = {
        model: c.model,
        max_tokens: maxTokens,
        temperature: temperature,
        system: a.system,
        messages: a.messages
      };
      if (tools) { abody.tools = tools; abody.tool_choice = { type: 'auto' }; }
      req.body = abody;
    } else if (shape === 'gemini') {
      var g = toGeminiContents(payload.messages);
      var gbody = {
        systemInstruction: g.system.length ? { parts: g.system } : undefined,
        contents: g.contents,
        generationConfig: { temperature: temperature, maxOutputTokens: maxTokens }
      };
      if (tools) { gbody.tools = tools; gbody.toolConfig = { functionCallingConfig: { mode: 'AUTO' } }; }
      req.body = gbody;
    } else {
      var msgs = (payload.messages || []).map(function (m) {
        m = m || {};
        if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length) {
          return {
            role: 'assistant',
            content: m.content == null || m.content === '' ? null : String(m.content),
            tool_calls: m.toolCalls.map(function (tc) {
              return {
                id: tc.id || ('call_' + Math.random().toString(36).slice(2, 10)),
                type: 'function',
                function: { name: tc.name, arguments: JSON.stringify(tc.arguments || {}) }
              };
            })
          };
        }
        if (m.role === 'tool') {
          return { role: 'tool', tool_call_id: m.toolCallId || m.id || '', content: String(m.content == null ? '' : m.content) };
        }
        return { role: m.role === 'system' ? 'system' : m.role, content: m.content == null ? '' : String(m.content) };
      });
      var obody = { model: c.model, temperature: temperature, max_tokens: maxTokens, messages: msgs };
      if (tools) { obody.tools = tools; obody.tool_choice = 'auto'; }
      req.body = obody;
    }
    /* 模型分级：允许调用方按档位覆盖模型；未指定时沿用来源配置。 */
    if (payload.model) {
      if (shape === 'gemini' && req.url) {
        req.url = req.url.replace('/models/' + c.model, '/models/' + String(payload.model));
      } else if (req.body) {
        req.body.model = String(payload.model);
      }
    }
    return req;
  }

  /* 统一原始响应结构；解析失败必须显式失败，不得当作成功。
   * opts: { id, model } */
  function parseRawResponse(shape, data, opts) {
    opts = opts || {};
    var text = '';
    var calls = [];
    var finish = '';
    var parseError = '';
    var requestId = (data && (data.id || data.requestId)) || null;

    if (shape === 'anthropic') {
      (data && data.content || []).forEach(function (b) {
        if (!b) return;
        if (b.type === 'text') text += (b.text || '');
        else if (b.type === 'tool_use') {
          calls.push({
            id: b.id || ('toolu_' + calls.length),
            name: b.name || '',
            arguments: b.input && typeof b.input === 'object' ? b.input : {}
          });
        }
      });
      finish = (data && data.stop_reason) || '';
    } else if (shape === 'gemini') {
      var cand = ((data && data.candidates) || [])[0] || null;
      var parts = (cand && cand.content && cand.content.parts) || [];
      parts.forEach(function (p) {
        if (!p) return;
        if (p.text != null) text += String(p.text);
        if (p.functionCall) {
          calls.push({
            id: 'call_' + calls.length,
            name: p.functionCall.name || '',
            arguments: p.functionCall.args && typeof p.functionCall.args === 'object' ? p.functionCall.args : {}
          });
        }
      });
      finish = (cand && cand.finishReason) || '';
    } else {
      var ch = ((data && data.choices) || [])[0] || null;
      var msg = (ch && ch.message) || {};
      text = (msg.content == null ? '' : String(msg.content)) || (ch && ch.text) || '';
      (msg.tool_calls || []).forEach(function (tc) {
        if (!tc) return;
        var fn = tc.function || {};
        var parsed = parseToolArgs(fn.arguments);
        if (!parsed.ok) { parseError = '工具参数不是合法 JSON: ' + String(fn.arguments).slice(0, 80); return; }
        calls.push({ id: tc.id || ('call_' + calls.length), name: fn.name || '', arguments: parsed.value });
      });
      finish = (ch && ch.finish_reason) || '';
    }

    text = clean(text);
    var status = 'completed';
    var error = null;
    if (parseError) {
      status = 'failed';
      error = {
        code: 'TOOL_CALL_PARSE_ERROR', kind: 'TOOL_CALL_PARSE_ERROR', message: parseError,
        status: null, retryAfter: null, retriable: false, raw: ''
      };
    } else if (!text && !calls.length) {
      status = 'failed';
      error = {
        code: 'INVALID_RESPONSE', kind: 'INVALID_RESPONSE', message: '模型返回空内容且无工具调用',
        status: null, retryAfter: null, retriable: false, raw: ''
      };
    }
    return {
      status: status,
      text: text,
      toolCalls: calls,
      finishReason: finish,
      usage: usageNormalized(usageOf(shape, data)),
      provider: opts.id || null,
      model: opts.model || '',
      requestId: requestId,
      error: error,
      raw: data
    };
  }

  /* 普通对话请求构造（纯函数）：不读 REGISTRY、不读 localStorage、不发请求。
   * deps: { shape, conf, sysPrompt, userPrompt, imageParts, base64Of } */
  function buildChatRequest(deps, payload) {
    deps = deps || {};
    var shape = deps.shape;
    var c = deps.conf || {};
    var sys = typeof deps.sysPrompt === 'function' ? deps.sysPrompt(payload) : '';
    var usr = typeof deps.userPrompt === 'function' ? deps.userPrompt(payload) : '';
    var imgs = typeof deps.imageParts === 'function' ? (deps.imageParts(payload) || []) : [];
    var b64 = typeof deps.base64Of === 'function' ? deps.base64Of : function (u) {
      var i = String(u || '').indexOf(',');
      return i >= 0 ? String(u).slice(i + 1) : '';
    };
    var headers = { 'Content-Type': 'application/json' };
    var url = c.endpoint, body;

    if (shape === 'anthropic') {
      headers['x-api-key'] = c.key;
      headers['anthropic-version'] = '2023-06-01';
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
      var aContent = [{ type: 'text', text: usr }];
      imgs.forEach(function (im) {
        aContent.push({
          type: 'image',
          source: { type: 'base64', media_type: im.mime || 'image/png', data: b64(im.dataUrl) }
        });
      });
      body = {
        model: c.model, max_tokens: c.maxTokens, temperature: c.temperature,
        system: sys, messages: [{ role: 'user', content: aContent }]
      };
    } else if (shape === 'gemini') {
      /* 密钥走请求头而不是 URL 查询串，避免进入浏览器历史与网关日志 */
      url = c.endpoint.replace(/\/$/, '') + '/models/' + encodeURIComponent(c.model) + ':generateContent';
      headers['x-goog-api-key'] = c.key;
      var gParts = [{ text: usr }];
      imgs.forEach(function (im) {
        gParts.push({ inline_data: { mime_type: im.mime || 'image/png', data: b64(im.dataUrl) } });
      });
      body = {
        systemInstruction: { parts: [{ text: sys }] },
        contents: [{ role: 'user', parts: gParts }],
        generationConfig: { temperature: c.temperature, maxOutputTokens: c.maxTokens }
      };
    } else {
      headers['Authorization'] = 'Bearer ' + c.key;
      /* OpenAI 兼容：有图时 content 用数组，无图保持字符串（兼容老端点） */
      var oContent = usr;
      if (imgs.length) {
        oContent = [{ type: 'text', text: usr }];
        imgs.forEach(function (im) {
          oContent.push({ type: 'image_url', image_url: { url: im.dataUrl } });
        });
      }
      body = {
        model: c.model, temperature: c.temperature, max_tokens: c.maxTokens,
        messages: [{ role: 'system', content: sys }, { role: 'user', content: oContent }]
      };
    }
    return { url: url, headers: headers, body: body };
  }

  /* 流式参数（纯函数）：只改 URL/body，不负责网络、超时与重试。 */
  function buildStreamRequest(deps) {
    deps = deps || {};
    var req = deps.req, shape = deps.shape, id = deps.id;
    var usageOption = false;
    if (!req) return { req: req, usageOption: false };
    if (shape === 'gemini') {
      req.url = String(req.url).replace(/:generateContent/, ':streamGenerateContent?alt=sse');
    } else {
      req.body.stream = true;
      if (shape === 'openai' && (id === 'openai' || id === 'deepseek')) {
        req.body.stream_options = { include_usage: true };
        usageOption = true;
      }
    }
    return { req: req, usageOption: usageOption };
  }

  root.AstroModelProtocol = {
    textParts: textParts,
    streamDelta: streamDelta,
    readNum: readNum,
    mergeUsage: mergeUsage,
    parseResponse: parseResponse,
    usageOf: usageOf,
    tokensOf: tokensOf,
    usageNormalized: usageNormalized,
    toolParamsOf: toolParamsOf,
    toolDefsPayload: toolDefsPayload,
    toAnthropicMessages: toAnthropicMessages,
    toGeminiContents: toGeminiContents,
    parseToolArgs: parseToolArgs,
    clean: clean,
    kindToCode: kindToCode,
    buildToolRequest: buildToolRequest,
    buildChatRequest: buildChatRequest,
    buildStreamRequest: buildStreamRequest,
    parseRawResponse: parseRawResponse
  };
})(typeof window !== 'undefined' ? window : globalThis);
