/* ASTRUM · 研究任务进度视图模型（纯展示投影）
 *
 * 只消费 Control 已发出的真实事件，不生成模拟百分比、不修改 TaskState、
 * 不读写存储。状态语义严格区分：
 *   running → pause_requested → pause_boundary → paused / pause_failed
 *   running → cancelled / waiting_approval
 * `task.paused` 与 `task.persist_failed` 同一批到达时，最终以 pause_failed 为准，
 * 避免在持久化失败时短暂显示“已暂停”。
 */
(function (root) {
  'use strict';

  var STEP_EVENT_STATUS = {
    'step.started': 'running',
    'step.ok': 'ok',
    'step.failed': 'failed',
    'step.skipped': 'skipped',
    'step.paused': 'paused',
    'step.cancelled': 'cancelled',
    'step.retry': 'running'
  };
  var STEP_STATUS_KEY = {
    running: '运行中',
    ok: '已完成',
    failed: '失败',
    skipped: '已跳过',
    paused: '已停在安全边界',
    cancelled: '已取消'
  };

  function create() {
    return {
      phase: 'running',
      status: { key: '', params: [] },
      steps: Object.create(null),
      order: [],
      lastEventAt: null
    };
  }

  function setStatus(view, key, params, phase) {
    view.status = { key: key, params: params || [] };
    if (phase) view.phase = phase;
  }

  function setStep(view, stepId, status) {
    if (!stepId) return;
    if (!view.steps[stepId]) view.order.push(stepId);
    var prev = view.steps[stepId] || { id: stepId, status: 'pending' };
    view.steps[stepId] = { id: stepId, status: status || prev.status };
  }

  function push(view, ev) {
    if (!view || !ev || !ev.type) return view;
    var type = String(ev.type);
    var p = ev.payload || {};
    var sid = ev.stepId || '';

    if (STEP_EVENT_STATUS[type]) {
      setStep(view, sid, STEP_EVENT_STATUS[type]);
      /* 一旦进入暂停/取消/审批等待，步骤完成事件不得覆盖主状态。 */
      var locked = view.phase !== 'running';
      if (type === 'step.paused') {
        setStatus(view, '步骤已停在安全边界，等待暂停保存确认', [], 'pause_boundary');
        return view;
      }
      if (!locked) {
        if (type === 'step.started' || type === 'step.retry') setStatus(view, '运行 {0}', [sid || '步骤']);
        else if (type === 'step.ok') setStatus(view, '完成 {0}', [sid || '步骤']);
        else if (type === 'step.failed') setStatus(view, '失败 {0}', [sid || '步骤']);
        else if (type === 'step.skipped') setStatus(view, '跳过 {0}', [sid || '步骤']);
        else if (type === 'step.cancelled') setStatus(view, '已取消 {0}', [sid || '步骤']);
      }
      return view;
    }

    if (type === 'task.pause_requested') {
      setStatus(view, '暂停请求已发出，等待安全边界', [], 'pause_requested');
    } else if (type === 'task.paused') {
      setStatus(view, '已暂停（已保存到本机任务记录）', [], 'paused');
    } else if (type === 'task.persist_failed') {
      if (p.reason === 'pause' || view.phase === 'paused' || view.phase === 'pause_boundary' || view.phase === 'pause_requested') {
        setStatus(view, '暂停保存失败：任务未进入已暂停状态，可重试暂停', [], 'pause_failed');
      } else {
        setStatus(view, '任务记录保存失败', [], view.phase);
      }
    } else if (type === 'task.cancelled' || type === 'task.aborted') {
      setStatus(view, '已取消：不再启动新步骤', [], 'cancelled');
    } else if (type === 'task.waiting_approval') {
      setStatus(view, '等待人工确认后才能继续', [], 'waiting_approval');
    } else if (type === 'plan.expanded') {
      if (view.phase === 'running') setStatus(view, '追加定向检索', [], 'running');
    } else if (type === 'task.replanned') {
      if (view.phase === 'running') setStatus(view, '重规划', [], 'running');
    } else if (type === 'agent.started') {
      if (view.phase === 'running') setStatus(view, 'Agent 执行中 · {0}', [p.agentId || ''], 'running');
    } else if (type === 'agent.result.created') {
      if (view.phase === 'running') {
        var bits = [];
        if (typeof p.toolCalls === 'number') bits.push('工具 ' + p.toolCalls);
        if (typeof p.evidence === 'number') bits.push('证据 ' + p.evidence);
        setStatus(view, 'Agent 完成 · {0}', [String(p.agentId || '') + (bits.length ? ' · ' + bits.join(' · ') : '')], 'running');
      }
    } else if (type === 'critic.supplement') {
      if (view.phase === 'running') setStatus(view, '独立评审要求补充取证', [], 'running');
    } else if (type === 'critic.reviewed') {
      if (view.phase === 'running') setStatus(view, '独立评审 · {0}', [p.verdict || ''], 'running');
    }
    return view;
  }

  function snapshot(view) {
    view = view || create();
    var steps = view.order.map(function (id) {
      var st = view.steps[id];
      return { id: id, status: st.status, label: STEP_STATUS_KEY[st.status] || st.status };
    });
    return {
      phase: view.phase,
      status: { key: view.status.key, params: (view.status.params || []).slice() },
      steps: steps
    };
  }

  function isPausedConfirmed(view) {
    return !!(view && view.phase === 'paused');
  }

  root.AstroTaskProgress = {
    create: create,
    push: push,
    snapshot: snapshot,
    isPausedConfirmed: isPausedConfirmed,
    STEP_STATUS_KEY: STEP_STATUS_KEY
  };
})(typeof window !== 'undefined' ? window : globalThis);
