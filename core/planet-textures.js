/* ASTRUM · 行星程序化球面精灵（V2-SKY 阶段 4 增强）
 *
 * 目标：让星图里的行星不再是「纯色球/几条平条带」，而是按真实环流带纹、
 * 极区、标志性结构生成的球面贴图 + Lambert 光照 + 相位终结线。
 *
 * 纯程序化，不下载任何图片资源；离屏 canvas 生成一次后按（天体/尺寸/光照方向）缓存。
 * 依赖：无（仅 Canvas 2D）。无 document 时返回 null，调用方自行降级。
 */
(function (root) {
  'use strict';

  var SIZE_SMALL = 96;
  var SIZE_LARGE = 160;
  /* 精灵档位：按显示像素挑最小够用的一档。小行星走 64 档省算力，
   * 太阳系视图里的大球体走 256/384/512/768，避免把 384px 精灵放大成糊块。 */
  var TIERS = [64, 128, 192, 256, 384, 512, 768];
  var CACHE = {};
  var CACHE_MAX = 64;
  var DEG = Math.PI / 180;
  /* 单帧生成预算：拖动时每帧只允许一次贴图投影，超了先用小档顶上 */
  var FRAME_BUDGET_MS = 7;
  var frameUsed = 0;

  function beginFrame() { frameUsed = 0; }
  function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function tierFor(px) {
    for (var i = 0; i < TIERS.length; i++) if (px <= TIERS[i]) return TIERS[i];
    return TIERS[TIERS.length - 1];
  }

  /* ---------- 噪声 ---------- */
  function hash2(x, y, seed) {
    var n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function noise2(x, y, seed) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
    var c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
    var u = smooth(xf), v = smooth(yf);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  function fbm(x, y, seed, oct) {
    var s = 0, amp = 0.5, f = 1;
    for (var i = 0; i < oct; i++) {
      s += noise2(x * f, y * f, seed + i * 13) * amp;
      amp *= 0.5; f *= 2.03;
    }
    return s;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function mix(c1, c2, t) {
    t = clamp(t, 0, 1);
    return [c1[0] + (c2[0] - c1[0]) * t, c1[1] + (c2[1] - c1[1]) * t, c1[2] + (c2[2] - c1[2]) * t];
  }
  function angDiff(a, b) { var d = ((a - b) % 360 + 540) % 360 - 180; return d; }

  function seedOf(key) {
    var s = 0;
    for (var i = 0; i < key.length; i++) s = (s * 31 + key.charCodeAt(i)) >>> 0;
    return s % 1000;
  }

  /* ---------- 各天体表面色 ---------- */
  /* lat: -90..90（+北）；lon: -180..180 */
  function surface(key, u, v, lat, lon, seed) {
    switch (key) {
      case 'jupiter': {
        /* 纬向带 + 湍流；大红斑位于南纬 22° */
        var band = Math.sin(lat * DEG * 11.2) * 0.5 + 0.5;
        var turb = fbm(u * 24 + band * 2.6, lat * 0.42, seed, 4);
        var c = mix([214, 190, 156], [156, 112, 78], band * 0.9);
        c = mix(c, [238, 222, 196], turb * 0.45);
        var dLon = angDiff(lon, 120), dLat = lat + 22;
        var g = Math.pow((dLon / 26) * (dLon / 26) + (dLat / 8) * (dLat / 8), 1.5);
        if (g < 1) c = mix(c, [172, 84, 58], (1 - g) * 0.92);
        if (Math.abs(lat) > 60) c = mix(c, [146, 130, 118], (Math.abs(lat) - 60) / 30 * 0.65);
        return c;
      }
      case 'saturn': {
        var b2 = Math.sin(lat * DEG * 7.6) * 0.5 + 0.5;
        var w2 = fbm(u * 16, lat * 0.3, seed, 4);
        var c2 = mix([236, 218, 178], [198, 170, 126], b2 * 0.8);
        c2 = mix(c2, [246, 236, 208], w2 * 0.4);
        if (lat > 70) c2 = mix(c2, [118, 136, 150], (lat - 70) / 20 * 0.55);
        return c2;
      }
      case 'mars': {
        var base = [188, 104, 68];
        var alb = fbm(u * 9, v * 5.2, seed + 5, 4);
        var c3 = mix(base, [132, 70, 48], clamp(alb * 1.15 - 0.25, 0, 1) * 0.85);
        c3 = mix(c3, [206, 132, 92], clamp(fbm(u * 26, v * 13, seed + 11, 3) - 0.35, 0, 1) * 0.5);
        if (Math.abs(lat) > 74) c3 = mix(c3, [242, 238, 232], (Math.abs(lat) - 74) / 16);
        return c3;
      }
      case 'venus': {
        var sw = fbm(u * 6 + v * 2.2, v * 24, seed, 4);
        var c4 = mix([236, 218, 172], [184, 158, 110], sw * 0.9);
        if (Math.abs(lat) > 76) c4 = mix(c4, [170, 154, 128], 0.5);
        return c4;
      }
      case 'mercury': {
        var cr = fbm(u * 40, v * 26, seed, 4);
        var c5 = mix([150, 148, 142], [96, 94, 90], cr * 0.8);
        return mix(c5, [176, 172, 164], clamp(fbm(u * 90, v * 55, seed + 3, 2) - 0.5, 0, 1) * 0.6);
      }
      case 'uranus': {
        var bu = Math.sin(lat * DEG * 4.2) * 0.5 + 0.5;
        var c6 = mix([186, 226, 230], [150, 200, 210], bu * 0.55);
        return mix(c6, [212, 240, 242], fbm(u * 10, v * 6, seed, 3) * 0.25);
      }
      case 'neptune': {
        var bn = Math.sin(lat * DEG * 5.1) * 0.5 + 0.5;
        var c7 = mix([92, 138, 210], [58, 96, 172], bn * 0.6);
        c7 = mix(c7, [130, 176, 232], fbm(u * 12, v * 7, seed, 3) * 0.3);
        /* 大暗斑：南纬 22° 附近 */
        var dn = Math.pow((angDiff(lon, -60) / 24) * (angDiff(lon, -60) / 24) + ((lat + 22) / 9) * ((lat + 22) / 9), 1.4);
        if (dn < 1) c7 = mix(c7, [30, 58, 120], (1 - dn) * 0.75);
        return c7;
      }
      case 'moon': {
        var mar = fbm(u * 7, v * 4.4, seed, 4);
        var c8 = mix([196, 194, 188], [120, 118, 114], clamp(mar * 1.3 - 0.3, 0, 1) * 0.85);
        return mix(c8, [220, 218, 212], clamp(fbm(u * 44, v * 26, seed + 7, 3) - 0.5, 0, 1) * 0.5);
      }
      default: {
        var cg = mix([196, 196, 196], [150, 150, 150], fbm(u * 20, v * 12, seed, 3));
        return cg;
      }
    }
  }

  /* ---------- 球面精灵 ---------- */
  /* 各天体的大气临边颜色与强度：地球是蓝边，金星偏奶油，气态行星是淡雾 */
  var RIM = {
    earth: [110, 168, 255, 0.55],
    venus: [255, 240, 200, 0.34],
    mars: [230, 170, 140, 0.16],
    jupiter: [250, 232, 200, 0.26],
    saturn: [248, 232, 190, 0.24],
    uranus: [180, 240, 250, 0.30],
    neptune: [150, 190, 255, 0.34],
    titan: [235, 190, 120, 0.26]
  };

  function sphereSprite(key, size, lightAngle, opts) {
    if (typeof document === 'undefined') return null;
    opts = opts || {};
    request(key);
    var want = tierFor(size);
    var angB = Math.round(((lightAngle || 0) * 180 / Math.PI) / 15) * 15;
    var ck = key + '|' + want + '|' + angB;
    if (CACHE[ck]) return CACHE[ck];
    /* 预算用完时先退回同角度的小档，下一帧再补大档，避免拖动掉帧 */
    if (frameUsed > FRAME_BUDGET_MS) {
      for (var i = 0; i < TIERS.length; i++) {
        var alt = CACHE[key + '|' + TIERS[i] + '|' + angB];
        if (alt) return alt;
      }
    }
    var t0 = nowMs();
    size = want;

    var seed = seedOf(key);
    var cv = document.createElement('canvas');
    cv.width = size; cv.height = size;
    var g = cv.getContext('2d');
    if (!g) return null;
    var img = g.createImageData(size, size);
    var d = img.data;
    var half = size / 2;
    var la = (angB * DEG);
    /* 光照方向（屏幕空间，+x 朝太阳） */
    var Lx = Math.cos(la), Ly = Math.sin(la);
    var Lz = 0.42;
    var ll = Math.sqrt(Lx * Lx + Ly * Ly + Lz * Lz);
    Lx /= ll; Ly /= ll; Lz /= ll;
    /* 半程向量（视线 +z）：用来算海面镜面高光 */
    var hx = Lx, hy = Ly, hz = Lz + 1;
    var hl = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1;
    hx /= hl; hy /= hl; hz /= hl;
    var amb = opts.ambient == null ? 0.055 : opts.ambient;
    var rot = (seed % 360) * DEG;
    var rimDef = RIM[key] || null;
    var isEarth = key === 'earth';
    var isGas = key === 'jupiter' || key === 'saturn' || key === 'uranus' || key === 'neptune';

    for (var py = 0; py < size; py++) {
      var dy = (half - (py + 0.5)) / half;
      for (var px = 0; px < size; px++) {
        var dx = (px + 0.5 - half) / half;
        var o = (py * size + px) * 4;
        var s2 = dx * dx + dy * dy;
        if (s2 > 1) { d[o + 3] = 0; continue; }
        var nz = Math.sqrt(1 - s2);
        /* 正交球面 → 经纬度（近似，足够视觉使用） */
        var lat = Math.asin(clamp(dy, -1, 1)) / DEG;
        var lon = Math.atan2(dx, nz) / DEG + rot / DEG;
        var u = ((lon / 360) % 1 + 1) % 1;
        var v = 0.5 - lat / 180;
        var c = sampleRealSmooth(key, u, v) || surface(key, u, v, lat, lon, seed);
        /* Lambert + 终结线柔化 + 临边昏暗 */
        var diff = dx * Lx + dy * Ly + nz * Lz;
        var k = clamp((diff + 0.16) / 1.16, 0, 1);
        var soft = k * k * (3 - 2 * k);
        /* 气态行星临边昏暗更弱，边缘有一圈薄雾；岩石行星压得更实 */
        var limb = isGas ? (1 - 0.18 * s2) : (1 - 0.34 * s2);
        var sh = amb + soft * limb;
        /* 地球海面镜面：只在偏蓝的像素上加，高光窄而白。
         * 指数 60 的瓣很窄，ndh < 0.7 的贡献不到 1/255，先挡掉再调 pow。 */
        var spec = 0;
        if (isEarth && soft > 0.02 && c[2] > c[0] + 8) {
          var ndh = dx * hx + dy * hy + nz * hz;
          if (ndh > 0.7) spec = Math.pow(ndh, 60) * 0.55;
        }
        /* 大气临边：按 1-nz 的高次项收紧到边缘一圈 */
        var glow = 0;
        if (rimDef) {
          var rim = (1 - nz) * (1 - nz);
          glow = rim * rimDef[3];
        }
        d[o] = clamp(c[0] * sh + 255 * spec + (rimDef ? rimDef[0] * glow : 0), 0, 255);
        d[o + 1] = clamp(c[1] * sh + 255 * spec + (rimDef ? rimDef[1] * glow : 0), 0, 255);
        d[o + 2] = clamp(c[2] * sh + 255 * spec + (rimDef ? rimDef[2] * glow : 0), 0, 255);
        d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);

    frameUsed += (size * size) / 36000;
    var keys = Object.keys(CACHE);
    if (keys.length >= CACHE_MAX) delete CACHE[keys[0]];
    CACHE[ck] = cv;
    return cv;
  }

  /* ---------- 真实贴图（data/planet-textures.js 内联 Base64） ---------- */
  var REAL = {};
  var decoding = {};
  var MAP = null;
  var META = {};
  var pending = 0;

  function realMap() {
    return (root.PLANET_TEX && root.PLANET_TEX.map) ? root.PLANET_TEX.map : null;
  }

  function markDone() {
    pending--;
    if (pending <= 0) {
      try {
        root.dispatchEvent(new CustomEvent('planet-textures-ready', {
          detail: { count: Object.keys(REAL).length, keys: Object.keys(REAL) }
        }));
      } catch (e) { }
    }
  }

  /* 按需解码：一次性把十张 2K 贴图读成 ImageData 会占 46MB 并长时间占住主线程，
   * 拖动时直接掉帧。屏幕上出现谁才解谁，解码完成再通知重绘。 */
  function request(key) {
    if (!MAP || !MAP[key] || REAL[key] || decoding[key]) return false;
    decoding[key] = true;
    var m = META[key] || { w: (root.PLANET_TEX && root.PLANET_TEX.w) || 1024, h: (root.PLANET_TEX && root.PLANET_TEX.h) || 512 };
    decodeOne(key, MAP[key], m);
    return true;
  }

  function decodeOne(key, url, meta) {
    if (typeof Image === 'undefined' || typeof document === 'undefined') return;
    pending++;
    /* 低内存设备与手机把工作副本减半：2048x1024 的 ImageData 是 8.4MB，
     * 十张全留会顶到 80MB，小屏上根本看不出差别。 */
    var w = meta.w, h = meta.h;
    var lowMem = (root.navigator && root.navigator.deviceMemory && root.navigator.deviceMemory <= 4)
      || (root.innerWidth && root.innerWidth < 700);
    /* 8K 源整张读成 ImageData 是 134MB（8192x4096x4），四张就顶到 500MB，
     * 浏览器会直接掉帧甚至被回收。工作副本按实际用到的精灵上限来定：
     * 768 档精灵只需要约 2048 宽（等距图上 2048/π ≈ 650 纹素覆盖整个可见半球），
     * 更宽的副本不会更清晰，只会让逐像素采样多踩 4 倍缓存未命中。
     * 只有 2K 以上的大屏才保留 4096。 */
    var capW = lowMem ? 1024 : ((root.innerWidth || 0) >= 2000 ? 4096 : 2048);
    if (w > capW) { h = Math.round(h * capW / w); w = capW; }
    var img = new Image();
    img.onload = function () {
      var cv, g;
      try {
        cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        g = cv.getContext('2d');
        g.drawImage(img, 0, 0, w, h);
      } catch (e) { markDone(); return; }
      /* 分片读取像素：单次 getImageData 数 MB 会阻塞主线程，拖动时会掉帧。
       * 每片 128 行，片间让出时间片。 */
      var data = new Uint8ClampedArray(w * h * 4);
      var rows = 128, y = 0;
      function slice() {
        var sh = Math.min(rows, h - y);
        try {
          var part = g.getImageData(0, y, w, sh).data;
          data.set(part, y * w * 4);
        } catch (e) { markDone(); return; }
        y += sh;
        if (y < h) {
          setTimeout(slice, 0);
        } else {
          REAL[key] = { w: w, h: h, data: data };
          CACHE = {}; /* 已缓存的程序化精灵作废 */
          markDone();
        }
      }
      setTimeout(slice, 0);
    };
    img.onerror = markDone;
    img.src = url;
  }

  /* 启动解码；可重复调用，只会注册一次 */
  var prefetchAt = 0;
  function init() {
    MAP = realMap();
    if (!MAP) return 0;
    META = (root.PLANET_TEX && root.PLANET_TEX.meta) || {};
    /* 首屏最常看的三张先解，其余等真正要画到时再 request。
     * 8K 源解一张要 100~300ms（浏览器先解 WebP 再缩到工作副本），
     * 三张同时开工要占住主线程大半秒，所以等 load 之后再进空闲队列；
     * 没解码完的球体继续走程序化底图。 */
    if (!prefetchAt) {
      prefetchAt = 1;
      var go = function () { ['earth', 'jupiter', 'saturn'].forEach(request); };
      var idle = function () {
        if (root.requestIdleCallback) root.requestIdleCallback(go, { timeout: 1000 });
        else setTimeout(go, 600);
      };
      if (root.document && root.document.readyState === 'complete') idle();
      else root.addEventListener('load', function () { setTimeout(idle, 120); }, { once: true });
    }
    return Object.keys(MAP).length;
  }

  /* 最近邻采样（u 环绕、v 夹紧）；未就绪返回 null */
  function sampleReal(key, u, v) {
    var t = REAL[key];
    if (!t) return null;
    var x = Math.floor(u * t.w);
    x = ((x % t.w) + t.w) % t.w;
    var y = Math.floor(v * t.h);
    if (y < 0) y = 0; else if (y >= t.h) y = t.h - 1;
    var o = (y * t.w + x) * 4;
    return [t.data[o], t.data[o + 1], t.data[o + 2]];
  }

  /* 双线性采样：最近邻在球面压缩处会闪、会出锯齿块，尤其拖动时更明显。
   * u 方向环绕、v 方向夹紧。 */
  function sampleRealSmooth(key, u, v) {
    var t = REAL[key];
    if (!t) return null;
    var fx = u * t.w - 0.5, fy = v * t.h - 0.5;
    var x0 = Math.floor(fx), y0 = Math.floor(fy);
    var tx = fx - x0, ty = fy - y0;
    var xa = ((x0 % t.w) + t.w) % t.w;
    var xb = ((x0 + 1) % t.w + t.w) % t.w;
    var ya = y0 < 0 ? 0 : (y0 >= t.h ? t.h - 1 : y0);
    var yb = (y0 + 1) < 0 ? 0 : ((y0 + 1) >= t.h ? t.h - 1 : (y0 + 1));
    var o00 = (ya * t.w + xa) * 4, o10 = (ya * t.w + xb) * 4;
    var o01 = (yb * t.w + xa) * 4, o11 = (yb * t.w + xb) * 4;
    var d = t.data;
    var w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
    return [
      d[o00] * w00 + d[o10] * w10 + d[o01] * w01 + d[o11] * w11,
      d[o00 + 1] * w00 + d[o10 + 1] * w10 + d[o01 + 1] * w01 + d[o11 + 1] * w11,
      d[o00 + 2] * w00 + d[o10 + 2] * w10 + d[o01 + 2] * w01 + d[o11 + 2] * w11
    ];
  }

  function hasReal(key) { return !!REAL[key]; }
  function realKeys() { return Object.keys(REAL); }
  function realTexture(key) { return REAL[key] || null; }

  root.PlanetTextures = {
    version: '1.3.0',
    sphereSprite: sphereSprite,
    surface: surface,
    init: init,
    request: request,
    beginFrame: beginFrame,
    sampleReal: sampleReal,
    sampleRealSmooth: sampleRealSmooth,
    tierFor: tierFor,
    hasReal: hasReal,
    realKeys: realKeys,
    realTexture: realTexture,
    __cacheSize: function () { return Object.keys(CACHE).length; }
  };

  /* 贴图数据 7MB：页面里用 type="text/plain" 占位（浏览器不取不执行），
   * 等 load 之后再由这里注入。放成普通脚本会把 boot 推迟几百毫秒，
   * 依赖启动时序的功能测试因此变红。单文件版会把它内联成普通脚本，
   * 那时 PLANET_TEX 已存在，这里直接跳过。 */
  (function () {
    if (root.PLANET_TEX || typeof document === 'undefined') return;
    var inject = function () {
      if (root.PLANET_TEX) return;
      var s = document.createElement('script');
      s.src = 'data/planet-textures.js';
      s.async = true;
      s.onload = function () { init(); };
      document.head.appendChild(s);
    };
    if (document.readyState === 'complete') setTimeout(inject, 60);
    else root.addEventListener('load', function () { setTimeout(inject, 60); }, { once: true });
  })();
})(typeof window !== 'undefined' ? window : globalThis);
