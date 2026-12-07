/* ASTRUM · 每日前沿同步（零依赖，Node 内置模块）
 *
 * 作用：抓取「最新论文」与「机构报道」，生成 data/daily.js 供页面读取。
 *
 * 为什么生成 .js 而不是 .json：
 *   本项目支持双击 index.html 直接打开（file://）。file:// 下 fetch 本地 JSON
 *   会被浏览器拦截，而 <script src> 可以。data/*.js 全部以 window.X = ... 形式挂载，
 *   单文件构建也会把它内联进去，两条路径都能用。
 *
 * 为什么它不参与答案推理：
 *   知识库条目的每个事实都带固定核验日期。预印本标题与机构新闻摘要是「尚未核验的
 *   二手内容」，混进证据链会让「可复算」这个承诺失效。所以它只作阅读入口与提问引子。
 *
 * 用法：
 *   node tools/sync-daily.js            抓取并写入 data/daily.js
 *   node tools/sync-daily.js --dry-run  只打印统计，不写文件
 *
 * 失败策略：任一来源失败不影响其它来源；**全部失败时不覆盖旧文件并以 1 退出**，
 *   否则会用一个空文件把昨天的数据抹掉。
 */
'use strict';

var fs = require('fs');
var path = require('path');
var https = require('https');

var ROOT = path.resolve(__dirname, '..');
var OUT = path.join(ROOT, 'data', 'daily.js');

var MAX_PAPERS = 20;
var MAX_NEWS = 12;
var SUMMARY_CHARS = 220;
/* 增量保留窗口：页面只展示最近 30 天，数据文件保留更久以便回溯。
 * 上限同时约束文件体积，避免静态页面被历史数据拖慢。 */
var PAPER_KEEP_DAYS = 90;
var MAX_PAPER_HISTORY = 900;
var NEWS_KEEP_DAYS = 30;
var MAX_NEWS_HISTORY = 80;

/* 预印本分类：银河/宇宙学/行星/高能/恒星。
 * 不用 cat:astro-ph.* 通配（arXiv API 的 OR 语法更可靠），也不取 gr-qc 等相邻领域——
 * 与本产品「观测 + 天体」的定位不符，混进来会稀释相关性。 */
var ARXIV_CATS = ['astro-ph.GA', 'astro-ph.CO', 'astro-ph.EP', 'astro-ph.HE', 'astro-ph.SR'];

/* 报道来源：ESA 与 ScienceDaily 的公开 RSS。
 * 选这两个是因为它们长期存在、无 key、只发机构口径的成果报道；
 * 聚合站的标题常带夸大措辞，与「事实优先」的调性冲突。
 * 2026-12-07：ESA 旧地址 Our_Activities/Space_Science 已 404，
 * 改用官方 RSS 页仍在提供的 Human_Spaceflight（实测 200、rss+xml，
 * 条目含 ExoMars、月球地质等空间科学内容）。 */
var NEWS_FEEDS = [
  { name: 'ESA', url: 'https://www.esa.int/rssfeed/Our_Activities/Human_Spaceflight' },
  { name: 'ScienceDaily', url: 'https://www.sciencedaily.com/rss/space_time.xml' }
];

/* 人工筛选的长期阵地。不做抓取：
 *   论坛正文抓取涉及 robots 协议、版权与噪音过滤，而且质量参差；
 *   给出入口让用户自己去看，比替他抓一堆半相关内容更诚实。
 * URL 均为站点首页或固定栏目页，不随单篇文章失效。 */
var COMMUNITY = [
  { name: 'AstroBites', url: 'https://astrobites.org/', kind: 'blog', note: '研究生撰写的最新论文解读' },
  { name: 'AAS Nova', url: 'https://aasnova.org/', kind: 'blog', note: '美国天文学会精选研究亮点' },
  { name: 'arXiv astro-ph', url: 'https://arxiv.org/list/astro-ph/recent', kind: 'papers', note: '预印本每日列表（未经同行评审）' },
  { name: 'Sky & Telescope', url: 'https://skyandtelescope.org/', kind: 'magazine', note: '观测指南与新闻' },
  { name: 'CloudyNights', url: 'https://www.cloudynights.com/', kind: 'forum', note: '器材与观测的爱好者论坛' },
  { name: 'AstroBin', url: 'https://www.astrobin.com/', kind: 'community', note: '天文摄影作品与拍摄参数' },
  { name: 'Stargazers Lounge', url: 'https://stargazerslounge.com/', kind: 'forum', note: '英文爱好者社区' },
  { name: 'r/astronomy', url: 'https://www.reddit.com/r/astronomy/', kind: 'community', note: '综合讨论，噪音较多' }
];

/* ---------------- 基础工具 ---------------- */

function get(url, redirects) {
  return new Promise(function (resolve, reject) {
    var hops = redirects || 0;
    var req = https.get(url, {
      headers: {
        /* arXiv 与部分机构站对无 UA 的请求会返回 403 或限速 */
        'user-agent': 'ASTRUM-daily-sync/1.0 (astronomy reading list; contact via repo)',
        accept: 'application/atom+xml, application/rss+xml, application/xml, text/xml, */*'
      },
      timeout: 20000
    }, function (res) {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 3) {
        res.resume();
        var next = res.headers.location.indexOf('http') === 0
          ? res.headers.location
          : new URL(res.headers.location, url).toString();
        resolve(get(next, hops + 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('HTTP ' + res.statusCode + ' ' + url));
        return;
      }
      var buf = [];
      res.on('data', function (c) { buf.push(c); });
      res.on('end', function () { resolve(Buffer.concat(buf).toString('utf8')); });
    });
    req.on('timeout', function () { req.destroy(new Error('timeout ' + url)); });
    req.on('error', reject);
  });
}

function unescapeXml(s) {
  return String(s == null ? '' : s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, function (m, d) { return String.fromCharCode(Number(d)); })
    .replace(/&#x([0-9a-f]+);/gi, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/* 去标签 + 压缩空白 + 截断。摘要是给人读的，不保留 HTML。
 *
 * 顺序很关键：**先解包 CDATA，再删标签**。
 * ESA 的 RSS 把链接写成 <link><![CDATA[https://…]]></link>，
 * 若先执行 /<[^>]+>/ 删除标签，`<![CDATA[…]]>` 会因为以 `<` 开头、以 `]]>` 结尾
 * 而被整段吃掉，链接变成空串 —— 表现为「该源解析出 0 条」且不报错。
 */
function clean(s, max) {
  var raw = String(s == null ? '' : s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  var t = unescapeXml(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
  if (max && t.length > max) {
    t = t.slice(0, max).replace(/[\s,;:，；：]+$/, '') + '…';
  }
  return t;
}

function tag(block, name) {
  var m = block.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + name + '>', 'i'));
  return m ? m[1] : '';
}

/* ---------------- 论文 ---------------- */

function parseArxiv(xml, cat) {
  var out = [];
  var entries = String(xml).match(/<entry>[\s\S]*?<\/entry>/g) || [];
  entries.forEach(function (e) {
    var rawId = clean(tag(e, 'id'), 0);
    var idMatch = rawId.match(/abs\/([^v]+)(?:v\d+)?$/);
    var id = idMatch ? idMatch[1] : '';
    var title = clean(tag(e, 'title'), 0);
    if (!id || !title) return;

    var authors = [];
    var aRe = /<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g;
    var am;
    while ((am = aRe.exec(e)) !== null) {
      authors.push(clean(am[1], 0));
      if (authors.length >= 3) break;
    }

    /* 日期只取 YYYY-MM-DD：clean 的截断会加省略号，这里不能复用它。
     * 同时保留完整 ISO 时间，供前端按北京时间判断「今日发表」。 */
    var pubRaw = clean(tag(e, 'published'), 0);
    var updRaw = clean(tag(e, 'updated'), 0);
    var pub = pubRaw.slice(0, 10);
    var upd = updRaw.slice(0, 10);
    var doi = clean(tag(e, 'arxiv:doi'), 0);
    var catTerm = '';
    var cm = e.match(/<arxiv:primary_category[^>]*term="([^"]+)"/);
    if (cm) catTerm = cm[1];

    out.push({
      id: id,
      title: title,
      authors: authors,
      summary: clean(tag(e, 'summary'), SUMMARY_CHARS),
      cat: catTerm || cat,
      published: pub,
      /* 完整时间戳用于 UTC/北京时间换算；published 仍保留日期供旧代码使用 */
      publishedAt: pubRaw || '',
      /* updated：arXiv 版本更新时间，与首次发布、抓取时间分开保存 */
      updated: upd || '',
      updatedAt: updRaw || '',
      doi: doi || '',
      source: 'arXiv',
      url: 'https://arxiv.org/abs/' + id
    });
  });
  return out;
}

async function fetchPapers() {
  var all = [];
  var okCats = [];
  var failures = [];
  for (var i = 0; i < ARXIV_CATS.length; i++) {
    var cat = ARXIV_CATS[i];
    var url = 'https://export.arxiv.org/api/query?search_query=' + encodeURIComponent('cat:' + cat) +
      '&sortBy=submittedDate&sortOrder=descending&max_results=8';
    try {
      var xml = await get(url);
      var rows = parseArxiv(xml, cat);
      all = all.concat(rows);
      if (rows.length) okCats.push(cat + '(' + rows.length + ')');
      else {
        /* 返回 0 条不是「成功」：必须记为来源异常，避免把空页当更新成功。 */
        failures.push({ source: 'arXiv', category: cat, msg: '返回 0 条结果' });
        console.warn('  ! arXiv ' + cat + ' 返回 0 条');
      }
    } catch (e) {
      console.warn('  ! arXiv ' + cat + ' 失败：' + e.message);
      failures.push({ source: 'arXiv', category: cat, msg: String(e && e.message || e).slice(0, 120) });
    }
    /* arXiv 对连续请求有速率限制（建议 3 秒间隔）。无论成功失败都留间隔，
     * 否则失败后的下一次请求会立即撞上限流。 */
    if (i < ARXIV_CATS.length - 1) await new Promise(function (r) { setTimeout(r, 3200); });
  }

  /* 去重（同一论文可能同时挂多个分类）+ 按提交日期倒序 */
  var seen = {};
  var uniq = all.filter(function (p) {
    if (seen[p.id]) return false;
    seen[p.id] = 1;
    return true;
  });
  uniq.sort(function (a, b) { return String(b.published).localeCompare(String(a.published)); });

  return { items: uniq.slice(0, MAX_PAPERS), total: uniq.length, okCats: okCats, failures: failures };
}

/* ---------------- 报道 ---------------- */

function parseRss(xml, source) {
  var out = [];
  var items = String(xml).match(/<item[\s>][\s\S]*?<\/item>/g) || [];
  items.forEach(function (it) {
    var title = clean(tag(it, 'title'), 0);
    var link = clean(tag(it, 'link'), 0);
    /* 部分 RSS 把链接写在 <guid isPermaLink="true"> 里 */
    if (!link || link.indexOf('http') !== 0) {
      var g = tag(it, 'guid');
      if (/^https?:/.test(clean(g, 0))) link = clean(g, 0);
    }
    if (!title || !link) return;

    var date = new Date(clean(tag(it, 'pubDate'), 0));
    out.push({
      title: title,
      summary: clean(tag(it, 'description'), 160),
      source: source,
      date: isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10),
      url: link
    });
  });
  return out.slice(0, 8);
}

async function fetchNews() {
  var all = [];
  var okFeeds = [];
  var failures = [];
  for (var i = 0; i < NEWS_FEEDS.length; i++) {
    var f = NEWS_FEEDS[i];
    try {
      var xml = await get(f.url);
      var rows = parseRss(xml, f.name);
      all = all.concat(rows);
      if (rows.length) okFeeds.push(f.name + '(' + rows.length + ')');
      else {
        failures.push({ source: f.name, msg: '返回 0 条结果' });
        console.warn('  ! ' + f.name + ' 返回 0 条');
      }
    } catch (e) {
      console.warn('  ! ' + f.name + ' 失败：' + e.message);
      failures.push({ source: f.name, msg: String(e && e.message || e).slice(0, 120) });
    }
  }
  all.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  return { items: all.slice(0, MAX_NEWS), total: all.length, okFeeds: okFeeds, failures: failures };
}

/* ---------------- 输出 ---------------- */

/* ---------------- 增量合并（V1.11） ----------------
 * 每日抓取只追加新论文、更新已有元数据，**不覆盖历史**。
 * 同一论文按 arXiv ID → DOI → 归一化标题合并；多来源命中时保留来源清单。
 * firstSeen（首次被抓取）与 published（论文首次发布）严格分开。 */

function normTitle(s) {
  return String(s == null ? '' : s)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function cleanArxivId(v) {
  return String(v == null ? '' : v)
    .replace(/^https?:\/\/arxiv\.org\/abs\//i, '')
    .replace(/^arxiv:/i, '')
    .replace(/v\d+$/i, '')
    .trim();
}

function cleanDoi(v) {
  return String(v == null ? '' : v)
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, '')
    .replace(/^doi:\s*/, '')
    .replace(/\/pdf\/?$/, '')
    .trim();
}

function aliasKeys(p) {
  var out = [];
  var id = cleanArxivId(p && (p.id || p.arxivId));
  if (id) out.push('arxiv:' + id);
  var doi = cleanDoi(p && p.doi);
  if (doi) out.push('doi:' + doi);
  var t = normTitle(p && (p.originalTitle || p.title));
  if (t.length >= 12) out.push('title:' + t);
  return out;
}

function primaryKey(p) {
  var a = aliasKeys(p);
  return a.length ? a[0] : '';
}

function uniqStrings(list) {
  var seen = {};
  return (list || []).filter(function (x) {
    var k = String(x == null ? '' : x);
    if (!k || seen[k]) return false;
    seen[k] = 1;
    return true;
  });
}

function mergePaper(old, fresh, nowIso, today) {
  var out = Object.assign({}, old || {});
  ['id', 'title', 'summary', 'cat', 'published', 'publishedAt', 'updated', 'updatedAt', 'url', 'doi', 'source'].forEach(function (k) {
    var v = fresh && fresh[k];
    if (v != null && String(v).trim() !== '') out[k] = v;
  });
  if (fresh && Array.isArray(fresh.authors) && fresh.authors.length) out.authors = fresh.authors.slice();
  out.id = cleanArxivId(out.id || out.arxivId);
  out.doi = cleanDoi(out.doi) || (out.doi || '');
  var sources = (old && (old.sources || (old.source ? [old.source] : [])) || [])
    .concat(fresh && fresh.source ? [fresh.source] : [])
    .concat(fresh && Array.isArray(fresh.sources) ? fresh.sources : []);
  out.sources = uniqStrings(sources);
  out.source = out.source || out.sources[0] || 'arXiv';
  out.firstSeen = (old && old.firstSeen) || (old && old.published) || today;
  out.fetchedAt = nowIso;
  return out;
}

function newPaperRecord(p, nowIso, today) {
  var out = Object.assign({}, p || {});
  out.id = cleanArxivId(out.id || out.arxivId);
  out.doi = cleanDoi(out.doi) || (out.doi || '');
  out.source = out.source || 'arXiv';
  out.sources = uniqStrings((out.sources || []).concat([out.source]));
  out.published = out.published || '';
  out.publishedAt = out.publishedAt || '';
  out.updated = out.updated || '';
  out.updatedAt = out.updatedAt || '';
  out.firstSeen = today;
  out.fetchedAt = nowIso;
  return out;
}

function dateMs(v) {
  var s = String(v || '');
  if (!s) return null;
  var t = Date.parse(s.length === 10 ? s + 'T00:00:00Z' : s);
  return isNaN(t) ? null : t;
}

function sortPapers(a, b) {
  return String(b.published || '').localeCompare(String(a.published || '')) ||
    String(b.firstSeen || '').localeCompare(String(a.firstSeen || '')) ||
    String(a.id || '').localeCompare(String(b.id || ''));
}

function newsKey(n) {
  var u = String(n && n.url || '').replace(/#.*$/, '').replace(/\/$/, '').toLowerCase();
  return u || ('title:' + normTitle(n && n.title));
}

function mergeNews(old, fresh, nowIso, today) {
  var out = Object.assign({}, old || {});
  ['title', 'summary', 'source', 'date', 'url'].forEach(function (k) {
    var v = fresh && fresh[k];
    if (v != null && String(v).trim() !== '') out[k] = v;
  });
  var sources = (old && (old.sources || (old.source ? [old.source] : [])) || [])
    .concat(fresh && fresh.source ? [fresh.source] : []);
  out.sources = uniqStrings(sources);
  out.source = out.source || out.sources[0] || '';
  out.firstSeen = (old && old.firstSeen) || (old && old.date) || today;
  out.fetchedAt = nowIso;
  return out;
}

function mergeDaily(existing, fresh, now, opts) {
  opts = opts || {};
  var nowD = (now instanceof Date) ? now : new Date(now || Date.now());
  var nowIso = nowD.toISOString();
  var today = nowIso.slice(0, 10);
  var oldPapers = Array.isArray(existing && existing.papers) ? existing.papers : [];
  var oldNews = Array.isArray(existing && existing.news) ? existing.news : [];
  var freshPapers = Array.isArray(fresh && fresh.papers) ? fresh.papers : [];
  var freshNews = Array.isArray(fresh && fresh.news) ? fresh.news : [];

  var index = {};
  var slots = [];
  function findSlot(item) {
    var keys = aliasKeys(item);
    for (var i = 0; i < keys.length; i++) if (index[keys[i]]) return index[keys[i]];
    return null;
  }
  function register(slot) {
    aliasKeys(slot.item).forEach(function (k) { index[k] = slot; });
    if (!slot.key) slot.key = primaryKey(slot.item);
  }
  oldPapers.forEach(function (p) {
    var hit = findSlot(p);
    /* 旧数据内部重复：合并到同一实体，但不伪造“今天重新抓取”。 */
    if (hit) { hit.item = mergePaper(hit.item, p, hit.item.fetchedAt || nowIso, today); register(hit); return; }
    var slot = { key: primaryKey(p), item: p, isNew: false, touched: false };
    register(slot);
    slots.push(slot);
  });

  var newPapers = 0;
  var updatedPapers = 0;
  freshPapers.forEach(function (p) {
    var hit = findSlot(p);
    if (hit) {
      hit.item = mergePaper(hit.item, p, nowIso, today);
      hit.touched = true;
      updatedPapers++;
      register(hit);
    } else {
      var item = newPaperRecord(p, nowIso, today);
      var slot = { key: primaryKey(item), item: item, isNew: true, touched: true };
      register(slot);
      slots.push(slot);
      newPapers++;
    }
  });

  var cutoff = nowD.getTime() - PAPER_KEEP_DAYS * 86400000;
  var seenKey = {};
  var papers = slots.map(function (s) { return s.item; }).filter(function (p) {
    var t = dateMs(p.published || p.firstSeen);
    return t == null || t >= cutoff;
  }).filter(function (p) {
    var k = primaryKey(p) || normTitle(p.title);
    if (!k || seenKey[k]) return false;
    seenKey[k] = 1;
    return true;
  }).sort(sortPapers).slice(0, opts.maxPapers || MAX_PAPER_HISTORY);

  var newsIndex = {};
  var newsSlots = [];
  function registerNews(slot) {
    var k = newsKey(slot.item);
    if (k) newsIndex[k] = slot;
    newsSlots.push(slot);
  }
  oldNews.forEach(function (n) {
    var k = newsKey(n);
    if (k && newsIndex[k]) {
      newsIndex[k].item = mergeNews(newsIndex[k].item, n, newsIndex[k].item.fetchedAt || nowIso, today);
      return;
    }
    registerNews({ key: k, item: n, isNew: false });
  });
  var newNews = 0;
  freshNews.forEach(function (n) {
    var k = newsKey(n);
    var hit = k ? newsIndex[k] : null;
    if (hit) {
      hit.item = mergeNews(hit.item, n, nowIso, today);
    } else {
      var item = mergeNews(null, n, nowIso, today);
      registerNews({ key: k, item: item, isNew: true });
      newNews++;
    }
  });
  var newsCutoff = nowD.getTime() - NEWS_KEEP_DAYS * 86400000;
  var seenNews = {};
  var news = newsSlots.map(function (s) { return s.item; }).filter(function (n) {
    var t = dateMs(n.date || n.firstSeen);
    return t == null || t >= newsCutoff;
  }).filter(function (n) {
    var k = newsKey(n);
    if (!k || seenNews[k]) return false;
    seenNews[k] = 1;
    return true;
  }).sort(function (a, b) {
    return String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.firstSeen || '').localeCompare(String(a.firstSeen || ''));
  }).slice(0, opts.maxNews || MAX_NEWS_HISTORY);

  return {
    papers: papers, news: news, community: COMMUNITY,
    newPapers: newPapers, updatedPapers: updatedPapers, newNews: newNews
  };
}

function buildStatus(existing, merged, info, now) {
  var t = (now instanceof Date) ? now : new Date(now || Date.now());
  var nowIso = t.toISOString();
  var prev = (existing && existing.sync) || {};
  var failures = (info && info.failures) || [];
  var paperOk = !!(info && info.paperOk);
  var newsOk = !!(info && info.newsOk);
  var ok = paperOk || newsOk;
  return {
    lastAttemptAt: nowIso,
    lastSuccessAt: ok ? nowIso : (prev.lastSuccessAt || null),
    newPapers: merged.newPapers || 0,
    updatedPapers: merged.updatedPapers || 0,
    newNews: merged.newNews || 0,
    totalPapers: merged.papers.length,
    totalNews: merged.news.length,
    sources: {
      papers: (info && info.paperSources) || [],
      news: (info && info.newsSources) || []
    },
    failures: failures,
    ok: ok,
    partial: ok && failures.length > 0,
    status: !ok ? 'failed' : (failures.length ? 'partial' : 'ok')
  };
}

function validatePayload(payload) {
  var errors = [];
  if (!payload || typeof payload !== 'object') return { ok: false, errors: ['payload 不是对象'] };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(payload.updated || ''))) errors.push('updated 不是 YYYY-MM-DD');
  ['papers', 'news', 'community'].forEach(function (k) {
    if (!Array.isArray(payload[k])) errors.push(k + ' 不是数组');
  });
  var keys = {};
  (payload.papers || []).forEach(function (p, i) {
    if (!p || !String(p.id || '').trim()) errors.push('papers[' + i + '] 缺少 arXiv ID');
    if (!p || !String(p.title || '').trim()) errors.push('papers[' + i + '] 缺少标题');
    if (!p || !String(p.url || '').trim()) errors.push('papers[' + i + '] 缺少原文链接');
    if (p && p.published && !/^\d{4}-\d{2}-\d{2}$/.test(String(p.published))) {
      errors.push('papers[' + i + '] published 格式错误');
    }
    var k = primaryKey(p);
    if (k && keys[k]) errors.push('papers 重复：' + k);
    if (k) keys[k] = 1;
  });
  (payload.news || []).forEach(function (n, i) {
    if (!n || !String(n.title || '').trim()) errors.push('news[' + i + '] 缺少标题');
    if (!n || !String(n.url || '').trim()) errors.push('news[' + i + '] 缺少链接');
  });
  var total = (payload.papers || []).length + (payload.news || []).length;
  if (!total) errors.push('空数据：papers 与 news 均为空');
  return { ok: errors.length === 0, errors: errors.slice(0, 10) };
}

function readExisting(file) {
  if (!fs.existsSync(file)) return { ok: true, data: null, missing: true };
  try {
    var code = fs.readFileSync(file, 'utf8');
    var sandbox = {};
    new Function('window', code)(sandbox);
    var data = sandbox.ASTRUM_DAILY;
    if (!data || typeof data !== 'object') {
      return { ok: false, data: null, error: 'ASTRUM_DAILY 未定义或不是对象' };
    }
    return { ok: true, data: data };
  } catch (e) {
    return { ok: false, data: null, error: String(e && e.message || e).slice(0, 160) };
  }
}

function writeAtomic(file, code) {
  var tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, code, 'utf8');
  fs.renameSync(tmp, file);
}

/* 无变化时不产生无意义提交：忽略 generatedAt / lastAttemptAt 这类每次都会变的时间戳。 */
function comparableOf(d) {
  if (!d || typeof d !== 'object') return null;
  var s = d.sync || null;
  /* 忽略每次抓取都会变的 fetchedAt / generatedAt / lastAttemptAt：
   * 只要内容与成功日期没变，就不应产生无意义提交。 */
  function strip(items) {
    return (items || []).map(function (x) {
      var o = Object.assign({}, x || {});
      delete o.fetchedAt;
      return o;
    });
  }
  return {
    updated: d.updated,
    papers: strip(d.papers),
    news: strip(d.news),
    community: d.community,
    sync: s ? {
      lastSuccessAt: String(s.lastSuccessAt || '').slice(0, 10),
      newPapers: s.newPapers, updatedPapers: s.updatedPapers,
      newNews: s.newNews, totalPapers: s.totalPapers, totalNews: s.totalNews,
      sources: s.sources, failures: s.failures, ok: s.ok, partial: s.partial, status: s.status
    } : null
  };
}

function shouldWrite(existing, next) {
  if (!existing) return true;
  return JSON.stringify(comparableOf(existing)) !== JSON.stringify(comparableOf(next));
}

/* 顶层结构是前端 core/app.js「每日前沿」面板的契约：
 * updated 显示在标题行，papers/news/community 必须都是数组，缺一个就是空白面板。
 * 单独抽出来是为了能在离线测试里验证字段名与日期格式，不必真的联网跑一次。 */
function buildPayload(papers, news, now, existing, status) {
  var t = now || new Date();
  var items = Array.isArray(papers) ? papers : ((papers && papers.items) || []);
  var newsItems = Array.isArray(news) ? news : ((news && news.items) || []);
  var last = status && status.lastSuccessAt ? String(status.lastSuccessAt).slice(0, 10) : '';
  var payload = {
    updated: last || t.toISOString().slice(0, 10),
    generatedAt: t.toISOString(),
    note: '每日 UTC 01:00 增量同步；内容未经本项目核验，不参与答案推理。',
    papers: items,
    news: newsItems,
    community: COMMUNITY
  };
  if (status) payload.sync = status;
  return payload;
}

function render(data) {
  /* `</` 转义成 `<\/`：JSON 里两者等价，JSON.parse 结果不变。
   * 但 data/daily.js 会被 build-standalone 内联进 <script>，
   * 一旦某条摘要里出现字面的 </script>（RSS 里的 &lt;/script&gt; 经 clean 后会还原成它），
   * 浏览器会在那里提前闭合脚本，后面的代码全变成文本——表现为白屏加一个莫名其妙的语法错。
   * 作为外部文件加载时不触发，所以这个坑只在单文件版出现，很难在开发时发现。 */
  var body = JSON.stringify(data, null, 2)
    .replace(/<\//g, '<\\/')
    .replace(/\n/g, '\n  ');

  return [
    '/* ASTRUM · 每日前沿（自动生成，请勿手工编辑）',
    ' *',
    ' * 由 tools/sync-daily.js 生成，GitHub Actions 每天 01:00 UTC 运行一次。',
    ' * 要改来源清单或条数上限，改那个脚本，不要改本文件。',
    ' *',
    ' * 内容性质：预印本与机构报道的标题/摘要，**未经本项目核验**，',
    ' * 因此不参与答案推理，只作为阅读入口与提问引子。',
    ' */',
    '(function (root) {',
    "  'use strict';",
    '',
    '  root.ASTRUM_DAILY = ' + body + ';',
    '})(typeof window !== \'undefined\' ? window : this);',
    ''
  ].join('\n');
}

/* 开始更新标记：只改 sync.status，不动论文与报道。
 * 由 daily.yml 在抓取前写入并提交，页面可显示「正在更新」；
 * 若运行中断，前端会把超过 15 分钟的 running 视为上次未完成。 */
function markRunning(now, file) {
  var t = now || new Date();
  var target = file || OUT;
  var existingRead = readExisting(target);
  if (!existingRead.ok) return { ok: false, error: existingRead.error };
  var existing = existingRead.data;
  if (!existing) return { ok: true, skipped: true };
  var prev = existing.sync || {};
  var status = {
    lastAttemptAt: t.toISOString(),
    lastSuccessAt: prev.lastSuccessAt || null,
    newPapers: 0, updatedPapers: 0, newNews: 0,
    totalPapers: (existing.papers || []).length,
    totalNews: (existing.news || []).length,
    sources: prev.sources || { papers: [], news: [] },
    failures: prev.failures || [],
    ok: null, partial: null,
    status: 'running'
  };
  var payload = buildPayload({ items: existing.papers || [] }, { items: existing.news || [] }, t, existing, status);
  var check = validatePayload(payload);
  if (!check.ok) return { ok: false, errors: check.errors };
  writeAtomic(target, render(payload));
  return { ok: true, data: payload };
}

function beijingDate(d) {
  var b = new Date((d instanceof Date ? d.getTime() : Date.parse(d)) + 8 * 3600000);
  return b.getUTCFullYear() + '-' + pad2(b.getUTCMonth() + 1) + '-' + pad2(b.getUTCDate());
}
function pad2(n) { return n < 10 ? '0' + n : String(n); }

/* 备用定时器防重复：只有“今天已经成功同步且状态 ok”才跳过。
 * partial / failed 仍允许后一次运行补救失败来源。 */
function alreadySyncedToday(now, file) {
  var read = readExisting(file || OUT);
  if (!read.ok || !read.data || !read.data.sync) return false;
  var s = read.data.sync;
  if (s.status !== 'ok' || !s.lastSuccessAt) return false;
  var last = new Date(s.lastSuccessAt);
  if (isNaN(last.getTime())) return false;
  return beijingDate(last) === beijingDate(now || new Date());
}

async function main() {
  var dry = process.argv.indexOf('--dry-run') >= 0;
  var mark = process.argv.indexOf('--mark-running') >= 0;
  var check = process.argv.indexOf('--check-today') >= 0;

  /* 只输出单行 SKIP/RUN，供 GitHub Actions 写入 GITHUB_OUTPUT。 */
  if (check) {
    console.log(alreadySyncedToday(new Date()) ? 'SKIP' : 'RUN');
    return;
  }

  console.log('ASTRUM 每日前沿同步 ' + new Date().toISOString());

  if (mark) {
    var marked = markRunning(new Date());
    if (!marked.ok) {
      console.error('\n× 无法写入更新状态：' + (marked.error || (marked.errors || []).join('；')));
      process.exit(1);
    }
    if (marked.skipped) console.log('首次同步，无历史数据，跳过运行标记');
    else console.log('已标记 sync.status=running');
    return;
  }

  /* 先读旧数据：读不懂就停止，绝不用新文件覆盖可能仍然有效的历史。 */
  var existingRead = readExisting(OUT);
  if (!existingRead.ok) {
    console.error('\n× 现有 data/daily.js 无法解析，停止写入以免破坏历史数据：' + existingRead.error);
    process.exit(1);
  }
  var existing = existingRead.data;

  console.log('- 抓取预印本（arXiv）…');
  var papers = await fetchPapers();
  console.log('- 抓取机构报道（RSS）…');
  var news = await fetchNews();

  var failures = (papers.failures || []).concat(news.failures || []);
  var allFailed = !papers.okCats.length && !news.okFeeds.length;
  var now = new Date();

  console.log('');
  console.log('  本次抓取论文 ' + papers.items.length + ' 条' +
    (papers.okCats.length ? '（' + papers.okCats.join(' ') + '）' : '（全部失败）'));
  console.log('  本次抓取报道 ' + news.items.length + ' 条' +
    (news.okFeeds.length ? '（' + news.okFeeds.join(' ') + '）' : '（全部失败）'));

  /* 所有来源都失败：保留旧论文/报道，但必须把失败状态写进数据文件，
   * 否则页面只能看到“上次成功”，无法区分“今天失败了”。
   * 有历史数据时写状态并以 1 退出（工作流会提交状态后把运行标红）；
   * 没有历史数据时无法生成有效文件，直接退出 1。 */
  if (allFailed) {
    failures.forEach(function (f) { console.error('  - ' + f.source + (f.category ? '/' + f.category : '') + '：' + f.msg); });
    var preserved = mergeDaily(existing, { papers: [], news: [] }, now);
    if (existing && (preserved.papers.length || preserved.news.length)) {
      var failedStatus = buildStatus(existing, preserved, {
        paperOk: false, newsOk: false, paperSources: [], newsSources: [], failures: failures
      }, now);
      var failedPayload = buildPayload(
        { items: preserved.papers }, { items: preserved.news }, now, existing, failedStatus
      );
      var failedCheck = validatePayload(failedPayload);
      if (failedCheck.ok && !dry) {
        writeAtomic(OUT, render(failedPayload));
        console.error('\n× 所有来源均失败；已保留 ' + preserved.papers.length + ' 篇论文 / ' +
          preserved.news.length + ' 条报道，并写入失败状态');
      }
    } else {
      console.error('\n× 所有来源均失败，且没有可保留的历史数据；未写入');
    }
    process.exit(1);
  }

  var merged = mergeDaily(existing, { papers: papers.items, news: news.items }, now);
  var status = buildStatus(existing, merged, {
    paperOk: papers.okCats.length > 0,
    newsOk: news.okFeeds.length > 0,
    paperSources: papers.okCats,
    newsSources: news.okFeeds,
    failures: failures
  }, now);
  var payload = buildPayload({ items: merged.papers }, { items: merged.news }, now, existing, status);

  console.log('  新增论文 ' + merged.newPapers + ' 条，更新已有 ' + merged.updatedPapers +
    ' 条，保留总计 ' + merged.papers.length + ' 条');
  console.log('  新增报道 ' + merged.newNews + ' 条，保留总计 ' + merged.news.length + ' 条');
  console.log('  社区 ' + COMMUNITY.length + ' 个入口');
  if (failures.length) {
    console.log('  部分来源失败 ' + failures.length + ' 个（已保留历史数据）');
    failures.forEach(function (f) { console.log('    - ' + f.source + (f.category ? '/' + f.category : '') + '：' + f.msg); });
  }

  var check = validatePayload(payload);
  if (!check.ok) {
    console.error('\n× 数据结构校验失败，未写入 data/daily.js：');
    check.errors.forEach(function (e) { console.error('  - ' + e); });
    process.exit(1);
  }

  var code = render(payload);
  if (dry) {
    console.log('\n--dry-run：未写入，预计 ' + Buffer.byteLength(code, 'utf8') + ' 字节');
    return;
  }
  if (!shouldWrite(existing, payload)) {
    console.log('\n无新增内容且状态未变化，跳过写入（避免无意义提交）');
    return;
  }
  writeAtomic(OUT, code);
  console.log('\n已写入 data/daily.js（' + Buffer.byteLength(code, 'utf8') + ' 字节）');
}

/* 供测试与调试复用：解析与合并函数是纯函数，应当能被单独验证 */
module.exports = {
  parseArxiv: parseArxiv,
  parseRss: parseRss,
  clean: clean,
  buildPayload: buildPayload,
  render: render,
  mergeDaily: mergeDaily,
  markRunning: markRunning,
  alreadySyncedToday: alreadySyncedToday,
  buildStatus: buildStatus,
  validatePayload: validatePayload,
  readExisting: readExisting,
  writeAtomic: writeAtomic,
  shouldWrite: shouldWrite,
  primaryKey: primaryKey,
  aliasKeys: aliasKeys,
  COMMUNITY: COMMUNITY,
  ARXIV_CATS: ARXIV_CATS,
  MAX_PAPERS: MAX_PAPERS,
  MAX_NEWS: MAX_NEWS,
  PAPER_KEEP_DAYS: PAPER_KEEP_DAYS,
  NEWS_KEEP_DAYS: NEWS_KEEP_DAYS
};

if (require.main === module) {
  main().catch(function (e) {
    console.error('同步失败：' + (e && e.stack || e));
    process.exit(1);
  });
}
