/* ASTRUM · 多源检索编排（从 core/sources.js 分离）
 *
 * 负责：端点健康/熔断/冷却、结果缓存、限流、重试、跨源合并与去重、体检。
 * 网络函数、错误分类与配置仍由 Sources 注入；本模块不直接读取配置。
 */
(function (root) {
  'use strict';

  /* 输入防抖工具（供界面筛选与检索入口复用）：
   * 连续触发只在最后一次触发后 delay 毫秒执行一次；支持 cancel/flush。 */
  function debounce(fn, delay) {
    var timer = null;
    var lastCtx = null;
    var lastArgs = null;
    function invoke() {
      timer = null;
      var ctx = lastCtx, args = lastArgs;
      lastCtx = null;
      lastArgs = null;
      return fn.apply(ctx, args);
    }
    function wrapped() {
      lastCtx = this;
      lastArgs = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(invoke, delay == null ? 300 : delay);
    }
    wrapped.cancel = function () {
      if (timer) { clearTimeout(timer); timer = null; }
      lastCtx = null;
      lastArgs = null;
    };
    wrapped.flush = function () {
      if (!timer) return undefined;
      clearTimeout(timer);
      return invoke();
    };
    return wrapped;
  }

  function create(deps) {
    'use strict';
    var classifyError = deps.classifyError;
    var availabilityOf = deps.availabilityOf;
    var adsToken = deps.adsToken;
    var setStatus = deps.setStatus;
    var ERR_KIND = deps.ERR_KIND;
    var AVAILABILITY = deps.AVAILABILITY;
    var ENDPOINT_CHAIN = deps.endpoints;
    var ACTIVE_CHAIN = deps.activeEndpoints;

    /* 搜索结果 LRU（纯内存，key = 归一化查询 + 可序列化选项）。
     * 缺失 AstroSearchCache 模块时自动跳过，不改变既有行为。 */
    function searchLru() {
      var cache = root.AstroSearchCache;
      return cache && typeof cache.get === 'function' && typeof cache.set === 'function' ? cache : null;
    }
    function searchOptsKey(opts) {
      var out = {};
      Object.keys(opts || {}).sort().forEach(function (k) {
        if (k === 'signal' || k === 'skipCache') return;
        var v = opts[k];
        if (typeof v === 'function' || typeof v === 'undefined') return;
        out[k] = v;
      });
      return JSON.stringify(out);
    }
    function cloneSearchResult(r) {
      var out = {};
      Object.keys(r || {}).forEach(function (k) {
        var v = r[k];
        out[k] = Array.isArray(v) ? v.slice() : v;
      });
      out.cached = true;
      out.ms = 0;
      return out;
    }

      /* ---------- 端点健康度、熔断与结果缓存 ---------- */
      var HEALTH = {};        /* id -> {ok, fails, cooldownUntil, lastErr, lastMs, total, success, cached} */
      /* 版本号必须随 item 结构变更一起升级：
       * v1 → v2 增加了 dateKind / version / uncertainty，
       * 若不升版，10 分钟内的旧缓存会让新字段全部缺失（时间语义消失）。 */
      var CACHE_KEY = (typeof window !== 'undefined' && window.Profile) ? window.Profile.ns('astrum.search.cache.v3') : 'astrum.search.cache.v3';
      var CACHE_TTL = 10 * 60 * 1000;
      var searchCache = null;

      function loadCache() {
        if (searchCache) return searchCache;
        try {
          var raw = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
          searchCache = (raw && typeof raw === 'object') ? raw : {};
        } catch (e) { searchCache = {}; }
        return searchCache;
      }
      function cacheGet(q) {
        var c = loadCache()[q];
        if (!c) return null;
        if (Date.now() - c.at > CACHE_TTL) { delete loadCache()[q]; return null; }
        return c;
      }
      function cachePut(q, items, provider) {
        var c = loadCache();
        c[q] = { at: Date.now(), items: items, provider: provider };
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch (e) { /* 隐私模式忽略 */ }
      }
      function health(id) {
        if (!HEALTH[id]) HEALTH[id] = { ok: 0, fails: 0, cooldownUntil: 0, lastErr: '', lastKind: '', lastMs: 0, total: 0, success: 0 };
        return HEALTH[id];
      }
      function healthOk(id, ms) {
        var h = health(id);
        h.ok++; h.success++; h.total++; h.fails = 0; h.cooldownUntil = 0; h.lastMs = ms; h.lastErr = ''; h.lastKind = '';
      }
      function healthFail(id, cls, ms) {
        var h = health(id);
        h.fails++; h.total++; h.lastMs = ms; h.lastErr = cls.msg; h.lastKind = cls.kind;
        /* 连续失败 3 次进入冷却，避免每次都去打一个挂掉的端点 */
        if (h.fails >= 3) {
          /* 短冷却：用户换一个问题时不应被上一个端点的临时限流挡住太久。 */
          h.cooldownUntil = Date.now() + 20000;
          h.fails = 0;
        }
      }
      function cooling(id) { return health(id).cooldownUntil > Date.now(); }
      function healthReport() {
        var out = [];
        Object.keys(HEALTH).forEach(function (id) {
          var h = HEALTH[id];
          out.push({
            id: id, ok: h.ok, fails: h.fails, total: h.total,
            successRate: h.total ? Math.round(h.success / h.total * 100) : null,
            lastErr: h.lastErr, lastKind: h.lastKind, lastMs: h.lastMs,
            cooling: h.cooldownUntil > Date.now(),
            cooldownLeft: Math.max(0, Math.round((h.cooldownUntil - Date.now()) / 1000))
          });
        });
        return out;
      }

      /* ---------- 频率限制：联网检索与云端调用分别限流 ---------- */
      var LIMITS = {
        searchCooldown: 1500,     /* 两次「用户级」检索最小间隔（ms）；研究流水线用 internal 跳过 */
        searchPerMin: 20,         /* 每分钟最多「用户级」检索次数；研究流水线另有 maxCalls/budget */
        cloudPerMin: 20           /* 每分钟最多云端调用次数 */
      };
      var rate = { searchAt: 0, searchCount: 0, searchWindow: 0, cloudCount: 0, cloudWindow: 0 };

      function allow(kind) {
        var now = Date.now();
        if (kind === 'search') {
          if (now - rate.searchWindow > 60000) { rate.searchWindow = now; rate.searchCount = 0; }
          if (now - rate.searchAt < LIMITS.searchCooldown) {
            return { ok: false, msg: '检索过于频繁，请 ' + Math.ceil((LIMITS.searchCooldown - (now - rate.searchAt)) / 1000) + ' 秒后再试' };
          }
          if (rate.searchCount >= LIMITS.searchPerMin) {
            return { ok: false, msg: '本分钟检索次数已达上限（' + LIMITS.searchPerMin + ' 次），已改用本地索引' };
          }
          rate.searchAt = now;
          rate.searchCount++;
          return { ok: true };
        }
        if (now - rate.cloudWindow > 60000) { rate.cloudWindow = now; rate.cloudCount = 0; }
        if (rate.cloudCount >= LIMITS.cloudPerMin) {
          return { ok: false, msg: '本分钟模型调用次数已达上限（' + LIMITS.cloudPerMin + ' 次）' };
        }
        rate.cloudCount++;
        return { ok: true };
      }

      /* 重试包装。
       * 关键修复：args 必须透传给 fn —— 之前 withRetry(ep.fn, 2) 直接 fn()，
       * 查询词在链路中丢失，导致所有检索实际都在搜同一个无关词。
       * V2-B R-01/R-02：新增 signal 透传；重试等待期也响应中止，避免暂停/超时后
       * 仍在定时器里继续发起下一次请求。 */
      function withRetry(fn, tries, args, signal) {
        var n = tries || 2;
        var a = args || [];
        function attempt(k) {
          if (signal && signal.aborted) {
            var ae = new Error('cancelled');
            ae.name = 'AbortError';
            ae.cls = { kind: 'cancelled', msg: '已取消', retryable: false };
            throw ae;
          }
          var t0 = Date.now();
          return fn.apply(null, a).then(function (items) {
            return { items: items || [], ms: Date.now() - t0 };
          }).catch(function (e) {
            /* 外部 signal 中止优先于错误分类：fetch 的 AbortError 会被 classifyError
             * 归类为 timeout（可重试），但取消不应重试，必须作为 cancelled 终止。 */
            if (signal && signal.aborted) {
              var cancelErr = new Error('cancelled');
              cancelErr.name = 'AbortError';
              cancelErr.cls = { kind: 'cancelled', msg: '已取消', retryable: false };
              throw cancelErr;
            }
            var cls = classifyError(e);
            /* 超时不重试：端点超时通常说明本网络到该域名不通，重试只会再耗一个超时周期
             * （原先 wiki 端点 7s 超时 + 重试 = 14s，直接吃掉整个检索预算）。 */
            if (k < n && cls.retryable && cls.kind !== 'timeout') {
              return new Promise(function (res, rej) {
                var waitTimer = setTimeout(done, k === 1 ? 300 : 900);
                var onAbort = function () { clearTimeout(waitTimer); done(); };
                function done() {
                  if (signal && signal.removeEventListener) signal.removeEventListener('abort', onAbort);
                  if (signal && signal.aborted) {
                    var ae = new Error('cancelled');
                    ae.name = 'AbortError';
                    ae.cls = { kind: 'cancelled', msg: '已取消', retryable: false };
                    rej(ae);
                  } else {
                    res();
                  }
                }
                if (signal && signal.addEventListener) signal.addEventListener('abort', onAbort);
              }).then(function () { return attempt(k + 1); });
            }
            var err = new Error(cls.msg);
            err.cls = cls;
            throw err;
          });
        }
        return attempt(1);
      }

      /* 单端点单查询：返回 { ok, items, ms } 或抛错（已是分类后的错误） */
      function callEndpoint(ep, q, signal) {
        if (cooling(ep.id)) {
          var ce = new Error('熔断冷却中');
          ce.cls = { kind: 'cooling', msg: '熔断冷却中' };
          return Promise.reject(ce);
        }
        return withRetry(ep.fn, 2, [q, signal], signal).then(function (r) {
          if (!r.items.length) {
            /* 空结果是「这个查询没命中」，不是端点宕机；不能让它累计到熔断。
             * 否则用户连续问几个不同问题时，Crossref/OpenAlex 会被误判为不可用。 */
            var h0 = health(ep.id);
            h0.total++;
            h0.lastMs = r.ms;
            h0.lastErr = '无匹配结果';
            h0.lastKind = 'empty';
            var ee = new Error('无匹配结果');
            ee.cls = { kind: 'empty', msg: ERR_KIND.empty };
            ee.items = [];
            ee.ms = r.ms;
            throw ee;
          }
          healthOk(ep.id, r.ms);
          /* 补上来源标识，供下游按来源去重与展示 */
          r.items.forEach(function (it) {
            it.endpoint = ep.id;
            it.endpointName = ep.name;
            if (!it.sourceType) it.sourceType = ep.types[0];
            it.query = q;
            it.fetchedAt = Date.now();
          });
          return { ok: true, items: r.items, ms: r.ms, endpoint: ep.id, name: ep.name };
        }).catch(function (err) {
          var cls = err.cls || classifyError(err);
          /* 用户取消/暂停不属于端点故障，不得累计 failures 触发熔断。 */
          if (cls.kind !== 'cancelled') healthFail(ep.id, cls, 0);
          var e2 = new Error(cls.msg);
          e2.cls = cls;
          e2.endpoint = ep.id;
          e2.name = ep.name;
          throw e2;
        });
      }

      /* 兼容层：原来的「首个成功即返回」行为。
       * 保留它是为了不破坏既有调用点（app.js 的 compare 列、diagnose 等）。 */
      function search(query) {
        var q = String(query == null ? '' : query).trim();
        if (!q) return Promise.reject(new Error('检索词为空'));
        var hit = cacheGet(q);
        if (hit) {
          setStatus('web', 'ready', '缓存命中 · ' + hit.provider);
          return Promise.resolve({ ok: true, items: hit.items, provider: hit.provider + '（缓存）', ms: 0, cached: true });
        }
        var gate = allow('search');
        if (!gate.ok) return Promise.reject(new Error(gate.msg));
        var errors = [], tried = [], i = 0, chain = ACTIVE_CHAIN();

        function step() {
          if (i >= chain.length) {
            setStatus('web', 'error', '全部端点不可用');
            var e = new Error(errors.join('；') || '各端点均无结果');
            e.fatal = true;
            e.reports = healthReport();
            e.tried = tried;
            return Promise.reject(e);
          }
          var ep = chain[i++];
          return callEndpoint(ep, q).then(function (r) {
            /* 只缓存真实结果；空结果/失败不入缓存，避免下次被误标为 NO_RESULTS。 */
            if (r.items && r.items.length) cachePut(q, r.items, r.name);
            setStatus('web', 'ready', '在线 · ' + r.name);
            return { ok: true, items: r.items, provider: r.name, ms: r.ms, cached: false };
          }).catch(function (err) {
            var cls = err.cls || classifyError(err);
            errors.push(ep.name + '：' + cls.msg);
            tried.push({ id: ep.id, name: ep.name, state: cls.kind === 'cooling' ? 'cooling' : (cls.kind === 'empty' ? 'empty' : 'failed'), kind: cls.kind, msg: cls.msg });
            return step();
          });
        }
        return step();
      }

      /* 多源聚合检索（阶段 B1 的入口）
       * 与 search() 的区别：不是「谁先成功就用谁」，而是按需并行取多个源再合并，
       * 这样才有跨源交叉验证的前提。
       *
       * opts:
       *   types       需要的来源类型数组，如 ['encyclopedia','paper']；缺省为全部
       *   perQuery    每个查询每个端点最多取几条（默认 3）
       *   budgetMs    整体时间预算（默认 9000）
       *   skipCache   忽略缓存
       *   maxCalls    端点×查询的总调用上限（默认 12）
       *
       * 返回 { items, calls, errors, truncated }
       */
      function searchMany(queries, opts) {
        opts = opts || {};
        var qs = (queries || []).map(function (x) { return String(x == null ? '' : x).trim(); })
          .filter(Boolean);
        /* 去重并保持顺序 */
        var seenQ = {}, uniq = [];
        qs.forEach(function (q) { if (!seenQ[q]) { seenQ[q] = 1; uniq.push(q); } });
        qs = uniq;
        if (!qs.length) return Promise.resolve({ items: [], calls: 0, errors: [], truncated: false });

        /* 缓存查询：skipCache 或带 signal 的调用不读写内存缓存，
         * 避免绕过取消语义或破坏既有缓存失效测试。 */
        var cache = searchLru();
        var useLru = !!(cache && !opts.skipCache && !opts.signal);
        var lruKey = '';
        if (useLru) {
          lruKey = JSON.stringify({ queries: qs, opts: searchOptsKey(opts) });
          var hitLru = cache.get(lruKey);
          if (hitLru) {
            if (typeof setStatus === 'function') setStatus('web', 'ready', '缓存命中');
            return Promise.resolve(cloneSearchResult(hitLru));
          }
        }

        var wantTypes = opts.types && opts.types.length ? opts.types : null;
        var maxCalls = opts.maxCalls == null ? 12 : opts.maxCalls;
        var budgetMs = opts.budgetMs == null ? 9000 : opts.budgetMs;
        /* V2-B R-01/R-02：外部 signal（编排步骤的 attemptSignal）贯穿到每个
         * 端点的 fetch；中止后不再发起新请求，避免暂停/超时后仍消耗配额。 */
        var signal = opts.signal || null;
        var t0 = Date.now();

        /* 只用与所需类型匹配且已配置的端点；同类型内按 priority 取前面的 */
        var eps = ACTIVE_CHAIN().filter(function (ep) {
          if (!wantTypes) return true;
          return ep.types.some(function (t) { return wantTypes.indexOf(t) >= 0; });
        });
        if (!eps.length) eps = ACTIVE_CHAIN();
        /* P0-01：未配置但用户应知的来源必须显式记录，不能静默消失。
         * ADS 无 Token 时标记 NOT_CONFIGURED，并继续用其他论文源降级。 */
        var skippedProviders = [];
        if (!adsToken()) {
          skippedProviders.push({
            id: 'ads', name: 'NASA ADS', state: 'not_configured',
            availability: AVAILABILITY.NOT_CONFIGURED, contributed: false,
            ms: null, msg: '未配置 ADS Token，已降级到其他论文来源'
          });
        }

        var gate = opts.internal ? { ok: true } : allow('search');
        if (!gate.ok) {
          return Promise.resolve({ items: [], calls: 0, errors: [{ name: 'limit', msg: gate.msg }], truncated: true, budgetExhausted: true });
        }

        var items = [], errors = [], calls = 0, truncated = false;
        var attempted = {};

        /* 端点之间并行，端点内部对多个查询串行（避免单域名并发被限流） */
        var tasks = eps.map(function (ep) {
          return qs.reduce(function (chain, q) {
            return chain.then(function () {
              if (signal && signal.aborted) return;
              if (calls >= maxCalls) { truncated = true; return; }
              if (Date.now() - t0 > budgetMs) { truncated = true; return; }
              if (cooling(ep.id)) {
                attempted[ep.id] = true;
                errors.push({ endpoint: ep.id, name: ep.name, query: q, kind: 'cooling', msg: '熔断冷却中' });
                return;
              }
              /* 缓存命中：不消耗调用配额 */
              var ck = ep.id + '|' + q;
              var cached = opts.skipCache ? null : cacheGet(ck);
              if (cached) {
                items = items.concat(cached.items);
                return;
              }
              calls++;
              attempted[ep.id] = true;
              return callEndpoint(ep, q, signal).then(function (r) {
                /* 只缓存非空结果；空结果不缓存，保留失败/无结果的真实状态。 */
                if (r.items && r.items.length) cachePut(ck, r.items, r.name);
                items = items.concat(r.items);
              }).catch(function (e) {
                /* 中止导致的失败要透出 cancelled，供上层恢复逻辑正确分类；
                 * 不要混入普通网络错误，也不要计入熔断冷却。 */
                if ((e && e.name === 'AbortError') || (e && e.cls && e.cls.kind === 'cancelled')) {
                  var ae = new Error('cancelled');
                  ae.name = 'AbortError';
                  ae.cls = { kind: 'cancelled', msg: '已取消', retryable: false };
                  throw ae;
                }
                var cls = (e.cls && e.cls.kind) ? e.cls : classifyError(e);
                errors.push({
                  endpoint: ep.id, name: ep.name, query: q,
                  kind: cls.kind || 'unknown', msg: cls.msg || e.message,
                  status: cls.status || e.status || null,
                  availability: availabilityOf(e)
                });
              });
            });
          }, Promise.resolve());
        });

        return Promise.all(tasks).then(function () {
          if (signal && signal.aborted) {
            var ce = new Error('cancelled');
            ce.name = 'AbortError';
            ce.cls = { kind: 'cancelled', msg: '已取消', retryable: false };
            throw ce;
          }
          /* C6：跨源去重（DOI → arXiv → 归一题名），保留首条并记录重复数。 */
          var deduped = dedupeItems(items);
          /* C6：每个 Provider 本次的可用/命中/失败统计，供可观测性消费。 */
          var providerStats = eps.map(function (ep) {
            var got = deduped.items.filter(function (it) { return it && it.endpoint === ep.id; }).length;
            var errs = errors.filter(function (x) { return x && x.endpoint === ep.id; });
            /* 「查询没命中」不是 Provider 故障：单独记为 no_results。 */
            var onlyEmpty = errs.length > 0 && errs.every(function (x) {
              return x.kind === 'empty' || x.kind === 'notfound' || x.kind === 'no_results';
            });
            var st = errs.length ? (onlyEmpty ? 'no_results' : 'failed') : (got ? 'healthy' : 'no_results');
            if (errs.some(function (x) { return x.kind === 'rate_limit'; })) st = 'rate_limited';
            else if (errs.some(function (x) { return x.kind === 'cooling'; })) st = 'cooling';
            var availability = got ? AVAILABILITY.AVAILABLE
              : (onlyEmpty ? AVAILABILITY.NO_RESULTS
                : (errs.length ? (errs[0].availability || AVAILABILITY.HTTP_ERROR) : AVAILABILITY.NO_RESULTS));
            return {
              id: ep.id, name: ep.name, state: st, contributed: got,
              attempted: !!attempted[ep.id],
              availability: availability,
              ms: errs.length && errs[0].ms ? errs[0].ms : null,
              msg: errs.length ? errs[0].msg : (got ? '命中 ' + got + ' 条' : '无匹配结果')
            };
          }).filter(function (p) { return p.attempted; }).concat(skippedProviders);
          setStatus('web', deduped.items.length ? 'ready' : 'error',
            deduped.items.length ? '在线 · ' + eps.map(function (e) { return e.name; }).join('/') : '全部端点不可用');
          var result = {
            items: deduped.items, calls: calls, errors: errors,
            duplicates: deduped.duplicates,
            providerStats: providerStats,
            truncated: truncated,
            budgetExhausted: Date.now() - t0 > budgetMs,
            ms: Date.now() - t0,
            endpoints: eps.map(function (e) { return e.id; })
          };
          if (useLru && result.items.length && !result.truncated) {
            try { cache.set(lruKey, cloneSearchResult(result)); } catch (e) { /* 缓存失败不影响返回 */ }
          }
          return result;
        });
      }

      /* 跨 Provider 去重：优先 DOI，其次 arXiv，最后归一化题名。
       * 只合并元数据条目；全文分块（chunkId）不参与合并。 */
      function dedupeItems(items) {
        var seen = {}, out = [], duplicates = 0;
        (items || []).forEach(function (it) {
          if (!it) return;
          if (it.content && it.content.chunkId) { out.push(it); return; }
          var key = '';
          var doi = String(it.doi || (it.content && it.content.doi) || '')
            .replace(/^https?:\/\/(dx\.)?doi\.org\//, '').trim().toLowerCase();
          var arx = String((it.extra && it.extra.arxivId) || '').trim().toLowerCase();
          if (doi) key = 'doi:' + doi;
          else if (arx) key = 'arxiv:' + arx;
          else {
            var t = String(it.title || '').toLowerCase()
              .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
            if (t.length >= 12) key = 'title:' + t;
          }
          if (key && seen[key]) { duplicates++; return; }
          if (key) seen[key] = 1;
          out.push(it);
        });
        return { items: out, duplicates: duplicates };
      }

      /* 逐个端点体检，供界面展示「为什么连不上」 */
      /* 逐个 Provider 体检。
       * 有 probe 的用确定性探测（DOI/固定查询）判断「服务是否可达」；
       * 没有 probe 的才退回检索探测，并把「无匹配」与「不可用」分开。 */
      function diagnose() {
        return Promise.all(ENDPOINT_CHAIN.map(function (pv) {
          var t0 = Date.now();
          if (cooling(pv.id)) {
            return Promise.resolve({
              name: pv.name, id: pv.id, ok: false, ms: 0, state: 'cooling',
              msg: '熔断冷却中，' + Math.ceil((health(pv.id).cooldownUntil - Date.now()) / 1000) + ' 秒后再试'
            });
          }
          if (pv.probe) {
            return pv.probe().then(function (p) {
              var ms = Date.now() - t0;
              if (p.state === 'healthy') healthOk(pv.id, ms);
              else if (p.state !== 'no_results' && p.state !== 'unavailable') {
                healthFail(pv.id, { kind: p.state, msg: p.msg }, ms);
              }
              return {
                name: pv.name, id: pv.id, ok: p.state === 'healthy' || p.state === 'no_results',
                ms: ms, state: p.state, kind: p.state, msg: p.msg
              };
            }).catch(function (e) {
              var cls = e.cls || classifyError(e);
              healthFail(pv.id, cls, Date.now() - t0);
              return { name: pv.name, id: pv.id, ok: false, ms: Date.now() - t0, state: 'failed', kind: cls.kind, msg: cls.msg };
            });
          }
          return pv.fn('猎户座').then(function (items) {
            var got = Array.isArray(items) ? items : [];
            /* 无匹配只说明这个探测词没命中，不代表服务不可用；不累计熔断。 */
            if (got.length) healthOk(pv.id, Date.now() - t0);
            return {
              name: pv.name, id: pv.id, ok: got.length > 0, ms: Date.now() - t0,
              state: got.length ? 'healthy' : 'no_results',
              kind: got.length ? null : 'no_results',
              msg: got.length ? '可用' : '服务可用 · 探测词未命中'
            };
          }).catch(function (e) {
            var cls = e.cls || classifyError(e);
            healthFail(pv.id, cls, Date.now() - t0);
            return {
              name: pv.name, id: pv.id, ok: false, ms: Date.now() - t0, state: 'failed',
              kind: cls.kind, msg: cls.msg
            };
          });
        }));
      }


    return {
      search: search,
      searchMany: searchMany,
      dedupeItems: dedupeItems,
      allow: allow,
      limits: LIMITS,
      health: health,
      healthOk: healthOk,
      healthFail: healthFail,
      cooling: cooling,
      healthReport: healthReport,
      cacheGet: cacheGet,
      cachePut: cachePut,
      diagnose: diagnose,
      resetHealth: function () {
        Object.keys(HEALTH).forEach(function (k) { delete HEALTH[k]; });
      },
      clearCache: function () {
        searchCache = {};
        try { localStorage.removeItem(CACHE_KEY); } catch (e) { }
      }
    };
  }
  root.AstroSourceSearch = { create: create, debounce: debounce };
})(typeof window !== 'undefined' ? window : globalThis);
