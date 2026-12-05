import argparse
import os
import re
import socket
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parent
OFFLINE = (ROOT / "index.html").as_uri() + "?test=1"
STATE = "window.__deepBlueTest.getState()"


@contextmanager
def local_server():
    with socket.socket() as reservation:
        reservation.bind(("127.0.0.1", 0))
        port = reservation.getsockname()[1]
    address = f"http://127.0.0.1:{port}"
    server = subprocess.Popen(
        ["node", "server.js"], cwd=ROOT, env={**os.environ, "PORT": str(port)},
        stdout=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    try:
        deadline = time.monotonic() + 8
        while time.monotonic() < deadline and server.poll() is None:
            try:
                with urlopen(address + "/lan/info", timeout=.4) as response:
                    if response.status == 200:
                        break
            except (TimeoutError, URLError):
                time.sleep(.05)
        else:
            raise RuntimeError("本次回归的局域网服务器未就绪")
        yield address
    finally:
        server.terminate()
        server.wait(timeout=5)


def capture(page, output, name):
    if output:
        page.screenshot(path=output / (name + ".png"), animations="disabled")


def monitor(page, errors):
    page.set_default_timeout(6000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda entry: errors.append(entry.text) if entry.type == "error" else None)
    page.on("response", lambda response: errors.append(f"HTTP {response.status}: {response.url}") if response.status >= 400 else None)
    return page


def load_menu(page, address=OFFLINE):
    page.goto(address, wait_until="domcontentloaded")
    expect(page.locator("#startBtn")).to_be_enabled(timeout=20000)
    expect(page.locator("#p1FishOptions [data-fish]")).to_have_count(10)


def pick_fish(page, seat, index):
    card = page.locator(f'#p{seat}FishOptions [data-fish="{index}"]')
    card.click()
    expect(card).to_have_attribute("aria-pressed", "true")


def wait_state(page, target):
    page.wait_for_function(f"target => {STATE}.state === target", arg=target)


def player(page, index=0):
    return page.evaluate(f"index => {STATE}.players[index]", index)


def check_viewport(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "页面发生横向溢出"
    assert page.locator("#pauseBtn").evaluate("button => { const rect = button.getBoundingClientRect(); return rect.x >= 0 && rect.y >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1; }")
    assert page.evaluate("""() => {
      const stage = document.querySelector('#stage').getBoundingClientRect();
      const rail = document.querySelector('.dive-rail').getBoundingClientRect();
      return rail.bottom <= stage.top + 1 && stage.bottom >= innerHeight - 1;
    }"""), "海域应从状态栏下方延伸到屏幕底边"


def mouse_swim(page):
    origin = player(page)
    world = page.evaluate("window.__deepBlueTest.getArena()")
    rect = page.locator("#ocean").bounding_box()
    page.mouse.move(rect["x"] + rect["width"] * origin["x"] / world["width"], rect["y"] + rect["height"] * max(10, origin["y"] - 120) / world["height"])
    page.mouse.down()
    page.wait_for_function(f"start => {STATE}.players[0].y < start - 15", arg=origin["y"])
    page.mouse.up()
    page.wait_for_timeout(450)
    stopped = player(page)["y"]
    page.wait_for_timeout(170)
    assert abs(player(page)["y"] - stopped) < 2, "松开鼠标后仍然自动追逐"


def encounter(page, tier):
    page.evaluate("tier => window.__deepBlueTest.encounter(0, tier)", tier)
    return player(page)


def desktop_game(browser, errors, output):
    with browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce") as context:
        page = monitor(context.new_page(), errors)
        load_menu(page)
        capture(page, output, "menu-desktop")
        page.locator("#menuHelpBtn").click()
        expect(page.locator("#helpOverlay")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator("#helpOverlay")).to_be_hidden()
        pick_fish(page, 1, 9)
        for family, count in (("starter", 10), ("wild", 20)):
            paths = [f"assets/specimens/{family}-{number:02}.webp" for number in range(1, count + 1)]
            dimensions = page.evaluate("paths => Promise.all(paths.map(async path => { const image = new Image(); image.src = path; await image.decode(); return [image.naturalWidth, image.naturalHeight]; }))", paths)
            assert all(width > height > 0 for width, height in dimensions), f"{family} 图像未能作为侧面鱼图解码"
        page.locator("#startBtn").click()
        wait_state(page, "playing")
        assert player(page)["fishIndex"] == 9
        before = player(page)
        edible = encounter(page, 1)
        assert edible["eaten"] == before["eaten"] + 1 and edible["score"] > before["score"]
        expect(page.locator('.dive-rail #p1Eaten')).to_have_text(str(edible['eaten']))
        expect(page.locator('.dive-rail #p1Score')).to_be_visible()
        expect(page.locator('.dive-rail #p1Size')).to_be_visible()
        neutral = encounter(page, 2)
        assert (neutral["eaten"], neutral["lives"]) == (edible["eaten"], edible["lives"])
        danger = encounter(page, 3)
        assert danger["lives"] == neutral["lives"] - 1 and danger["eaten"] == neutral["eaten"]
        expect(page.locator("#statsBtn")).to_be_hidden()
        expect(page.locator("#evolutionPanel")).to_be_hidden()
        start_x = player(page)["x"]
        page.keyboard.down("ArrowRight")
        page.wait_for_function(f"origin => {STATE}.players[0].x > origin + 10", arg=start_x)
        page.keyboard.up("ArrowRight")
        mouse_swim(page)
        page.keyboard.press("Space")
        assert player(page)["dashCd"] > 0
        check_viewport(page)
        capture(page, output, "game-desktop")
        page.locator("#pauseBtn").click()
        wait_state(page, "paused")
        page.locator("#fullscreenBtn").click()
        page.wait_for_function("Boolean(document.fullscreenElement)")
        page.locator("#fullscreenBtn").click()
        page.wait_for_function("!document.fullscreenElement")
        page.locator("#statsBtn").click()
        expect(page.locator("#evolutionPanel")).to_be_visible()
        capture(page, output, "pause-stats")
        page.locator("#pauseHelpBtn").click()
        expect(page.locator("#helpOverlay")).to_be_visible()
        page.locator("#closeHelpBtn").click()
        page.locator("#resumeBtn").click()
        wait_state(page, "playing")
        page.evaluate("window.__deepBlueTest.gainXP(0, 1000000)")
        assert player(page)["level"] == 20
        expect(page.locator("#p1Level")).to_have_text("Lv.20")
        before = player(page)
        assert encounter(page, 20)["eaten"] == before["eaten"] + 1
        page.evaluate("window.__deepBlueTest.gainXP(0, 1000000)")
        assert player(page)["level"] == 20
        page.locator("#pauseBtn").click()
        page.locator("#pauseMenuBtn").click()
        expect(page.locator("#resultOverlay")).to_be_visible()
        capture(page, output, "result")
        page.locator("#resultMenuBtn").click()
        expect(page.locator("#menu")).to_be_visible()
        page.locator("#localTab").click()
        page.locator('[data-seat-tab="1"]').click()
        pick_fish(page, 2, 8)
        page.locator('[data-mode="roguelike"]').click()
        page.locator("#startBtn").click()
        wait_state(page, "playing")
        assert [entry["fishIndex"] for entry in page.evaluate(STATE)["players"]] == [9, 8]
        for width in (320, 390, 540, 760, 1280):
            page.set_viewport_size({'width': width, 'height': 720})
            check_viewport(page)
            for seat in (1, 2):
                expect(page.locator(f'.dive-rail #p{seat}Eaten')).to_be_visible()
                assert page.locator(f'#p{seat}Hud .rail-stats').evaluate('element => element.getBoundingClientRect().right <= document.querySelector(".telemetry").getBoundingClientRect().left + 1')
        page.keyboard.press("ShiftLeft")
        assert player(page, 1)["dashCd"] > 0 and player(page, 0)["dashCd"] == 0
        page.evaluate("window.__deepBlueTest.gainXP(1, 120)")
        wait_state(page, "upgrade")
        choices = page.locator("#upgradeCards button")
        expect(choices).to_have_count(3)
        choices.first.click()
        wait_state(page, "playing")
        assert player(page, 1)["level"] >= 3
        print("PASS 离线单人、30 张鱼图、三种接触结果、鼠标收停、20级捕食、全屏、暂停结算和同屏升级")


def touch_game(browser, errors, output):
    with browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=1) as context:
        page = monitor(context.new_page(), errors)
        load_menu(page)
        capture(page, output, "menu-touch")
        page.locator("#startBtn").tap()
        wait_state(page, "playing")
        stick = page.locator('.stick[data-seat="0"]')
        dash = page.locator('.dash-button[data-seat="0"]')
        expect(stick).to_be_visible()
        expect(dash).to_be_visible()
        session = context.new_cdp_session(page)
        for name, width, height in (("portrait", 390, 844), ("landscape", 844, 390)):
            page.set_viewport_size({"width": width, "height": height})
            check_viewport(page)
            box = stick.bounding_box()
            dash_box = dash.bounding_box()
            assert box['width'] >= width * .45 and dash_box['width'] >= 60
            touch = {"x": box["x"] + box["width"] * .88, "y": box["y"] + box["height"] * .24, "id": 1}
            ring = stick.locator('.stick-ring').bounding_box()
            assert abs(ring['x'] - (width - dash_box['x'] - dash_box['width'])) < 1
            assert abs(ring['y'] - dash_box['y']) < 1
            assert touch['x'] > ring['x'] + ring['width'], '触点必须位于默认摇杆圆圈外'
            origin = player(page)["x"]
            session.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [touch]})
            expect(stick).to_have_class(re.compile(r"\bactive\b"))
            touch['x'] = box['x'] + box['width'] + 35
            session.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [touch]})
            page.wait_for_function(f"origin => {STATE}.players[0].x > origin + 8", arg=origin)
            if name == 'landscape':
                second_touch = {"x": dash_box["x"] + dash_box["width"] / 2, "y": dash_box["y"] + dash_box["height"] / 2, "id": 2}
                session.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [touch, second_touch]})
                page.wait_for_function(f"{STATE}.players[0].dashCd > 0")
            session.send("Input.dispatchTouchEvent", {"type": "touchCancel" if name == 'landscape' else "touchEnd", "touchPoints": []})
            expect(stick).not_to_have_class(re.compile(r"\bactive\b"))
            capture(page, output, f"game-touch-{name}")
        page.locator("#pauseBtn").tap()
        wait_state(page, "paused")
        print("PASS 手机竖屏 / 横屏、双指转向和冲刺、暂停")


def network_game(browser, errors, output):
    with local_server() as address, browser.new_context(viewport={'width': 1840, 'height': 900}) as host_context, browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True) as guest_context:
        host = monitor(host_context.new_page(), errors)
        guest = monitor(guest_context.new_page(), errors)
        load_menu(host, address + "/?test=1")
        pick_fish(host, 1, 9)
        host.locator("#gearSelect").select_option("shell")
        host.locator("#lanTab").click()
        host.locator("#createRoomBtn").click()
        badge = host.locator("#roomBadge")
        expect(badge).to_have_text(re.compile(r"[A-F0-9]{6}"))
        code = re.search(r"[A-F0-9]{6}", badge.inner_text()).group()
        guest.goto(f"{address}/?room={code}&test=1", wait_until="domcontentloaded")
        expect(guest.locator("#roomCode")).to_have_value(code)
        guest.locator("#joinRoomBtn").click()
        expect(guest.locator("#roomBadge")).to_have_text(re.compile("P2"))
        expect(guest.locator("#startBtn")).to_be_disabled()
        pick_fish(guest, 2, 8)
        guest.locator("#gearSelect").select_option("jet")
        expect(guest.locator("#gearDescription")).to_contain_text("24%")
        host.locator('[data-mode="famine"]').click()
        expect(guest.locator('[data-mode="famine"]')).to_have_attribute('aria-pressed', 'true')
        host.locator('[data-mode="timed"]').click()
        expect(guest.locator('[data-mode="timed"]')).to_have_attribute("aria-pressed", "true")
        host.locator('[data-mode="salvage"]').click()
        expect(guest.locator('[data-mode="salvage"]')).to_have_attribute('aria-pressed', 'true')
        host.locator("#startBtn").click()
        for page in (host, guest):
            wait_state(page, "playing")
            assert [member["fishIndex"] for member in page.evaluate(STATE)["players"]] == [9, 8]
            expect(page.locator("#p1Stage")).to_contain_text("藤壶护甲")
            expect(page.locator("#p2Stage")).to_contain_text("喷流尾鳍")
            assert page.evaluate("document.querySelector('#p1Health').children.length === ReefFish.starters[9].life + 1")
            expect(page.locator('.dive-rail #p2Eaten')).to_be_visible()
            assert page.evaluate('''() => {
              const sea = document.getElementById('ocean'), stage = sea.parentElement.getBoundingClientRect();
              const rect = sea.getBoundingClientRect(), transform = sea.getContext('2d').getTransform();
              return ['left','right','top','bottom'].every(edge => Math.abs(rect[edge] - stage[edge]) < 1)
                && Math.abs(transform.a - transform.d) < .001;
            }'''), '联机海域未铺满或鱼体被拉伸'
        assert host.evaluate('window.__deepBlueTest.getArena()') == guest.evaluate('window.__deepBlueTest.getArena()')
        expect(guest.locator('.stick[data-seat="0"]')).to_be_hidden()
        assert guest.locator('.stick[data-seat="1"]').bounding_box()['x'] < 30
        assert guest.locator('.dash-button[data-seat="1"]').bounding_box()['x'] > 260
        capture(host, output, "lan-playing")
        origin = player(host, 1)["x"]
        guest.keyboard.down("KeyD")
        host.wait_for_function(f"origin => {STATE}.players[1].x > origin + 10", arg=origin)
        guest.keyboard.up("KeyD")
        guest.keyboard.press("Space")
        host.wait_for_function(f"{STATE}.players[1].dashCd > 0")
        guest.locator("#pauseBtn").click()
        for page in (host, guest):
            wait_state(page, "paused")
        host.locator("#resumeBtn").click()
        for page in (host, guest):
            wait_state(page, "playing")
        host.evaluate("window.__deepBlueTest.collectPearl(1)")
        expect(guest.locator('#liveText')).to_contain_text('1/8')
        host.evaluate("window.__deepBlueTest.setElapsed(90)")
        for page in (host, guest):
            wait_state(page, "result")
            expect(page.locator("#continueBtn")).to_be_hidden()
        capture(guest, output, "lan-guest-result")
        guest.locator("#resultMenuBtn").click()
        expect(host.locator("#startBtn")).to_be_disabled()
        expect(host.locator("#menu")).to_be_visible()
        print("PASS 联机建房、选装、宽屏与竖屏铺满、同步移动和暂停、打捞共享进度与到时结算")


def objective_games(browser, errors, output):
    with browser.new_context() as context:
        page = monitor(context.new_page(), errors)
        load_menu(page)
        for mode in ('salvage', 'famine'):
            page.locator(f'[data-mode="{mode}"]').click()
            page.locator('#startBtn').click()
            wait_state(page, 'playing')
            if mode == 'salvage':
                page.evaluate('window.__deepBlueTest.collectPearl(0)')
                expect(page.locator('#liveText')).to_contain_text('1/8')
                page.evaluate('for (let n=0;n<7;n++) window.__deepBlueTest.collectPearl(0)')
                expect(page.locator('#resultTitle')).to_have_text('打捞完成')
            else:
                page.evaluate('window.__deepBlueTest.setReserve(0, 10)')
                encounter(page, 1)
                expect(page.locator('#liveText')).to_have_text(re.compile(r'粮 1[34]秒'))
                page.evaluate('window.__deepBlueTest.setReserve(0, .001)')
                expect(page.locator('#resultTitle')).to_have_text('远征结束')
            wait_state(page, 'result')
            expect(page.locator('#continueBtn')).to_be_hidden()
            page.locator('#resultMenuBtn').click()
            expect(page.locator('#menu')).to_be_visible()
        print('PASS 打捞收集、目标结算、远征补粮与断粮出局')


def main():
    parser = argparse.ArgumentParser(description="深蓝共游浏览器回归。需要 Python Playwright、Chromium、Node.js 18+。")
    parser.add_argument("--case", choices=("all", "desktop", "touch", "lan", "modes"), default="all")
    parser.add_argument("--screenshots", type=Path, help="选填：将关键画面保存在此目录")
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    cases = {"desktop": desktop_game, "touch": touch_game, "lan": network_game, "modes": objective_games}
    errors = []
    with sync_playwright() as runtime, runtime.chromium.launch(executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")) as browser:
        for case, run in cases.items():
            if args.case in ("all", case):
                try:
                    run(browser, errors, args.screenshots)
                except Exception:
                    if errors:
                        print("浏览器错误：\n" + "\n".join(dict.fromkeys(errors)), file=sys.stderr)
                    raise
    assert not errors, "\n".join(dict.fromkeys(errors))


if __name__ == "__main__":
    main()
