# 打包行星等距贴图 -> data/planet-textures.js（Base64，离线/file:// 可用）
# 数据源：Solar System Scope（CC BY 4.0，可商用，需署名），本地 2K 原图
# 用法：python tools/build-planet-textures.py
# 说明：只读本地 tools/fixtures/planet-raw/，不联网。
#
# 分辨率策略：常被放到最大的四个行星与月球保留 2048x1024，其余 1024x512。
# 输出 WebP：同等观感下比 JPEG 小 35% 左右，内联进 JS 后差距会再放大 33%。
import base64, io, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'tools', 'fixtures', 'planet-raw')
OUT = os.path.join(ROOT, 'data', 'planet-textures.js')
SRC = {
    'sun': '2k_sun.jpg',
    'mercury': '2k_mercury.jpg',
    'venus': '2k_venus_atmosphere.jpg',
    'earth': '2k_earth_daymap.jpg',
    'mars': '2k_mars.jpg',
    'jupiter': '2k_jupiter.jpg',
    'saturn': '2k_saturn.jpg',
    'uranus': '2k_uranus.jpg',
    'neptune': '2k_neptune.jpg',
    'moon': '2k_moon.jpg',
}
BIG = ('earth', 'jupiter', 'saturn', 'mars')
BIG_SIZE = (2048, 1024)
SMALL_SIZE = (1024, 512)
Q = 84

os.makedirs(RAW, exist_ok=True)
from PIL import Image

out, meta = {}, {}
total = 0
for key, name in SRC.items():
    path = os.path.join(RAW, name)
    if not os.path.exists(path):
        sys.exit('missing %s — 请先手动放入 tools/fixtures/planet-raw/' % name)
    size = BIG_SIZE if key in BIG else SMALL_SIZE
    im = Image.open(path).convert('RGB').resize(size, Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, 'WEBP', quality=Q, method=6)
    b = buf.getvalue()
    total += len(b)
    out[key] = 'data:image/webp;base64,' + base64.b64encode(b).decode('ascii')
    meta[key] = {'w': size[0], 'h': size[1]}
    print('%-8s %-10s %6.1f KB' % (key, '%dx%d' % size, len(b) / 1024))

js = (
    '/* ASTRUM · 行星等距贴图（离线内联）\n'
    ' * 来源：Solar System Scope — https://www.solarsystemscope.com/textures/\n'
    ' * 许可：CC BY 4.0（可商用，须署名）。WebP，大天体 2048x1024、其余 1024x512。\n'
    ' * 由 tools/build-planet-textures.py 生成，请勿手改。\n'
    ' */\n'
    'window.PLANET_TEX = ' +
    json.dumps({
        'version': '2.0.0',
        'license': 'CC BY 4.0',
        'attribution': 'Solar System Scope',
        'source': 'https://www.solarsystemscope.com/textures/',
        'w': 2048, 'h': 1024,
        'meta': meta,
        'map': out,
    }, ensure_ascii=False, separators=(',', ':')) +
    ';\n'
)

with open(OUT, 'w', encoding='utf-8') as f:
    f.write(js)

print('total %.1f KB  -> %s (%.1f KB js)' % (total / 1024, OUT, os.path.getsize(OUT) / 1024))
