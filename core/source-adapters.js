/* ASTRUM · 资料 Provider 适配层（纯归一化，无网络、无缓存、无健康状态）
 *
 * 从 core/sources.js 分离出的职责：
 *  - 查询转换（中文实体 → 英文检索词）；
 *  - 各 Provider 原始响应 → 统一条目结构（normalize*）；
 *  - arXiv Atom XML 解析；
 *  - 统一字段语义（dateKind / version / uncertainty / doi / arxivId / pdfUrl）。
 *
 * 约束：
 *  - 不 fetch、不读缓存、不改健康度；网络与预算仍由 Sources 负责；
 *  - 缺失字段保持空值，不编造 DOI、arXiv 编号、pdfUrl 或来源链接；
 *  - 摘要只作为摘要，不冒充全文。
 */
(function (root) {
  'use strict';

  function stripHtml(t) {
    return String(t || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function shortText(t, n) {
    var s2 = stripHtml(t);
    return s2.length > n ? s2.slice(0, n - 1) + '…' : s2;
  }

  /* 统一返回字段（缺项为 null，不省略，便于下游判断「没有」与「未知」） */
  function blankItem() {
    return {
      date: null,
      dateKind: null,
      authors: [], doi: '', extra: {},
      excerpt: '',
      version: '',
      uncertainty: ''
    };
  }

  function findUncertainty(text) {
    var t = String(text || '');
    var m = t.match(/(?:[±]\s*[\d.]+(?:\s*[×x]\s*10\s*\^?\s*-?\d+)?)/) ||
      t.match(/\b(?:uncertaint(?:y|ies)|error|errors|confidence interval|scatter)\b[^.;]{0,60}/i) ||
      t.match(/[\d.]+\s*%\s*(?:error|uncertainty|uncertain)/i);
    return m ? String(m[0]).replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  }

  function versionOf(w, doi) {
    var d = String(doi || '').toLowerCase();
    if (/arxiv|biorxiv|medrxiv|ssrn|figshare|zenodo|osf/.test(d)) return 'preprint';
    var type = String((w && w.type) || '').toLowerCase();
    if (type === 'preprint') return 'preprint';
    if (/arxiv|preprint/i.test(String((w && w.title) || ''))) return 'preprint';
    return 'published';
  }

  function crossrefText(s) {
    return String(s == null ? '' : s)
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ').trim();
  }
  function crossrefDate(it) {
    var src = (it && (it.published || it.issued)) || {};
    var p = src['date-parts'] && src['date-parts'][0];
    if (!p || !p.length || !p[0]) return null;
    return [p[0], p[1] || 1, p[2] || 1].map(function (n, i) {
      return i === 0 ? String(n) : ('0' + n).slice(-2);
    }).join('-');
  }
  function xmlInner(block, tag) {
    var m = String(block || '').match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)<\\/' + tag + '>'));
    return m ? crossrefText(m[1]) : '';
  }

  function invAbstract(idx) {
    if (!idx) return '';
    var words = [];
    Object.keys(idx).forEach(function (w) {
      idx[w].forEach(function (i) { words[i] = w; });
    });
    return words.join(' ');
  }

  /* 中文实体 → 英文检索词（NASA / OpenAlex 只认英文）。
   * 空查询必须直接返回空串；星表优先于知识库（避免口语别名跑偏）。 */
  var PLANET_EN = { '水星': 'Mercury', '金星': 'Venus', '火星': 'Mars', '木星': 'Jupiter', '土星': 'Saturn', '天王星': 'Uranus', '海王星': 'Neptune', '月球': 'Moon', '太阳': 'Sun' };
  function enQueryFor(q) {
    var s2 = String(q == null ? '' : q).trim();
    if (!s2) return '';
    if (PLANET_EN[s2]) return PLANET_EN[s2];
    var C = root.CATALOG, K = root.KNOWLEDGE;
    if (C) {
      var qLower = s2.toLowerCase();
      for (var j = 0; j < C.dso.length; j++) {
        var d = C.dso[j];
        if ((d.cn && d.cn === s2) || (d.id && d.id.toLowerCase() === qLower) || (d.k && d.k === qLower)) {
          return d.en || d.id;
        }
      }
      for (var k = 0; k < C.stars.length; k++) {
        var st = C.stars[k];
        if ((st.cn && st.cn === s2) || (st.en && st.en.toLowerCase() === qLower)) return st.en;
      }
      for (var m = 0; m < C.constellations.length; m++) {
        var co = C.constellations[m];
        if (co.cn === s2 || co.abbr && co.abbr.toLowerCase() === qLower) return co.en;
      }
    }
    if (K) {
      for (var i = 0; i < K.entries.length; i++) {
        var e = K.entries[i];
        if (!e.cn) continue;
        if (e.cn === s2 || (e.aliases || []).indexOf(s2) >= 0) return e.en || s2;
      }
    }
    return s2;
  }

  /* ---------------- Provider 响应归一化 ---------------- */

  function normalizeNasa(d, q) {
    var arr = (d && d.collection && d.collection.items) || [];
    return arr.slice(0, 3).map(function (it) {
      var md = (it.data && it.data[0]) || {};
      var link = (it.links && it.links[0] && it.links[0].href) || '';
      var body = md.description || md.title || '';
      var o = blankItem();
      o.title = md.title || q;
      o.snippet = shortText(body, 180);
      o.excerpt = shortText(body, 600);
      o.url = 'https://images.nasa.gov/details/' + encodeURIComponent(md.nasa_id || '');
      o.host = 'images.nasa.gov';
      o.thumb = link;
      o.date = md.date_created || null;
      o.dateKind = o.date ? 'released' : null;
      o.sourceType = 'image';
      o.uncertainty = findUncertainty(body);
      o.authors = md.photographer ? [md.photographer] : [];
      o.extra = { center: md.center || '', nasaId: md.nasa_id || '' };
      return o;
    }).filter(function (x) { return x.snippet; });
  }

  function normalizeOpenAlex(d, q) {
    return (d && d.results || []).slice(0, 3).map(function (w) {
      var abs = invAbstract(w.abstract_inverted_index);
      var authors = ((w.authorships || []).map(function (a) {
        return a && a.author && a.author.display_name;
      })).filter(Boolean);
      var o = blankItem();
      o.title = w.title || w.display_name || q;
      o.snippet = shortText(abs || (w.concepts || []).map(function (c) { return c.display_name; }).join('、'), 180);
      o.excerpt = shortText(abs, 1600);
      o.url = w.doi || w.id || '';
      o.host = 'openalex.org';
      o.date = w.publication_date || (w.publication_year ? String(w.publication_year) : null);
      o.dateKind = o.date ? 'published' : null;
      o.sourceType = 'paper';
      o.doi = (w.doi || '').replace(/^https?:\/\/doi\.org\//, '');
      o.version = versionOf(w, o.doi);
      o.uncertainty = findUncertainty(abs);
      o.authors = authors.slice(0, 6);
      o.extra = {
        citedBy: w.cited_by_count || 0, type: w.type || '',
        venue: (w.primary_location && w.primary_location.source && w.primary_location.source.display_name) || '',
        pdfUrl: (w.best_oa_location && w.best_oa_location.pdf_url) ||
          (w.open_access && w.open_access.oa_url) || '',
        arxivId: (w.ids && w.ids.arxiv) ? String(w.ids.arxiv).replace(/^https?:\/\/arxiv.org\/abs\//, '') : ''
      };
      return o;
    }).filter(function (x) { return x.snippet; });
  }

  function normalizeS2(d, q) {
    return (d && d.data || []).slice(0, 3).map(function (p) {
      var ext = p.externalIds || {};
      var link = p.url || (ext.DOI ? 'https://doi.org/' + ext.DOI : '') || '';
      var o = blankItem();
      o.title = p.title || q;
      o.snippet = shortText(p.abstract || p.title || '', 180);
      o.excerpt = shortText(p.abstract, 1600);
      o.url = link;
      o.host = 'semanticscholar.org';
      o.date = p.publicationDate || (p.year ? String(p.year) : null);
      o.dateKind = o.date ? 'published' : null;
      o.sourceType = 'paper';
      o.doi = ext.DOI || '';
      o.version = ext.ArXiv ? 'preprint' : versionOf({ type: '', title: p.title }, o.doi);
      o.uncertainty = findUncertainty(p.abstract);
      o.authors = (p.authors || []).map(function (a) { return a && a.name; }).filter(Boolean).slice(0, 6);
      o.extra = {
        venue: p.venue || '',
        pdfUrl: (p.openAccessPdf && p.openAccessPdf.url) || '',
        arxivId: ext.ArXiv || ''
      };
      return o;
    }).filter(function (x) { return x.snippet; });
  }

  /* Crossref 只保留期刊/会议论文，避免把杂志新闻、学位论文当科研证据。 */
  var VENUE_OK = /(astronom|astrophys|monthly notices|mnras|physical review|nature|science|a&a|jcap|universe|galaxies|physics reports|journal of cosmology|cosmology and astroparticle|classical and quantum gravity|proceedings of the|aip conference|iau symposium)/i;
  var VENUE_BAD = /(physics world|europhysics news|accessscience|osf|preprint|news|magazine|press release)/i;

  function normalizeCrossref(d) {
    var items = (d && d.message && d.message.items) || [];
    return items.map(function (it) {
      var type = String(it.type || '').toLowerCase();
      if (!/journal-article|proceedings-article/.test(type)) return null;
      var title = crossrefText((it.title || [])[0] || '');
      var abs = crossrefText(it.abstract || '');
      if (!title) return null;
      var venue = crossrefText((it['container-title'] || [])[0] || '');
      if (!VENUE_OK.test(venue) || VENUE_BAD.test(venue)) return null;
      var o = blankItem();
      var doi = String(it.DOI || '').replace(/^https?:\/\/doi\.org\//, '');
      o.title = title;
      o.snippet = shortText(abs || title, 180);
      o.excerpt = shortText(abs || title, 1600);
      o.url = it.URL || (doi ? 'https://doi.org/' + doi : '');
      o.host = 'crossref.org';
      o.date = crossrefDate(it);
      o.dateKind = o.date ? 'published' : null;
      o.sourceType = 'paper';
      o.doi = doi;
      o.version = versionOf({ type: type, title: title }, doi);
      o.authors = (it.author || []).map(function (a) {
        return [a.given, a.family].filter(Boolean).join(' ') || a.name || '';
      }).filter(Boolean).slice(0, 6);
      o.uncertainty = findUncertainty(abs);
      var arx = doi.match(/10\.48550\/arxiv\.([0-9]{4}\.[0-9]{4,})/i);
      o.extra = {
        citedBy: it['is-referenced-by-count'] || 0,
        type: type,
        venue: venue,
        abstractMissing: !abs,
        arxivId: arx ? arx[1] : ''
      };
      return o;
    }).filter(Boolean).slice(0, 3);
  }

  function normalizeAds(d) {
    var docs = (d && d.response && d.response.docs) || [];
    return docs.map(function (p) {
      var title = String((p.title && p.title[0]) || '').trim();
      if (!title) return null;
      var abs = String((p.abstract || '') + '').trim();
      var doi = (p.doi && p.doi[0]) || '';
      var arx = (p.identifier || []).filter(function (s) { return /^arXiv:/i.test(s); })[0] || '';
      var o = blankItem();
      o.title = title;
      o.snippet = shortText(abs || title, 180);
      o.excerpt = shortText(abs || title, 1600);
      o.url = doi ? 'https://doi.org/' + doi : (arx ? 'https://arxiv.org/abs/' + arx.replace(/^arXiv:/i, '') : '');
      o.host = 'ui.adsabs.harvard.edu';
      o.date = p.pubdate ? String(p.pubdate).slice(0, 10) : (p.year ? String(p.year) : null);
      o.dateKind = o.date ? 'published' : null;
      o.sourceType = 'paper';
      o.doi = doi;
      o.version = arx ? 'preprint' : versionOf({ type: '', title: title }, doi);
      o.uncertainty = findUncertainty(abs);
      o.authors = (Array.isArray(p.author) ? p.author : []).slice(0, 6);
      o.extra = { venue: 'ADS', arxivId: arx.replace(/^arXiv:/i, ''), pdfUrl: '' };
      return o;
    }).filter(Boolean).slice(0, 3);
  }

  function normalizeWikiCore(d) {
    return (d && d.pages || []).slice(0, 3).map(function (pg) {
      var o = blankItem();
      o.title = pg.title;
      o.snippet = shortText(pg.excerpt, 180);
      o.excerpt = shortText(pg.excerpt, 600);
      o.url = 'https://zh.wikipedia.org/wiki/' + encodeURIComponent(pg.key || pg.title);
      o.host = 'zh.wikipedia.org';
      o.date = null;
      o.sourceType = 'encyclopedia';
      o.extra = { desc: pg.description || '' };
      return o;
    });
  }

  function normalizeWikiAction(d) {
    var arr = (d && d.query && d.query.search) || [];
    return arr.slice(0, 3).map(function (it) {
      var o = blankItem();
      o.title = it.title;
      o.snippet = shortText(it.snippet, 180);
      o.excerpt = shortText(it.snippet, 600);
      o.url = 'https://zh.wikipedia.org/wiki/' + encodeURIComponent(it.title);
      o.host = 'zh.wikipedia.org';
      o.date = it.timestamp || null;
      o.dateKind = o.date ? 'edited' : null;
      o.sourceType = 'encyclopedia';
      o.extra = { edited: it.timestamp || '' };
      return o;
    });
  }

  /* 解析 arXiv Atom XML。单独导出，便于离线测试（不依赖网络）。 */
  function parseArxivXml(xml) {
    var blocks = String(xml || '').split('<entry>').slice(1);
    return blocks.map(function (block) {
      var title = xmlInner(block, 'title');
      var summary = xmlInner(block, 'summary');
      if (!title) return null;
      var id = xmlInner(block, 'id');
      var arxivId = (id.match(/abs\/([^<\s]+)/) || [])[1] || '';
      var published = xmlInner(block, 'published');
      var authors = (block.match(/<name>([\s\S]*?)<\/name>/g) || [])
        .map(function (x) { return crossrefText(x.replace(/<\/?name>/g, '')); })
        .filter(Boolean);
      var o = blankItem();
      o.title = title;
      o.snippet = shortText(summary, 180);
      o.excerpt = shortText(summary, 1600);
      o.url = (id || (arxivId ? 'https://arxiv.org/abs/' + arxivId : '')).replace(/^http:\/\//i, 'https://');
      o.host = 'arxiv.org';
      o.date = published ? published.slice(0, 10) : null;
      o.dateKind = o.date ? 'published' : null;
      o.sourceType = 'paper';
      o.doi = '';
      o.version = 'preprint';
      o.uncertainty = findUncertainty(summary);
      o.authors = authors.slice(0, 6);
      o.extra = {
        venue: 'arXiv', arxivId: arxivId,
        pdfUrl: arxivId ? 'https://arxiv.org/pdf/' + arxivId : ''
      };
      return o;
    }).filter(function (x) { return x && x.title && x.snippet; }).slice(0, 3);
  }

  root.AstroSourceAdapters = {
    stripHtml: stripHtml,
    shortText: shortText,
    blankItem: blankItem,
    findUncertainty: findUncertainty,
    versionOf: versionOf,
    crossrefText: crossrefText,
    crossrefDate: crossrefDate,
    xmlInner: xmlInner,
    invAbstract: invAbstract,
    enQueryFor: enQueryFor,
    normalizeNasa: normalizeNasa,
    normalizeOpenAlex: normalizeOpenAlex,
    normalizeS2: normalizeS2,
    normalizeCrossref: normalizeCrossref,
    normalizeAds: normalizeAds,
    normalizeWikiCore: normalizeWikiCore,
    normalizeWikiAction: normalizeWikiAction,
    parseArxivXml: parseArxivXml
  };
})(typeof window !== 'undefined' ? window : globalThis);
