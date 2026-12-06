import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw


SOURCE = Path(__file__).resolve().parent
OUTPUT = SOURCE.parent
NAMES = [f'{kind}-{index:02}' for kind, count in [('starter', 10), ('wild', 20)] for index in range(1, count + 1)]


def cutout(original):
    rgba = np.array(original.convert('RGBA'))
    rgb = rgba[:, :, :3].astype(np.float32)
    alpha = rgba[:, :, 3]
    if np.percentile(alpha[0], 80) > 128:
        red, green, blue = rgb.transpose(2, 0, 1)
        chroma = np.minimum(red, blue) - green
        background = (chroma > 92) & (red > 155) & (blue > 147)
        if np.mean(background[0]) < .7:
            raise ValueError('Unrecognized background; inspect the original.')
        alpha = np.where(background, 0, 255).astype(np.uint8)
        boundary = (cv2.erode(alpha, np.ones((5, 5), np.uint8)) < alpha) & (chroma > 24)
        alpha[boundary] = np.clip(255 - (chroma[boundary] - 24) * 1.8, 0, 255)
        for channel in (0, 2):
            rgb[:, :, channel][boundary] -= np.maximum(chroma[boundary] - 20, 0) * .75
        rgba[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    else:
        alpha = np.clip((alpha.astype(np.float32) - 12) * (255 / 240), 0, 255).astype(np.uint8)
    _, labels, stats, _ = cv2.connectedComponentsWithStats((alpha >= 30).astype(np.uint8))
    largest = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
    region = cv2.dilate((labels == largest).astype(np.uint8), np.ones((5, 5), np.uint8))
    rgba[:, :, 3] = alpha * region
    image = Image.fromarray(rgba)
    sprite = image.crop(image.getchannel('A').getbbox())
    if sprite.width < 900:
        raise ValueError(f'Insufficient native fish detail: {sprite.size}')
    if sprite.width > 2.65 * sprite.height:
        sprite = sprite.resize((round(2.65 * sprite.height), sprite.height), Image.Resampling.LANCZOS)
    padding = round(sprite.width * .006)
    padded = Image.new('RGBA', (sprite.width + 2 * padding, sprite.height + 2 * padding))
    padded.paste(sprite, (padding, padding))
    return padded


def main():
    manifest = {}
    board = Image.new('RGB', (1000, 6 * 132), '#163436')
    draw = ImageDraw.Draw(board)
    for index, name in enumerate(NAMES):
        path = SOURCE / 'singles' / f'{name}.png'
        with Image.open(path) as original:
            sprite = cutout(original)
            manifest[name] = {'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'original': original.size, 'sprite': sprite.size}
        sprite.save(OUTPUT / f'{name}.webp', quality=94, method=6)
        sprite.thumbnail((192, 102), Image.Resampling.LANCZOS)
        left, top = index % 5 * 200, index // 5 * 132
        board.paste(sprite, (left + (200 - sprite.width) // 2, top + (104 - sprite.height) // 2), sprite)
        draw.text((left + 8, top + 110), name, fill='#f7efcf')
    assert len({entry['sha256'] for entry in manifest.values()}) == len(NAMES)
    (SOURCE / 'singles' / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    review_dir = SOURCE.parents[2] / 'qa'
    review_dir.mkdir(exist_ok=True)
    board.save(review_dir / 'specimens-contact.webp', quality=94)


if __name__ == '__main__':
    main()
