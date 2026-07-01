@echo off
echo ============================================
echo  AIDocuFlux 서비스 설치 (Task Scheduler 방식)
echo ============================================

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [오류] 관리자 권한으로 실행해 주세요.
    echo 이 파일을 마우스 오른쪽 클릭 후 "관리자 권한으로 실행" 선택
    pause
    exit /b 1
)

:: 기존 작업 제거
schtasks /Delete /TN "AIDocuFlux" /F 2>nul

:: 작업 스케줄러에 등록 (시스템 시작 시 자동 실행, SYSTEM 계정)
schtasks /Create ^
  /TN "AIDocuFlux" ^
  /TR "\"c:\강유근\7. AIDocuFlux\.venv\Scripts\python.exe\" \"c:\강유근\7. AIDocuFlux\run_server.py\"" ^
  /SC ONSTART ^
  /RU SYSTEM ^
  /RL HIGHEST ^
  /F

if %errorlevel% neq 0 (
    echo [오류] 작업 등록 실패
    pause
    exit /b 1
)

:: 즉시 실행
schtasks /Run /TN "AIDocuFlux"

echo.
echo ============================================
echo  등록 완료! 컴퓨터 켜면 서버 자동 시작됩니다.
echo  접속: http://localhost:5000
echo ============================================
pause
