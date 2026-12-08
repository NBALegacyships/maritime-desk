#!/usr/bin/env bash
# Installs the APK on the emulator, runs the app's self-test against the live
# sources, and takes a screenshot of every tab.
set -u
OUT=${1:-android-out}; APK=${2:-app.apk}; PKG=com.maritimenews.app
mkdir -p "$OUT"
adb install -r "$APK" || exit 1
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS || true
adb logcat -c
adb shell am start -n $PKG/.MainActivity --ez selftest true
found=0
for i in $(seq 1 72); do
  sleep 5
  if adb logcat -d -v raw -s MaritimeApp:I | grep -q '^SELFTEST'; then found=1; break; fi
done
sleep 3
# keep only the last report (Android may rebuild the screen once while starting)
adb logcat -d -v raw -s MaritimeApp:I | grep -v '^---' | tr -d '\n' | sed 's/.*SELFTEST //' > "$OUT/report.json"
adb exec-out screencap -p > "$OUT/android-news.png"
for t in alerts bunkers markets settings; do
  adb shell am start -n $PKG/.MainActivity --es tab $t
  sleep 3
  adb exec-out screencap -p > "$OUT/android-$t.png"
done
adb logcat -d | grep -E "FATAL EXCEPTION|AndroidRuntime: |Uncaught" > "$OUT/android-errors.txt" || true
echo "selftest found: $found"
[ "$found" = 1 ] && ! grep -q "FATAL EXCEPTION" "$OUT/android-errors.txt"
