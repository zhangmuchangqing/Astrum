/* ASTRUM · 设置页分区渲染器
 *
 * 从 core/app.js 的 renderSettings 中拆出的三个大分区：
 *   来源与模型（buildProviderSection）
 *   数据与档案（buildDataSection）
 *   运行状态（buildDiagnosticsSection，仅 ?debug=1）
 *
 * 约定：
 *  - 每个构建函数返回 [{ title, node }]，由 app 层登记到设置分类；
 *  - 不读 app.js 闭包变量：i18n、esc、来源服务、当前配置与保存回调全部经 ctx 注入；
 *  - 不校验数据（校验在 AstroSettingsModel）、不直接持久化（经 ctx.persist）；
 *  - 表单 id/name、CSS 类与事件绑定保持原样。
 */
(function (root) {
  'use strict';

  var KEY_NOTE = '密钥仅保存在本机浏览器，不会上传。智谱、DeepSeek、Moonshot、通义等支持浏览器直连，可直接使用；' +
    'OpenAI 等不提供 CORS 的服务才需要自建代理地址。若提示「被当前页面的 CSP 拦截」，说明宿主限制了外连，请换独立浏览器标签打开本站。';

  /* ---------- 来源卡片 ---------- */
  function buildSourceCards(ctx) {
    var el = ctx.el, esc = ctx.esc, L = ctx.L, S = ctx.S;
    var srcGroup = el('div', 'group');
    srcGroup.appendChild(el('div', 'note-box', L(KEY_NOTE)));
    S.list().forEach(function (src) {
      if (src.type === 'local') {
        var row = el('div', 'provider-card');
        row.innerHTML = '<div class="pc-head"><span class="av" style="background:' + src.dot + '">' + esc(ctx.initials(src)) + '</span>' +
          '<span class="pc-name">' + esc(src.name) + '</span><span class="pc-model">离线内核</span></div>' +
          '<div class="pc-foot"><span class="pc-status ok">可用 · 无需配置</span>' +
          (src.id === 'local' ? '<button class="btn-tiny" data-use="' + src.id + '">设为默认</button>' : '') + '</div>';
        srcGroup.appendChild(row);
        return;
      }
      if (src.type === 'web') {
        var wrow = el('div', 'provider-card');
        wrow.innerHTML = '<div class="pc-head"><span class="av" style="background:' + src.dot + '">' + esc(ctx.initials(src)) + '</span>' +
          '<span class="pc-name">' + esc(src.name) + '</span><span class="pc-model">NASA / OpenAlex / Semantic Scholar / Wikimedia</span></div>' +
          '<div class="setup"><div class="cap">工作方式</div><ol>' +
          '<li>并行向 NASA 图库、OpenAlex、Semantic Scholar 与维基百科等开放接口检索与问题相关的条目，取标题与摘要</li>' +
          '<li>结果作为「检索结果」并入答案，附原文链接；谁先返回可用结果就用谁</li>' +
          '<li>不可达时自动回退本地索引，并在答案中标注「本地索引」</li>' +
          '<li>事实层（星历与知识库）不受检索影响</li>' +
          '<li>若全部端点失败，通常是当前网络无法访问这些境外接口——点「检测连通」可看到每个端点的失败原因</li>' +
          '<li>Semantic Scholar 匿名调用有共享限流，出现 HTTP 429 属正常现象，可稍后重试</li></ol></div>' +
          '<div class="diag"></div>' +
          '<div class="pc-foot"><span class="pc-status ' + ctx.statusTone(src.status) + '">' + esc(src.status.msg) + '</span>' +
          '<button class="btn-tiny" data-webcheck="1">检测连通</button>' +
          '<button class="btn-tiny dark" data-use="' + src.id + '">设为默认</button></div>';
        srcGroup.appendChild(wrow);
        return;
      }
    });
    return srcGroup;
  }

  /* 模型选择器：下拉 + 自定义输入 */
  function buildModelField(ctx, cur, conf, panel) {
    var el = ctx.el, esc = ctx.esc, S = ctx.S, model = ctx.model;
    var mrow = el('div', 'kvline');
    var models = cur.models || [];
    var isPreset = models.indexOf(conf.model) >= 0;
    mrow.innerHTML = '<span>模型版本</span>';
    var msel = el('select', 'mp-select');
    models.forEach(function (m) {
      var o = el('option', '', m);
      if (m === conf.model) o.selected = true;
      msel.appendChild(o);
    });
    var oCustom = el('option', '', '自定义模型名…');
    if (!isPreset && conf.model) oCustom.selected = true;
    else if (!models.length) oCustom.selected = true;
    msel.appendChild(oCustom);
    var minp = el('input', 'mp-custom');
    minp.type = 'text';
    minp.value = isPreset ? '' : (conf.model || '');
    minp.placeholder = '填写该服务商的模型 ID';
    minp.style.display = (isPreset && models.length) ? 'none' : '';
    msel.addEventListener('change', function () {
      if (msel.value === '自定义模型名…') {
        minp.style.display = '';
        minp.focus();
      } else {
        minp.style.display = 'none';
        minp.value = '';
        /* 就地保存，不重绘面板：重绘会换掉用户正要点的「测试连接」 */
        S.setConfig(cur.id, model.normalizePatch({ model: msel.value }).value);
      }
    });
    minp.addEventListener('change', function () {
      S.setConfig(cur.id, model.normalizePatch({ model: minp.value }).value);
    });
    mrow.appendChild(msel);
    mrow.appendChild(minp);
    panel.appendChild(mrow);
  }

  /* 密钥输入：只更新本行，不重绘面板 */
  function buildKeyField(ctx, cur, conf, panel) {
    var el = ctx.el, S = ctx.S, model = ctx.model;
    var krow = el('div', 'kvline');
    krow.innerHTML = '<span>API Key</span>';
    var kinp = el('input', 'mp-input');
    kinp.type = 'password';
    kinp.value = '';
    var kclr = el('button', 'mini-btn wide-btn', '清除');

    /* 只更新这一个小区域，不重绘整个面板 ——
     * 否则输入框失焦触发 change 时会把「测试连接」按钮换掉，
     * 用户紧接着的那次点击就落空了，表现为「密钥配不上」。 */
    function refreshKeyUI() {
      kinp.placeholder = conf.key
        ? ('已保存 ' + model.maskKey(conf.key) + '（留空则不改动）')
        : '粘贴密钥（仅存本机）';
      kclr.disabled = !conf.key;
      kclr.style.opacity = conf.key ? '' : '0.45';
    }
    kinp.addEventListener('change', function () {
      var v = model.normalizePatch({ key: kinp.value }).value.key;
      if (!v) return;
      S.setConfig(cur.id, { key: v });
      conf = S.conf(cur.id);
      kinp.value = '';
      refreshKeyUI();
      ctx.toast('密钥已保存到本机（显示时仅保留末 4 位）');
    });
    kclr.addEventListener('click', function () {
      S.setConfig(cur.id, { key: '' });
      conf = S.conf(cur.id);
      refreshKeyUI();
      ctx.toast('已清除该来源的密钥');
    });
    krow.appendChild(kinp);
    krow.appendChild(kclr);
    refreshKeyUI();
    panel.appendChild(krow);
  }

  function buildEndpointField(ctx, cur, conf, panel) {
    var el = ctx.el, S = ctx.S, model = ctx.model;
    var erow = el('div', 'kvline');
    erow.innerHTML = '<span>Base URL</span>';
    var einp = el('input', 'mp-input');
    einp.type = 'text';
    einp.value = conf.endpoint;
    einp.placeholder = '接口地址（含 /chat/completions 或等价端点）';
    einp.addEventListener('change', function () {
      S.setConfig(cur.id, model.normalizePatch({ endpoint: einp.value }).value);
    });
    erow.appendChild(einp);
    panel.appendChild(erow);
  }

  function buildTemperatureField(ctx, cur, conf, panel) {
    var el = ctx.el, S = ctx.S, model = ctx.model;
    var trow = el('div', 'kvline');
    trow.innerHTML = '<span>温度</span>';
    var twrap = el('div', 'mp-range');
    var trng = el('input', 'mp-range-input');
    trng.type = 'range'; trng.min = '0'; trng.max = '2'; trng.step = '0.1';
    trng.value = String(conf.temperature);
    var tval = el('span', 'mp-range-val', conf.temperature.toFixed(1));
    trng.addEventListener('input', function () {
      tval.textContent = (+trng.value).toFixed(1);
    });
    trng.addEventListener('change', function () {
      S.setConfig(cur.id, model.normalizePatch({ temperature: +trng.value }).value);
    });
    twrap.appendChild(trng); twrap.appendChild(tval);
    trow.appendChild(twrap);
    panel.appendChild(trow);
  }

  function buildMaxTokensField(ctx, cur, conf, panel) {
    var el = ctx.el, S = ctx.S, model = ctx.model;
    var grow = el('div', 'kvline');
    grow.innerHTML = '<span>最大输出</span>';
    var ginp = el('input', 'mp-input mp-narrow');
    ginp.type = 'number'; ginp.min = '32'; ginp.max = '4000'; ginp.step = '16';
    ginp.value = String(conf.maxTokens);
    ginp.addEventListener('change', function () {
      S.setConfig(cur.id, model.normalizePatch({ maxTokens: ginp.value }).value);
    });
    grow.appendChild(ginp);
    grow.appendChild(el('span', 'mp-unit', 'tokens · 输出段落长度上限'));
    panel.appendChild(grow);
  }

  function buildSteps(ctx, cur, panel) {
    var el = ctx.el, esc = ctx.esc;
    if (!cur.steps || !cur.steps.length) return;
    var det = el('details', 'mp-steps');
    det.innerHTML = '<summary>配置步骤</summary><ol>' +
      cur.steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') +
      (cur.console ? '<li>密钥创建入口：<a href="' + esc(cur.console) + '" target="_blank" rel="noopener">' + esc(String(cur.console).replace('https://', '')) + '</a></li>' : '') +
      '</ol>';
    panel.appendChild(det);
  }

  function buildCloudFoot(ctx, cur, panel) {
    var el = ctx.el, esc = ctx.esc, S = ctx.S, state = ctx.state;
    var foot = el('div', 'pc-foot');
    foot.innerHTML = '<span class="pc-status ' + ctx.statusTone(cur.status) + '">' + esc(cur.status.msg) + '</span>';
    var btnTest = el('button', 'btn-tiny', '测试连接');
    btnTest.addEventListener('click', function () {
      btnTest.textContent = '测试中…'; btnTest.disabled = true;
      S.test(cur.id).then(function (r) {
        btnTest.textContent = '测试连接'; btnTest.disabled = false;
        ctx.renderSources(); ctx.renderSettings();
        ctx.toast(r.ok ? '连接成功：{0}' : '连接失败：{0}', r.msg);
      });
    });
    var btnUse = el('button', 'btn-tiny dark', state.settings.sourceId === cur.id ? '当前默认' : '设为默认');
    if (state.settings.sourceId !== cur.id) {
      btnUse.addEventListener('click', function () {
        state.settings.sourceId = cur.id;
        ctx.persist(); ctx.renderSources(); ctx.renderSettings();
        ctx.toast('已切换默认来源：{0}', cur.name);
      });
    }
    foot.appendChild(btnTest);
    foot.appendChild(btnUse);
    panel.appendChild(foot);
  }

  /* ---------- 云端模型 · 统一配置 ---------- */
  function buildCloudPanel(ctx) {
    var el = ctx.el, esc = ctx.esc, S = ctx.S, state = ctx.state;
    var modelProvider = ctx.modelProvider;

    var cloud = S.cloudProviders();
    if (!modelProvider || !cloud.some(function (c) { return c.id === modelProvider; })) {
      modelProvider = (state.settings.sourceId && cloud.some(function (c) { return c.id === state.settings.sourceId; }))
        ? state.settings.sourceId : cloud[0].id;
      ctx.setModelProvider(modelProvider);
    }
    var cur = cloud.filter(function (c) { return c.id === modelProvider; })[0];

    var modelGroup = el('div', 'group');
    modelGroup.appendChild(el('div', 'note-box', '先选供应商，再填该供应商需要的参数。所有密钥只保存在本机浏览器，切换供应商不会丢失已填配置。'));

    /* 供应商选择器 */
    var picker = el('div', 'mp-picker');
    var chips = el('div', 'mp-chips');
    cloud.forEach(function (p) {
      var st = p.status.state;
      var tone = st === 'ready' ? 'ok' : st === 'error' ? 'err' : (p.hasKey ? 'warn' : '');
      var b = el('button', 'mp-chip' + (p.id === modelProvider ? ' on' : ''));
      b.innerHTML = '<span class="mp-dot" style="background:' + p.dot + '"></span>' +
        '<b>' + esc(p.name) + '</b><span class="mp-state ' + tone + '">' + esc(p.status.msg) + '</span>';
      b.addEventListener('click', function () { ctx.setModelProvider(p.id); ctx.renderSettings(); });
      chips.appendChild(b);
    });
    picker.appendChild(chips);
    modelGroup.appendChild(picker);

    /* 动态参数面板 */
    var conf = S.conf(cur.id);
    var fields = cur.fields || ['key', 'endpoint', 'model', 'temperature', 'maxTokens'];
    var panel = el('div', 'mp-panel');
    panel.innerHTML =
      '<div class="mp-head"><span class="av" style="background:' + cur.dot + '">' + esc(ctx.initials(cur)) + '</span>' +
      '<div><b>' + esc(cur.name) + '</b><span class="mp-vendor">' + esc(cur.vendor) + ' · ' + esc(cur.desc) + '</span></div>' +
      '<span class="pc-status ' + ctx.statusTone(cur.status) + '">' + esc(cur.status.msg) + '</span></div>' +
      '<div class="mp-caps">' + (cur.caps || []).map(function (c) { return '<span class="mp-cap">' + esc(c) + '</span>'; }).join('') + '</div>';

    if (fields.indexOf('model') >= 0) buildModelField(ctx, cur, conf, panel);
    if (fields.indexOf('key') >= 0) buildKeyField(ctx, cur, conf, panel);
    if (fields.indexOf('endpoint') >= 0) buildEndpointField(ctx, cur, conf, panel);
    if (fields.indexOf('temperature') >= 0) buildTemperatureField(ctx, cur, conf, panel);
    if (fields.indexOf('maxTokens') >= 0) buildMaxTokensField(ctx, cur, conf, panel);
    buildSteps(ctx, cur, panel);
    buildCloudFoot(ctx, cur, panel);
    modelGroup.appendChild(panel);
    return modelGroup;
  }

  /* 本地/检索卡片的事件 */
  function bindSourceCardEvents(ctx, srcGroup) {
    var state = ctx.state, esc = ctx.esc, S = ctx.S;
    ctx.$$('[data-use]', srcGroup).forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.settings.sourceId = btn.dataset.use;
        ctx.persist(); ctx.renderSources(); ctx.renderSettings(); ctx.toast('已切换默认来源');
      });
    });
    ctx.$$('[data-webcheck]', srcGroup).forEach(function (btn) {
      btn.addEventListener('click', function () {
        btn.textContent = '检测中…'; btn.disabled = true;
        var box = btn.closest('.provider-card').querySelector('.diag');
        S.diagnose().then(function (list) {
          btn.textContent = '检测连通'; btn.disabled = false;
          ctx.renderSources();
          if (box) {
            box.innerHTML = '<div class="cap">端点状态</div>' + list.map(function (d) {
              var tone = d.state === 'ok' ? 'ok' : (d.state === 'cooling' ? 'warn' : 'err');
              var mark = d.state === 'ok' ? '✓' : (d.state === 'cooling' ? '⏸' : '✕');
              return '<div class="diag-row"><span class="' + tone + '">' + mark + '</span>' +
                '<b>' + esc(d.name) + '</b><em>' + esc(d.msg) + ' · ' + d.ms + 'ms</em></div>';
            }).join('');
          }
          var okCount = list.filter(function (d) { return d.state === 'ok'; }).length;
          ctx.toast(okCount ? '可用端点 {0} / {1}' : '全部端点不可达，将使用本地索引', okCount, list.length);
        });
      });
    });
  }

  function buildProviderSection(ctx) {
    var srcGroup = buildSourceCards(ctx);
    bindSourceCardEvents(ctx, srcGroup);
    return [
      { title: '来源与密钥', node: srcGroup },
      { title: '云端模型 · 统一配置', node: buildCloudPanel(ctx) }
    ];
  }

  /* ---------- 数据与核验 ---------- */
  function buildAuditGroup(ctx) {
    var el = ctx.el, esc = ctx.esc;
    var dataGroup = el('div', 'group');
    var stamp = el('div', 'set-row');
    stamp.innerHTML = '<div class="txt"><div class="t">核验日期</div><div class="d">数值来自论文或机构发布，未采用二手转述</div></div>' +
      '<div class="ctl"><span class="st st-established">2026-10</span></div>';
    dataGroup.appendChild(stamp);
    [['Planck Collaboration 2018, A&A 641, A6', '宇宙学参数'],
    ['GRAVITY Collaboration 2022, A&A 657, L12', '人马座 A* 质量'],
    ['EHT Collaboration 2019, ApJL 875, L1', 'M87* 阴影与质量'],
    ['DESI Collaboration 2025, PRD 112, 083515', '暗能量演化约束'],
    ['NASA Exoplanet Archive（2026-08-20）', '系外行星 6,354 颗'],
    ['GeoNames（2026-10-22）', '全球 779 个地点坐标与时区'],
    ['Bright Star Catalogue 5th Rev. Ed.（NASA HEASARC 修订版）', '恒星位置与 B-V／光谱型 · 美国政府作品（公有领域）'],
    ['NASA SVS Deep Star Maps 2020', '银河背景纹理 · 公有领域（NASA/Goddard SVS，Ernie Wright）'],
    ['Solar System Scope', '行星与月球等距贴图 · CC BY 4.0（solarsystemscope.com/textures）'],
    ['IMO / NASA Eclipse', '流星雨与日月食年度表']].forEach(function (x) {
      var row = el('div', 'row-item');
      row.innerHTML = '<div class="top"><span class="n" style="font-size:11.5px">' + esc(x[0]) + '</span></div><div class="tx">' + esc(x[1]) + '</div>';
      dataGroup.appendChild(row);
    });
    dataGroup.appendChild(el('div', 'note-box',
      '恒星颜色由 B-V 色指数或光谱型近似换算，用于区分冷暖色调，并非肉眼实景颜色；银河为深空摄影合成，亮度经过压缩以适配屏幕。'));
    var tools = el('div', 'ed-actions');
    var exp = el('button', 'btn-ghost', '导出配置（不含对话与密钥）');
    exp.addEventListener('click', ctx.exportAll);
    var planCsv = el('button', 'btn-ghost', '导出观测计划（CSV）');
    planCsv.addEventListener('click', ctx.exportPlanCsv);
    var imp = el('button', 'btn-ghost', '导入配置');
    var file = document.createElement('input');
    file.type = 'file'; file.accept = '.json'; file.style.display = 'none';
    file.addEventListener('change', function () { if (file.files[0]) ctx.importAll(file.files[0]); });
    imp.addEventListener('click', function () { file.click(); });
    var reset = el('button', 'btn-danger', '恢复默认');
    reset.addEventListener('click', function () { ctx.resetSettings(); });
    tools.appendChild(exp); tools.appendChild(planCsv); tools.appendChild(imp); tools.appendChild(reset); tools.appendChild(file);
    dataGroup.appendChild(tools);
    return dataGroup;
  }

  function runtimeRow(ctx, label, value, ok) {
    var el = ctx.el, esc = ctx.esc, L = ctx.L;
    var r = el('div', 'set-row');
    r.innerHTML = '<div class="txt"><div class="t">' + esc(L(label)) + '</div><div class="d">' + esc(value) + '</div></div>' +
      '<div class="ctl"><span class="st ' + (ok ? 'st-established' : '') + '">' + esc(L(ok ? '正常' : '注意')) + '</span></div>';
    return r;
  }

  function buildRuntimeSwitch(ctx, rt) {
    var state = ctx.state;
    rt.appendChild(ctx.switchRow('Agent 执行链', '持久化开关；地址参数 ?agentRuntime=0/1 优先',
      state.settings.agentRuntime === true, function (v) {
        state.settings.agentRuntime = v;
        ctx.persist();
        ctx.applyRuntime();
        ctx.renderSettings();
      }));
  }

  function buildRuntimeDiagBox(ctx, rt) {
    var el = ctx.el, L = ctx.L;
    var lastDiag = ctx.getDiagnostics();
    var diagBox = el('div', 'note-box',
      lastDiag ? lastDiag.map(function (x) {
        return x.name + '：' + L(x.ok ? '可用' : '失败') + (x.msg ? '（' + x.msg + '）' : '');
      }).join('；') : L('证据源体检：尚未执行'));
    rt.appendChild(diagBox);
  }

  function buildRuntimeRows(ctx, rt, rtSrc) {
    var esc = ctx.esc, L = ctx.L, S = ctx.S;
    var rtConf = (S && S.conf ? S.conf(rtSrc) : null) || {};
    var rtStatus = (S && S.statusOf ? S.statusOf(rtSrc) : null) || {};
    var rtEx = null;
    try {
      rtEx = (window.AstroAgentExecutor && typeof window.AstroAgentExecutor.available === 'function')
        ? window.AstroAgentExecutor.available() : null;
    } catch (e) { rtEx = null; }
    var rtOn = ctx.agentRuntimeOn();
    var rtSrcLabel = window.ASTRUM_AGENT_RUNTIME_SOURCE === 'url' ? L(' · 由地址参数强制')
      : window.ASTRUM_AGENT_RUNTIME_SOURCE === 'settings' ? L(' · 来自设置') : '';
    rt.appendChild(runtimeRow(ctx, 'Agent 运行时', L(rtOn ? '已开启' : '未开启') + rtSrcLabel, rtOn));
    buildRuntimeSwitch(ctx, rt);
    rt.appendChild(runtimeRow(ctx, '云模型', L(rtStatus.msg || '未配置') + ' · ' + (rtConf.model || '—'), rtStatus.state === 'ready'));
    rt.appendChild(runtimeRow(ctx, 'Agent 可用来源', rtEx || L('无可用云端来源'), !!rtEx));
    buildRuntimeDiagBox(ctx, rt);
  }

  function buildRuntimeActions(ctx, rtSrc) {
    var el = ctx.el, L = ctx.L, S = ctx.S;
    var rtAct = el('div', 'ed-actions');
    var btnM = el('button', 'btn-ghost', L('体检模型'));
    btnM.addEventListener('click', function () {
      btnM.disabled = true; btnM.textContent = L('体检中…');
      S.test(rtSrc).then(function (r) {
        ctx.toast(ctx.T(r.ok ? '模型可用：{0}' : '模型失败：{0}', r.msg));
      }).catch(function (e) {
        ctx.toast(ctx.T('模型失败：{0}', (e && e.message) || L('网络错误')));
      }).then(function () { ctx.renderSettings(); });
    });
    var btnE = el('button', 'btn-ghost', L('体检证据源'));
    btnE.addEventListener('click', function () {
      btnE.disabled = true; btnE.textContent = L('体检中…');
      S.diagnose().then(function (list) {
        ctx.setDiagnostics(list);
        ctx.renderSettings();
      }).catch(function (e) {
        ctx.toast(ctx.T('体检失败：{0}', (e && e.message) || L('网络错误')));
      });
    });
    var btnD = el('button', 'btn-ghost', L('导出诊断信息'));
    btnD.addEventListener('click', function () { ctx.exportDiagnostics(); });
    rtAct.appendChild(btnM); rtAct.appendChild(btnE); rtAct.appendChild(btnD);
    return rtAct;
  }

  function buildRuntimeCheck(ctx) {
    var el = ctx.el, L = ctx.L, state = ctx.state;
    /* P2-1：运行时自检。只读展示当前页面状态，帮助区分「模型空」「证据源不可用」「Agent 未开启」。 */
    var rt = el('div', 'group');
    rt.appendChild(el('div', 'note-box', L('运行时自检：读取当前页面状态，不上传任何数据。')));
    var rtSrc = state.settings.sourceId;
    buildRuntimeRows(ctx, rt, rtSrc);
    rt.appendChild(buildRuntimeActions(ctx, rtSrc));
    return rt;
  }

  function buildDataSection(ctx) {
    return [
      { title: '数据与核验', node: buildAuditGroup(ctx) },
      { title: ctx.L('运行时自检'), node: buildRuntimeCheck(ctx) }
    ];
  }

  /* ---------- 运行状态（仅 debug） ---------- */
  function buildPerfRows(ctx, runGroup) {
    var el = ctx.el, esc = ctx.esc, AC = ctx.AC, S = ctx.S, SV = ctx.SV;
    var perf = window.__astrum ? window.__astrum.perf() : { sky: {}, solar: {} };
    var ast = AC.stats();
    var rows = [
      ['2D 星图渲染', '调用 ' + (perf.sky.calls || 0) + ' 次 · 平均 ' + (perf.sky.avg || 0) + ' ms/帧 · 模型构建 ' + (perf.sky.modelBuild || 0) + ' ms'],
      ['太阳系 3D 视图', SV ? ('FPS ' + (SV.state.fps || '—') + ' · 帧耗时 ' + Math.round((SV.state.frameAvg || 0) * 100) / 100 + ' ms') : '未加载'],
      ['智能体编排', '共 ' + ast.total + ' 次 · 最近意图 ' + (ast.lastIntent || '—') + ' · 编排耗时 ' + ast.lastMs + ' ms'],
      ['联网检索', '端点健康度见下方；限流：' + (S.limits ? ('检索 ' + S.limits.searchPerMin + '/分钟，模型 ' + S.limits.cloudPerMin + '/分钟') : '—')]
    ];
    rows.forEach(function (x) {
      var r = el('div', 'set-row');
      r.innerHTML = '<div class="txt"><div class="t">' + esc(x[0]) + '</div><div class="d">' + esc(x[1]) + '</div></div>';
      runGroup.appendChild(r);
    });
    return ast;
  }

  function appendHealth(ctx, runGroup) {
    var el = ctx.el, esc = ctx.esc, S = ctx.S;
    var health = S.health ? S.health() : [];
    if (!health.length) return;
    var hbox = el('div', 'diag');
    hbox.innerHTML = '<div class="cap">端点健康度</div>' + health.map(function (h) {
      var tone = h.ok > 0 && !h.cooling ? 'ok' : (h.cooling ? 'warn' : 'err');
      var mark = tone === 'ok' ? '✓' : (tone === 'warn' ? '⏸' : '✕');
      return '<div class="diag-row"><span class="' + tone + '">' + mark + '</span>' +
        '<b>' + esc(h.id) + '</b><em>' + (h.successRate == null ? '未使用' : '成功率 ' + h.successRate + '%') +
        (h.lastErr ? ' · ' + esc(h.lastErr) : '') + (h.cooling ? ' · 冷却 ' + h.cooldownLeft + 's' : '') + '</em></div>';
    }).join('');
    runGroup.appendChild(hbox);
  }

  function appendIntents(ctx, runGroup, ast) {
    var el = ctx.el, esc = ctx.esc;
    var intents = Object.keys(ast.intents || {});
    if (!intents.length) return;
    var ibox = el('div', 'diag');
    ibox.innerHTML = '<div class="cap">意图分布</div>' + intents.map(function (k) {
      return '<div class="diag-row"><span class="ok">·</span><b>' + esc(k) + '</b><em>' + ast.intents[k] + ' 次</em></div>';
    }).join('');
    runGroup.appendChild(ibox);
  }

  function appendTasks(ctx, runGroup) {
    var el = ctx.el, esc = ctx.esc;
    var tasks = ctx.taskList().slice(-6).reverse();
    if (!tasks.length) return;
    var tbox = el('div', 'diag');
    tbox.innerHTML = '<div class="cap">最近任务</div>' + tasks.map(function (t) {
      var tone = t.state === 'ok' ? 'ok' : (t.state === 'error' ? 'err' : 'warn');
      var mark = t.state === 'ok' ? '✓' : (t.state === 'error' ? '✕' : '·');
      return '<div class="diag-row"><span class="' + tone + '">' + mark + '</span>' +
        '<b>' + esc(t.type) + ' · ' + esc(t.label) + '</b><em>' + t.ms + ' ms' +
        (t.error ? ' · ' + esc(t.error) : '') + '</em></div>';
    }).join('');
    runGroup.appendChild(tbox);
  }

  function appendErrors(ctx, runGroup) {
    var el = ctx.el, esc = ctx.esc, PERF = ctx.PERF;
    if (!PERF.errors.length) return;
    var ebox = el('div', 'diag');
    ebox.innerHTML = '<div class="cap">最近错误（' + PERF.errors.length + '）</div>' +
      PERF.errors.slice(-6).reverse().map(function (e) {
        return '<div class="diag-row"><span class="err">!</span><b>' + esc(e.kind || 'error') + '</b><em>' + esc(e.msg) + '</em></div>';
      }).join('');
    runGroup.appendChild(ebox);
  }

  function buildDiagnosticsSection(ctx) {
    var el = ctx.el;
    var runGroup = el('div', 'group');
    runGroup.appendChild(el('div', 'note-box', '本机实时统计：渲染耗时、端点健康度、智能体意图分布与错误记录。用于定位「卡」与「不可用」的根因，不上传任何数据。'));
    var ast = buildPerfRows(ctx, runGroup);
    appendHealth(ctx, runGroup);
    appendIntents(ctx, runGroup, ast);
    appendTasks(ctx, runGroup);
    appendErrors(ctx, runGroup);
    return [{ title: '运行状态', node: runGroup }];
  }

  root.AstroSettingsRenderers = {
    buildProviderSection: buildProviderSection,
    buildDataSection: buildDataSection,
    buildDiagnosticsSection: buildDiagnosticsSection
  };
})(typeof window !== 'undefined' ? window : globalThis);
