import argparse
import json
import math
import subprocess
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
THRESHOLDS = (32, 64, 96, 128, 160, 192, 224)
VIEWPORTS = ((320, 568), (375, 812), (760, 330), (1440, 810), (1920, 1080))


def measurements(file):
    with Image.open(file) as image:
        alpha = image.getchannel("A")
        records = []
        for threshold in THRESHOLDS:
            mask = alpha.point(lambda value: 255 if value >= threshold else 0)
            left, top, right, bottom = mask.getbbox()
            records.append(((right - left) / image.width, (bottom - top) / image.width, mask.histogram()[255] / image.width**2))
        return records


def calibration(profiles):
    factors = [1.0]
    for previous, current in zip(profiles, profiles[1:]):
        need = max(max(first[0] / second[0], first[1] / second[1], math.sqrt(first[2] / second[2])) for first, second in zip(previous, current))
        factors.append(factors[-1] * need * 1.014)
    return [round(factor, 5) for factor in factors]


def verify(profiles):
    script = "const rules = require('./catalog'); const sizes = JSON.parse(process.argv[1]).map(([width,height]) => rules.wild.map(fish => rules.fishWidth(fish.size,width,height))); console.log(JSON.stringify(sizes));"
    result = subprocess.run(["node", "-e", script, json.dumps(VIEWPORTS)], cwd=ROOT, capture_output=True, check=True, text=True)
    for viewport, sizes in zip(VIEWPORTS, json.loads(result.stdout)):
        for index, threshold in enumerate(THRESHOLDS):
            previous = (0, 0, 0)
            for tier, (profile, size) in enumerate(zip(profiles, sizes), 1):
                width, height, area = profile[index]
                current = (width * size, height * size, area * size**2)
                assert all(new > old for new, old in zip(current, previous)), (viewport, threshold, tier, previous, current)
                previous = current
        print(f"{viewport[0]} × {viewport[1]}: 20 tiers, visible width, height and silhouette area increase at all 7 alpha thresholds.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Verify fish sprite silhouettes at the sizes actually used by the game.")
    parser.add_argument("--calibrate", action="store_true", help="Print new silhouetteScale values for catalog.js after replacing sprites.")
    arguments = parser.parse_args()
    files = sorted((ROOT / "assets" / "specimens").glob("wild-*.webp"))
    assert len(files) == 20
    profiles = [measurements(file) for file in files]
    if arguments.calibrate:
        print(json.dumps(calibration(profiles)))
    else:
        verify(profiles)
