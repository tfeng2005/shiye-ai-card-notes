#!/bin/bash
# 用法: bash pack-html.sh <html文件> [应用名] [应用ID]
# 把 HTML 页放进 assets/index.html，打成 debug 签名的 APK。
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "用法: pack-html.sh <html文件> [应用名] [应用ID]"
  exit 1
fi

SRC="$(realpath "$1")"
NAME="${2:-WebTool}"
APPID="${3:-com.example.webtool}"
ROOT="/root/workspace/android-template"

[ -f "$SRC" ] || { echo "找不到文件: $SRC"; exit 1; }
cp "$SRC" "$ROOT/app/src/main/assets/index.html"

python3 - "$NAME" "$APPID" "$ROOT" <<'PY'
import os, re, sys

name, appid, root = sys.argv[1], sys.argv[2], sys.argv[3]

def esc(s):
    return s.replace('&', '&amp;').replace('"', '&quot;').replace('<', '&lt;')

manifest = os.path.join(root, 'app/src/main/AndroidManifest.xml')
s = open(manifest, encoding='utf-8').read()
s = re.sub(r'android:label="[^"]*"', lambda m: 'android:label="%s"' % esc(name), s, count=1)
open(manifest, 'w', encoding='utf-8').write(s)

gradle = os.path.join(root, 'app/build.gradle')
s = open(gradle, encoding='utf-8').read()
s = re.sub(r'applicationId "[^"]*"', lambda m: 'applicationId "%s"' % appid, s, count=1)
open(gradle, 'w', encoding='utf-8').write(s)
PY

cd "$ROOT"
export ANDROID_HOME=/opt/android-sdk ANDROID_SDK_ROOT=/opt/android-sdk
gradle :app:assembleDebug --console=plain -q

OUT="/sdcard/Download/DSH-Go/${NAME}.apk"
mkdir -p "$(dirname "$OUT")"
cp app/build/outputs/apk/debug/app-debug.apk "$OUT"
echo "已生成: $OUT ($(du -h "$OUT" | cut -f1))"
