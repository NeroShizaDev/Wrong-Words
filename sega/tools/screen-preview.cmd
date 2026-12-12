@echo off
rem Снимки экранов Mega Drive из настоящего main.c без эмулятора (MSVC + заглушки VDP).
setlocal
set "ROOT=%~dp0.."
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
for /f "tokens=*" %%i in ('call "%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath') do set "VS=%%i"
if not defined VS (
  echo Visual Studio Build Tools не найдены.
  exit /b 1
)
rem vcvars64 сам ищет vswhere и пишет об этом в stderr — это не ошибка.
call "%VS%\VC\Auxiliary\Build\vcvars64.bat" >nul 2>&1 || exit /b 1
if not exist "%ROOT%\out\host\screens" mkdir "%ROOT%\out\host\screens"
set "FLAGS=/nologo /W4 /utf-8 /D_CRT_SECURE_NO_WARNINGS /I "%ROOT%\tools\sgdk_stub" /I "%ROOT%\src""
cl %FLAGS% "%ROOT%\tools\screen_preview.c" "%ROOT%\src\ww_engine.c" "%ROOT%\src\story_data.c" "%ROOT%\src\font_data.c" "%ROOT%\src\ww_art.c" "%ROOT%\src\ww_art_data.c" /Fo"%ROOT%\out\host\\" /Fe"%ROOT%\out\host\screen_preview.exe" || exit /b 1
pushd "%ROOT%"
"%ROOT%\out\host\screen_preview.exe"
set "RESULT=%ERRORLEVEL%"
popd
exit /b %RESULT%
