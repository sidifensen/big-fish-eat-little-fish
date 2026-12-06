import json
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "深蓝共游-双人增强版.zip"
SHELL = ("index.html", "styles.css", "catalog.js", "controls.js", "game.js", "audio.js", "lan.js", "server.js", "README.md", "Setup Web LAN.vbs", "Start LAN.cmd", "assets/reef.webp")


def package():
    query = "const fish=require('./catalog'); console.log(JSON.stringify([...fish.starters,...fish.wild].map(entry=>entry.sprite)));"
    result = subprocess.run(["node", "-e", query], cwd=ROOT, capture_output=True, text=True, check=True)
    ws_files = ["vendor/ws/index.js", "vendor/ws/LICENSE", "vendor/ws/package.json",
                *(file.relative_to(ROOT).as_posix() for file in sorted((ROOT / "vendor/ws/lib").glob("*.js")))]
    preview_files = ["docs/game-preview.png", *(f"docs/screenshots/level-{level:02}.webp" for level in (5, 10, 15))]
    paths = [*SHELL, *preview_files, "Setup Internet Room.cmd", "gear.js", "tunnel.js", *ws_files, *json.loads(result.stdout)]
    if len(paths) != len(set(paths)) or not all((ROOT / path).is_file() for path in paths):
        raise ValueError("有重复或缺失的游戏文件，保留上一版离线包。")
    pending = ARCHIVE.with_suffix(".zip.part")
    with ZipFile(pending, "w", compression=ZIP_DEFLATED, compresslevel=7) as bundle:
        for path in paths:
            bundle.write(ROOT / path, path)
    with ZipFile(pending) as bundle:
        if bundle.testzip() is not None or set(bundle.namelist()) != set(paths):
            raise ValueError("离线包校验失败，保留上一版。")
    pending.replace(ARCHIVE)
    print(f"{ARCHIVE.name}：{len(paths)} 个文件，{ARCHIVE.stat().st_size:,} 字节")


if __name__ == "__main__":
    package()
