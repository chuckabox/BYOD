@echo off
REM Builds the QNX side for the x86_64 VirtualBox target. Needs QNX SDP 8.0 (default: %USERPROFILE%\qnx800).
if "%QNX_SDP%"=="" set QNX_SDP=%USERPROFILE%\qnx800
call "%QNX_SDP%\qnxsdp-env.bat" >nul
@echo off
cd /d "%~dp0"
if not exist out mkdir out
set CC=qcc -Vgcc_ntox86_64 -Wall -O2
%CC% -o out\hello hello.c || exit /b 1
%CC% -o out\wstest wstest.c ws.c -lssl -lcrypto -lsocket || exit /b 1
%CC% -o out\byodd byodd.c ws.c qrcodegen.c -lssl -lcrypto -lsocket || exit /b 1
%CC% -o out\selftest selftest.c || exit /b 1
for %%p in (blink button tilt_alarm answer buzzer keys theremin watch) do %CC% -o out\%%p examples\%%p.c -lm || exit /b 1
echo built qnx\out\hello qnx\out\wstest qnx\out\byodd qnx\out\selftest and the Hardware 101 programs
