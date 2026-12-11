@echo off
REM Builds the QNX side for the QEMU x86_64 target. Needs QNX SDP 8.0 (default: %USERPROFILE%\qnx800).
if "%QNX_SDP%"=="" set QNX_SDP=%USERPROFILE%\qnx800
call "%QNX_SDP%\qnxsdp-env.bat" >nul
cd /d "%~dp0"
if not exist out mkdir out
qcc -Vgcc_ntox86_64 -Wall -O2 -o out\hello hello.c || exit /b 1
echo built qnx\out\hello
