# Draws the app icon. First run: node clay.js iconbird,iconchick 1024
from PIL import Image, ImageDraw
S = 2048
top, low = (207, 236, 231), (158, 210, 202)
bg = Image.new('RGB', (1, S)); bg.putdata([tuple(round(a + (b - a) * y / S) for a, b in zip(top, low)) for y in range(S)]); im = bg.resize((S, S))
d = ImageDraw.Draw(im); wire = lambda x: 0.735 * S + 0.075 * S * (1 - (2 * x / S - 1) ** 2)
r = 19
for x in range(-30, S + 31, 2): d.ellipse((x - r, wire(x) - r, x + r, wire(x) + r), fill=(38, 70, 76))
def put(name, cx, size):
    a = Image.open(f'clay/{name}.png').convert('RGBa').resize((size, size), Image.LANCZOS).convert('RGBA')
    im.paste(a, (round(cx - size / 2), round(wire(cx) - 0.935 * size)), a)
put('iconbird', 0.40 * S, round(0.74 * S)); put('iconchick', 0.755 * S, round(0.40 * S))
for name, n in [('apple-touch-icon', 180), ('icon-192', 192), ('icon-512', 512)]: im.resize((n, n), Image.LANCZOS).save(f'../public/icons/{name}.png', optimize=True)
mask = Image.new('L', (512, 512), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, 511, 511), 115, fill=255)
s = Image.new('RGB', (512 + 192 + 80 + 60, 540), (235, 235, 238)); x = 14
for n in (512, 192, 80):
    s.paste(im.resize((n, n), Image.LANCZOS), (x, 14), mask.resize((n, n), Image.LANCZOS)); x += n + 16
s.save('shots/icon.png')
