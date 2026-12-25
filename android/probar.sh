#!/bin/bash
# En un emulador: el Hub se abre, pinta su pantalla y no se cae
set -e
adb install "$1"
adb shell am start -W -n app.atomichub/.MainActivity
for i in $(seq 30); do
  sleep 2
  adb shell uiautomator dump /sdcard/v.xml > /dev/null 2>&1 || continue
  v=$(adb shell cat /sdcard/v.xml)
  if grep -qi 'tus apps' <<< "$v" && grep -qi 'mirado\|no me deja mirar\|no he podido mirar' <<< "$v"; then
    adb shell pidof app.atomichub > /dev/null && { echo "ok: se abre y ha mirado GitHub"; exit 0; }
  fi
done
echo "$v"; adb logcat -d | grep -iE 'atomic|chromium|AndroidRuntime' | tail -60
exit 1
