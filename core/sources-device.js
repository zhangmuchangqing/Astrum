/* ASTRUM · 设备端模型（Chrome 内置 AI）
 *
 * 不需要密钥、不走网络；所需状态写入能力由 create(deps) 显式注入。
 */
(function (root) {
  'use strict';
  function create(deps) {
    'use strict';
    var setStatus = deps.setStatus;
    var sysPrompt = deps.sysPrompt;
    var userPrompt = deps.userPrompt;
    var clean = deps.clean;
    var state = deps.state;
    var save = deps.save;

      /* ---------- 设备端模型（Chrome 内置 Gemini Nano） ----------
       * 不需要密钥，也不走网络；是否可用取决于浏览器版本与设备资源。 */
      function hasDeviceAI() {
        return typeof LanguageModel !== 'undefined';
      }

      var DEVICE_STATE_TEXT = {
        available: '本机已就绪',
        downloadable: '模型尚未下载（首次使用需下载）',
        downloading: '模型下载中',
        unavailable: '本机不满足运行条件'
      };

      /* 查询可用性并写入状态，供界面展示 */
      function probeDevice() {
        var id = 'chrome-ai';
        if (!hasDeviceAI()) {
          setStatus(id, 'error', '当前浏览器不支持内置 AI（需 Chrome 148+ 桌面版）');
          return Promise.resolve({ ok: false, msg: '当前浏览器不支持内置 AI（需 Chrome 148+ 桌面版）' });
        }
        return LanguageModel.availability().then(function (av) {
          var txt = DEVICE_STATE_TEXT[av] || ('状态：' + av);
          if (av === 'available') setStatus(id, 'ready', txt);
          else if (av === 'unavailable') setStatus(id, 'error', txt);
          else setStatus(id, 'untested', txt);
          return { ok: av === 'available', state: av, msg: txt };
        }).catch(function (e) {
          var m = '可用性检测失败：' + (e && e.message || e);
          setStatus(id, 'error', m);
          return { ok: false, msg: m };
        });
      }

      /* dataURL → Blob（不经过 fetch，避免受 connect-src 限制） */
      function dataUrlToBlob(dataUrl, mime) {
        try {
          var b64 = String(dataUrl || '').split(',')[1] || '';
          var bin = atob(b64);
          var arr = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          return new Blob([arr], { type: mime || 'image/png' });
        } catch (e) { return null; }
      }

      function generateDevice(payload) {
        if (!hasDeviceAI()) {
          return Promise.reject(new Error('当前浏览器不支持内置 AI（需 Chrome 148+ 桌面版）'));
        }
        var t0 = Date.now();
        var imgs = (payload && payload.images) || [];
        return LanguageModel.availability().then(function (av) {
          if (av === 'unavailable') throw new Error('本机不满足运行条件（需约 22 GB 磁盘与 4 GB 显存）');
          if (av !== 'available') {
            throw new Error('本机模型尚未就绪（' + (DEVICE_STATE_TEXT[av] || av) + '），请先在浏览器中触发一次下载');
          }
          var opts = { initialPrompts: [{ role: 'system', content: sysPrompt(payload) }] };
          /* 有图时才声明图像输入，避免无谓地抬高设备要求 */
          if (imgs.length) {
            opts.expectedInputs = [{ type: 'text' }, { type: 'image' }];
          }
          return LanguageModel.create(opts);
        }).then(function (session) {
          var input = userPrompt(payload);
          if (imgs.length) {
            var parts = [{ type: 'text', value: input }];
            imgs.forEach(function (im) {
              var blob = dataUrlToBlob(im.dataUrl, im.mime);
              if (blob) parts.push({ type: 'image', value: blob });
            });
            input = parts;
          }
          return session.prompt(input).then(function (txt) {
            try { session.destroy(); } catch (e) { /* 忽略 */ }
            var text = clean(txt);
            var latency = Date.now() - t0;
            state.metrics['chrome-ai'] = { latency: latency, chars: text.length, tokens: 0 };
            setStatus('chrome-ai', 'ready', '本机已就绪');
            save();
            return { text: text, latency: latency, tokens: 0 };
          });
        }).catch(function (e) {
          var msg = (e && e.message) || '本机推理失败';
          if (/not allowed|user gesture|activation/i.test(msg)) msg = '浏览器要求用户手势，请重新点击发送';
          if (/image|multimodal/i.test(msg) && imgs.length) msg = '本机模型暂不支持图像输入：' + msg;
          setStatus('chrome-ai', 'error', msg);
          throw new Error(msg);
        });
      }


    return {
      hasDeviceAI: hasDeviceAI,
      probeDevice: probeDevice,
      dataUrlToBlob: dataUrlToBlob,
      generateDevice: generateDevice
    };
  }
  root.AstroSourceDevice = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
