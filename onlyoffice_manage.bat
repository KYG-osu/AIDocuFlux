@echo off
chcp 65001 >nul
echo ============================================
echo   AIDocuFlux + ONLYOFFICE 서비스 관리
echo ============================================
echo.

:menu
echo [1] ONLYOFFICE 서버 시작
echo [2] ONLYOFFICE 서버 중지
echo [3] ONLYOFFICE 서버 재시작
echo [4] ONLYOFFICE 서버 상태 확인
echo [5] ONLYOFFICE 로그 보기
echo [6] 종료
echo.
set /p choice="선택 (1-6): "

if "%choice%"=="1" goto start
if "%choice%"=="2" goto stop
if "%choice%"=="3" goto restart
if "%choice%"=="4" goto status
if "%choice%"=="5" goto logs
if "%choice%"=="6" exit /b 0
goto menu

:start
echo ONLYOFFICE Document Server 시작 중...
docker compose up -d onlyoffice-docs
echo 완료!
pause
goto menu

:stop
echo ONLYOFFICE Document Server 중지 중...
docker compose down
echo 완료!
pause
goto menu

:restart
echo ONLYOFFICE Document Server 재시작 중...
docker compose restart onlyoffice-docs
echo 완료!
pause
goto menu

:status
echo ONLYOFFICE Document Server 상태:
docker compose ps
pause
goto menu

:logs
echo ONLYOFFICE Document Server 로그:
docker compose logs --tail=50 onlyoffice-docs
pause
goto menu
