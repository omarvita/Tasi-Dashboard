#!/bin/bash
# Runs on the GitHub runner inside android-emulator-runner: installs the app, opens it, takes pictures into $OUT.
OUT=${OUT:-shots}; mkdir -p "$OUT"; APK=$(ls android/app/build/outputs/apk/debug/*.apk | head -1); PKG=com.omarvita.tasi
shot() { adb exec-out screencap -p > "$OUT/$1.png"; echo "picture $1 ($(stat -c %s "$OUT/$1.png") bytes)"; }
echo "browser: $(adb shell dumpsys package com.android.chrome | grep -m1 versionName)"
# skip Chrome's welcome screens on the test phone
adb shell 'echo "chrome --disable-fre --no-default-browser-check --no-first-run --disable-notifications" > /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent com.android.chrome
adb install -r "$APK" && adb logcat -c
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null; sleep 12; shot 01_open; sleep 25; shot 02_loaded
echo "in front: $(adb shell dumpsys activity activities | grep -m1 -E 'ResumedActivity|topResumed')"
adb logcat -d | grep -E "FATAL|AndroidRuntime|$PKG" | head -20
adb logcat -d > "$OUT/logcat.txt"
adb shell pidof com.android.chrome > /dev/null || { echo "Chrome is not running"; exit 1; }
