/* ASTRUM · 运行模式与附件状态投影（纯展示，不参与路由/执行）
 *
 * 严格区分三类事实：
 *   configured —— 当前配置允许哪些能力（不代表本次使用）
 *   planned    —— 路由与条件已确定后的本次计划（尚未实际执行）
 *   actual     —— 答案/事件中已经留下的真实执行证据
 * 本模块不修改 TaskState/Answer，不发起任何请求，不新增状态源。 */
(function (root) {
  'use strict';

  var ATT_STATUS_LABEL = {
    parsing: '解析中（本机）',
    ready: '解析成功（本机）',
    partial: '部分成功（本机）',
    unsupported: '暂不支持解析',
    unparsed: '暂不支持解析',
    'too-large': '超出上限',
    error: '解析失败'
  };

  function isModelSource(type) {
    return type === 'cloud' || type === 'device';
  }

  /* T1：当前配置能做什么 */
  function configured(input) {
    input = input || {};
    var src = input.source || {};
    var type = src.type || 'local';
    var offline = input.networkDisabled === true;
    var modelConfigured = isModelSource(type);
    var modelAvailable = modelConfigured && input.modelAvailable === true;
    return {
      local: true,
      knowledge: true,
      online: {
        configured: type === 'web',
        available: type === 'web' && !offline
      },
      model: {
        configured: modelConfigured,
        available: modelAvailable,
        name: src.name || '',
        vision: src.vision === true
      },
      agent: {
        configured: input.agentRuntime === true,
        available: input.agentRuntime === true && input.agentReady === true
      },
      planner: {
        configured: input.llmPlanner === true,
        available: input.llmPlanner === true && input.agentReady === true
      },
      offline: offline,
      mode: input.mode === 'compare' ? 'compare' : 'single'
    };
  }

  /* T1：本次计划采用哪些路径（由路由与能力条件确定，不代表已执行） */
  function planned(input) {
    input = input || {};
    var c = configured(input);
    var route = input.route || null;
    var mode = c.mode;
    var control = input.control === true;
    var research = !!(route && (route.mode === 'research' ||
      (route.signals && (route.signals.research || route.signals.targetParam))));
    var online = mode === 'compare' || c.online.configured || research;
    var model = mode === 'compare' ? input.readyCloud === true : c.model.available;
    var agent = control && c.agent.configured && c.agent.available;
    var planner = control && c.planner.configured && c.planner.available;
    return {
      kind: mode,
      control: control,
      local: true,
      knowledge: true,
      online: {
        planned: online,
        available: !c.offline,
        reason: online ? (c.offline ? '网络离线，联网检索可能失败' : '') : '本次问题不需要外部检索'
      },
      model: {
        planned: model,
        configured: c.model.configured,
        available: c.model.available,
        reason: model ? '' : (c.model.configured ? '模型来源未就绪或缺密钥' : '当前来源不调用模型')
      },
      agent: {
        planned: agent,
        configured: c.agent.configured,
        reason: agent ? '' : (c.agent.configured ? '本次路由不进入 Agent 执行链或缺少可用模型' : '未开启')
      },
      planner: {
        planned: planner,
        configured: c.planner.configured,
        reason: planner ? '' : (c.planner.configured ? '本次路由不进入规划步骤或缺少可用模型' : '未开启')
      },
      cancelable: control,
      cancelNote: control ? '可取消：当前步骤收尾前显示取消中，确认后显示已取消' : '当前路径不提供中途取消，需等待本次请求返回',
      fallbackLocal: true,
      fallbackNote: '外部来源或模型失败时保留本地知识与证据链结论，并在结果中标注'
    };
  }

  /* T2：单个附件的真实状态与数据去向（当前配置下的条件式说明） */
  function attachmentView(item, opts) {
    item = item || {};
    opts = opts || {};
    var status = item.status || 'parsing';
    var statusKey = ATT_STATUS_LABEL[status] ? status : 'error';
    var kind = item.kind || 'other';
    var srcType = opts.sourceType || 'local';
    var modelSource = isModelSource(srcType);
    var vision = opts.sourceVision === true;
    var summary = [];
    if (item.sizeText) summary.push(item.sizeText);
    if (kind === 'image' && item.width && item.height) summary.push(item.width + '×' + item.height);
    var chars = (item.chars != null) ? item.chars : (item.text ? item.text.length : null);
    if (kind === 'text' && chars != null) summary.push(chars + ' 字');
    if (kind === 'paper' && item.paper && item.paper.ok && item.paper.pageCount) summary.push(item.paper.pageCount + ' 页');
    if (kind === 'fits' && item.fits && item.fits.hasCoords) summary.push('含可解析坐标');

    var modelUseKey;
    var maySend = false;
    if (!modelSource) {
      modelUseKey = '当前未选择云端/设备模型：内容仅在本机使用，不会发送给模型';
    } else if (status === 'error' || status === 'too-large' || status === 'unparsed' || status === 'unsupported' || status === 'parsing') {
      modelUseKey = status === 'parsing'
        ? '解析完成前不会发送给模型'
        : '未成功解析的内容不会发送给模型';
    } else if (kind === 'text' || kind === 'paper') {
      maySend = true;
      modelUseKey = '可能随本次模型请求发送摘要（每次请求独立决定）';
    } else if (kind === 'image') {
      if (vision) {
        maySend = true;
        modelUseKey = '可能作为图像输入随本次模型请求发送';
      } else {
        modelUseKey = '当前模型来源不支持图像输入，图片仅在本机预览，不会发送';
      }
    } else if (kind === 'fits') {
      modelUseKey = '仅在本机解析为坐标/事实，不会作为附件发送给模型';
    } else {
      modelUseKey = '仅作记录，不会发送给模型';
    }

    return {
      id: item.id || '',
      name: item.name || '未命名',
      kind: kind,
      status: statusKey,
      statusKey: statusKey,
      statusLabelKey: ATT_STATUS_LABEL[statusKey],
      note: item.note || '',
      summary: summary.join(' · '),
      localOnly: !maySend,
      maySendToModel: maySend,
      modelUseKey: modelUseKey,
      canContinueWithout: !(status === 'ready' || status === 'partial')
    };
  }

  /* 实际执行：只读取答案里已有的真实字段 */
  function actual(input) {
    input = input || {};
    var ans = input.answer || {};
    var meta = ans.meta || {};
    var rows = (meta.sourcePlan && Array.isArray(meta.sourcePlan.rows)) ? meta.sourcePlan.rows : [];
    function rowStatus(key) {
      var r = rows.filter(function (x) { return x && x.key === key; })[0];
      return r ? r.status : null;
    }
    var exec = meta.execution || null;
    var ce = meta.cloudExpression || null;
    var le = meta.llmExecution || null;
    var extStatus = rowStatus('external');
    var external = {
      recorded: extStatus != null,
      status: extStatus || (exec ? 'skipped' : 'not-recorded'),
      attempted: extStatus === 'ok' || extStatus === 'partial' || extStatus === 'failed'
    };
    var model = { recorded: !!(ce || le), status: 'not-used', requested: false, sourceId: '', fallback: false };
    if (ce) {
      model.requested = true;
      model.sourceId = ce.sourceId || '';
      model.status = ce.code === 'ok' ? 'ok' : ce.code === 'cancelled' ? 'cancelled' : 'failed';
      model.fallback = !!ce.fallback;
    } else if (le) {
      model.requested = le.requestStatus === 'sent';
      model.sourceId = le.provider || '';
      model.status = le.responseStatus === 'ok' ? 'ok'
        : le.responseStatus === 'not_requested' ? 'not-used'
          : le.responseStatus === 'aborted' ? 'cancelled' : 'failed';
    }
    var executedAgents = (exec && Array.isArray(exec.executedAgents)) ? exec.executedAgents : [];
    var planner = { recorded: false, source: null };
    if (exec && exec.planner) {
      planner.recorded = true;
      planner.source = exec.planner.source === 'llm' ? 'llm' : 'template';
    }
    var req = meta.attachmentsRequest || null;
    var attSent = { recorded: !!req, status: req && req.status ? req.status : 'not-recorded', names: [] };
    if (req) {
      attSent.names = (req.texts || []).concat(req.images || []);
    }
    var fallback = !!((ce && ce.fallback) || (le && le.responseStatus && le.responseStatus !== 'ok' && le.responseStatus !== 'not_requested') ||
      external.status === 'failed' || external.status === 'partial');
    return {
      external: external,
      user: { status: rowStatus('user') || 'none' },
      system: { status: rowStatus('system') || (rows.length ? 'miss' : 'not-recorded') },
      model: model,
      agent: {
        configured: input.agentRuntime === true,
        runtimeEnabled: !!(exec && exec.runtimeEnabled),
        used: executedAgents.length > 0,
        agents: executedAgents.slice(),
        mode: exec ? (exec.mode || '') : ''
      },
      planner: planner,
      attachments: attSent,
      fallback: fallback
    };
  }

  root.AstroRunModeView = {
    configured: configured,
    planned: planned,
    attachmentView: attachmentView,
    actual: actual,
    ATT_STATUS_LABEL: ATT_STATUS_LABEL
  };
})(typeof window !== 'undefined' ? window : globalThis);
