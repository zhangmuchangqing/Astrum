/* ASTRUM · 模型来源层
 * 事实层固定在本地星历与知识库；本层只负责「表述层」的来源管理与调用。
 * 诚实原则：
 *  - 未配置密钥即视为不可用，绝不伪造模型输出；
 *  - 浏览器直连云端普遍受 CORS 限制，失败时如实报告并回退本地表述；
 *  - 能力差异按「功能维度」呈现（能否复算星历、有无引用、能否离线），不编造跑分。
 */
(function (root) {
  'use strict';

  /* 迁移模块按需解析：浏览器由 index.html 顺序加载；Node 测试单文件 require 时
     在本文件内补齐，避免要求几十个测试入口重复声明新依赖。 */
  function dep(name, file) {
    if (root[name]) return root[name];
    if (typeof require === 'function') {
      try { require(file); } catch (e) { /* 浏览器 / 打包环境无 require */ }
    }
    return root[name] || null;
  }
  function MP() { return dep('AstroModelProtocol', './model-protocol.js'); }
  function SA() { return dep('AstroSourceAdapters', './source-adapters.js'); }
  function SSEM() { return dep('AstroSSE', './sse.js'); }

  var STORE_KEY = (typeof window !== 'undefined' && window.Profile) ? window.Profile.ns('astrum.sources.v1') : 'astrum.sources.v1';

  /* 内置来源。type: local（本地策略） | cloud（需配置） */
  var REGISTRY = [
    {
      id: 'local', name: 'ASTRUM 内核', vendor: '本地星历 + 知识库', type: 'local',
      desc: '星历实时复算、知识条目带来源与共识等级。完全离线。',
      caps: ['星历复算', '引用来源', '离线可用'],
      cfg: {}, dot: '#3b3bd6'
    },
    /* 这里曾有「内核 · 研究视角 / 科普叙事」两个条目。
     * 它们写的是 vega.scope 与 muse.depth —— 与「身份」完全同一组字段，
     * 且身份在 ask() 里后执行会覆盖它们，实际只剩 tone 生效。
     * 表述方式归「身份」管，来源只表示数据从哪来，所以移除。
     * 旧设置里若仍指向这两个 id，会在启动时回落到 local。 */
    {
      id: 'web', name: '联网检索', vendor: 'Wikimedia / 开放接口', type: 'web',
      desc: '把检索到的公开资料整合进答案，附原文链接；不可用时自动回退本地索引。',
      caps: ['需联网', '附原文链接', '实时内容'],
      dot: '#1a7d5b'
    },
    {
      /* 设备端模型：不需要任何密钥，文本不离开本机。
       * 由 Chrome 内置的 Gemini Nano 提供，属浏览器能力，不是远程 API。 */
      id: 'chrome-ai', name: '本机 · Chrome 内置', vendor: 'Gemini Nano（设备端）', type: 'device',
      desc: '调用浏览器自带的 Gemini Nano 在本机推理，无需密钥、无按 token 计费，文本不离开设备。需 Chrome 148+ 桌面版。',
      caps: ['免密钥', '本机推理', '文本不出设备'],
      shape: 'chrome', vision: true, dot: '#4285f4',
      note: '官方多语言列表暂为 en/es/ja/de/fr，中文输出质量可能不稳定；首次使用需下载模型（约数 GB）。',
      fields: [], models: [], steps: [
        '确认使用 Chrome 148 及以上桌面版',
        '首次使用时浏览器会提示下载设备端模型，需约 22 GB 可用空间与 4 GB 显存',
        '点「测试连接」可查看当前设备是否就绪',
        '若设备不满足条件，可改用「本地模型」接入 Ollama 等本机服务'
      ]
    },
    {
      id: 'openai', name: 'OpenAI', vendor: 'GPT 系列', type: 'cloud',
      desc: '通用表达与追问能力强，适合把参数讲成人话。',
      caps: ['需联网', '需密钥', '不可复算星历'],
      endpoint: 'https://api.openai.com/v1/chat/completions',
      model: 'gpt-4o-mini', shape: 'openai', vision: true, dot: '#10a37f',
      models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'gpt-4-turbo', 'o4-mini'],
      fields: ['key', 'endpoint', 'model', 'temperature', 'maxTokens'],
      console: 'https://platform.openai.com/api-keys',
      steps: ['登录 OpenAI 平台，进入 API Keys 页面创建密钥', '把 sk- 开头的密钥粘贴到下方输入框', '模型名默认 gpt-4o-mini，可按账号可用模型修改', '点「测试连接」，显示已连通后再「设为默认」']
    },
    {
      id: 'anthropic', name: 'Anthropic', vendor: 'Claude 系列', type: 'cloud',
      desc: '长文本组织与谨慎表述见长，适合科普长文。',
      caps: ['需联网', '需密钥', '不可复算星历'],
      endpoint: 'https://api.anthropic.com/v1/messages',
      model: 'claude-3-5-sonnet-latest', shape: 'anthropic', vision: true, dot: '#c96442',
      models: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest', 'claude-3-opus-latest', 'claude-3-7-sonnet-latest'],
      fields: ['key', 'endpoint', 'model', 'temperature', 'maxTokens'],
      console: 'https://console.anthropic.com/settings/keys',
      steps: ['在 Anthropic Console 的 Settings → API Keys 创建密钥', '粘贴密钥；浏览器直连需允许危险头，建议改用代理地址', '模型名默认 claude-3-5-sonnet-latest', '点「测试连接」，通过后再「设为默认」']
    },
    {
      id: 'gemini', name: 'Google', vendor: 'Gemini 系列', type: 'cloud',
      desc: '多模态与长上下文，适合图文混合场景。',
      caps: ['需联网', '需密钥', '不可复算星历'],
      endpoint: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-1.5-flash', shape: 'gemini', vision: true, dot: '#4285f4',
      models: ['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-2.0-flash', 'gemini-2.5-pro', 'gemini-2.5-flash'],
      fields: ['key', 'endpoint', 'model', 'temperature', 'maxTokens'],
      console: 'https://aistudio.google.com/app/apikey',
      steps: ['在 Google AI Studio 创建 API Key', '粘贴密钥；模型名默认 gemini-1.5-flash', '若所在网络无法直连，填写可访问的代理地址', '点「测试连接」，通过后再「设为默认」']
    },
    {
      id: 'deepseek', name: 'DeepSeek', vendor: 'DeepSeek 系列', type: 'cloud',
      desc: '中文表达自然，OpenAI 兼容接口，支持浏览器直连。',
      caps: ['需联网', '需密钥', '浏览器直连', '不可复算星历'],
      endpoint: 'https://api.deepseek.com/v1/chat/completions',
      model: 'deepseek-chat', shape: 'openai', dot: '#4d6bfe',
      models: ['deepseek-chat', 'deepseek-reasoner'],
      fields: ['key', 'endpoint', 'model', 'temperature', 'maxTokens'],
      console: 'https://platform.deepseek.com/api_keys',
      steps: ['登录 DeepSeek 开放平台创建 API Key', '粘贴密钥；接口地址已填官方 OpenAI 兼容端点', '模型名默认 deepseek-chat', '点「测试连接」，通过后再「设为默认」']
    },
    {
      id: 'moonshot', name: 'Moonshot', vendor: 'Kimi 系列', type: 'cloud',
      desc: '中文长文本与联网检索见长，OpenAI 兼容接口，支持浏览器直连。',
      caps: ['需联网', '需密钥', '浏览器直连', '不可复算星历'],
      endpoint: 'https://api.moonshot.cn/v1/chat/completions',
      model: 'moonshot-v1-8k', shape: 'openai', dot: '#6f5cff',
      models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k', 'kimi-latest', 'kimi-k2-0711-preview'],
      fields: ['key', 'endpoint', 'model', 'temperature', 'maxTokens'],
      console: 'https://platform.moonshot.cn/console/api-keys',
      steps: ['在 Moonshot 开放平台创建 API Key', '粘贴 sk- 开头的密钥', '模型名默认 moonshot-v1-8k，长文本可选 32k/128k', '点「测试连接」，通过后再「设为默认」']
    },
    {
      id: 'zhipu', name: '智谱', vendor: 'GLM 系列', type: 'cloud',
      desc: '中文语义与工具调用成熟，OpenAI 兼容接口。注意：其 CORS 预检不放行浏览器直连，必须走代理。',
      caps: ['需联网', '需密钥', '需自建代理', '不可复算星历'],
      endpoint: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
      model: 'glm-4-flash', shape: 'openai', dot: '#3859ff',
      models: ['glm-4-flash', 'glm-4-air', 'glm-4-airx', 'glm-4-plus', 'glm-4-long', 'glm-4.5'],
      fields: ['key', 'endpoint', 'model', 'temperature', 'maxTokens'],
      console: 'https://open.bigmodel.cn/usercenter/apikeys',
      steps: ['在智谱开放平台创建 API Key', '粘贴密钥；接口地址已填官方 OpenAI 兼容端点', '模型名默认 glm-4-flash，长文可选 glm-4-long', '点「测试连接」，通过后再「设为默认」']
    },
    {
      id: 'qwen', name: '通义千问', vendor: 'Qwen 系列', type: 'cloud',
      desc: '阿里云百炼平台，中文推理与多模态，OpenAI 兼容接口，浏览器直连最宽松。',
      caps: ['需联网', '需密钥', '浏览器直连', '不可复算星历'],
      endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
      model: 'qwen-plus', shape: 'openai', dot: '#615ced',
      models: ['qwen-turbo', 'qwen-plus', 'qwen-max', 'qwen2.5-72b-instruct', 'qwen3-235b-a22b'],
      fields: ['key', 'endpoint', 'model', 'temperature', 'maxTokens'],
      console: 'https://bailian.console.aliyun.com/?apiKey=1',
      steps: ['在阿里云百炼控制台创建 API Key', '粘贴 sk- 开头的密钥', '模型名默认 qwen-plus', '点「测试连接」，通过后再「设为默认」']
    },
    {
      id: 'mistral', name: 'Mistral', vendor: 'Mistral 系列', type: 'cloud',
      desc: '欧洲开源模型，推理速度快，OpenAI 兼容接口。',
      caps: ['需联网', '需密钥', '不可复算星历'],
      endpoint: 'https://api.mistral.ai/v1/chat/completions',
      model: 'mistral-small-latest', shape: 'openai', dot: '#fa500f',
      models: ['mistral-small-latest', 'mistral-medium-latest', 'mistral-large-latest', 'open-mistral-nemo'],
      fields: ['key', 'endpoint', 'model', 'temperature', 'maxTokens'],
      console: 'https://console.mistral.ai/api-keys',
      steps: ['在 Mistral Console 创建 API Key', '粘贴密钥', '模型名默认 mistral-small-latest', '点「测试连接」，通过后再「设为默认」']
    },
    {
      id: 'groq', name: 'Groq', vendor: 'LPU 推理', type: 'cloud',
      desc: '极低延迟推理，适合快速问答，OpenAI 兼容接口。',
      caps: ['需联网', '需密钥', '不可复算星历'],
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      model: 'llama-3.3-70b-versatile', shape: 'openai', dot: '#f55036',
      models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768', 'gemma2-9b-it'],
      fields: ['key', 'endpoint', 'model', 'temperature', 'maxTokens'],
      console: 'https://console.groq.com/keys',
      steps: ['在 Groq Console 创建 API Key', '粘贴密钥', '模型名默认 llama-3.3-70b-versatile', '点「测试连接」，通过后再「设为默认」']
    },
    {
      id: 'xai', name: 'xAI', vendor: 'Grok 系列', type: 'cloud',
      desc: '实时信息与长上下文，OpenAI 兼容接口。',
      caps: ['需联网', '需密钥', '不可复算星历'],
      endpoint: 'https://api.x.ai/v1/chat/completions',
      model: 'grok-2-latest', shape: 'openai', dot: '#111111',
      models: ['grok-2-latest', 'grok-2-vision-latest', 'grok-3', 'grok-3-mini'],
      fields: ['key', 'endpoint', 'model', 'temperature', 'maxTokens'],
      console: 'https://console.x.ai/',
      steps: ['在 xAI Console 创建 API Key', '粘贴密钥', '模型名默认 grok-2-latest', '点「测试连接」，通过后再「设为默认」']
    },
    {
      id: 'custom', name: '自定义', vendor: 'OpenAI 兼容端点', type: 'cloud',
      desc: '任意 OpenAI 兼容服务（自建代理、本地推理、企业网关等）。本地模型（Ollama / LM Studio / vLLM）通常无需密钥，可留空。',
      caps: ['需联网', '可免密钥', '不可复算星历'],
      /* 本地推理端点一般不做鉴权，允许密钥留空 */
      keyOptional: true,
      endpoint: '', model: '', shape: 'openai', dot: '#6b7280',
      models: [],
      fields: ['key', 'endpoint', 'model', 'temperature', 'maxTokens'],
      console: '',
      steps: ['填写完整的接口地址（以 /chat/completions 结尾）', '填写该服务要求的 API Key（若无需鉴权可留空）', '填写模型名', '点「测试连接」验证连通性']
    }
  ];

  var state = {
    config: {},       /* id -> { key, endpoint, model, enabled, proxyNote } */
    status: {},       /* id -> { state: 'ready'|'unconfigured'|'error', msg, at } */
    metrics: {}       /* id -> { latency, chars } */
  };

  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      if (raw && typeof raw === 'object') {
        state.config = raw.config || {};
        state.status = raw.status || {};
        state.metrics = raw.metrics || {};
      }
    } catch (e) { /* 忽略损坏的本地数据 */ }
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        config: state.config, status: state.status, metrics: state.metrics
      }));
    } catch (e) { /* 隐私模式下退化为内存态 */ }
  }

  function conf(id) {
    var base = REGISTRY.filter(function (r) { return r.id === id; })[0];
    if (!base) return null;
    var c = state.config[id] || {};
    return {
      key: c.key || '',
      endpoint: c.endpoint || base.endpoint || '',
      model: c.model || base.model || '',
      temperature: typeof c.temperature === 'number' ? c.temperature : 0.6,
      maxTokens: typeof c.maxTokens === 'number' ? c.maxTokens : 400,
      enabled: c.enabled !== false
    };
  }

  /* 该来源是否必须填密钥。
   * 自定义端点（本地 Ollama / LM Studio / vLLM 等）通常无需鉴权，
   * 注册表里也写明「若无需鉴权可留空」—— 之前代码强制要求密钥，
   * 导致免密钥的本地模型根本用不了，这里按 provider 分别判断。 */
  function needsKey(base) {
    if (!base) return true;
    if (base.type === 'local' || base.type === 'web' || base.type === 'device') return false;
    if (base.keyOptional) return false;
    return true;
  }

  function statusOf(id) {
    var base = REGISTRY.filter(function (r) { return r.id === id; })[0];
    if (!base) return { state: 'error', msg: '未知来源' };
    if (base.type === 'local') return { state: 'ready', msg: '离线可用' };
    if (base.type === 'device') {
      var ds = state.status[id];
      if (ds && ds.state === 'ready') return { state: 'ready', msg: ds.msg || '本机已就绪' };
      if (ds && ds.state === 'error') return { state: 'error', msg: ds.msg || '本机不可用' };
      /* 探测过但未就绪（如下载中/需下载）时，回显真实状态而不是笼统提示 */
      if (ds && ds.msg) return { state: 'untested', msg: ds.msg };
      return { state: 'untested', msg: '需 Chrome 148+ 桌面版' };
    }
    if (base.type === 'web') {
      var ws = state.status[id];
      if (ws && ws.state === 'error') return { state: 'error', msg: ws.msg || '受网络限制' };
      if (ws && ws.state === 'ready') return { state: 'ready', msg: '在线可检索' };
      return { state: 'untested', msg: '联网可用' };
    }
    var c = conf(id);
    var s = state.status[id];
    if (!c.enabled) return { state: 'off', msg: '已停用' };
    if (needsKey(base) && !c.key) return { state: 'unconfigured', msg: '未配置密钥' };
    if (s && s.state === 'error') return { state: 'error', msg: s.msg || '连接失败' };
    if (s && s.state === 'ready') return { state: 'ready', msg: '已连通' };
    return { state: 'untested', msg: '待测试' };
  }

  function list() {
    return REGISTRY.map(function (r) {
      var c = r.type === 'cloud' ? conf(r.id) : { model: '', endpoint: '', key: r.type === 'web' ? 'web' : 'local' };
      return {
        id: r.id, name: r.name, vendor: r.vendor, type: r.type, desc: r.desc,
        caps: r.caps, dot: r.dot, model: c.model,
        endpoint: c.endpoint,
        /* 设备端与免鉴权端点不显示「未配置密钥」 */
        hasKey: r.type === 'device' ? true : (needsKey(r) ? !!c.key : true),
        enabled: c.enabled !== false,
        console: r.console || '', steps: r.steps || [],
        note: r.note || '',
        keyOptional: !needsKey(r),
        shape: r.shape || 'openai',
        vision: !!r.vision,
        models: r.models || [],
        fields: r.fields || ['key', 'endpoint', 'model'],
        temperature: r.type === 'cloud' ? c.temperature : undefined,
        maxTokens: r.type === 'cloud' ? c.maxTokens : undefined,
        status: statusOf(r.id)
      };
    });
  }

  function cloudProviders() {
    return list().filter(function (r) { return r.type === 'cloud'; });
  }

  function setConfig(id, patch) {
    state.config[id] = Object.assign({}, state.config[id] || {}, patch);
    if (patch.key !== undefined && state.status[id]) delete state.status[id];
    save();
  }

  function setStatus(id, st, msg) {
    state.status[id] = { state: st, msg: msg || '', at: Date.now() };
    save();
  }

  /* ---------- 请求构造 ---------- */
  function SP() { return dep('AstroSourcePrompt', './sources-prompt.js'); }
  /* 提示词构造已迁到 core/sources-prompt.js；此处保留同签名包装。 */
  function sysPrompt(p) { var m = SP(); return m ? m.sysPrompt(p) : ''; }
  function userPrompt(p) { var m = SP(); return m ? m.userPrompt(p) : ''; }
  function imageParts(b, p) { var m = SP(); return m ? m.imageParts(b, p) : []; }
  function base64Of(u) { var m = SP(); return m ? m.base64Of(u) : ''; }

  function withTimeout(ms, external) {
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, ms);
    function onAbort() { ctl.abort(); }
    if (external) {
      if (external.aborted) ctl.abort();
      else if (external.addEventListener) external.addEventListener('abort', onAbort);
    }
    return {
      signal: ctl.signal,
      done: function () {
        clearTimeout(t);
        if (external && external.removeEventListener) external.removeEventListener('abort', onAbort);
      }
    };
  }

  /* ---------- 适配器 ---------- */
  /* 普通对话请求构造已迁入 core/model-protocol.js（纯函数）；此处保留同签名。 */
  function buildRequest(id, payload) {
    var base = REGISTRY.filter(function (r) { return r.id === id; })[0] || {};
    var c = conf(id);
    return MP().buildChatRequest({
      shape: base.shape, conf: c,
      sysPrompt: sysPrompt, userPrompt: userPrompt,
      imageParts: function (p) { return imageParts(base, p); },
      base64Of: base64Of
    }, payload);
  }


  function parseResponse(shape, data) { return MP().parseResponse(shape, data); }
  function tokensOf(shape, data) { return MP().tokensOf(shape, data); }
  /* 服务商真实 usage；缺失字段保留 null，绝不按字符数估算冒充。 */
  function usageOf(shape, data) { return MP().usageOf(shape, data); }

  /* ---------- 流式调用（V1.11） ----------
   * 与 generate() 并列，不改变非流式契约。
   * 只输出模型增量正文；不把思考过程、工具记录混进流里。
   * 失败必须可分类、可中止、可降级；部分内容不得当作完成。 */
  function streamBase(id) {
    return REGISTRY.filter(function (r) { return r.id === id; })[0] || null;
  }

  function streamCapable(id) {
    var base = streamBase(id);
    if (!base || base.type === 'local' || base.type === 'web') return false;
    if (base.type === 'device') return false;
    return base.shape === 'openai' || base.shape === 'anthropic' || base.shape === 'gemini';
  }

  /* 在 buildRequest 的基础上追加流式参数。
   * Gemini 用 :streamGenerateContent?alt=sse；其余两种用 body.stream。
   * 只有确认支持 stream_options 的端点才请求 usage，其它端点由上层按 400 去掉重试一次。 */
  function buildStreamRequest(id, payload) {
    var base = streamBase(id);
    var req = buildRequest(id, payload);
    if (!base) return { req: req, base: null, usageOption: false };
    var s = MP().buildStreamRequest({ req: req, shape: base.shape, id: id });
    return { req: s.req, base: base, usageOption: s.usageOption };
  }


  /* 协议转换委托：实现位于 core/model-protocol.js（纯函数）。 */
  function textParts(x) { return MP().textParts(x); }
  function streamDelta(shape, obj) { return MP().streamDelta(shape, obj); }
  function mergeUsage(acc, shape, obj) { return MP().mergeUsage(acc, shape, obj); }

  /* SSE 增量读取委托：切分/UTF-8/取消语义位于 core/sse.js。 */
  function readSSE(res, shape, acc, onDelta) {
    var sse = SSEM();
    if (!sse || typeof sse.read !== 'function') {
      return Promise.reject(new Error('AstroSSE 未加载'));
    }
    return sse.read(res, shape, acc, onDelta, { streamDelta: streamDelta, mergeUsage: mergeUsage });
  }

  function streamChat(id, payload, handlers) {
    handlers = handlers || {};
    payload = payload || {};
    var base = streamBase(id);
    if (!base || base.type === 'local' || base.type === 'web') {
      return Promise.reject(new Error('该来源不提供模型流式输出'));
    }
    /* 设备端模型走本机推理；此处如实降级为一次性返回，不伪造逐字效果。 */
    if (base.type === 'device') {
      return generateDevice(payload).then(function (r) {
        if (handlers.onToken && r.text) handlers.onToken(r.text);
        if (handlers.onUsage) handlers.onUsage(r.usage || null);
        if (handlers.onDone) handlers.onDone({ fallback: true });
        return {
          text: r.text, raw: r.text, latency: r.latency, ttft: r.latency,
          tokens: r.tokens || 0, usage: r.usage || null,
          stream: false, fallback: true, completed: true, aborted: false
        };
      });
    }
    var c = conf(id);
    if (needsKey(base) && !c.key) return Promise.reject(new Error('未配置密钥'));
    var gate = allow('cloud');
    if (!gate.ok) return Promise.reject(new Error(gate.msg));
    if (payload.signal && payload.signal.aborted) {
      return Promise.resolve({
        text: '', raw: '', latency: 0, ttft: 0, tokens: 0, usage: null,
        stream: true, fallback: false, completed: false, aborted: true
      });
    }

    var sr = buildStreamRequest(id, payload);
    var t0 = Date.now();
    var firstAt = null;
    var timedOut = false;
    var external = false;
    var acc = {
      text: '',
      usage: { prompt: null, completion: null, total: null },
      parseErrors: 0,
      streamError: null
    };
    var ctl = new AbortController();
    var firstTimer = setTimeout(function () {
      if (firstAt == null) { timedOut = true; ctl.abort(); }
    }, payload.firstTokenMs || 25000);
    var totalTimer = setTimeout(function () {
      timedOut = true; ctl.abort();
    }, payload.timeoutMs || 90000);
    function onExternalAbort() { external = true; ctl.abort(); }
    if (payload.signal) {
      if (payload.signal.aborted) onExternalAbort();
      else if (payload.signal.addEventListener) payload.signal.addEventListener('abort', onExternalAbort);
    }
    function cleanup() {
      clearTimeout(firstTimer);
      clearTimeout(totalTimer);
      if (payload.signal && payload.signal.removeEventListener) {
        payload.signal.removeEventListener('abort', onExternalAbort);
      }
    }
    function onDelta(d) {
      if (!d) return;
      if (firstAt == null) {
        firstAt = Date.now();
        clearTimeout(firstTimer);
      }
      acc.text += d;
      if (handlers.onToken) {
        try { handlers.onToken(d); } catch (e) { /* UI 异常不阻断流 */ }
      }
    }

    function partialOf() {
      var raw = acc.text;
      return {
        raw: raw,
        text: clean(raw, payload.maxChars),
        latency: Date.now() - t0,
        ttft: firstAt ? firstAt - t0 : (Date.now() - t0),
        usage: acc.usage,
        tokens: acc.usage && typeof acc.usage.total === 'number' ? acc.usage.total : 0,
        stream: true,
        fallback: false
      };
    }

    function httpErr(r, body) {
      var msg = 'HTTP ' + r.status;
      if (r.status === 401 || r.status === 403) msg = '密钥无效或无权访问';
      if (r.status === 404) msg = '模型名或地址不正确';
      if (r.status === 429) msg = '触发限流';
      if (r.status >= 500) msg = '服务端错误';
      setStatus(id, 'error', msg);
      var err = httpError(r.status, body);
      err.message = msg + (body ? '：' + body.slice(0, 90) : '');
      err.cls = classifyError(err);
      var ra = r.headers && r.headers.get ? r.headers.get('retry-after') : null;
      if (ra) err.retryAfter = ra;
      return err;
    }

    function doFetch(retried) {
      return fetch(sr.req.url, {
        method: 'POST', headers: sr.req.headers, body: JSON.stringify(sr.req.body), signal: ctl.signal
      }).then(function (r) {
        if (!r.ok) {
          return r.text().then(function (t) {
            /* 部分 OpenAI 兼容服务不认识 stream_options：去掉该字段重试一次。
             * 这是协议兼容处理，不是失败重试；总请求次数仍为两次上限。 */
            if (r.status === 400 && !retried && sr.usageOption &&
              /stream_options|include_usage|unknown|unrecognized|extra/i.test(t)) {
              delete sr.req.body.stream_options;
              return doFetch(true);
            }
            throw httpErr(r, t);
          });
        }
        var ctype = (r.headers && r.headers.get ? (r.headers.get('content-type') || '') : '');
        /* 服务端忽略 stream 且直接返回完整 JSON：按一次性响应处理，不假装流式。 */
        if (/application\/json/i.test(ctype) && !/event-stream/i.test(ctype)) {
          return r.json().then(function (d) {
            var txt = clean(parseResponse(base.shape, d), payload.maxChars);
            if (!txt) {
              var emptyErr = new Error('模型返回空内容');
              emptyErr.cls = { kind: 'empty', msg: ERR_KIND.empty, retryable: false };
              throw emptyErr;
            }
            onDelta(txt);
            var usage = usageOf(base.shape, d);
            if (usage) {
              acc.usage.prompt = usage.prompt;
              acc.usage.completion = usage.completion;
              acc.usage.total = usage.total;
            }
            return { jsonFallback: true };
          });
        }
        if (!r.body || typeof r.body.getReader !== 'function') {
          var noBody = new Error('当前环境不支持读取流式响应');
          noBody.cls = { kind: 'stream', msg: ERR_KIND.stream, retryable: false };
          throw noBody;
        }
        return readSSE(r, base.shape, acc, onDelta).then(function () {
          if (acc.streamError) {
            var se = new Error(String(acc.streamError.message || '流式响应返回错误'));
            se.cls = classifyError({ status: 500, message: se.message });
            throw se;
          }
          return { sse: true };
        });
      });
    }

    return doFetch(false).then(function (mode) {
      cleanup();
      if (external) {
        var pa = partialOf();
        if (handlers.onAbort) handlers.onAbort(pa);
        return Object.assign({}, pa, { completed: false, aborted: true, code: 'cancelled' });
      }
      var raw = acc.text;
      if (!raw.trim()) {
        var empty = new Error('模型返回空内容');
        empty.cls = { kind: 'empty', msg: ERR_KIND.empty, retryable: false };
        throw empty;
      }
      var text = clean(raw, payload.maxChars);
      if (!text) {
        var blank = new Error('流式响应没有可展示文本');
        blank.cls = { kind: 'stream', msg: ERR_KIND.stream, retryable: false };
        throw blank;
      }
      var latency = Date.now() - t0;
      var ttft = firstAt ? firstAt - t0 : latency;
      var usage = acc.usage;
      var tk = usage && typeof usage.total === 'number' ? usage.total : 0;
      state.metrics[id] = { latency: latency, chars: text.length, tokens: tk, ttft: ttft };
      setStatus(id, 'ready', '已连通');
      save();
      var out = {
        text: text, raw: raw, latency: latency, ttft: ttft, tokens: tk, usage: usage,
        stream: true, fallback: false, completed: true, aborted: false,
        jsonFallback: !!(mode && mode.jsonFallback), parseErrors: acc.parseErrors
      };
      if (handlers.onUsage) handlers.onUsage(usage);
      if (handlers.onDone) handlers.onDone(out);
      return out;
    }).catch(function (e) {
      cleanup();
      if (external && !timedOut) {
        var pa2 = partialOf();
        if (handlers.onAbort) handlers.onAbort(pa2);
        return Object.assign({}, pa2, { completed: false, aborted: true, code: 'cancelled' });
      }
      var rawMsg = e && e.name === 'AbortError'
        ? (timedOut ? '请求超时' : '请求被中止')
        : (e && e.message || String(e));
      var cls = (e && e.cls) ? e.cls : classifyError(
        (e && e.name === 'AbortError') ? { name: 'AbortError', message: rawMsg } : e);
      if (firstAt == null && acc.parseErrors && (cls.kind === 'unknown' || cls.kind === 'empty')) {
        cls = { kind: 'parse', msg: ERR_KIND.parse, retryable: false };
      }
      var err = new Error(rawMsg);
      err.cls = cls;
      if (e && e.status) err.status = e.status;
      err.code = ({
        auth: 'auth', rate_limit: 'rate_limit', timeout: 'timeout', server: 'server',
        notfound: 'notfound', parse: 'parse', stream: 'stream', empty: 'empty',
        network: 'network', cors: 'network', csp: 'network'
      })[cls.kind] || 'stream';
      var part = partialOf();
      err.partial = !!part.raw.trim();
      err.text = part.text;
      err.raw = part.raw;
      err.ttft = part.ttft;
      err.usage = part.usage;
      err.retryAfter = e && e.retryAfter ? e.retryAfter : null;
      setStatus(id, 'error', cls.msg || rawMsg);
      if (handlers.onError) handlers.onError(err);
      throw err;
    });
  }

  /* 展示级文本清理委托（保留段落结构、不按 maxChars 截断）。 */
  function clean(text, max) { return MP().clean(text, max); }

  function SD() { return dep('AstroSourceDevice', './sources-device.js'); }
  /* 设备端模型已迁到 core/sources-device.js；入口保持同签名。 */
  function hasDeviceAI() { var m = SD(); return m ? m.hasDeviceAI() : false; }
  function probeDevice() {
    var m = SD();
    return m ? m.probeDevice() : Promise.resolve({ ok: false, msg: '设备端模块未加载' });
  }
  function generateDevice(payload) {
    var m = SD();
    return m ? m.generateDevice(payload) : Promise.reject(new Error('设备端模块未加载'));
  }

  /* ---------- CSP 拦截识别 ----------
   * 浏览器把三种完全不同的失败都报成同一个 TypeError: Failed to fetch：
   *   ① 真的断网   ② 目标服务没给 CORS 头   ③ 当前页面的 CSP 把请求拦了
   * 三者对用户意味着完全不同的处理方式，混在一起就会误导（比如明明是宿主 CSP
   * 限制，却提示「可填写自建代理地址」）。
   * securitypolicyviolation 事件能拿到真实原因，用它把 ③ 单独识别出来。 */
  var CSP_HITS = {};      /* host -> 最近一次被拦的时间戳 */
  var CSP_LAST = null;

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('securitypolicyviolation', function (e) {
      try {
        var host = '';
        try { host = new URL(e.blockedURI).host; } catch (x) { host = String(e.blockedURI || ''); }
        var at = Date.now();
        if (host) CSP_HITS[host] = at;
        CSP_LAST = { host: host, directive: e.effectiveDirective || e.violatedDirective || '', at: at };
      } catch (x) { /* 忽略 */ }
    }, true);
  }

  function hostOf(url) {
    try { return new URL(url).host; } catch (e) { return ''; }
  }

  /* 判断某次失败是否由 CSP 造成：同域名且时间上贴近 */
  function cspBlocked(url, withinMs) {
    var h = hostOf(url);
    if (!h) return false;
    var at = CSP_HITS[h];
    if (!at) return false;
    return Date.now() - at < (withinMs || 500);
  }

  /* securitypolicyviolation 事件比 fetch 的 rejection 晚一个任务触发。
   * 因此判定 CSP 时必须先让出一小段时间，否则永远读不到刚才那次拦截。
   * 只在「瞬间失败」的路径上等待（约 80ms），超时等真实耗时不受影响。 */
  function defer(ms, fn) {
    return new Promise(function (res) { setTimeout(res, ms || 80); }).then(fn);
  }

  function looksLikeFetchFailure(msg) {
    return /Failed to fetch|NetworkError|Load failed/i.test(String(msg || ''));
  }

  function cspMessage(url) {
    var d = CSP_LAST && CSP_LAST.directive ? CSP_LAST.directive : 'connect-src';
    return '被当前页面的 CSP 拦截（' + d + ' 不允许连 ' + (hostOf(url) || '该域名') +
      '）· 请在独立浏览器标签打开本站';
  }

  /* 测试连接：发一条最小请求 */
  function test(id) {
    var base = REGISTRY.filter(function (r) { return r.id === id; })[0];
    if (!base || base.type === 'local') return Promise.resolve({ ok: true, msg: '本地来源无需连接' });
    if (base.type === 'device') return probeDevice();
    var c = conf(id);
    if (needsKey(base) && !c.key) { setStatus(id, 'unconfigured', '未配置密钥'); return Promise.resolve({ ok: false, msg: '未配置密钥' }); }
    var t0 = Date.now();
    var req = buildRequest(id, {
      question: '连通性测试', facts: [{ label: '测试', value: '仅回复 OK' }], para: '', tone: 'warm'
    });
    /* 测试请求压到最短 */
    if (base.shape === 'anthropic') req.body.max_tokens = 8;
    else if (base.shape === 'gemini') req.body.generationConfig.maxOutputTokens = 8;
    else req.body.max_tokens = 8;

    var timer = withTimeout(9000);
    return fetch(req.url, {
      method: 'POST', headers: req.headers, body: JSON.stringify(req.body), signal: timer.signal
    }).then(function (r) {
      timer.done();
      if (!r.ok) {
        return r.text().then(function (t) {
          var msg = 'HTTP ' + r.status;
          if (r.status === 401 || r.status === 403) msg = '密钥无效或无权访问';
          if (r.status === 404) msg = '模型名或地址不正确';
          if (r.status === 429) msg = '触发限流';
          setStatus(id, 'error', msg); throw new Error(msg + (t ? '：' + t.slice(0, 80) : ''));
        });
      }
      return r.json().then(function (d) {
        /* P2-3：200 不代表可用。部分供应商在模型名错误/权限不足时仍返回 200 +
         * 空 content，旧逻辑会误判为「已连通」。这里必须校验实际正文。 */
        var parsed = null;
        try { parsed = parseRawResponse(id, d); } catch (e) { parsed = null; }
        var text = parsed && parsed.text ? String(parsed.text).trim() : '';
        if (!text) {
          setStatus(id, 'error', '返回空内容');
          throw new Error('返回空内容：请检查模型名、接口地址或密钥权限');
        }
        setStatus(id, 'ready', '已连通');
        return { ok: true, msg: '已连通 · ' + text.slice(0, 20) + ' · ' + (Date.now() - t0) + 'ms' };
      });
    }).catch(function (e) {
      timer.done();
      var raw = e.name === 'AbortError' ? '连接超时' : (e.message || '网络错误');
      if (!looksLikeFetchFailure(raw)) {
        setStatus(id, 'error', raw);
        return { ok: false, msg: raw };
      }
      return defer(80, function () {
        var msg = cspBlocked(req.url, 2000)
          ? cspMessage(req.url)
          : '网络不可达或该服务未开放浏览器直连（CORS）';
        setStatus(id, 'error', msg);
        return { ok: false, msg: msg, csp: /CSP/.test(msg) };
      });
    });
  }

  /* 生成表述层 */
  function generate(id, payload) {
    var base = REGISTRY.filter(function (r) { return r.id === id; })[0];
    if (!base || base.type === 'local') return Promise.reject(new Error('本地来源不经过网络'));
    /* 设备端模型：本机推理，不走网络，也不需要密钥 */
    if (base.type === 'device') return generateDevice(payload);
    var c = conf(id);
    if (needsKey(base) && !c.key) return Promise.reject(new Error('未配置密钥'));
    var gate = allow('cloud');
    if (!gate.ok) return Promise.reject(new Error(gate.msg));
    var req = buildRequest(id, payload);
    var t0 = Date.now();
    var timer = withTimeout(payload.timeoutMs || 20000, payload.signal);

    return fetch(req.url, {
      method: 'POST', headers: req.headers, body: JSON.stringify(req.body), signal: timer.signal
    }).then(function (r) {
      timer.done();
      if (!r.ok) {
        return r.text().then(function (t) {
          var msg = 'HTTP ' + r.status;
          if (r.status === 401 || r.status === 403) msg = '密钥无效或无权访问';
          if (r.status === 404) msg = '模型名或地址不正确';
          if (r.status === 429) msg = '触发限流';
          if (r.status >= 500) msg = '服务端错误';
          setStatus(id, 'error', msg);
          var err = httpError(r.status, t);
          err.message = msg + (t ? '：' + t.slice(0, 90) : '');
          err.cls = classifyError(err);
          throw err;
        });
      }
      return r.json().then(function (d) {
        var text = clean(parseResponse(base.shape, d), payload.maxChars);
        if (!text) {
          var empty = new Error('模型返回空内容');
          empty.cls = { kind: 'empty', msg: ERR_KIND.empty, retryable: false };
          throw empty;
        }
        var latency = Date.now() - t0;
        var usage = usageOf(base.shape, d);
        var tk = usage && typeof usage.total === 'number' ? usage.total : 0;
        state.metrics[id] = { latency: latency, chars: text.length, tokens: tk };
        setStatus(id, 'ready', '已连通');
        save();
        return { text: text, latency: latency, tokens: tk, usage: usage };
      });
    }).catch(function (e) {
      timer.done();
      if (e && e.cls) throw e;
      var raw = e && e.name === 'AbortError' ? '请求超时（20s）' : (e && e.message || '网络错误');
      var cls = classifyError(e && e.name === 'AbortError'
        ? { name: 'AbortError', message: raw } : e);
      if (!looksLikeFetchFailure(raw) || cls.kind === 'parse') {
        var err = new Error(raw);
        err.cls = cls;
        throw err;
      }
      return defer(80, function () {
        var blocked = cspBlocked(req.url, 2000);
        var e2 = new Error(blocked ? cspMessage(req.url)
          : '网络不可达或该服务未开放浏览器直连（CORS）');
        e2.cls = blocked
          ? { kind: 'csp', msg: ERR_KIND.csp, retryable: false }
          : { kind: 'network', msg: ERR_KIND.network, retryable: true };
        throw e2;
      });
    });
  }

  /* ---------- 联网检索 ---------- */
  function stripHtml(t) { return SA().stripHtml(t); }
  function shortText(t, n) { return SA().shortText(t, n); }

  /* ---------- 统一错误分类 ---------- */
  var ERR_KIND = {
    network: '网络不可达或跨域被拦',
    cors: '跨域被浏览器拦截',
    /* 与 cors 分开：CSP 是当前页面的策略限制，换一个打开方式即可解决 */
    csp: '被当前页面的 CSP 拦截',
    timeout: '请求超时',
    rate_limit: '触发限流',
    auth: '密钥无效或无权访问',
    /* P0-01：401 与 403 分开。403 是访问被拒绝，不是「密钥无效」。 */
    access_denied: '访问被拒绝（403）',
    notfound: '接口地址或模型名不正确',
    server: '服务端错误',
    parse: '返回内容无法解析',
    stream: '流式响应不可用或已中断',
    empty: '无匹配结果',
    unknown: '未知错误'
  };
  function classifyError(e) {
    /* 已经判定过（例如已识别为 CSP 拦截）就不再按 message 猜一遍 */
    if (e && e.cls && e.cls.kind) return e.cls;
    var msg = (e && e.message) || String(e || '');
    if (e && e.status) {
      if (e.status === 429) return { kind: 'rate_limit', msg: ERR_KIND.rate_limit, retryable: false, status: e.status };
      if (e.status === 401) return { kind: 'auth', msg: ERR_KIND.auth, retryable: false, status: e.status };
      if (e.status === 403) return { kind: 'access_denied', msg: ERR_KIND.access_denied, retryable: false, status: e.status };
      if (e.status === 404) return { kind: 'notfound', msg: ERR_KIND.notfound, retryable: false, status: e.status };
      if (e.status >= 500) return { kind: 'server', msg: ERR_KIND.server, retryable: true, status: e.status };
      return { kind: 'unknown', msg: 'HTTP ' + e.status, retryable: false, status: e.status };
    }
    if (e && e.name === 'AbortError') return { kind: 'timeout', msg: ERR_KIND.timeout, retryable: true };
    /* CORS / 跨域 单独识别：浏览器有时只给 "blocked by CORS policy"，不含 Failed to fetch 关键字 */
    if (/CORS|跨域/i.test(msg)) return { kind: 'cors', msg: ERR_KIND.cors, retryable: true };
    /* 浏览器 CORS 与网络不可达分开记录；两者都不等于「没有结果」。 */
    if (/CORS|Cross-Origin|blocked by CORS policy/i.test(msg)) {
      return { kind: 'cors', msg: 'CORS 阻断（可尝试代理或更换来源）', retryable: false };
    }
    if (/Failed to fetch|NetworkError|Load failed|ERR_|fetch failed/i.test(msg)) {
      var cors = /CORS|跨域/i.test(msg);
      return { kind: cors ? 'cors' : 'network', msg: cors ? ERR_KIND.cors : ERR_KIND.network, retryable: true };
    }
    if (/JSON|parse|Unexpected token/i.test(msg)) return { kind: 'parse', msg: ERR_KIND.parse, retryable: false };
    return { kind: 'unknown', msg: msg || ERR_KIND.unknown, retryable: false };
  }
  /* 统一来源可用性状态：与「证据相关性」完全独立。
   * 服务不可达 / 认证失败 / 无结果 / 有结果 必须分开。 */
  var AVAILABILITY = {
    AVAILABLE: 'AVAILABLE',
    AUTH_REQUIRED: 'AUTH_REQUIRED',
    ACCESS_DENIED: 'ACCESS_DENIED',
    RATE_LIMITED: 'RATE_LIMITED',
    NETWORK_ERROR: 'NETWORK_ERROR',
    TIMEOUT: 'TIMEOUT',
    INVALID_RESPONSE: 'INVALID_RESPONSE',
    NO_RESULTS: 'NO_RESULTS',
    NOT_CONFIGURED: 'NOT_CONFIGURED',
    HTTP_ERROR: 'HTTP_ERROR'
  };
  function availabilityOf(e) {
    if (!e) return AVAILABILITY.NETWORK_ERROR;
    if (e.availability) return e.availability;
    if (e.cls && e.cls.availability) return e.cls.availability;
    var cls = (e.cls && e.cls.kind) ? e.cls : classifyError(e);
    var st = e.status || cls.status || null;
    if (st === 401) return AVAILABILITY.AUTH_REQUIRED;
    if (st === 403) return AVAILABILITY.ACCESS_DENIED;
    if (st === 429) return AVAILABILITY.RATE_LIMITED;
    switch (cls.kind) {
      case 'auth': return st === 403 ? AVAILABILITY.ACCESS_DENIED : AVAILABILITY.AUTH_REQUIRED;
      case 'access_denied': return AVAILABILITY.ACCESS_DENIED;
      case 'rate_limit': return AVAILABILITY.RATE_LIMITED;
      case 'timeout': return AVAILABILITY.TIMEOUT;
      case 'parse': return AVAILABILITY.INVALID_RESPONSE;
      case 'empty':
      case 'notfound': return AVAILABILITY.NO_RESULTS;
      case 'network':
      case 'cors':
      case 'csp': return AVAILABILITY.NETWORK_ERROR;
      case 'server':
      case 'unknown': return AVAILABILITY.HTTP_ERROR;
      default: return AVAILABILITY.NETWORK_ERROR;
    }
  }
  function httpError(status, body) {
    var e = new Error('HTTP ' + status);
    e.status = status;
    e.body = body || '';
    return e;
  }

  /* externalSignal 可选：V2-B R-01/R-02 —— 检索类工具的暂停/超时必须能真正
   * 中止底层 fetch，否则只能停止等待、请求继续消耗配额。 */
  function fetchJSON(url, ms, externalSignal) {
    var timer = withTimeout(ms || 7000, externalSignal);
    return fetch(url, {
      signal: timer.signal, cache: 'no-store',
      headers: { Accept: 'application/json', 'Accept-Language': 'zh-CN,zh;q=0.9' }
    })
      .then(function (r) {
        timer.done();
        if (!r.ok) {
          var ra = r.headers && r.headers.get ? r.headers.get('retry-after') : null;
          return r.text().then(function (t) {
            var he = httpError(r.status, t);
            if (ra) he.retryAfter = ra;
            throw he;
          }, function () {
            var he2 = httpError(r.status, '');
            if (ra) he2.retryAfter = ra;
            throw he2;
          });
        }
        return r.json();
      }).catch(function (e) {
        timer.done();
        /* 检索端点同理：CSP 拦截要单独识别，否则会被当成「网络不可达」 */
        if (!looksLikeFetchFailure(e && e.message)) throw e;
        return defer(80, function () {
          if (cspBlocked(url, 2000)) {
            var ce = new Error(cspMessage(url));
            ce.cls = { kind: 'csp', msg: ERR_KIND.csp, retryable: false };
            ce.csp = true;
            throw ce;
          }
          throw e;
        });
      });
  }

  /* 中文实体 → 英文检索词（NASA / OpenAlex 只认英文）
   * 注意：空查询必须直接返回空串。
   * 之前没有这道防线，'' 会命中星表里 cn 为空的条目（catalog.js 的 Naos），
   * 导致所有检索实际都在搜同一个无关词。 */
  /* 中文实体 → 英文检索词：查询转换位于 core/source-adapters.js。 */
  function enQueryFor(q) { return SA().enQueryFor(q); }

  /* ---------- 各检索端点（全部带 CORS） ----------
   * 统一返回字段（缺项为 null，不省略，便于下游判断「没有」与「未知」）：
   *   title / snippet / excerpt / url / host / date / sourceType / authors / doi / extra
   *   - snippet：展示用，截 180 字
   *   - excerpt：证据用，截 600 字（不再一刀切 180，避免关键内容被截断）
   *   - date：原始发布时间（ISO 字符串或 'YYYY-MM-DD'），无则为 null
   *   - sourceType：paper | encyclopedia | image | database
   */

  /* 条目结构与字段语义（dateKind / version / uncertainty）：
   * 统一由 core/source-adapters.js 维护，Sources 只做网络、缓存与健康。 */
  function blankItem() { return SA().blankItem(); }
  function findUncertainty(text) { return SA().findUncertainty(text); }
  function versionOf(w, doi) { return SA().versionOf(w, doi); }

  /* NASA 图像与视频库：天文专用，ACAO: * */
  function nasaSearch(q, signal) {
    var eq = enQueryFor(q);
    var u = 'https://images-api.nasa.gov/search?q=' + encodeURIComponent(eq) + '&media_type=image';
    return fetchJSON(u, 7000, signal).then(function (d) {
      return SA().normalizeNasa(d, q);
    });
  }

  /* OpenAlex：学术文献，ACAO: * */
  function openAlex(q, signal) {
    var u = 'https://api.openalex.org/works?search=' + encodeURIComponent(enQueryFor(q)) +
      '&per-page=3&mailto=astrum@users.noreply.github.com' +
      (providerConf('openalex').key ? '&api_key=' + encodeURIComponent(providerConf('openalex').key) : '');
    /* 相关度排序的默认行为即可；最新发现类问题由上层按 date 再排 */
    return fetchJSONBackoff(u, 8000, signal).then(function (d) {
      return SA().normalizeOpenAlex(d, q);
    });
  }

  /* Semantic Scholar：学术文献检索，ACAO: * */
  function semanticScholar(q, signal) {
    var eq = enQueryFor(q);
    var u = 'https://api.semanticscholar.org/graph/v1/paper/search?query=' +
      encodeURIComponent(eq) + '&limit=3&fields=title,abstract,year,externalIds,url,authors,publicationDate,openAccessPdf';
    return fetchJSON(u, 8000, signal).catch(function (e) {
      if (e && e.status === 429) {
        /* 匿名调用共享限流池，过载属常态：明确说明并让降级链继续尝试其它端点 */
        var err = new Error('HTTP 429 触发限流（匿名调用共享配额，稍后重试）');
        err.status = 429;
        throw err;
      }
      throw e;
    }).then(function (d) {
      return SA().normalizeS2(d, q);
    });
  }

  /* Crossref：出版社元数据检索，ACAO: *。
   * OpenAlex / Semantic Scholar 的匿名检索池经常 429，Crossref 是当前网络下
   * 仍可用的真实论文来源；只保留期刊/会议/预印本/章节，不把学位论文当论文。 */
  function crossrefText(s) { return SA().crossrefText(s); }
  function crossrefDate(it) { return SA().crossrefDate(it); }
  function crossrefSearch(q, signal) {
    var eq = enQueryFor(q);
    /* 中文查询不发给 Crossref：它只认英文题名/摘要，硬查会返回无关条目。 */
    if (!/^[\x00-\x7F]+$/.test(eq)) return Promise.resolve([]);
    var u = 'https://api.crossref.org/works?query=' + encodeURIComponent(eq) +
      '&rows=8&mailto=astrum@users.noreply.github.com' +
      '&select=title,DOI,URL,author,published,issued,abstract,container-title,type,is-referenced-by-count';
    return fetchJSON(u, 8000, signal).then(function (d) {
      return SA().normalizeCrossref(d);
    });
  }

  /* ---------- 学术 Provider：配置、退避、arXiv、ADS ----------
   * 统一约定：provider 只负责「取回真实条目」，不生成、不补造字段。
   * 失败一律抛出带 cls 的错误，供上层分类与降级。 */
  function providerConf(id) {
    return (state && state.config && state.config[id]) || {};
  }
  function retryAfterMs(ra) {
    if (ra == null || ra === '') return 0;
    var n = Number(ra);
    if (isFinite(n) && n >= 0) return Math.min(n * 1000, 4000);
    var t = Date.parse(String(ra));
    return isFinite(t) ? Math.max(0, Math.min(t - Date.now(), 4000)) : 0;
  }
  /* OpenAlex/S2 匿名池 429 是常态：读 Retry-After 做一次有上限退避，
   * 不无限重试，也不把限流当成「服务不可用」。 */
  function fetchJSONBackoff(url, ms, signal) {
    return fetchJSON(url, ms, signal).catch(function (e) {
      if (!(e && e.status === 429)) throw e;
      return defer(retryAfterMs(e.retryAfter) || 1200, function () {
        return fetchJSON(url, ms, signal);
      });
    });
  }
  function fetchText(url, ms, signal, headers) {
    var timer = withTimeout(ms || 8000, signal);
    return fetch(url, {
      signal: timer.signal, cache: 'no-store',
      headers: Object.assign({ Accept: 'application/atom+xml,text/xml,*/*', 'Accept-Language': 'en' }, headers || {})
    }).then(function (r) {
      timer.done();
      if (!r.ok) {
        return r.text().then(function (t) { throw httpError(r.status, t); },
          function () { throw httpError(r.status, ''); });
      }
      return r.text();
    }).catch(function (e) {
      timer.done();
      /* 与 fetchJSON 一致：CSP 拦截必须单独分类，不能当成普通网络错误。 */
      if (!looksLikeFetchFailure(e && e.message)) throw e;
      return defer(80, function () {
        if (cspBlocked(url, 2000)) {
          var ce = new Error(cspMessage(url));
          ce.cls = { kind: 'csp', msg: ERR_KIND.csp, retryable: false };
          ce.csp = true;
          throw ce;
        }
        throw e;
      });
    });
  }
  function fetchJSONAuth(url, token, ms, signal) {
    var timer = withTimeout(ms || 9000, signal);
    return fetch(url, {
      signal: timer.signal, cache: 'no-store',
      headers: {
        Accept: 'application/json', 'Accept-Language': 'en',
        Authorization: 'Bearer ' + token
      }
    }).then(function (r) {
      timer.done();
      if (!r.ok) return r.text().then(function (t) { throw httpError(r.status, t); },
        function () { throw httpError(r.status, ''); });
      return r.json();
    }).catch(function (e) { timer.done(); throw e; });
  }
  function xmlInner(block, tag) { return SA().xmlInner(block, tag); }

  /* 解析 arXiv Atom XML：实现位于 core/source-adapters.js，入口保持稳定。 */
  function parseArxivXml(xml) { return SA().parseArxivXml(xml); }

  /* arXiv Atom API（无需 Key，浏览器可直连 export.arxiv.org） */
  function arxivSearch(q, signal) {
    var eq = enQueryFor(q);
    if (!eq) return Promise.resolve([]);
    var u = 'https://export.arxiv.org/api/query?search_query=all:' +
      encodeURIComponent(eq) + '&start=0&max_results=3';
    return fetchText(u, 9000, signal, {
      'User-Agent': 'Astrum/1.0 (+https://github.com/zhangmuchangqing/Astrum)'
    }).then(function (xml) {
      return parseArxivXml(xml);
    });
  }

  /* ADS：必须配置 Token；未配置时明确报 auth，而不是伪装成网络失败。 */
  /* ADS Token 只从用户本地配置读取（设置项或 localStorage），不写入仓库/静态文件。
   * 纯静态 GitHub Pages 下若由浏览器直连，Token 会随请求发出；仅适用于用户个人 Token，
   * 生产级共享 Token 必须走服务端代理（见交付报告的安全建议）。 */
  function adsToken() {
    var c = providerConf('ads');
    var t = c.token || c.key || '';
    if (!t) { try { t = root.localStorage.getItem('astrum.ads.token') || ''; } catch (e) { } }
    return String(t || '').trim();
  }
  function adsSearch(q, signal) {
    var token = adsToken();
    if (!token) {
      var ae = new Error('未配置 ADS Token');
      ae.cls = { kind: 'auth', msg: '未配置 ADS Token', retryable: false, availability: AVAILABILITY.NOT_CONFIGURED };
      return Promise.reject(ae);
    }
    var eq = enQueryFor(q);
    if (!eq) return Promise.resolve([]);
    var u = 'https://api.adsabs.harvard.edu/v1/search/query?q=' +
      encodeURIComponent('abs:"' + eq + '"') +
      '&fl=title,abstract,author,year,doi,identifier,pubdate&rows=3';
    return fetchJSONAuth(u, token, 9000, signal).then(function (d) {
      return SA().normalizeAds(d);
    });
  }

  /* ---------- Provider 连通性探针 ----------
   * 用确定存在的 DOI/查询做「服务是否可达」探测，与「检索是否命中」分开。
   * 返回 { state, ok, msg }；state ∈ healthy/rate_limited/unauthorized/
   * forbidden/unreachable/timeout/no_results/unavailable。 */
  var PROBE_DOI = '10.1051/0004-6361/201833910';
  function probeByJSON(url, ms) {
    return fetchJSON(url, ms || 7000).then(function () {
      return { state: 'healthy', ok: true, msg: '服务可用' };
    }).catch(function (e) {
      var cls = e && e.cls ? e.cls : classifyError(e);
      var st = 'unreachable';
      if (cls.kind === 'rate_limit') st = 'rate_limited';
      else if (cls.kind === 'auth') st = 'unauthorized';
      else if (cls.kind === 'timeout') st = 'timeout';
      else if (cls.kind === 'cors' || cls.kind === 'csp') st = 'unreachable';
      return { state: st, ok: false, msg: cls.msg || '不可达' };
    });
  }
  function probeOpenAlex() {
    return probeByJSON('https://api.openalex.org/works/https://doi.org/' + PROBE_DOI + '?select=id,title', 8000);
  }
  function probeCrossref() {
    return probeByJSON('https://api.crossref.org/works/' + PROBE_DOI, 8000);
  }
  function probeS2() {
    return probeByJSON('https://api.semanticscholar.org/graph/v1/paper/DOI:' + PROBE_DOI + '?fields=title', 8000);
  }
  function probeArxiv() {
    return fetchText('https://export.arxiv.org/api/query?search_query=all:Planck&max_results=1', 9000).then(function (xml) {
      return /<entry>/.test(String(xml || ''))
        ? { state: 'healthy', ok: true, msg: '服务可用' }
        : { state: 'no_results', ok: true, msg: '服务可用 · 探测未命中' };
    }).catch(function (e) {
      var cls = e && e.cls ? e.cls : classifyError(e);
      return { state: cls.kind === 'timeout' ? 'timeout' : 'unreachable', ok: false, msg: cls.msg || '不可达' };
    });
  }
  function probeAds() {
    if (!adsToken()) {
      return Promise.resolve({ state: 'unavailable', ok: false, msg: '未配置 ADS Token' });
    }
    return probeByJSON('https://api.adsabs.harvard.edu/v1/search/query?q=*&rows=1', 8000);
  }
  /* 维基百科 Core REST（CORS 回显 origin；部分地区不可达）
   * 超时设 5s：该域名在部分网络下完全不通，过长会拖垮整轮检索预算。 */
  function wikiCore(q, signal) {
    var u = 'https://api.wikimedia.org/core/v1/wikipedia/zh/search/page?q=' +
      encodeURIComponent(q) + '&limit=3';
    return fetchJSON(u, 5000, signal).then(function (d) {
      return SA().normalizeWikiCore(d);
    });
  }

  /* MediaWiki Action API（部分地区不可达；返回 timestamp，可作时效依据） */
  function wikiAction(q, signal) {
    var u = 'https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch=' +
      encodeURIComponent(q) + '&srlimit=3&format=json&origin=*';
    return fetchJSON(u, 5000, signal).then(function (d) {
      return SA().normalizeWikiAction(d);
    });
  }

  function invAbstract(idx) { return SA().invAbstract(idx); }

  /* 检索编排、健康度、缓存与限流已迁到 core/sources-search.js。 */
  var searchStore = null;
  function SS() {
    if (searchStore) return searchStore;
    var mod = root.AstroSourceSearch;
    if (!mod) {
      mod = dep('AstroSourceSearch', './sources-search.js');
    }
    if (!mod || typeof mod.create !== 'function') return null;
    searchStore = mod.create({
      endpoints: ENDPOINT_CHAIN, activeEndpoints: ACTIVE_CHAIN,
      classifyError: classifyError, availabilityOf: availabilityOf,
      adsToken: adsToken, setStatus: setStatus,
      ERR_KIND: ERR_KIND, AVAILABILITY: AVAILABILITY
    });
    return searchStore;
  }
  function allow(kind) { var m = SS(); return m ? m.allow(kind) : { ok: false, msg: '检索模块未加载' }; }
  function search(query) { var m = SS(); return m ? m.search(query) : Promise.reject(new Error('检索模块未加载')); }
  function searchMany(queries, opts) {
    var m = SS();
    return m ? m.searchMany(queries, opts) : Promise.resolve({ items: [], calls: 0, errors: [{ name: 'search', msg: '检索模块未加载' }], truncated: true });
  }
  function diagnose() { var m = SS(); return m ? m.diagnose() : Promise.resolve([]); }

  /* 端点表。types 用于按问题类型挑源（阶段 B1）。
   *   paper       学术文献（含预印本）
   *   encyclopedia 百科
   *   image       机构影像
   * 注意：priority 只决定同一类型内的尝试顺序，不再决定「谁先成功就用谁」。 */
  var ENDPOINT_CHAIN = [
    { id: 'openalex', name: 'OpenAlex', fn: openAlex, probe: probeOpenAlex, kind: '学术文献', types: ['paper'], priority: 1 },
    { id: 'crossref', name: 'Crossref', fn: crossrefSearch, probe: probeCrossref, kind: '学术文献', types: ['paper'], priority: 2 },
    { id: 'nasa', name: 'NASA 图库', fn: nasaSearch, kind: '天文影像', types: ['image'], priority: 2 },
    { id: 'wikimedia', name: '维基百科', fn: wikiCore, kind: '百科条目', types: ['encyclopedia'], priority: 1 },
    { id: 'semanticscholar', name: 'Semantic Scholar', fn: semanticScholar, probe: probeS2, kind: '学术文献', types: ['paper'], priority: 3 },
    { id: 'arxiv', name: 'arXiv', fn: arxivSearch, probe: probeArxiv, kind: '学术文献', types: ['paper'], priority: 3 },
    { id: 'ads', name: 'ADS', fn: adsSearch, probe: probeAds, kind: '学术文献', types: ['paper'], priority: 4, requiresToken: true },
    { id: 'wiki-action', name: '维基百科（备用）', fn: wikiAction, kind: '百科条目', types: ['encyclopedia'], priority: 2 }
  ];

  /* 需要 Token 的 Provider 未配置时直接跳过检索（探针仍会显示 unavailable）。 */
  function providerEnabled(ep) {
    if (!ep) return false;
    if (ep.requiresToken) {
      var c = providerConf(ep.id);
      return !!(c.token || c.key);
    }
    return true;
  }
  var ACTIVE_CHAIN = function () { return ENDPOINT_CHAIN.filter(providerEnabled); };

  function endpointById(id) {
    return ENDPOINT_CHAIN.filter(function (e) { return e.id === id; })[0] || null;
  }

  load();

  /* ============================================================
     V2 P0-A：工具调用协议（纯增量）
     ------------------------------------------------------------
     本段只新增「按供应商构造 tools / 解析 tool_calls」的能力，
     不修改 generate / streamChat / buildRequest / parseResponse 的任何既有行为。
     旧的表述层调用方继续走原路径。
     ============================================================ */

  function baseMetaOf(id) {
    var hit = REGISTRY.filter(function (r) { return r.id === id; })[0];
    return hit || null;
  }

  function shapeOf(id) {
    var b = baseMetaOf(id);
    return b ? (b.shape || 'openai') : 'openai';
  }

  function toolParamsOf(t) { return MP().toolParamsOf(t); }
  /* 供应商工具定义。tools 必须是已映射为供应商合法名称的数组。 */
  function toolDefsPayload(shape, tools) { return MP().toolDefsPayload(shape, tools); }
  function toAnthropicMessages(messages) { return MP().toAnthropicMessages(messages); }
  function toGeminiContents(messages) { return MP().toGeminiContents(messages); }

  /* 在 buildRequest 的 url/headers 基础上替换 body。
   * 供应商协议转换位于 core/model-protocol.js；本函数只提供注册表配置。 */
  function buildToolRequest(id, payload) {
    return MP().buildToolRequest({
      shape: shapeOf(id), conf: conf(id),
      buildRequest: function (p) { return buildRequest(id, p); }
    }, payload);
  }

  function parseToolArgs(raw) { return MP().parseToolArgs(raw); }
  function usageNormalized(u) { return MP().usageNormalized(u); }

  /* 统一响应结构；解析失败必须显式失败，不得当作成功。 */
  function parseRawResponse(id, data) {
    var c = conf(id);
    return MP().parseRawResponse(shapeOf(id), data, { id: id, model: c ? c.model : '' });
  }

  function rawFailure(id, code, message, extra) {
    var c = conf(id);
    return {
      status: code === 'ABORTED' ? 'aborted' : 'failed',
      text: '', toolCalls: [], finishReason: '',
      usage: { promptTokens: null, completionTokens: null, totalTokens: null },
      provider: id, model: c ? c.model : '', requestId: null,
      error: {
        code: code, kind: code, message: String(message || code),
        status: (extra && extra.status) || null,
        retryAfter: (extra && extra.retryAfter) || null,
        retriable: !!(extra && extra.retriable),
        raw: (extra && extra.raw) || ''
      },
      raw: null
    };
  }

  function kindToCode(kind) { return MP().kindToCode(kind); }

  /* 与 generate 并列的原始调用：不因空正文抛错，保留 toolCalls。 */
  function generateRaw(id, payload) {
    payload = payload || {};
    var base = baseMetaOf(id);
    var c = conf(id);
    if (!base) return Promise.resolve(rawFailure(id, 'INVALID_REQUEST', '模型来源不存在'));
    if (base.type !== 'cloud') {
      return Promise.resolve(rawFailure(id, 'INVALID_REQUEST', '该来源不支持工具调用或原始模型调用'));
    }
    if (needsKey(base) && !c.key) return Promise.resolve(rawFailure(id, 'AUTH_ERROR', '未配置密钥'));
    var gate = allow('cloud');
    if (!gate.ok) return Promise.resolve(rawFailure(id, 'RATE_LIMITED', gate.msg));
    if (payload.signal && payload.signal.aborted) {
      return Promise.resolve(rawFailure(id, 'ABORTED', '已取消'));
    }

    var req;
    try { req = buildToolRequest(id, payload); }
    catch (e) { return Promise.resolve(rawFailure(id, 'INVALID_REQUEST', e && e.message || '请求构造失败')); }

    var t0 = Date.now();
    var timer = withTimeout(payload.timeoutMs || 60000, payload.signal);

    return fetch(req.url, {
      method: 'POST', headers: req.headers, body: JSON.stringify(req.body), signal: timer.signal
    }).then(function (r) {
      timer.done();
      if (!r.ok) {
        return r.text().then(function (t) {
          var e = httpError(r.status, t);
          var cls = classifyError(e);
          var msg = cls.msg || ('HTTP ' + r.status);
          setStatus(id, 'error', msg);
          return rawFailure(id, kindToCode(cls.kind), msg + (t ? '：' + String(t).slice(0, 90) : ''), {
            status: r.status, retryAfter: cls.retryAfter,
            retriable: (['network', 'timeout', 'rate_limit', 'server'].indexOf(cls.kind) >= 0),
            raw: t
          });
        }, function () {
          return rawFailure(id, 'PROVIDER_ERROR', 'HTTP ' + r.status, { status: r.status, retriable: true });
        });
      }
      return r.json().then(function (d) {
        var out = parseRawResponse(id, d);
        out.latency = Date.now() - t0;
        if (out.status === 'completed') {
          state.metrics[id] = {
            latency: out.latency, chars: out.text.length,
            tokens: (out.usage && out.usage.totalTokens) || 0
          };
          setStatus(id, 'ready', '已连通');
          save();
        }
        return out;
      }, function () {
        return rawFailure(id, 'INVALID_RESPONSE', '返回内容无法解析为 JSON');
      });
    }).catch(function (e) {
      timer.done();
      var aborted = !!(payload.signal && payload.signal.aborted);
      if (aborted) return rawFailure(id, 'ABORTED', '已取消');
      if (e && e.name === 'AbortError') {
        return rawFailure(id, 'TIMEOUT', '请求超时', { retriable: true });
      }
      var cls = classifyError(e);
      return rawFailure(id, kindToCode(cls.kind), (e && e.message) || '网络错误', {
        retriable: (['network', 'timeout', 'rate_limit', 'server'].indexOf(cls.kind) >= 0)
      });
    });
  }

  root.Sources = {
    list: list, cloudProviders: cloudProviders, conf: conf, setConfig: setConfig, statusOf: statusOf,
    test: test, generate: generate,
    /* V2 P0-A：工具调用协议（增量；旧路径不受影响） */
    shapeOf: shapeOf, toolDefsPayload: toolDefsPayload, buildToolRequest: buildToolRequest,
    parseRawResponse: parseRawResponse, generateRaw: generateRaw,
    /* V1.11：流式入口与能力判断（不改变 generate 契约） */
    streamChat: streamChat, streamCapable: streamCapable, buildStreamRequest: buildStreamRequest,
    metrics: function (id) { return state.metrics[id] || null; },
    hasKey: function (id) { var c = conf(id); return !!(c && c.key); },
    /* P2 #6：统一的密钥字段探测（导出/诊断共用单一来源，避免窄正则漏检）。 */
    hasSecretField: function (text) {
      var s;
      if (typeof text === 'string') s = text;
      else { try { s = JSON.stringify(text); } catch (e) { return true; } }
      return /"(key|apiKey|api_key|token|authorization|secret|password)"\s*:/i.test(s || '');
    },
    maskKey: function (id) {
      var c = conf(id);
      if (!c || !c.key) return '';
      var k = c.key;
      return k.length <= 8 ? '••••' + k.slice(-2) : '••••••••' + k.slice(-4);
    },
    limits: SS() ? SS().limits : {},
    /* V1.14：暴露纯文本清理，供输出质量测试核对“不截断/保留段落”。 */
    cleanText: clean,
    health: function () { var m = SS(); return m ? m.healthReport() : []; },
    errorKinds: ERR_KIND,
    availabilityOf: availabilityOf,
    AVAILABILITY: AVAILABILITY,
    parseArxivXml: parseArxivXml,
    openAlex: openAlex,
    fetchJSONBackoff: fetchJSONBackoff,
    retryAfterMs: retryAfterMs,
    resetHealth: function () { var m = SS(); if (m) m.resetHealth(); },
    adsSearch: adsSearch,
    adsToken: adsToken,
    maskSecret: function (t) { t = String(t || ''); return t ? t.slice(0, 4) + '***' : ''; },
    classifyError: classifyError,
    clearSearchCache: function () { var m = SS(); if (m) m.clearCache(); },
    search: search, diagnose: diagnose, setStatus: setStatus, enQueryFor: enQueryFor,
    /* 设备端模型 */
    probeDevice: probeDevice, hasDeviceAI: hasDeviceAI,
    /* CSP 诊断：供界面判断「是不是宿主限制了外连」 */
    cspState: function () { return { hits: Object.keys(CSP_HITS), last: CSP_LAST }; },
    cspBlocked: cspBlocked,
    /* 多源聚合与端点信息，供 research.js 使用 */
    searchMany: searchMany, endpoints: ENDPOINT_CHAIN, endpointById: endpointById,
    healthOf: function (id) { var m = SS(); return m ? m.health(id) : {}; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
