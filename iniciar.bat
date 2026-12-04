@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 أو أحدث غير موجود. حمّله من https://nodejs.org
  pause
  exit /b 1
)
where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo ffmpeg غير موجود. ثبّته بالأمر: winget install Gyan.FFmpeg
  echo بعد ذلك أغلق هذه النافذة وافتح iniciar.bat مرة أخرى.
  pause
  exit /b 1
)

where yt-dlp >nul 2>nul
if errorlevel 1 echo اختياري: لصنع ملصقات من الروابط ثبّت yt-dlp بالأمر: winget install yt-dlp.yt-dlp
where instaloader >nul 2>nul
if errorlevel 1 if not defined INSTALOADER_PATH echo اختياري: لصنع ملصقات من روابط Instagram ثبّت instaloader بالأمر: pip install instaloader

node -e "process.exit(+process.versions.node.split('.')[0]<20?1:0)"
if errorlevel 1 (
  echo يلزم Node.js 20 أو أحدث. حمّله من https://nodejs.org
  pause
  exit /b 1
)

if defined BOT_NO_UPDATE_CHECK goto skipupdate
if exist ".git" goto gitupdate
(
  node utils\updater.js
  if errorlevel 2 (
    set "BOT_NO_UPDATE_CHECK=1"
    call "%~f0"
    exit /b
  )
)
goto skipupdate
:gitupdate
where git >nul 2>nul
if errorlevel 1 goto skipupdate
echo جارٍ البحث عن تحديثات...
git fetch -q origin <nul >nul 2>nul
if errorlevel 1 (
  echo تعذّر التحقق من وجود تحديثات.
  goto skipupdate
)
set "BEHIND="
for /f %%n in ('git rev-list --count HEAD..@{u} -- . ":(exclude).github" ":(exclude)*.md" 2^>nul') do set "BEHIND=%%n"
if not defined BEHIND goto skipupdate
if "%BEHIND%"=="0" (
  echo البوت محدَّث.
  goto skipupdate
)
echo.
echo يوجد تحديث للبوت: %BEHIND% تغييرات
git --no-pager log --format="  - %%s" -n 10 HEAD..@{u} -- . ":(exclude).github" ":(exclude)*.md" <nul
set "TRIES=0"
:askupdate
set /a TRIES+=1
if %TRIES% GTR 5 (
  echo لم يتم التحديث.
  goto skipupdate
)
set "ANSWER="
set /p "ANSWER=هل تريد التحديث الآن؟ اكتب si أو no ثم اضغط Enter: "
if not defined ANSWER goto askupdate
if /i "%ANSWER:~0,1%"=="n" (
  echo لم يتم التحديث. سأسألك مرة أخرى في المرة القادمة التي تشغّل فيها البوت.
  goto skipupdate
)
if /i not "%ANSWER:~0,1%"=="s" (
  echo اكتب si أو no.
  goto askupdate
)
for /f %%h in ('git rev-parse HEAD') do set "OLDHEAD=%%h"
(
  git pull --ff-only -q
  if errorlevel 1 node utils\gitRepair.js
  if errorlevel 1 (
    echo تعذّر التحديث. إذا عدّلت ملفات البوت، فاحفظ نسخة منها واحذفها، أو أعد تنزيل البوت.
    goto skipupdate
  )
  git diff --quiet %OLDHEAD% HEAD -- package.json package-lock.json || call npm install --omit=dev --no-audit --no-fund
  echo تم تحديث البوت.
  set "BOT_NO_UPDATE_CHECK=1"
  call "%~f0"
  exit /b
)
:skipupdate

node -e "const d=Object.keys(require('./package.json').dependencies||{});process.exit(d.some(x=>!require('fs').existsSync('node_modules/'+x+'/package.json'))?1:0)"
if errorlevel 1 (
  echo جارٍ تثبيت المكتبات...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    echo تعذّر تثبيت المكتبات. تحقق من اتصالك بالإنترنت.
    pause
    exit /b 1
  )
)

:loop
node index.js
echo أُغلق البوت. إعادة التشغيل بعد 5 ثوانٍ. أغلق النافذة للخروج.
timeout /t 5 /nobreak >nul
goto loop
