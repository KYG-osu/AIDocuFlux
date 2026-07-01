@echo off
chcp 65001 >nul
echo ╔══════════════════════════════════════════════════════════════╗
echo ║     AIDocuFlux + ONLYOFFICE Document Server 설치 스크립트    ║
echo ╚══════════════════════════════════════════════════════════════╝
echo.

:: 1. Docker 실행 확인
echo [1/5] Docker 실행 확인 중...
docker info >nul 2>&1
if errorlevel 1 (
    echo [오류] Docker Desktop이 실행되고 있지 않습니다.
    echo        Docker Desktop을 먼저 실행해주세요.
    echo        다운로드: https://www.docker.com/products/docker-desktop/
    pause
    exit /b 1
)
echo        Docker 정상 실행 중

:: 2. ONLYOFFICE Document Server 이미지 Pull
echo.
echo [2/5] ONLYOFFICE Document Server 이미지 다운로드 중...
echo        (약 2~3GB, 최초 1회만 다운로드)
docker pull onlyoffice/documentserver:latest
if errorlevel 1 (
    echo [오류] 이미지 다운로드 실패
    pause
    exit /b 1
)
echo        이미지 다운로드 완료

:: 3. 컨테이너 실행
echo.
echo [3/5] ONLYOFFICE Document Server 컨테이너 실행 중...
docker compose up -d onlyoffice-docs
if errorlevel 1 (
    echo [오류] 컨테이너 실행 실패
    pause
    exit /b 1
)
echo        컨테이너 실행 완료

:: 4. 서버 상태 확인 (대기)
echo.
echo [4/5] Document Server 기동 대기 중...
echo        (최초 실행 시 1~3분 소요될 수 있습니다)

:wait_loop
timeout /t 5 /nobreak >nul
curl -s http://localhost:8080/welcome/healthcheck >nul 2>&1
if errorlevel 1 (
    echo        서버 기동 대기 중...
    goto wait_loop
)
echo        Document Server 기동 완료!

:: 5. 설치 완료
echo.
echo [5/5] 설치 완료!
echo.
echo ╔══════════════════════════════════════════════════════════════╗
echo ║                    설 치   완 료                             ║
echo ╠══════════════════════════════════════════════════════════════╣
echo ║                                                              ║
echo ║   AIDocuFlux 서버:     http://localhost:5000                 ║
echo ║   ONLYOFFICE 서버:     http://localhost:8080                 ║
echo ║   ONLYOFFICE API:      http://localhost:8080/web-apps/...    ║
echo ║                                                              ║
echo ║   이제 AIDocuFlux를 실행하고 보고서 페이지에서              ║
echo ║   "ONLYOFFICE로 편집" 버튼을 사용하세요.                    ║
echo ║                                                              ║
echo ╚══════════════════════════════════════════════════════════════╝
echo.
echo * 서비스 중지: docker compose down
echo * 서비스 재시작: docker compose restart
echo.
pause
