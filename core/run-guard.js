/* ASTRUM · 请求代次防护（仅 UI 层旧响应隔离）
 *
 * 复用现有「单次问答」流程增加最小序号：每次新提问/取消后旧 token 失效；
 * 同时绑定 Profile id，切换档案后旧响应不得写入当前界面。
 * 不保存任务数据、不替代 TaskState/revision，也不产生新状态源。 */
(function (root) {
  'use strict';

  function create(profileIdFn) {
    var seq = 0;
    var active = null;
    var pidOf = typeof profileIdFn === 'function' ? profileIdFn : function () { return ''; };

    function begin() {
      seq += 1;
      active = { seq: seq, profileId: pidOf() };
      return active;
    }
    function current() { return active; }
    function isCurrent(token) {
      if (!token || token !== active) return false;
      if (token.seq !== seq) return false;
      if (token.profileId && pidOf() !== token.profileId) return false;
      return true;
    }
    function invalidate() {
      seq += 1;
      active = null;
    }
    /* 取消等待中的旧响应，但不让后续 UI 误用新代次：新提问会再次 begin() */
    function cancelActive() {
      if (active) {
        active = { seq: active.seq, profileId: active.profileId, cancelled: true };
      }
    }
    return {
      begin: begin,
      current: current,
      isCurrent: isCurrent,
      invalidate: invalidate,
      cancelActive: cancelActive,
      seq: function () { return seq; }
    };
  }

  root.AstroRunGuard = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
