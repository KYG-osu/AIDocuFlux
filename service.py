"""
AIDocuFlux Windows Service
- 서비스명: AIDocuFlux
- 컴퓨터 시작 시 자동으로 Flask 앱을 실행합니다.
"""

import sys
import os
import time
import threading

# 프로젝트 루트를 파이썬 경로에 추가
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)

import win32serviceutil
import win32service
import win32event
import servicemanager

class AIDocuFluxService(win32serviceutil.ServiceFramework):
    _svc_name_        = "AIDocuFlux"
    _svc_display_name_ = "AIDocuFlux - 내부결재 자동생성 서비스"
    _svc_description_  = "AIDocuFlux Flask 웹 서버 (포트 5000). 목련통합재가센터 공문서 자동 생성 시스템."

    def __init__(self, args):
        win32serviceutil.ServiceFramework.__init__(self, args)
        self.hWaitStop = win32event.CreateEvent(None, 0, 0, None)
        self.server = None

    def SvcStop(self):
        self.ReportServiceStatus(win32service.SERVICE_STOP_PENDING)
        win32event.SetEvent(self.hWaitStop)
        if self.server:
            try:
                self.server.close()
            except Exception:
                pass

    def SvcDoRun(self):
        servicemanager.LogMsg(
            servicemanager.EVENTLOG_INFORMATION_TYPE,
            servicemanager.PYS_SERVICE_STARTED,
            (self._svc_name_, "")
        )
        self._run()

    def _run(self):
        os.chdir(BASE_DIR)

        from waitress import create_server
        from app import app

        self.server = create_server(app, host="0.0.0.0", port=5000)

        # 별도 스레드에서 서버 실행
        t = threading.Thread(target=self.server.run, daemon=True)
        t.start()

        # 서비스 중지 이벤트 대기
        win32event.WaitForSingleObject(self.hWaitStop, win32event.INFINITE)


if __name__ == "__main__":
    if len(sys.argv) == 1:
        # 서비스 매니저에서 직접 실행될 때
        servicemanager.Initialize()
        servicemanager.PrepareToHostSingle(AIDocuFluxService)
        servicemanager.StartServiceCtrlDispatcher()
    else:
        # install / remove / start / stop 명령 처리
        win32serviceutil.HandleCommandLine(AIDocuFluxService)
