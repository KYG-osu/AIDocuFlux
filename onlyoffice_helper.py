"""
ONLYOFFICE Document Server 통합 헬퍼 모듈
=========================================
Flask 백엔드에서 ONLYOFFICE Document Server와 연동하기 위한 유틸리티

참조: https://github.com/ONLYOFFICE/document-server-integration
      https://api.onlyoffice.com/editors/advanced

주요 기능:
- JWT 토큰 생성/검증 (보안 통신)
- 문서 키 생성 및 관리
- 편집기 설정 JSON 생성
- 문서 변환 (HTML/텍스트 → DOCX)
- 콜백 처리 (저장, 상태 변경 등)
"""

import os
import json
import uuid
import hashlib
import hmac
import time
from datetime import datetime
from werkzeug.utils import secure_filename

from onlyoffice_config import config


# ============================================================
# JWT 토큰 관리 (ONLYOFFICE 보안 문서 서명)
# ============================================================

def create_jwt_token(payload):
    """
    ONLYOFFICE JWT 토큰 생성
    
    ONLYOFFICE Document Server는 JWT를 통해 요청을 검증할 수 있음.
    config 객체에 포함된 모든 키-값 페이로드에 서명.
    
    Args:
        payload: 서명할 설정 dict (config 자체)
    
    Returns:
        JWT 토큰 문자열 (JWT 비활성화 시 빈 문자열)
    """
    if not config.JWT_ENABLED:
        return ''

    import base64

    header = {"alg": "HS256", "typ": "JWT"}
    header_b64 = base64.urlsafe_b64encode(
        json.dumps(header, separators=(',', ':')).encode('utf-8')
    ).rstrip(b'=').decode('utf-8')

    payload_b64 = base64.urlsafe_b64encode(
        json.dumps(payload, separators=(',', ':')).encode('utf-8')
    ).rstrip(b'=').decode('utf-8')

    signing_input = f"{header_b64}.{payload_b64}"
    signature = hmac.new(
        config.JWT_SECRET.encode('utf-8'),
        signing_input.encode('utf-8'),
        hashlib.sha256
    ).digest()
    signature_b64 = base64.urlsafe_b64encode(signature).rstrip(b'=').decode('utf-8')

    return f"{signing_input}.{signature_b64}"


def verify_jwt_token(token, payload):
    """
    ONLYOFFICE JWT 토큰 검증 (콜백 수신 시)
    
    Args:
        token: 수신된 JWT 토큰
        payload: 검증할 페이로드
    
    Returns:
        bool: 검증 성공 여부
    """
    if not config.JWT_ENABLED:
        return True

    import base64

    try:
        parts = token.split('.')
        if len(parts) != 3:
            return False

        # 서명 검증
        signing_input = f"{parts[0]}.{parts[1]}"
        expected_signature = hmac.new(
            config.JWT_SECRET.encode('utf-8'),
            signing_input.encode('utf-8'),
            hashlib.sha256
        ).digest()
        expected_b64 = base64.urlsafe_b64encode(expected_signature).rstrip(b'=').decode('utf-8')

        if parts[2] != expected_b64:
            return False

        return True
    except Exception:
        return False


# ============================================================
# 문서 키 관리
# ============================================================

def generate_document_key(filename):
    """
    문서 고유 키 생성
    
    ONLYOFFICE는 각 문서 편집 세션에 고유 키를 요구함.
    동일 문서가 수정되면 키가 변경되어야 함.
    
    Args:
        filename: 파일명
    
    Returns:
        str: 고유 문서 키
    """
    unique_str = f"{filename}_{uuid.uuid4().hex[:8]}_{int(time.time())}"
    return hashlib.md5(unique_str.encode('utf-8')).hexdigest()


def get_file_type(filename):
    """
    파일 확장자에 따른 ONLYOFFICE 문서 타입 결정
    
    Returns:
        str: 'word' | 'cell' | 'slide' | 'pdf'
    """
    ext = os.path.splitext(filename)[1].lower().lstrip('.')
    
    word_exts = {'docx', 'doc', 'odt', 'rtf', 'txt', 'html', 'mht', 'mhtml'}
    cell_exts = {'xlsx', 'xls', 'ods', 'csv'}
    slide_exts = {'pptx', 'ppt', 'odp'}
    pdf_exts = {'pdf', 'djvu', 'xps', 'oxps'}
    
    if ext in word_exts:
        return 'word'
    elif ext in cell_exts:
        return 'cell'
    elif ext in slide_exts:
        return 'slide'
    elif ext in pdf_exts:
        return 'pdf'
    else:
        return 'word'  # 기본값


# ============================================================
# 편집기 설정 JSON 생성 (ONLYOFFICE Config API)
# ============================================================

def create_editor_config(filepath, filename, request,
                          mode='edit', user_name=None, user_id=None,
                          lang='ko-KR', can_edit=True, can_download=True,
                          can_print=True, callback_url=None):
    """
    ONLYOFFICE 편집기 초기화를 위한 config JSON 생성
    
    ONLYOFFICE JavaScript API에서 사용하는 config 객체 생성
    
    Args:
        filepath: 서버 내 문서 파일 경로
        filename: 문서 파일명
        request: Flask request 객체 (URL 생성을 위해)
        mode: 'edit' | 'view' | 'review'
        user_name: 사용자 이름
        user_id: 사용자 ID
        lang: 언어 코드
        can_edit: 편집 허용 여부
        can_download: 다운로드 허용 여부
        can_print: 인쇄 허용 여부
        callback_url: 콜백 URL (None이면 자동 생성)
    
    Returns:
        dict: ONLYOFFICE editor config
    """
    if user_name is None:
        user_name = 'AIDocuFlux User'
    if user_id is None:
        user_id = 'uid-aidoflux'

    document_key = generate_document_key(filename)
    file_type = get_file_type(filename)

    # 문서 다운로드 URL (Flask 라우트 필요)
    host_url = request.host_url.rstrip('/')
    file_url = f"{host_url}/api/onlyoffice/files/{filename}"

    if callback_url is None:
        callback_url = config.get_callback_url(request)

    # ── document 섹션 ──
    document_config = {
        'fileType': file_type,
        'key': document_key,
        'title': filename,
        'url': file_url,
        'info': {
            'owner': user_name,
            'uploaded': datetime.now().isoformat(),
            'folder': 'AIDocuFlux',
        },
        'permissions': {
            'edit': can_edit,
            'download': can_download,
            'print': can_print,
            'review': can_edit,
            'comment': can_edit,
            'fillForms': can_edit,
            'modifyContentControl': can_edit,
            'modifyFilter': can_edit,
        },
    }

    # ── editorConfig 섹션 ──
    editor_config = {
        'callbackUrl': callback_url,
        'mode': mode,
        'lang': lang,
        'region': 'ko-KR',
        'user': {
            'id': user_id,
            'name': user_name,
        },
        'customization': {
            'autosave': True,
            'forcesave': True,
            'compactHeader': False,
            'compactToolbar': False,
            'toolbarNoTabs': False,
            'hideRightMenu': False,
            'hideRulers': False,
            'spellcheck': True,
            'unit': 'cm',
            'zoom': 100,
            'goback': {
                'url': f"{host_url}/report",
                'text': 'AIDocuFlux로 돌아가기',
                'blank': False,
            },
            'logo': {
                'image': f"{host_url}/static/img/logo.svg",
                'url': f"{host_url}/",
            },
        },
        'embedded': {
            'saveUrl': file_url,
            'embedUrl': file_url,
            'shareUrl': file_url,
            'toolbarDocked': 'top',
        },
    }

    # ── 최종 config ──
    result = {
        'document': document_config,
        'documentType': file_type,
        'editorConfig': editor_config,
        'type': 'desktop',  # desktop | mobile | embedded
        'width': '100%',
        'height': '100%',
    }

    # JWT 서명 (보안 활성화 시)
    if config.JWT_ENABLED:
        result['token'] = create_jwt_token(result)

    return result


# ============================================================
# 문서 변환 (HTML → DOCX 등)
# ============================================================

def convert_to_docx(source_path, output_path, source_format='txt'):
    """
    ONLYOFFICE Document Server를 통해 문서 변환
    
    ONLYOFFICE 변환 API를 사용하여 다양한 형식 간 변환 가능
    (예: HTML → DOCX, DOCX → PDF, XLSX → CSV 등)
    
    Args:
        source_path: 원본 파일 경로
        output_path: 변환 결과 저장 경로
        source_format: 원본 형식 ('txt', 'html', 'csv' 등)
    
    Returns:
        bool: 성공 여부
    """
    import requests

    try:
        ext = os.path.splitext(output_path)[1].lower().lstrip('.')
        converter_url = config.get_doc_server_converter_url()

        # 파일 업로드
        with open(source_path, 'rb') as f:
            files = {'file': (os.path.basename(source_path), f)}
            params = {
                'filetype': source_format,
                'outputtype': ext,
                'title': os.path.basename(output_path),
            }
            if config.JWT_ENABLED:
                params['token'] = create_jwt_token(params)

            resp = requests.post(converter_url, files=files, data=params, timeout=30)

        if resp.status_code == 200:
            # 변환된 파일 다운로드
            result = resp.json()
            if 'fileUrl' in result:
                file_resp = requests.get(result['fileUrl'], timeout=60)
                with open(output_path, 'wb') as f:
                    f.write(file_resp.content)
                return True
            elif 'error' in result:
                print(f"[ONLYOFFICE 변환 오류] {result['error']}")
                return False

        return False
    except Exception as e:
        print(f"[ONLYOFFICE 변환 예외] {str(e)}")
        return False


def html_to_docx_via_onlyoffice(html_content, filename, user_name=None):
    """
    HTML 내용을 ONLYOFFICE를 통해 DOCX로 변환
    
    Args:
        html_content: HTML 문자열
        filename: 생성할 파일명 (.docx)
        user_name: 작성자 이름
    
    Returns:
        str: 생성된 DOCX 파일 경로 (실패 시 None)
    """
    storage = config.get_storage_path()
    
    # 1. HTML → 임시 TXT 파일로 저장
    temp_txt = os.path.join(storage, f"_temp_{uuid.uuid4().hex}.html")
    with open(temp_txt, 'w', encoding='utf-8') as f:
        f.write(f'''<!DOCTYPE html>
<html lang="ko">
<head><meta charset="UTF-8"><title>AIDocuFlux</title></head>
<body>
{html_content}
</body>
</html>''')

    # 2. 변환 대상 경로
    output_path = os.path.join(storage, filename)

    # 3. ONLYOFFICE 변환 API 호출 (HTML → DOCX)
    success = convert_to_docx(temp_txt, output_path, source_format='html')

    # 4. 임시 파일 정리
    try:
        os.remove(temp_txt)
    except OSError:
        pass

    return output_path if success else None


# ============================================================
# 콜백 처리
# ============================================================

def handle_callback(callback_data, storage_dir):
    """
    ONLYOFFICE 편집기 콜백 처리
    
    ONLYOFFICE는 편집 세션 중 다양한 이벤트에 대해 콜백을 보냄:
    - status 1: 편집 중 (editing)
    - status 2: 저장 준비 완료 (mustsave)
    - status 3: 저장 오류 (corrupted)
    - status 4: 편집 종료 (closed, 변경 없음)
    - status 6: 편집 종료 & 저장 필요 (forcesave)
    - status 7: 편집 종료 & 오류
    
    Args:
        callback_data: ONLYOFFICE 콜백 데이터 (dict)
        storage_dir: 문서 저장 디렉토리
    
    Returns:
        dict: 처리 결과
    """
    result = {'error': 0}

    try:
        # JWT 검증
        if config.JWT_ENABLED and 'token' in callback_data:
            token = callback_data.pop('token')
            if not verify_jwt_token(token, callback_data):
                return {'error': 1, 'message': 'JWT 검증 실패'}

        status = callback_data.get('status')
        key = callback_data.get('key', '')
        url = callback_data.get('url', '')
        changes_url = callback_data.get('changesurl', '')
        filename = callback_data.get('title', f'document_{key}.docx')

        # 상태별 처리
        if status == 1:  # editing
            result['message'] = '문서 편집 중...'
        
        elif status == 2 or status == 6:  # mustsave / forcesave
            # 문서 다운로드 및 저장
            if url:
                saved_path = _download_and_save(url, filename, storage_dir)
                if saved_path:
                    result['message'] = f'문서 저장 완료: {filename}'
                    result['saved_path'] = saved_path
                else:
                    result['error'] = 1
                    result['message'] = '문서 다운로드 실패'
            else:
                result['error'] = 1
                result['message'] = '저장할 URL이 없습니다'
        
        elif status == 3:  # corrupted
            result['error'] = 1
            result['message'] = '문서 저장 중 오류 발생'
        
        elif status == 4:  # closed (no changes)
            result['message'] = '문서 편집 종료 (변경 없음)'

        elif status == 7:  # closed with error
            result['error'] = 1
            result['message'] = '문서 편집 강제 종료'

        # 콜백 로그 저장
        _log_callback(callback_data, result, storage_dir)

    except Exception as e:
        result = {'error': 1, 'message': f'콜백 처리 중 오류: {str(e)}'}

    return result


def _download_and_save(url, filename, storage_dir):
    """문서 다운로드 및 로컬 저장"""
    import requests

    try:
        resp = requests.get(url, timeout=60, stream=True)
        if resp.status_code == 200:
            safe_name = secure_filename(filename)
            filepath = os.path.join(storage_dir, safe_name)
            with open(filepath, 'wb') as f:
                for chunk in resp.iter_content(chunk_size=8192):
                    f.write(chunk)
            return filepath
    except Exception as e:
        print(f"[ONLYOFFICE 다운로드 오류] {str(e)}")
    
    return None


def _log_callback(data, result, storage_dir):
    """콜백 로그 기록"""
    log_file = os.path.join(storage_dir, 'callback_log.json')
    log_entry = {
        'timestamp': datetime.now().isoformat(),
        'data': data,
        'result': result,
    }
    
    log = []
    if os.path.exists(log_file):
        try:
            with open(log_file, 'r', encoding='utf-8') as f:
                log = json.load(f)
        except Exception:
            log = []
    
    log.append(log_entry)
    # 최근 100개만 유지
    log = log[-100:]
    
    with open(log_file, 'w', encoding='utf-8') as f:
        json.dump(log, f, ensure_ascii=False, indent=2)


# ============================================================
# 문서 관리 유틸리티
# ============================================================

def list_documents():
    """저장소의 모든 문서 목록 조회"""
    storage = config.get_storage_path()
    docs = []
    for fname in os.listdir(storage):
        if fname.startswith('_temp_') or fname == 'callback_log.json':
            continue
        fpath = os.path.join(storage, fname)
        if os.path.isfile(fpath):
            docs.append({
                'name': fname,
                'size': os.path.getsize(fpath),
                'modified': datetime.fromtimestamp(
                    os.path.getmtime(fpath)
                ).isoformat(),
                'type': get_file_type(fname),
                'path': fpath,
            })
    return sorted(docs, key=lambda d: d['modified'], reverse=True)


def delete_document(filename):
    """문서 삭제"""
    storage = config.get_storage_path()
    filepath = os.path.join(storage, secure_filename(filename))
    if os.path.exists(filepath):
        os.remove(filepath)
        return True
    return False
