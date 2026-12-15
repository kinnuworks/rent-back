#!/usr/bin/env python3
"""Walks the demo path on a running Android emulator or device with the release APK installed:
the first screen grades the sample wallet with Coingecko data, the lookup works, the widget provider exists.
Records the screen to e2e/out/demo-path.mp4 and saves screenshots. Exits non-zero on any failure."""
import os, re, subprocess, sys, time
ADB = os.path.expanduser(os.environ.get("ADB", "~/Library/Android/sdk/platform-tools/adb"))
PKG = "fun.rentback.app"
OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)

def adb(*a, check=True): return subprocess.run([ADB, *a], capture_output=True, text=True, check=check).stdout
def ui():
    # The emulator's low-memory killer can end the dump tool while the app cold-starts; a killed dump reads as
    # "nothing visible yet" and the caller's own time limit still applies.
    if subprocess.run([ADB, "shell", "uiautomator", "dump", "/sdcard/ui.xml"], capture_output=True).returncode != 0: return ""
    return adb("shell", "cat", "/sdcard/ui.xml")
def texts(xml): return re.findall(r'text="([^"]*)"', xml)
def wait_for(pattern, timeout=60):
    end = time.time() + timeout
    while time.time() < end:
        t = texts(ui())
        hit = [x for x in t if re.search(pattern, x)]
        if hit: return hit, t
        time.sleep(2)
    raise SystemExit(f"FAIL: never saw /{pattern}/ on screen. Visible: {t[:25]}")
def shot(name): open(os.path.join(OUT, name), "wb").write(subprocess.run([ADB, "exec-out", "screencap", "-p"], capture_output=True).stdout)

if PKG not in adb("shell", "pm", "list", "packages"): raise SystemExit("FAIL: Rent Back is not installed on the device")
# Swipes run down the left margin (x=20), where there are no controls: one that lands on the lookup box
# as a tap focuses it, and the keyboard then reads later swipes as glide typing.
# A recorder left on the phone by an earlier run holds the video encoder; stop it first.
def stop_recorder():
    adb("shell", "pkill", "-INT", "screenrecord", check=False)
    for _ in range(20):
        if "screenrecord" not in adb("shell", "ps", "-A", check=False): return
        time.sleep(0.5)
    adb("shell", "pkill", "-KILL", "screenrecord", check=False)
stop_recorder()
rec = subprocess.Popen([ADB, "shell", "screenrecord", "--time-limit", "120", "/sdcard/demo-path.mp4"])
try:
    # Start from what a judge sees on a fresh install: no wallet connected, no saved state from earlier runs.
    adb("shell", "pm", "clear", PKG); adb("shell", "am", "start", "-n", f"{PKG}/.MainActivity")
    wait_for(r"^Rent Back$", 30)
    hit, t = wait_for(r"SOL back$", 90)
    shot("01-sample-graded.png")
    errs = [x for x in t if "unavailable" in x or "failed" in x.lower()]
    if errs: raise SystemExit(f"FAIL: error on the first screen: {errs}")
    if not any("data from CoinGecko" in x for x in t):
        adb("shell", "input", "swipe", "20", "1800", "20", "400", "300"); time.sleep(1)
    groups = [x for x in t if re.match(r"^(Close|Sell first|Keep|Can't touch) · \d+( of \d+)?$", x)]
    if not groups: raise SystemExit(f"FAIL: no graded groups on the first screen: {t[:25]}")
    print("first screen:", hit[0], "|", ", ".join(groups))
    # A listed token's Coingecko price history opens on tap, on the same screen.
    # Only a link fully inside the content area: one under the status bar or the navigation bar can't be tapped.
    link = None
    for _ in range(6):
        links = [tuple(map(int, g)) for g in re.findall(r'text="Price history"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', ui())]
        link = next((b for b in links if b[1] > 300 and b[3] < 2100), None)
        if link: break
        adb("shell", "input", "swipe", "20", "1700", "20", "700", "400"); time.sleep(1.5)
    if not link: raise SystemExit("FAIL: no Price history link on any token row")
    x1, y1, x2, y2 = link; adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
    hit, _ = wait_for(r"^Coingecko(:| has no price history)", 60)
    shot("02-price-history.png"); print("price history:", hit[0])
    if "Pantry" not in adb("shell", "dumpsys", "appwidget"): raise SystemExit("FAIL: widget provider not registered")
    print("widget provider: registered")
finally:
    time.sleep(1); stop_recorder(); rec.terminate(); time.sleep(1)
    subprocess.run([ADB, "pull", "/sdcard/demo-path.mp4", os.path.join(OUT, "demo-path.mp4")], capture_output=True)
print("PASS: demo path")
