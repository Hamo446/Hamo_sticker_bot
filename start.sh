#!/data/data/com.termux/files/usr/bin/bash
cd "$(dirname "$0")" || exit 1

IS_TERMUX=0
[ -n "$PREFIX" ] && [ "${PREFIX#*com.termux}" != "$PREFIX" ] && IS_TERMUX=1

HERE=$(pwd -P)
if [ "$IS_TERMUX" = 1 ] && case "$HERE" in /storage/*|/sdcard/*|/mnt/*) true;; *) false;; esac; then
  DEST="$HOME/$(basename "$HERE")"
  if [ -e "$DEST" ]; then
    echo "يوجد $DEST مسبقًا. استخدم: cd $DEST && bash start.sh"
    exit 1
  fi
  mkdir -p "$DEST" && cp -r . "$DEST"/ && rm -rf "$DEST/node_modules" || { echo "تعذّر نقل المجلد."; exit 1; }
  echo "تم نقل المجلد إلى $DEST"
  exec bash "$DEST/start.sh"
fi

start_time() {
  local stat
  stat=$(cat "/proc/$1/stat" 2>/dev/null) || return 1
  stat=${stat##*) }
  set -- $stat
  echo "${20}"
}

stop_old_copy() {
  [ -d /proc ] || return
  local here dir pid cmd cwd mine theirs found="" alive=""
  here=$(pwd -P)
  mine=$(start_time $$) || mine=""
  for dir in /proc/[0-9]*; do
    pid=${dir#/proc/}
    [ "$pid" = "$$" ] || [ "$pid" = "$PPID" ] && continue
    cwd=$(readlink "$dir/cwd" 2>/dev/null) || continue
    [ "${cwd% (deleted)}" = "$here" ] || continue
    if [ -n "$mine" ]; then
      theirs=$(start_time "$pid") || continue
      [ "$theirs" -gt "$mine" ] && continue
      [ "$theirs" -eq "$mine" ] && [ "$pid" -gt "$$" ] && continue
    fi
    cmd=$(tr '\0' ' ' < "$dir/cmdline" 2>/dev/null)
    case "$cmd" in
      *node*" index.js"*|*"bash "*"start.sh"*) found="$found $pid" ;;
    esac
  done
  [ -n "$found" ] || return
  echo "البوت كان مفتوحًا بالفعل. جارٍ إغلاق النسخة السابقة..."
  kill $found 2>/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    alive=""
    for pid in $found; do kill -0 "$pid" 2>/dev/null && alive="$alive $pid"; done
    [ -z "$alive" ] && break
    sleep 1
  done
  [ -n "$alive" ] && kill -9 $alive 2>/dev/null
}
stop_old_copy

if [ "$IS_TERMUX" = 1 ]; then
  NEED=""
  command -v node >/dev/null || NEED="$NEED nodejs-lts"
  command -v ffmpeg >/dev/null || NEED="$NEED ffmpeg"
  [ -f "$PREFIX/share/fonts/TTF/DejaVuSans-Bold.ttf" ] || NEED="$NEED ttf-dejavu"
  if [ -n "$NEED" ]; then
    echo "جارٍ تثبيت:$NEED"
    pkg update -y && pkg upgrade -y && pkg install -y $NEED || { echo "تعذّر التثبيت:$NEED"; exit 1; }
  fi
else
  command -v node >/dev/null || { echo "Node.js 20 أو أحدث غير موجود."; exit 1; }
  command -v ffmpeg >/dev/null || { echo "ffmpeg غير موجود."; exit 1; }
fi

if ! node -v >/dev/null 2>&1; then
  echo "Node.js مثبّت لكنه لا يعمل."
  if [ "$IS_TERMUX" = 1 ]; then
    echo "نفّذ: pkg update && pkg upgrade -y"
    echo "بعد ذلك أعد تشغيل البوت بـ: bash start.sh"
  fi
  exit 1
fi

if ! ffmpeg -version >/dev/null 2>&1; then
  echo "ffmpeg مثبّت لكنه لا يعمل."
  [ "$IS_TERMUX" = 1 ] && echo "نفّذ: pkg update && pkg upgrade -y"
  exit 1
fi

check_update() {
  [ -n "$BOT_NO_UPDATE_CHECK" ] && return
  [ -d .git ] && command -v git >/dev/null && [ -t 0 ] || return
  echo "جارٍ البحث عن تحديثات..."
  if command -v timeout >/dev/null; then
    timeout 20 git fetch -q origin 2>/dev/null || { echo "تعذّر التحقق من وجود تحديثات."; return; }
  else
    git fetch -q origin 2>/dev/null || { echo "تعذّر التحقق من وجود تحديثات."; return; }
  fi
  local upstream behind answer old_head
  upstream=$(git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null) || return
  behind=$(git rev-list --count "HEAD..$upstream" -- . ':(exclude).github' ':(exclude)*.md' 2>/dev/null)
  if [ "${behind:-0}" -eq 0 ]; then
    echo "البوت محدَّث."
    return
  fi
  echo ""
  echo "يوجد تحديث للبوت ($behind تغييرات):"
  git log --format='  - %s' -n 10 "HEAD..$upstream" -- . ':(exclude).github' ':(exclude)*.md'
  while true; do
    printf "هل تريد التحديث الآن؟ اكتب si أو no (أو نعم / لا) ثم اضغط Enter: "
    read -r answer || answer=no
    case "$answer" in
      s|S|si|Si|SI|sí|Sí|SÍ|نعم) break ;;
      n|N|no|No|NO|لا)
        echo "لم يتم التحديث. سأسألك مرة أخرى في المرة القادمة التي تشغّل فيها البوت."
        return ;;
      *) echo "اكتب si أو no." ;;
    esac
  done
  old_head=$(git rev-parse HEAD)
  if ! git pull --ff-only -q && ! node utils/gitRepair.js; then
    echo "تعذّر التحديث. إذا عدّلت ملفات البوت، فاحفظ نسخة منها واحذفها، أو أعد تثبيت البوت."
    return
  fi
  if ! git diff --quiet "$old_head" HEAD -- package.json package-lock.json; then
    echo "جارٍ تثبيت المكتبات الجديدة..."
    npm install --omit=dev --no-audit --no-fund || echo "تعذّر تثبيت المكتبات. تحقق من اتصالك بالإنترنت."
  fi
  echo "تم تحديث البوت."
  BOT_NO_UPDATE_CHECK=1 exec bash start.sh
}
check_update

NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "يلزم Node.js 20 أو أحدث."
  [ "$IS_TERMUX" = 1 ] && echo "استخدم: pkg upgrade -y nodejs-lts"
  exit 1
fi

if ! ffmpeg -hide_banner -encoders 2>/dev/null | grep -q libwebp; then
  echo "ffmpeg لا يحتوي على libwebp، ولن تعمل الملصقات."
fi

if ! command -v yt-dlp >/dev/null && [ ! -x bin/yt-dlp ] && [ -z "$YTDLP_PATH" ]; then
  if [ "$IS_TERMUX" = 1 ]; then
    echo "اختياري: لصنع ملصقات من الروابط (#s <link>) ثبّت yt-dlp: pkg install -y python && pip install -U yt-dlp"
  else
    echo "اختياري: لصنع ملصقات من الروابط (#s <link>) ثبّت yt-dlp."
  fi
fi

YTDLP_BIN="${YTDLP_PATH:-$( [ -x bin/yt-dlp ] && echo bin/yt-dlp || command -v yt-dlp)}"
if [ -n "$YTDLP_BIN" ]; then
  YTDLP_VER=$("$YTDLP_BIN" --version 2>/dev/null | head -1)
  YTDLP_DATE=$(echo "$YTDLP_VER" | grep -oE '^[0-9]{4}\.[0-9]{2}\.[0-9]{2}' | tr -d .)
  if [ -n "$YTDLP_DATE" ]; then
    AGE_DAYS=$(node -e 'const d=process.argv[1];console.log(Math.floor((Date.now()-Date.UTC(+d.slice(0,4),+d.slice(4,6)-1,+d.slice(6,8)))/864e5))' "$YTDLP_DATE" 2>/dev/null)
    if [ "${AGE_DAYS:-0}" -gt 60 ]; then
      echo "إصدار yt-dlp لديك ($YTDLP_VER) قديم وقد يحظره YouTube."
      if [ "$IS_TERMUX" = 1 ]; then
        echo "حدّثه بـ: pip install -U yt-dlp"
      else
        echo "حدّثه بـ: pip install -U yt-dlp  (أو winget upgrade yt-dlp.yt-dlp)"
      fi
    fi
  fi
fi

if ! command -v instaloader >/dev/null && [ ! -x bin/instaloader ] && [ -z "$INSTALOADER_PATH" ]; then
  if [ "$IS_TERMUX" = 1 ]; then
    echo "اختياري: لصنع ملصقات من روابط Instagram ثبّت instaloader: pkg install -y python && pip install instaloader"
  else
    echo "اختياري: لصنع ملصقات من روابط Instagram ثبّت instaloader: pip install instaloader"
  fi
fi

MISSING=$(node -e '
  const deps = Object.keys(require("./package.json").dependencies || {});
  const fs = require("fs");
  console.log(deps.filter((d) => !fs.existsSync(`node_modules/${d}/package.json`)).join(" "));
')
if [ -n "$MISSING" ]; then
  echo "جارٍ تثبيت المكتبات..."
  npm install --omit=dev --no-audit --no-fund || { echo "تعذّر تثبيت المكتبات. تحقق من اتصالك بالإنترنت."; exit 1; }
fi

command -v termux-wake-lock >/dev/null && termux-wake-lock

export FFMPEG_MAX_CONCURRENT="${FFMPEG_MAX_CONCURRENT:-3}"

[ -t 1 ] && { clear 2>/dev/null || printf '\033c'; }

command -v termux-wake-lock >/dev/null && echo "لكي لا يُغلق البوت عند الخروج من Termux: إذا سأل أندرويد عن البطارية فاضغط موافق واترك نافذة Termux مفتوحة."

while true; do
  node index.js
  echo "أُغلق البوت. إعادة التشغيل بعد 5 ثوانٍ (Ctrl+C للخروج)."
  sleep 5
done
