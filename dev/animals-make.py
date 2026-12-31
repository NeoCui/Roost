# Turns the pictures from clay.js into the ones the app uses. First run: node clay.js all 1024
import glob, os
from PIL import Image

for file in glob.glob('clay/*.png'):
    name = os.path.basename(file)[:-4]
    if not name.startswith('icon'):
        Image.open(file).convert('RGBa').resize((256, 256), Image.LANCZOS).convert('RGBA').save(f'../public/animals/{name}.webp', quality=88, alpha_quality=100, method=6)
