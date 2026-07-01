@echo off
echo ============================================
echo  AIDocuFlux 서비스 설치
echo ============================================

:: 관리자 권한 확인
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [오류] 관리자 권한으로 실행해 주세요.
    echo 이 파일을 마우스 오른쪽 클릭 후 "관리자 권한으로 실행" 선택
    pause
    exit /b 1
)

:: pywin32 post-install 실행 (최초 1회 필요)
echo pywin32 초기화 중...
"c:\강유근\7. AIDocuFlux\.venv\Scripts\python.exe" "c:\강유근\7. AIDocuFlux\.venv\Scripts\pywin32_postinstall.py" -install 2>nul

:: 기존 서비스 제거 (있다면)
echo 기존 서비스 제거 중...
"c:\강유근\7. AIDocuFlux\.venv\Scripts\python.exe" "c:\강유근\7. AIDocuFlux\service.py" remove 2>nul

:: 서비스 설치
echo 서비스 설치 중...
"c:\강유근\7. AIDocuFlux\.venv\Scripts\python.exe" "c:\강유근\7. AIDocuFlux\service.py" --startup auto install

if %errorlevel% neq 0 (
    echo [오류] 서비스 설치 실패
    pause
    exit /b 1
)

:: 서비스 시작
echo 서비스 시작 중...
net start AIDocuFlux

echo.
echo ============================================
echo  설치 완료! http://localhost:5000 에서 접속
echo  서비스명: AIDocuFlux
echo  자동시작: 활성화됨
echo ============================================
pause
