#!/usr/bin/env bash
# dev/ci/android-emulator-smoke.sh: install debug APK and exercise its Android network bridge.
set -euo pipefail
collect_evidence() {
  adb shell screencap -p /sdcard/folia-smoke.png >/dev/null 2>&1 || true
  adb pull /sdcard/folia-smoke.png folia-smoke.png >/dev/null 2>&1 || true
  adb logcat -d -t 5000 > folia-logcat.txt 2>&1 || true
}
trap collect_evidence EXIT
adb install -r app-debug.apk
adb shell am start -W -n top.izuna.foliamajor/.MainActivity
sleep 20
pid=$(adb shell pidof top.izuna.foliamajor | tr -d '\r')
test -n "$pid"
adb forward tcp:9222 "localabstract:webview_devtools_remote_${pid}"
node dev/ci/android-native-ai-smoke.mjs
node dev/ci/android-ofm-embedded-smoke.mjs
# S5 Android special: loopback binding, background/foreground survival,
# crash recovery, settings/key persistence, APK ABI coverage.
node dev/ci/android-ofm-lifecycle-check.mjs
