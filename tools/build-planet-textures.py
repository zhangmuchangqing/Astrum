# 打包行星等距贴图 -> data/planet-textures.js（Base64，离线/file:// 可用）
# 数据源：Solar System Scope（CC BY 4.0，可商用，需署名）
#   https://www.solarsystemscope.com/textures/
# 用法：python tools/build-planet-textures.py
# 说明：只读本地 tools/fixtures/planet-raw/，不联网。
#
# 分辨率策略（逐天体，meta 里如实记录）：
#   earth / mars       8192x4096（源站只有这两张是 8K）
#   jupiter / saturn   4096x2048（源站标称 8k，实际 4K，按实际尺寸写）
#   其余               2048x1024
# 8K 原图不进仓库（单张 4-8MB），缺失时自动退回同名 2K 图并在终端提示。
# 输出 WebP：同等观感下比 JPEG 小 35% 左右，内联进 JS 后差距会再放大 33%。
# 大图用 q80：火星这类高频岩石纹理在 8K 下 q84 要多花 0.7MB，肉眼看不出差别。
import base64, io, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'tools', 'fixtures', 'planet-raw')
OUT = os.path.join(ROOT, 'data', 'planet-textures.js')
SRC = {
    'sun': '2k_sun.jpg',
    'mercury': '2k_mercury.jpg',
    'venus': '2k_venus_atmosphere.jpg',
    'uranus': '2k_uranus.jpg',
    'neptune': '2k_neptune.jpg',
    'moon': '2k_moon.jpg',
}
# 高分辨率源：key -> (文件名, 目标尺寸)
HI = {
    'earth': ('8k_earth_daymap.jpg', (8192, 4096)),
    'mars': ('8k_mars.jpg', (8192, 4096)),
    'jupiter': ('8k_jupiter.jpg', (4096, 2048)),
    'saturn': ('8k_saturn.jpg', (4096, 2048)),
}
# 高分辨率源缺失时的 2K 兜底
FALLBACK = {
    'earth': '2k_earth_daymap.jpg',
    'mars': '2k_mars.jpg',
    'jupiter': '2k_jupiter.jpg',
    'saturn': '2k_saturn.jpg',
}
SMALL_SIZE = (2048, 1024)
HI_Q = 80
Q = 84

os.makedirs(RAW, exist_ok=True)
from PIL import Image


def pick(key):
    if key in HI:
        name, size = HI[key]
        path = os.path.join(RAW, name)
        if os.path.exists(path):
            return path, size, HI_Q
        print('! %s 缺失，退回 %s（分辨率降为 2048x1024）' % (name, FALLBACK[key]))
        return os.path.join(RAW, FALLBACK[key]), SMALL_SIZE, Q
    return os.path.join(RAW, SRC[key]), SMALL_SIZE, Q


out, meta = {}, {}
total = 0
for key in list(SRC.keys()) + [k for k in HI if k not in SRC]:
    path, size, q = pick(key)
    if not os.path.exists(path):
        sys.exit('missing %s — 请先手动放入 tools/fixtures/planet-raw/' % os.path.basename(path))
    im = Image.open(path).convert('RGB').resize(size, Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, 'WEBP', quality=q, method=6)
    b = buf.getvalue()
    total += len(b)
    out[key] = 'data:image/webp;base64,' + base64.b64encode(b).decode('ascii')
    meta[key] = {'w': size[0], 'h': size[1]}
    print('%-8s %-10s q%d %6.1f KB' % (key, '%dx%d' % size, q, len(b) / 1024))

js = (
    '/* ASTRUM · 行星等距贴图（离线内联）\n'
    ' * 来源：Solar System Scope — https://www.solarsystemscope.com/textures/\n'
    ' * 许可：CC BY 4.0（可商用，须署名）。WebP：地球/火星 8192x4096，\n'
    ' * 木星/土星 4096x2048，其余 2048x1024；运行时按设备降到 4096 或 2048 的工作副本。\n'
    ' * 由 tools/build-planet-textures.py 生成，请勿手改。\n'
    ' */\n'
    'window.PLANET_TEX = ' +
    json.dumps({
        'version': '3.0.0',
        'license': 'CC BY 4.0',
        'attribution': 'Solar System Scope',
        'source': 'https://www.solarsystemscope.com/textures/',
        'w': 8192, 'h': 4096,
        'meta': meta,
        'map': out,
    }, ensure_ascii=False, separators=(',', ':')) +
    ';\n'
    '/* 本文件用 defer 加载，可能晚于 core/app.js 的启动流程执行；\n'
    ' * 数据就位后补一次 init，解码完成由 planet-textures-ready 触发重绘。 */\n'
    'try { if (window.PlanetTextures && window.PlanetTextures.init) window.PlanetTextures.init(); } catch (e) { }\n'
)

with open(OUT, 'w', encoding='utf-8') as f:
    f.write(js)

print('total %.1f KB  -> %s (%.1f KB js)' % (total / 1024, OUT, os.path.getsize(OUT) / 1024))
