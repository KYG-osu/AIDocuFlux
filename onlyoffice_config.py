"""
ONLYOFFICE Document Server 통합 설정 모듈
=========================================
ONLYOFFICE Docs (Document Server) 연동을 위한 설정 관리

참조: https://github.com/ONLYOFFICE/DocumentServer
      https://api.onlyoffice.com/editors/basic

주요 설정:
- Document Server URL (Docker 또는 별도 설치된 서버 주소)
- JWT 시크릿 키 (보안 통신용)
- 문서 저장소 경로
- 콜백 URL
"""

import os

class OnlyOfficeConfig:
    """ONLYOFFICE 통합 설정 클래스"""

    # ── Document Server 연결 ──────────────────────────
    # Docker 설치 시 기본: http://localhost:8080 (혹은 별도 서버 주소)
    DOCUMENT_SERVER_URL = os.environ.get(
        'ONLYOFFICE_DOC_SERVER_URL',
        'http://localhost:8080'
    )

    # Document Server API 경로
    DOCUMENT_SERVER_API_PATH = '/web-apps/apps/api/documents/api.js'
    # Conversion API
    DOCUMENT_SERVER_CONVERTER_PATH = '/ConvertService.ashx'

    # ── JWT 보안 설정 ────────────────────────────────
    JWT_ENABLED = os.environ.get('ONLYOFFICE_JWT_ENABLED', 'false').lower() == 'true'
    JWT_SECRET = os.environ.get('ONLYOFFICE_JWT_SECRET', 'aidoflux_onlyoffice_secret_key_2026')
    JWT_HEADER = 'Authorization'
    JWT_HEADER_PREFIX = 'Bearer '

    # ── 문서 저장소 ──────────────────────────────────
    DOCUMENT_STORAGE_PATH = os.path.join(os.path.dirname(__file__), 'outputs', 'onlyoffice')
    MAX_FILE_SIZE = 50 * 1024 * 1024  # 50MB

    # ── 콜백 URL ─────────────────────────────────────
    CALLBACK_URL_PATH = '/api/onlyoffice/callback'

    # ── 편집기 설정 ──────────────────────────────────
    EDITOR_LANG = 'ko-KR'  # 한국어
    EDITOR_MODE = 'edit'   # edit | view | review

    # ── 허용 파일 형식 ────────────────────────────────
    # 문서 편집 가능 형식
    EDITABLE_DOCUMENT_EXTENSIONS = [
        'docx', 'doc', 'odt', 'rtf', 'txt', 'html', 'mht', 'mhtml',
        'xlsx', 'xls', 'ods', 'csv',
        'pptx', 'ppt', 'odp',
        'pdf', 'djvu', 'xps', 'oxps',
    ]

    # DOCX 변환 가능 형식 (편집용)
    CONVERTIBLE_TO_DOCX = [
        'doc', 'odt', 'rtf', 'txt', 'html', 'mht', 'mhtml',
        'xlsx', 'xls', 'ods', 'csv',
    ]

    # PDF 변환 가능 (뷰어용)
    VIEWABLE_EXTENSIONS = [
        'pdf', 'djvu', 'xps', 'oxps', 'epub',
    ]

    @classmethod
    def get_doc_server_api_url(cls):
        """Document Server API JS URL"""
        return f"{cls.DOCUMENT_SERVER_URL}{cls.DOCUMENT_SERVER_API_PATH}"

    @classmethod
    def get_doc_server_converter_url(cls):
        """Document Server 변환 API URL"""
        return f"{cls.DOCUMENT_SERVER_URL}{cls.DOCUMENT_SERVER_CONVERTER_PATH}"

    @classmethod
    def get_callback_url(cls, request):
        """현재 요청 기준 콜백 URL 생성"""
        host_url = request.host_url.rstrip('/')
        return f"{host_url}{cls.CALLBACK_URL_PATH}"

    @classmethod
    def get_storage_path(cls):
        """문서 저장소 디렉토리 (없으면 생성)"""
        os.makedirs(cls.DOCUMENT_STORAGE_PATH, exist_ok=True)
        return cls.DOCUMENT_STORAGE_PATH


# ── 전역 인스턴스 ──
config = OnlyOfficeConfig()
