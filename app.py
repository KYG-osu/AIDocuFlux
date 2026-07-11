"""
AIDocuFlux - PDF 기반 내부결재 자동 생성 시스템
목련통합재가센터 공문서 양식 기반
"""

import os
import re
import json
import uuid
import csv
import io
import secrets
import datetime as _dt
from datetime import datetime
from functools import wraps
from flask import Flask, render_template, request, jsonify, send_file, Response, redirect, url_for, session
from werkzeug.utils import secure_filename
import fitz  # PyMuPDF
import bcrypt
# ============================================================
# 사업별 문서번호 관리
# ============================================================
SERVICES = {
    "주야간보호": {"name": "목련주야간보호", "dept": "주야간보호팀", "short": "주야간"},
    "주간보호": {"name": "목련주간보호", "dept": "주간보호팀", "short": "주간"},
    "방문요양": {"name": "목련방문요양", "dept": "방문요양팀", "short": "요양"},
    "방문목욕": {"name": "목련방문목욕", "dept": "방문목욕팀", "short": "목욕"},
    "통합": {"name": "목련통합재가", "dept": "통합재가", "short": "통합"},
}

DATA_DIR = os.path.join(os.path.dirname(__file__), 'data')
DOCNUM_FILE = os.path.join(DATA_DIR, 'docnum.json')
CUSTOM_TEMPLATES_FILE = os.path.join(DATA_DIR, 'custom_templates.json')
TEMPLATE_OVERRIDES_FILE = os.path.join(DATA_DIR, 'template_overrides.json')
SETTINGS_FILE      = os.path.join(DATA_DIR, 'settings.json')
FAVORITES_FILE     = os.path.join(DATA_DIR, 'favorites.json')
USERS_FILE         = os.path.join(DATA_DIR, 'users.json')
FD_DRAFTS_FILE     = os.path.join(DATA_DIR, 'fd_drafts.json')
GIANSER_DRAFTS_FILE= os.path.join(DATA_DIR, 'gianser_drafts.json')
BIZPLAN_DRAFTS_FILE= os.path.join(DATA_DIR, 'bizplan_drafts.json')
os.makedirs(DATA_DIR, exist_ok=True)

# ============================================================
# 사용자 인증 (bcrypt + session)
# ============================================================

def _load_users():
    if not os.path.exists(USERS_FILE):
        return []
    with open(USERS_FILE, 'r', encoding='utf-8') as f:
        return json.load(f)

def _save_users(users):
    with open(USERS_FILE, 'w', encoding='utf-8') as f:
        json.dump(users, f, ensure_ascii=False, indent=2)

# ─── 실시간 접속자 추적 ──────────────────────────────────
_active_users = {}  # {username: last_activity_timestamp}

def _update_active_user():
    name = session.get('user_name', '')
    if name:
        _active_users[name] = datetime.now().timestamp()

def _clean_active_users(timeout=120):
    now = datetime.now().timestamp()
    expired = [u for u, t in _active_users.items() if now - t > timeout]
    for u in expired:
        del _active_users[u]

def _find_user(user_id):
    for u in _load_users():
        if u.get('id') == user_id:
            return u
    return None

def _check_password(plain, hashed):
    try:
        return bcrypt.checkpw(plain.encode('utf-8'), hashed.encode('utf-8'))
    except Exception:
        return False

def _hash_password(plain):
    return bcrypt.hashpw(plain.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def login_required(f):
    """로그인이 필요한 라우트에 적용하는 데코레이터"""
    @wraps(f)
    def decorated(*args, **kwargs):
        if not session.get('user_id'):
            return redirect(url_for('login_page'))
        return f(*args, **kwargs)
    return decorated

DEFAULT_SETTINGS = {
    'orgName':  '목련통합재가센터',
    'orgSub':   '하나님의사랑을함께나누는',
    'phone':    '(055)736-3700',
    'fax':      '(055)736-3701',
    'address':  '우53285 경상남도 거제시 거제면 거제남서로 3568',
    'website':  'http://www.welfarefamily.co.kr',
    'reviewer': '강유근',
    'approver': '이미수',
    'drafter':  '',
}


def _load_docnums():
    """문서번호 데이터 파일 로드 (id 없는 구형 이력 자동 보정)"""
    if os.path.exists(DOCNUM_FILE):
        with open(DOCNUM_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
        # 구형 이력에 id 자동 부여 후 저장
        dirty = False
        for h in data.get('history', []):
            if not h.get('id'):
                h['id'] = str(uuid.uuid4())
                dirty = True
        if dirty:
            _save_docnums(data)
        return data
    return {"counters": {}, "history": []}


def _save_docnums(data):
    """문서번호 데이터 파일 저장"""
    with open(DOCNUM_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def _make_docnum_string(service_key, seq, year=None):
    """문서번호 문자열 생성 (예: 목련주간보호 26-01)"""
    if year is None:
        year = datetime.now().year
    yr2 = str(year)[-2:]
    svc = SERVICES[service_key]["name"]
    return f"{svc} {yr2}-{seq:02d}"


def _counter_key(service_key, year=None):
    if year is None:
        year = datetime.now().year
    return f"{year}_{service_key}"


def peek_next_docnum(service_key):
    """다음 번호 미리보기 (카운터 증가 없음)"""
    data = _load_docnums()
    key = _counter_key(service_key)
    current = data["counters"].get(key, 0)
    next_seq = current + 1
    return _make_docnum_string(service_key, next_seq)


def commit_docnum(service_key, title='', receiver='', extra=None):
    """문서번호 확정 및 카운터 증가 + 이력 저장"""
    data = _load_docnums()
    key = _counter_key(service_key)
    current = data["counters"].get(key, 0)
    next_seq = current + 1
    doc_num_str = _make_docnum_string(service_key, next_seq)

    # 카운터 갱신
    data["counters"][key] = next_seq

    hist = {
        "id":           str(uuid.uuid4()),
        "service_key":  service_key,
        "service_name": SERVICES[service_key]["name"],
        "doc_number":   doc_num_str,
        "seq":          next_seq,
        "year":         datetime.now().year,
        "title":        title,
        "receiver":     receiver,
        "timestamp":    datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    # 복사 기능을 위한 추가 필드
    if extra:
        for field in ('body','department','drafter','reviewer','approver',
                      'date','cooperation','attachments','org_name','org_sub',
                      'phone','fax','address','website'):
            if field in extra:
                hist[field] = extra[field]

    # 이력 추가 (최근 100건 유지)
    data.setdefault("history", []).insert(0, hist)
    data["history"] = data["history"][:100]

    _save_docnums(data)
    return doc_num_str

# ============================================================
# 커스텀 공문 유형 관리
# ============================================================

def _load_custom_templates():
    """커스텀 템플릿 파일 로드"""
    if os.path.exists(CUSTOM_TEMPLATES_FILE):
        with open(CUSTOM_TEMPLATES_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return {"categories": []}


def _save_custom_templates(data):
    """커스텀 템플릿 파일 저장"""
    with open(CUSTOM_TEMPLATES_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def _load_overrides():
    """기본 템플릿 오버라이드 파일 로드"""
    if os.path.exists(TEMPLATE_OVERRIDES_FILE):
        with open(TEMPLATE_OVERRIDES_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return {}


def _save_overrides(data):
    """기본 템플릿 오버라이드 파일 저장"""
    with open(TEMPLATE_OVERRIDES_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def _load_settings():
    """기관 설정 로드"""
    settings = DEFAULT_SETTINGS.copy()
    if os.path.exists(SETTINGS_FILE):
        with open(SETTINGS_FILE, 'r', encoding='utf-8') as f:
            settings.update(json.load(f))
    return settings


def _save_settings(data):
    """기관 설정 저장"""
    with open(SETTINGS_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def _load_favorites():
    """즐겨찾기 로드"""
    if os.path.exists(FAVORITES_FILE):
        with open(FAVORITES_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return []


def _save_favorites(data):
    """즐겨찾기 저장"""
    with open(FAVORITES_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def _load_fd_drafts():
    if os.path.exists(FD_DRAFTS_FILE):
        with open(FD_DRAFTS_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return []

def _save_fd_drafts(data):
    with open(FD_DRAFTS_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def _load_gianser_drafts():
    if os.path.exists(GIANSER_DRAFTS_FILE):
        with open(GIANSER_DRAFTS_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return []

def _save_gianser_drafts(data):
    with open(GIANSER_DRAFTS_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def _load_bizplan_drafts():
    if os.path.exists(BIZPLAN_DRAFTS_FILE):
        with open(BIZPLAN_DRAFTS_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return []

def _save_bizplan_drafts(data):
    with open(BIZPLAN_DRAFTS_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


# ============================================================
# 공문 템플릿 데이터
# ============================================================
NOW = datetime.now()
YEAR = NOW.year

# 분기별 월 및 날짜 계산 헬퍼
def quarter_info(q):
    """분기 번호(1~4)에 해당하는 정보 반환"""
    months = {1: 3, 2: 6, 3: 9, 4: 12}
    month = months[q]
    return {
        'q': q,
        'month': month,
        'label': f'{q}분기',
        'meeting_date': f'{YEAR}. {month}. 26..(수) 11:00',
        'period_result': f'{YEAR}년 {q}분기',
        'period_plan': f'{q+1}분기' if q < 4 else f'{YEAR+1}년 1분기',
    }

def get_templates():
    """전체 공문 템플릿 목록 반환 (기본 + 커스텀 합산)"""
    default_cats = [
            {
                "id": "committee",
                "name": "운영위원회",
                "icon": "fa-users",
                "color": "#2563eb",
                "description": "분기별 운영위원회 회의 안내 공문",
                "options": [
                    {
                        "id": f"committee_q{q}",
                        "label": f"{q}분기",
                        "sub_label": f"({['3','6','9','12'][q-1]}월)",
                        "data": build_committee(q)
                    }
                    for q in range(1, 5)
                ]
            },
            {
                "id": "staff_meeting",
                "name": "직원회의",
                "icon": "fa-chalkboard-teacher",
                "color": "#0891b2",
                "description": "월별 정기 직원회의 안내 공문",
                "options": [
                    {
                        "id": f"staff_meeting_m{m}",
                        "label": f"{m}월",
                        "sub_label": "",
                        "data": build_staff_meeting(m)
                    }
                    for m in range(1, 13)
                ]
            },
            {
                "id": "education",
                "name": "직원교육",
                "icon": "fa-graduation-cap",
                "color": "#16a34a",
                "description": "법정의무교육 및 직무교육 안내 공문",
                "options": [
                    {"id": "edu_human",      "label": "노인인권교육",         "sub_label": "", "data": build_education("노인인권교육",         "노인인권 보호 교육",              "강유근 사무국장")},
                    {"id": "edu_dementia",   "label": "치매예방교육",         "sub_label": "", "data": build_education("치매예방교육",         "치매 예방 및 관리 교육",          "강유근 사무국장")},
                    {"id": "edu_sexual",     "label": "성희롱예방교육",       "sub_label": "(연1회)", "data": build_education("성희롱예방교육",       "직장 내 성희롱 예방 교육",        "강유근 사무국장")},
                    {"id": "edu_privacy",    "label": "개인정보보호교육",     "sub_label": "(연1회)", "data": build_education("개인정보보호교육",     "개인정보 보호 교육",              "강유근 사무국장")},
                    {"id": "edu_fire",       "label": "소방안전교육",         "sub_label": "(연2회)", "data": build_education("소방안전교육",         "소방 및 화재 대피 안전 교육",     "강유근 사무국장")},
                    {"id": "edu_bully",      "label": "직장내괴롭힘예방",     "sub_label": "(연1회)", "data": build_education("직장내괴롭힘예방교육", "직장 내 괴롭힘 예방 교육",        "강유근 사무국장")},
                    {"id": "edu_abuse",      "label": "노인학대예방교육",     "sub_label": "(연1회)", "data": build_education("노인학대예방교육",     "노인 학대 예방 교육",             "강유근 사무국장")},
                ]
            },
            {
                "id": "event",
                "name": "행사",
                "icon": "fa-calendar-star",
                "color": "#ea580c",
                "description": "어르신 행사 및 프로그램 안내 공문",
                "options": [
                    {"id": "event_parents",  "label": "어버이날 행사",   "sub_label": "(5월)",  "data": build_event("어버이날 행사",   "지역사회 어르신을 존경하고 사랑하는 마음으로 어버이날 행사를 개최합니다.",       "꽃, 기념품")},
                    {"id": "event_birthday", "label": "생신잔치",       "sub_label": "",       "data": build_event("생신잔치",       "이용어르신의 생신을 축하하기 위해 생신잔치를 개최합니다.",                       "케이크, 기념품")},
                    {"id": "event_chuseok",  "label": "추석 행사",      "sub_label": "(9월)",  "data": build_event("추석 행사",      "민족 최대 명절 추석을 맞이하여 어르신과 함께하는 행사를 개최합니다.",           "송편, 기념품")},
                    {"id": "event_newyear",  "label": "설날 행사",      "sub_label": "(1월)",  "data": build_event("설날 행사",      "새해를 맞이하여 어르신과 함께하는 설날 행사를 개최합니다.",                     "떡국, 기념품")},
                    {"id": "event_outing",   "label": "나들이·야외활동", "sub_label": "",       "data": build_event("나들이·야외활동", "이용어르신의 여가생활 증진을 위해 나들이 프로그램을 실시합니다.",               "도시락, 간식")},
                ]
            },
            {
                "id": "report",
                "name": "결과보고",
                "icon": "fa-clipboard-check",
                "color": "#7c3aed",
                "description": "회의·교육·행사 결과 보고 공문",
                "options": [
                    {"id": "report_committee", "label": "운영위원회 결과",   "sub_label": "", "data": build_report("운영위원회",      "분기별 운영위원회 회의 결과를 아래와 같이 보고합니다.")},
                    {"id": "report_education", "label": "교육 결과",        "sub_label": "", "data": build_report("직원교육",        "실시한 직원교육 결과를 아래와 같이 보고합니다.")},
                    {"id": "report_event",     "label": "행사 결과",        "sub_label": "", "data": build_report("행사",            "실시한 행사 결과를 아래와 같이 보고합니다.")},
                    {"id": "report_meeting",   "label": "직원회의 결과",    "sub_label": "", "data": build_report("직원회의",        "정기 직원회의 결과를 아래와 같이 보고합니다.")},
                    {"id": "report_other",     "label": "기타 결과보고",    "sub_label": "", "data": build_report("기타",            "아래와 같이 결과를 보고합니다.")},
                ]
            },
            {
                "id": "plan",
                "name": "계획·결재",
                "icon": "fa-tasks",
                "color": "#9333ea",
                "description": "업무 계획 및 구매·지출 결재 공문",
                "options": [
                    {"id": "plan_purchase",   "label": "구매 결재",     "sub_label": "", "data": build_plan("물품 구매",        "업무 추진을 위해 아래와 같이 물품 구매를 결재 요청합니다.")},
                    {"id": "plan_edu",        "label": "교육계획",      "sub_label": "", "data": build_plan("직원교육 계획",    "직원 역량 강화를 위해 아래와 같이 교육 계획을 수립합니다.")},
                    {"id": "plan_service",    "label": "서비스계획",    "sub_label": "", "data": build_plan("서비스 제공 계획", "이용어르신의 서비스 제공 계획을 아래와 같이 수립합니다.")},
                    {"id": "plan_outing",     "label": "외출·외박계획", "sub_label": "", "data": build_plan("외출·외박 계획",   "이용어르신의 외출·외박 계획을 아래와 같이 결재 요청합니다.")},
                    {"id": "plan_other",      "label": "기타 결재",     "sub_label": "", "data": build_plan("기타 업무",        "아래와 같이 결재를 요청합니다.")},
                ]
            },
            {
                "id": "hire",
                "name": "입퇴사",
                "icon": "fa-user-plus",
                "color": "#0369a1",
                "description": "직원 입사·퇴사 관련 계획 및 보고 공문",
                "options": [
                    {"id": "hire_plan",     "label": "입사", "sub_label": "채용 계획", "data": build_hire_plan()},
                    {"id": "hire_report",   "label": "입사", "sub_label": "채용 보고", "data": build_hire_report()},
                    {"id": "resign_report", "label": "퇴사", "sub_label": "퇴사 보고", "data": build_resign_report()},
                ]
            },
            {
                "id": "welfare",
                "name": "직원복지",
                "icon": "fa-gift",
                "color": "#db2777",
                "description": "직원 생일·복지 관련 공문",
                "options": [
                    {"id": "welfare_birthday",  "label": "생일",  "sub_label": "상품권 지급",   "data": build_welfare_birthday()},
                    {"id": "welfare_ceremony",  "label": "경조사", "sub_label": "경조사비 지급", "data": build_welfare_ceremony()},
                ]
            },
            {
                "id": "salary",
                "name": "급여",
                "icon": "fa-money-bill-wave",
                "color": "#0f766e",
                "description": "월별 임직원 급여 지급 내부결재 공문",
                "options": [
                    {
                        "id": f"salary_m{m}",
                        "label": f"{m}월",
                        "sub_label": "",
                        "data": build_salary(m)
                    }
                    for m in range(1, 13)
                ]
            },
            {
                "id": "settlement",
                "name": "결산·예산",
                "icon": "fa-calculator",
                "color": "#b45309",
                "description": "연간·분기 결산 및 예산 편성 내부결재 공문",
                "options": [
                    {"id": "settle_board",   "label": "이사회 결산 상정", "sub_label": "안건결재",  "data": build_settlement_board()},
                    {"id": "settle_annual",  "label": "연간 결산",       "sub_label": "결재요청",  "data": build_settlement_annual()},
                    {"id": "settle_q1",      "label": "1분기 결산",      "sub_label": "(1~3월)",   "data": build_settlement_quarter(1)},
                    {"id": "settle_q2",      "label": "2분기 결산",      "sub_label": "(4~6월)",   "data": build_settlement_quarter(2)},
                    {"id": "settle_q3",      "label": "3분기 결산",      "sub_label": "(7~9월)",   "data": build_settlement_quarter(3)},
                    {"id": "settle_q4",      "label": "4분기 결산",      "sub_label": "(10~12월)", "data": build_settlement_quarter(4)},
                    {"id": "budget_next",    "label": "차년도 예산편성",  "sub_label": "결재요청",  "data": build_budget_next()},
                    {"id": "budget_supp",    "label": "추가경정예산",     "sub_label": "결재요청",  "data": build_budget_supplement()},
                ]
            },
            {
                "id": "personnel",
                "name": "인사위원회",
                "icon": "fa-user-tie",
                "color": "#be185d",
                "description": "사회복지법인 인사위원회 관련 공문 (임명·변경·해촉·회의·심의)",
                "options": [
                    {"id": "personnel_appoint",   "label": "위원 임명",    "sub_label": "임명 보고",   "data": build_personnel_appoint()},
                    {"id": "personnel_change",    "label": "위원 변경",    "sub_label": "변경 보고",   "data": build_personnel_change()},
                    {"id": "personnel_dismiss",   "label": "위원 해촉",    "sub_label": "해촉 보고",   "data": build_personnel_dismiss()},
                    {"id": "personnel_meeting",   "label": "회의 개최",    "sub_label": "회의 안내",   "data": build_personnel_meeting()},
                    {"id": "personnel_decision",  "label": "심의 결과",    "sub_label": "인사 결정",   "data": build_personnel_decision()},
                ]
            },
        ]
    # 기본 템플릿에 오버라이드 적용
    overrides = _load_overrides()
    for cat in default_cats:
        cat['is_default'] = True
        for opt in cat['options']:
            override_key = opt['id']
            if override_key in overrides:
                ov = overrides[override_key]
                if 'label' in ov:     opt['label']     = ov['label']
                if 'sub_label' in ov: opt['sub_label'] = ov['sub_label']
                if 'data' in ov:
                    opt['data'].update(ov['data'])
                opt['overridden'] = True

    custom_data = _load_custom_templates()
    custom_cats = custom_data.get("categories", [])
    return {"categories": default_cats + custom_cats}


def build_committee(quarter):
    """운영위원회 공문 데이터 생성"""
    qi = quarter_info(quarter)
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"{YEAR}년도 {qi['label']} 운영위원회 회의 안내",
        "body": (
            f"1. 지역사회 발전과 노인복지를 위해 수고하시는 운영위원님의 노고에 감사드립니다.\n"
            f"2. 목련통합재가센터 운영규정 제8장 제107조에 의거 운영위원회 회의를 개최하고자 하오니 "
            f"참석하시어 시설 발전을 위한 고견을 부탁드립니다.\n\n"
            f"  가. 회의일시 : {qi['meeting_date']}\n"
            f"  나. 장    소 :\n"
            f"  다. 회의내용\n"
            f"    1) {qi['period_result']} 결산보고\n"
            f"    2) {qi['period_result']} 운영 사항 결과 및 {qi['period_plan']} 계획 보고\n"
            f"    3) 노인인권보호 교육 보고"
        ),
        "doc_number": f"목련주간{str(YEAR)[-2:]}-",
        "date": today,
        "department": "주간보호팀",
        "receiver": "목련 운영위원(강유근,김은란,이미수,윤선옥,임군식,정은화)",
    }

def build_staff_meeting(month):
    """직원회의 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"{YEAR}년 {month}월 직원회의 안내",
        "body": (
            f"1. 늘 이용어르신을 위해 최선을 다하시는 직원 여러분의 노고에 감사드립니다.\n"
            f"2. 아래와 같이 {month}월 정기 직원회의를 개최하오니 빠짐없이 참석하여 주시기 바랍니다.\n\n"
            f"  가. 일    시 : {YEAR}. {month}. (   ).   :  \n"
            f"  나. 장    소 : 목련통합재가센터 내\n"
            f"  다. 참석대상 : 전 직원\n"
            f"  라. 회의내용\n"
            f"    1) 전월 업무 결과 보고 및 당월 업무 계획\n"
            f"    2) 이용자 상태 변화 공유\n"
            f"    3) 기타 사항"
        ),
        "doc_number": f"목련주간{str(YEAR)[-2:]}-",
        "date": today,
        "department": "전 부서",
    }

def build_education(short_name, full_name, instructor):
    """교육 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"{YEAR}년도 {short_name} 실시 안내",
        "body": (
            f"1. 늘 이용어르신을 위해 최선을 다하시는 직원 여러분의 노고에 감사드립니다.\n"
            f"2. 아래와 같이 {full_name}을(를) 실시하오니 참석하여 주시기 바랍니다.\n\n"
            f"  가. 일    시 : {YEAR}.   .   .   :  \n"
            f"  나. 장    소 : 목련통합재가센터 내\n"
            f"  다. 참석대상 : 전 직원\n"
            f"  라. 교육내용 : {full_name}\n"
            f"  마. 강    사 : {instructor}\n"
            f"  바. 교육시간 :    시간"
        ),
        "doc_number": f"목련주간{str(YEAR)[-2:]}-",
        "date": today,
        "department": "전 부서",
    }

def build_event(event_name, description, materials):
    """행사 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"{YEAR}년도 {event_name} 실시",
        "body": (
            f"1. {description}\n"
            f"2. 다음과 같이 {event_name}을(를) 실시하오니 참고하시기 바랍니다.\n\n"
            f"  가. 일    시 : {YEAR}.   .   .   :  \n"
            f"  나. 장    소 :\n"
            f"  다. 참여대상 : 이용어르신 전원 및 보호자\n"
            f"  라. 행사내용 : {event_name} 진행\n"
            f"  마. 준 비 물 : {materials}\n"
            f"  바. 담    당 :"
        ),
        "doc_number": f"목련주간{str(YEAR)[-2:]}-",
        "date": today,
        "department": "서비스팀",
    }

def build_report(report_type, description):
    """결과보고 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"{YEAR}년도 {report_type} 결과보고",
        "body": (
            f"1. {description}\n\n"
            f"  가. 일    시 : {YEAR}.   .   .   :  \n"
            f"  나. 장    소 :\n"
            f"  다. 참석인원 :    명\n"
            f"  라. 주요내용 :\n"
            f"  마. 특이사항 : 없음"
        ),
        "doc_number": f"목련주간{str(YEAR)[-2:]}-",
        "date": today,
        "department": "",
    }

def build_plan(plan_type, description):
    """계획/신청 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"{YEAR}년도 {plan_type} 결재",
        "body": (
            f"1. {description}\n\n"
            f"  가. 목    적 :\n"
            f"  나. 기    간 : {YEAR}.   .   . ~   .   .\n"
            f"  다. 대    상 :\n"
            f"  라. 주요내용 :\n"
            f"  마. 소요예산 :    원\n"
            f"  바. 비    고 :"
        ),
        "doc_number": f"목련주간{str(YEAR)[-2:]}-",
        "date": today,
        "department": "",
    }

def build_hire_plan():
    """입사 채용계획 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": "요양보호사 채용 계획",
        "body": (
            "1. 요양보호사를(을) 아래와 같이 채용하고자 합니다.\n"
            "   인원 : 1명\n"
            "   방법 : 거사모, 법인홈페이지,희망이음 및 워크넷 게시"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "",
    }

def build_hire_report():
    """입사 채용보고 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": "요양보호사 채용보고",
        "body": (
            "1. 요양보호사 추가 면접 결과 아래와 같이 채용을 결정하였습니다.\n\n"
            "|성명|생년월일|채용여부|\n"
            "|   |          |채용|"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "",
    }

def build_resign_report():
    """퇴사 보고 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": "직원 퇴사 보고",
        "body": (
            "1. 아래 직원이 퇴사하였음을 보고합니다.\n\n"
            "|직책|성명|퇴사일|\n"
            "|   |   |      |"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "",
    }

def build_welfare_ceremony():
    """직원 경조사비 지급 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    table = (
        f"|순번|직종|이름|금액|날짜|비고|\n"
        f"|1|요양보호사||||계좌이체|\n"
        f"|2|요양보호사||||계좌이체|\n"
        f"|3|요양보호사||||계좌이체|\n"
        f"||합계|||||"
    )
    body = (
        f"{YEAR}년 {NOW.month}월 직원 경조사비를 아래와 같이 지급하고자 합니다.\n\n"
        f"- 아 래 -\n\n"
        f"{table}"
    )
    return {
        "title": f"{YEAR}년 {NOW.month:02d}월 직원 경조사비",
        "body": body,
        "attachments": "",
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "",
    }

def build_welfare_birthday():
    """직원 생일 상품권 지급 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"{YEAR}년도 직원 생일 상품권 지급",
        "body": (
            f"1. 임직원의 생일을 기념하여 소정의 상품권을 지급하고자 합니다.\n\n"
            f"  가. 지급대상 : 전 임직원 (정규직. 수습기간 제외)\n"
            f"  나. 지급기준 : 직원 개인 생일 기준\n"
            f"  다. 지급금액 : 금100,000원(금일십만원)\n"
            f"  라. 지급방식 : 농협사랑상품권\n"
            f"  마. 지급시기 : 생일 해당 월 지급"
        ),
        "attachments": f"{YEAR}년 임직원 생일 상품권 수령 명단",
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "",
    }

def build_welfare_birthday_visit(service_key):
    """방문요양·방문목욕 직원 생일 상품권 지급 공문 데이터 생성 (표 포함)"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    job_title = "요양보호사"
    table = (
        f"|순번|직종|이름|금액|날짜|비고|\n"
        f"|1|{job_title}||30,000||계좌이체|\n"
        f"|2|{job_title}||30,000||계좌이체|\n"
        f"|3|{job_title}||30,000||계좌이체|\n"
        f"||합계||90,000|||"
    )
    body = (
        f"1. 임직원의 생일을 기념하여 소정의 상품권을 지급하고자 합니다.\n\n"
        f"  가. 지급대상 : {job_title}\n"
        f"  나. 지급기준 : 직원 개인 생일 기준\n"
        f"  다. 지급금액 : 금30,000원(금삼만원)\n"
        f"  라. 지급방식 : 계좌이체\n"
        f"  마. 지급시기 : 생일 해당 월 지급\n\n"
        f"{table}"
    )
    return {
        "title": f"{YEAR}년도 직원 생일 상품권 지급",
        "body": body,
        "attachments": f"{YEAR}년 임직원 생일 상품권 수령 명단",
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "",
    }

def build_salary(m):
    """월별 임직원 급여 지급 내부결재 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    table = (
        f"(단위: 원)\n"
        f"|NO|내 용|금 액|비 고|\n"
        f"|1|급여|||\n"
        f"|2|각종수당(제수당)|||\n"
        f"|3|각종수당(제수당/보조금)|||\n"
        f"|4|사회보험부담금|||\n"
        f"|5|퇴직금및 퇴직적립금|||\n"
        f"||계|||"
    )
    body = (
        f"1. {YEAR}년 {m}월 임직원 급여를 아래와 같이 지급하고자 합니다.\n\n"
        f"- 아 래 -\n\n"
        f"{table}"
    )
    return {
        "title": f"{YEAR}년 {m}월 임직원 급여 지급",
        "body": body,
        "attachments": f"{YEAR}년 {m}월 급여대장  1부.",
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "사무국",
        "receiver": "",
    }


def build_settlement_annual():
    """연간 결산 내부결재 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    prev = YEAR - 1
    return {
        "title": f"{prev}년도 세입·세출 결산 결재",
        "body": (
            f"1. {prev}년도 세입·세출 결산 내역을 아래와 같이 보고하오니 결재하여 주시기 바랍니다.\n\n"
            f"  가. 결산기간 : {prev}. 1. 1. ~ {prev}. 12. 31.\n"
            f"  나. 세 입 결 산\n"
            f"    - 예 산 액 :              원\n"
            f"    - 결 산 액 :              원\n"
            f"    - 증   감 :              원\n"
            f"  다. 세 출 결 산\n"
            f"    - 예 산 액 :              원\n"
            f"    - 결 산 액 :              원\n"
            f"    - 불 용 액 :              원\n"
            f"  라. 잉 여 금 :              원\n"
            f"  마. 특이사항 : 없음"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "사무국",
        "receiver": "",
    }


def build_settlement_quarter(q):
    """분기별 결산 내부결재 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    months = {1: (1, 3), 2: (4, 6), 3: (7, 9), 4: (10, 12)}
    s, e = months[q]
    return {
        "title": f"{YEAR}년도 {q}분기 수입·지출 결산 결재",
        "body": (
            f"1. {YEAR}년도 {q}분기 수입·지출 결산 내역을 아래와 같이 보고하오니 결재하여 주시기 바랍니다.\n\n"
            f"  가. 결산기간 : {YEAR}. {s}. 1. ~ {YEAR}. {e}. 말일\n"
            f"  나. 수 입 결 산\n"
            f"    - 예 산 액 :              원\n"
            f"    - 결 산 액 :              원\n"
            f"    - 증   감 :              원\n"
            f"  다. 지 출 결 산\n"
            f"    - 예 산 액 :              원\n"
            f"    - 결 산 액 :              원\n"
            f"    - 잔   액 :              원\n"
            f"  라. 특이사항 : 없음"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "사무국",
        "receiver": "",
    }


def build_settlement_board():
    """이사회 결산 안건 상정 내부결재 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    prev = YEAR - 1
    return {
        "title": f"제  차 정기이사회 결산보고 안건 상정 결재",
        "body": (
            f"1. {prev}년도 결산결과를 이사회에 보고하기 위해 안건 상정 내부결재를 요청합니다.\n\n"
            f"  가. 이사회일시 : {YEAR}.   .   . (   )   :  \n"
            f"  나. 장    소 : \n"
            f"  다. 안 건 명 : 제  호 {prev}년도 세입·세출 결산 보고\n"
            f"  라. 결산기간 : {prev}. 1. 1. ~ {prev}. 12. 31.\n"
            f"  마. 세 입 결 산 액 :              원\n"
            f"  바. 세 출 결 산 액 :              원\n"
            f"  사. 잉 여 금 :              원\n"
            f"  아. 붙임자료 : {prev}년도 결산보고서 1부"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "사무국",
        "receiver": "이사장",
        "attachments": f"{prev}년도 결산보고서  1부.",
    }


def build_budget_next():
    """다음연도 예산 편성 내부결재 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    next_year = YEAR + 1
    return {
        "title": f"{next_year}년도 예산 편성 결재",
        "body": (
            f"1. {next_year}년도 세입·세출 예산(안)을 아래와 같이 편성하였으니 결재하여 주시기 바랍니다.\n\n"
            f"  가. 예산연도 : {next_year}. 1. 1. ~ {next_year}. 12. 31.\n"
            f"  나. 세 입 예 산\n"
            f"    - 공단급여수입 :              원\n"
            f"    - 기 타 수 입 :              원\n"
            f"    - 합       계 :              원\n"
            f"  다. 세 출 예 산\n"
            f"    - 인 건 비 :              원\n"
            f"    - 사업비용 :              원\n"
            f"    - 관 리 비 :              원\n"
            f"    - 합   계 :              원\n"
            f"  라. 비    고 : 전년도 대비 증감"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "사무국",
        "receiver": "",
        "attachments": f"{next_year}년도 예산서  1부.",
    }


def build_budget_supplement():
    """추가경정예산 편성 내부결재 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"{YEAR}년도 추가경정예산 편성 결재",
        "body": (
            f"1. {YEAR}년도 세입·세출 추가경정예산(안)을 아래와 같이 편성하였으니 결재하여 주시기 바랍니다.\n\n"
            f"  가. 추경 사유 : \n"
            f"  나. 추경 내역\n"
            f"    - 세 입 변 경 액 :              원\n"
            f"    - 세 출 변 경 액 :              원\n"
            f"    - 변 경 전 예 산 :              원\n"
            f"    - 변 경 후 예 산 :              원\n"
            f"  다. 비    고 : "
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "사무국",
        "receiver": "",
        "attachments": f"{YEAR}년도 추가경정예산서  1부.",
    }


def build_personnel_appoint():
    """인사위원회 위원 임명 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"사회복지법인 인사위원회 위원 임명 보고",
        "body": (
            f"1. 사회복지법인 정관 및 인사규정에 의거하여 아래와 같이 인사위원회 위원을 임명하고자 "
            f"합니다.\n\n"
            f"  가. 임명대상\n"
            f"    - 성    명 :\n"
            f"    - 생년월일 :\n"
            f"    - 소    속 :\n"
            f"    - 직    위 :\n"
            f"  나. 임명기간 : {YEAR}.   .   . ~ {YEAR+2}.   .   . (2년)\n"
            f"  다. 근    거 : 사회복지법인 정관 제  조, 인사규정 제  조\n"
            f"  라. 사    유 :"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "사무국",
        "receiver": "법인 대표이사",
    }


def build_personnel_change():
    """인사위원회 위원 변경 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"사회복지법인 인사위원회 위원 변경 보고",
        "body": (
            f"1. 사회복지법인 인사위원회 위원의 변경사항이 있어 아래와 같이 보고합니다.\n\n"
            f"  가. 변경사유 :\n"
            f"     (예: 임기만료, 사임, 신규 임명 등)\n"
            f"  나. 변경내용\n"
            f"     [변경 전]\n"
            f"     - 성    명 :\n"
            f"     - 직    위 :\n"
            f"     - 임    기 :\n\n"
            f"     [변경 후]\n"
            f"     - 성    명 :\n"
            f"     - 직    위 :\n"
            f"     - 임    기 :\n"
            f"  다. 변경일자 : {YEAR}.   .   .\n"
            f"  라. 근    거 : 사회복지법인 정관 제  조, 인사규정 제  조\n"
            f"  마. 붙    임 : 인사위원회 위원 명단 1부"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "사무국",
        "receiver": "법인 대표이사",
        "attachments": f"인사위원회 위원 명단 1부",
    }


def build_personnel_dismiss():
    """인사위원회 위원 해촉 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"사회복지법인 인사위원회 위원 해촉 보고",
        "body": (
            f"1. 사회복지법인 인사규정에 의거하여 아래와 같이 인사위원회 위원을 해촉하고자 "
            f"합니다.\n\n"
            f"  가. 해촉대상\n"
            f"    - 성    명 :\n"
            f"    - 직    위 :\n"
            f"    - 소    속 :\n"
            f"  나. 해촉사유 :\n"
            f"     (예: 임기만료, 개인사정, 사임 등)\n"
            f"  다. 해촉일자 : {YEAR}.   .   .\n"
            f"  라. 근    거 : 사회복지법인 인사규정 제  조\n"
            f"  마. 비    고 :"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "사무국",
        "receiver": "법인 대표이사",
    }


def build_personnel_meeting():
    """인사위원회 회의 개최 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"{YEAR}년도 인사위원회 회의 개최 안내",
        "body": (
            f"1. 사회복지법인 인사규정 제  조에 의거하여 인사위원회 회의를 아래와 같이 "
            f"개최하고자 합니다.\n\n"
            f"  가. 일    시 : {YEAR}.   .   . (   )   :  \n"
            f"  나. 장    소 : 법인 사무국 회의실\n"
            f"  다. 참석대상 : 인사위원회 위원 전원\n"
            f"  라. 안    건\n"
            f"    1) 직원 채용(승진) 심의\n"
            f"    2) 직원 인사이동 심의\n"
            f"    3) 직원 징계 심의\n"
            f"    4) 기타 인사 관련 사항\n"
            f"  마. 붙    임 : 인사위원회 안건 자료 1부"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "사무국",
        "receiver": "인사위원회 위원",
        "attachments": f"인사위원회 안건 자료 1부",
    }


def build_personnel_decision():
    """인사위원회 인사 결정 보고 공문 데이터 생성"""
    today = f"{YEAR}. {NOW.month}. {NOW.day}."
    return {
        "title": f"{YEAR}년도 인사위원회 심의 결과 보고",
        "body": (
            f"1. {YEAR}년도 인사위원회 심의 결과를 아래와 같이 보고합니다.\n\n"
            f"  가. 심의일시 : {YEAR}.   .   . (   )   :  \n"
            f"  나. 심의장소 : 법인 사무국 회의실\n"
            f"  다. 참석위원 :    명 (위원장 포함)\n"
            f"  라. 심의안건\n"
            f"    1) \n"
            f"  마. 심의결과\n"
            f"    - 가    부 : 가 / 부\n"
            f"    - 의    견 :\n"
            f"  바. 붙    임 : 인사위원회 회의록 1부"
        ),
        "doc_number": f"목련{str(YEAR)[-2:]}-",
        "date": today,
        "department": "사무국",
        "receiver": "법인 대표이사",
        "attachments": f"인사위원회 회의록 1부",
    }


app = Flask(__name__)
app.config['TEMPLATES_AUTO_RELOAD'] = True
app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 0
app.config['UPLOAD_FOLDER'] = os.path.join(os.path.dirname(__file__), 'uploads')
app.config['OUTPUT_FOLDER'] = os.path.join(os.path.dirname(__file__), 'outputs')
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # 16MB
app.secret_key = os.environ.get('AIDOCUFLUX_SECRET', secrets.token_hex(32))

os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
os.makedirs(app.config['OUTPUT_FOLDER'], exist_ok=True)


# ── 로그인/로그아웃 라우트 ──────────────────────────────────────
@app.route('/login', methods=['GET'])
def login_page():
    if session.get('user_id'):
        return redirect(url_for('index'))
    return render_template('login.html', error=None)

@app.route('/login', methods=['POST'])
def login_post():
    user_id  = request.form.get('user_id', '').strip()
    password = request.form.get('password', '')
    user = _find_user(user_id)
    if user and user.get('active', True) and _check_password(password, user.get('password_hash', '')):
        session['user_id']   = user['id']
        session['user_name'] = user.get('name', user['id'])
        session['user_role'] = user.get('role', 'viewer')
        return redirect(url_for('index'))
    return render_template('login.html', error='아이디 또는 비밀번호가 올바르지 않습니다.', last_id=user_id)

@app.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('login_page'))

@app.route('/api/auth/change-password', methods=['POST'])
def change_password():
    if not session.get('user_id'):
        return jsonify({'success': False, 'error': '로그인이 필요합니다.'}), 401
    data = request.get_json(force=True)
    old_pw = data.get('old_password', '') or data.get('current_password', '')
    new_pw = data.get('new_password', '')
    if len(new_pw) < 6:
        return jsonify({'success': False, 'error': '새 비밀번호는 6자 이상이어야 합니다.'})
    users = _load_users()
    target = next((u for u in users if u['id'] == session['user_id']), None)
    if not target or not _check_password(old_pw, target.get('password_hash', '')):
        return jsonify({'success': False, 'error': '현재 비밀번호가 올바르지 않습니다.'})
    target['password_hash'] = _hash_password(new_pw)
    _save_users(users)
    return jsonify({'success': True})


def _get_user_permissions(user_id):
    """사용자 권한 반환. admin이면 None(제한 없음), 일반 사용자면 permissions dict"""
    if not user_id:
        return {}
    u = _find_user(user_id)
    if not u:
        return {}
    if u.get('role') == 'admin':
        return None  # None = 모든 권한
    return u.get('permissions') or {}


# ── 관리자 사용자 관리 API ─────────────────────────────────────
@app.route('/api/admin/users', methods=['GET'])
def admin_list_users():
    if session.get('user_role') != 'admin':
        return jsonify({'error': '권한 없음'}), 403
    users = _load_users()
    safe = [{k: v for k, v in u.items() if k != 'password_hash'} for u in users]
    return jsonify({'users': safe})

@app.route('/api/admin/users', methods=['POST'])
def admin_create_user():
    if session.get('user_role') != 'admin':
        return jsonify({'error': '권한 없음'}), 403
    data = request.get_json(force=True)
    user_id = data.get('id', '').strip()
    pw      = data.get('password', '')
    if not user_id:
        return jsonify({'success': False, 'error': '아이디를 입력해 주세요.'}), 400
    if not pw or len(pw) < 6:
        return jsonify({'success': False, 'error': '비밀번호는 6자 이상이어야 합니다.'}), 400
    users = _load_users()
    if any(u['id'] == user_id for u in users):
        return jsonify({'success': False, 'error': '이미 존재하는 아이디입니다.'}), 400
    new_user = {
        'id':            user_id,
        'name':          data.get('name', user_id),
        'role':          data.get('role', 'user'),
        'password_hash': _hash_password(pw),
        'active':        True,
        'permissions':   data.get('permissions'),
    }
    users.append(new_user)
    _save_users(users)
    return jsonify({'success': True})

@app.route('/api/admin/users/<uid>', methods=['PUT'])
def admin_update_user(uid):
    if session.get('user_role') != 'admin':
        return jsonify({'error': '권한 없음'}), 403
    data  = request.get_json(force=True)
    users = _load_users()
    user  = next((u for u in users if u['id'] == uid), None)
    if not user:
        return jsonify({'success': False, 'error': '사용자를 찾을 수 없습니다.'}), 404
    # ID 변경 처리
    new_id = data.get('id', '').strip()
    if new_id and new_id != uid:
        if any(u['id'] == new_id for u in users):
            return jsonify({'success': False, 'error': '이미 존재하는 아이디입니다.'}), 400
        user['id'] = new_id
        # 자신의 ID를 변경한 경우 세션 동기화
        if uid == session.get('user_id'):
            session['user_id'] = new_id
    if 'name'   in data: user['name']   = data['name']
    if 'role'   in data: user['role']   = data['role']
    if 'active' in data: user['active'] = data['active']
    user['permissions'] = data.get('permissions')  # None or dict
    if data.get('password'):
        if len(data['password']) < 6:
            return jsonify({'success': False, 'error': '비밀번호는 6자 이상이어야 합니다.'}), 400
        user['password_hash'] = _hash_password(data['password'])
    _save_users(users)
    return jsonify({'success': True})

@app.route('/api/admin/users/<uid>', methods=['DELETE'])
def admin_delete_user(uid):
    if session.get('user_role') != 'admin':
        return jsonify({'error': '권한 없음'}), 403
    if uid == session.get('user_id'):
        return jsonify({'success': False, 'error': '자신의 계정은 삭제할 수 없습니다.'}), 400
    users  = _load_users()
    before = len(users)
    users  = [u for u in users if u['id'] != uid]
    if len(users) == before:
        return jsonify({'success': False, 'error': '사용자를 찾을 수 없습니다.'}), 404
    _save_users(users)
    return jsonify({'success': True})


@app.before_request
def require_auth():
    """로그인이 필요한 모든 경로 보호 (login, static은 제외)"""
    public = {'/login', '/logout'}
    if request.path in public:
        return
    if request.path.startswith('/static/'):
        return
    _update_active_user()
    if not session.get('user_id'):
        if request.path.startswith('/api/'):
            return jsonify({'success': False, 'error': '로그인이 필요합니다.'}), 401
        return redirect(url_for('login_page'))


@app.route('/')
def index():
    uid   = session.get('user_id')
    perms = _get_user_permissions(uid)
    return render_template('index.html',
                           user_name=session.get('user_name', ''),
                           user_role=session.get('user_role', ''),
                           user_perms=perms,
                           user_permissions=json.dumps(perms))


@app.route('/report')
def report_page():
    today = datetime.now().strftime('%Y. %m. %d.')
    year  = datetime.now().strftime('%Y')
    uid   = session.get('user_id')
    perms = _get_user_permissions(uid)
    return render_template('report.html', today=today, year=year,
                           user_name=session.get('user_name', ''),
                           user_role=session.get('user_role', ''),
                           user_perms=perms,
                           user_permissions=json.dumps(perms))


@app.route('/api/templates')
def api_templates():
    """공문 템플릿 목록 반환 (사용자 권한에 따라 필터링)"""
    data  = get_templates()
    perms = _get_user_permissions(session.get('user_id'))
    if perms is not None:  # None = admin (무제한)
        doc_types = perms.get('doc_types')
        if doc_types is not None:  # 리스트가 있으면 해당 유형만 반환
            data['categories'] = [c for c in data['categories'] if c['id'] in doc_types]
    return jsonify(data)


@app.route('/api/template/<template_id>')
def api_template_detail(template_id):
    """특정 템플릿 데이터 반환"""
    service_key = request.args.get('service_key', '')
    templates = get_templates()
    for cat in templates['categories']:
        for opt in cat['options']:
            if opt['id'] == template_id:
                data = opt['data'].copy()
                # 방문요양·방문목욕 서비스에서 생일 템플릿 선택 시 표 포함 본문 적용
                if template_id == 'welfare_birthday' and service_key in ('방문요양', '방문목욕'):
                    visit_data = build_welfare_birthday_visit(service_key)
                    data['body'] = visit_data['body']
                return jsonify({'success': True, 'data': data, 'category': cat['name'], 'option': opt['label']})
    return jsonify({'success': False, 'error': '템플릿을 찾을 수 없습니다.'}), 404


# ─── 문서번호 API ─────────────────────────────────────────

@app.route('/api/docnum/services')
def api_docnum_services():
    """사업 목록 및 현재 번호 상태 반환"""
    data = _load_docnums()
    year = datetime.now().year
    result = []
    for key, info in SERVICES.items():
        counter_key = _counter_key(key, year)
        current_seq = data["counters"].get(counter_key, 0)
        next_seq = current_seq + 1
        result.append({
            "id": key,
            "name": info["name"],
            "dept": info["dept"],
            "current_seq": current_seq,
            "next_seq": next_seq,
            "next_number": _make_docnum_string(key, next_seq, year),
        })
    return jsonify({"services": result})


@app.route('/api/docnum/peek/<service_key>')
def api_docnum_peek(service_key):
    """다음 문서번호 미리보기 (확정 아님)"""
    if service_key not in SERVICES:
        return jsonify({'success': False, 'error': '유효하지 않은 사업 코드'}), 400
    return jsonify({
        'success': True,
        'service_key': service_key,
        'service_name': SERVICES[service_key]['name'],
        'dept': SERVICES[service_key]['dept'],
        'next_number': peek_next_docnum(service_key),
    })


@app.route('/api/docnum/commit', methods=['POST'])
def api_docnum_commit():
    """문서번호 확정 (카운터 증가 + 이력 저장)"""
    body = request.json or {}
    service_key = body.get('service_key', '')
    if service_key not in SERVICES:
        return jsonify({'success': False, 'error': '유효하지 않은 사업 코드'}), 400
    extra = {k: body.get(k, '') for k in (
        'body','department','drafter','reviewer','approver',
        'date','cooperation','attachments','org_name','org_sub',
        'phone','fax','address','website'
    )}
    doc_number = commit_docnum(
        service_key,
        title=body.get('title', ''),
        receiver=body.get('receiver', ''),
        extra=extra,
    )
    return jsonify({
        'success': True,
        'doc_number': doc_number,
        'service_name': SERVICES[service_key]['name'],
        'dept': SERVICES[service_key]['dept'],
    })


@app.route('/api/docnum/rollback', methods=['POST'])
def api_docnum_rollback():
    """마지막 확정 번호 롤백 (잘못 발행 시 취소)"""
    body = request.json or {}
    service_key = body.get('service_key', '')
    if service_key not in SERVICES:
        return jsonify({'success': False, 'error': '유효하지 않은 사업 코드'}), 400

    data = _load_docnums()
    key = _counter_key(service_key)
    current = data["counters"].get(key, 0)
    if current <= 0:
        return jsonify({'success': False, 'error': '롤백할 번호가 없습니다.'}), 400

    # 카운터 감소
    data["counters"][key] = current - 1
    # 이력에서 해당 번호 제거 (첫 번째 항목)
    history = data.get("history", [])
    for i, h in enumerate(history):
        if h.get("service_key") == service_key:
            data["history"].pop(i)
            break

    _save_docnums(data)
    return jsonify({
        'success': True,
        'message': f'롤백 완료 (현재 번호: {current - 1})',
        'service_key': service_key,
    })


@app.route('/api/docnum/history')
def api_docnum_history():
    """최근 문서번호 발행 이력 반환"""
    limit = int(request.args.get('limit', 50))
    data = _load_docnums()
    return jsonify({'history': data.get('history', [])[:limit]})


@app.route('/api/docnum/history/<doc_id>', methods=['DELETE'])
def api_docnum_delete(doc_id):
    """특정 이력 삭제 + 필요 시 번호 재설정"""
    data = _load_docnums()
    history = data.get('history', [])
    target = next((h for h in history if h.get('id') == doc_id), None)
    if not target:
        return jsonify({'success': False, 'error': '이력을 찾을 수 없습니다.'}), 404

    service_key = target['service_key']
    deleted_seq  = target['seq']
    deleted_year = target.get('year', datetime.now().year)
    counter_key  = _counter_key(service_key, deleted_year)
    current_seq  = data['counters'].get(counter_key, 0)

    # 이력 제거
    data['history'] = [h for h in history if h.get('id') != doc_id]

    # 삭제된 번호가 현재 최대 번호였으면 카운터 감소
    # 같은 연도·사업의 남은 이력 중 최대 seq 로 카운터 재설정
    remaining_seqs = [
        h['seq'] for h in data['history']
        if h.get('service_key') == service_key and h.get('year') == deleted_year
    ]
    new_counter = max(remaining_seqs) if remaining_seqs else 0
    if new_counter < current_seq:
        data['counters'][counter_key] = new_counter

    _save_docnums(data)
    return jsonify({
        'success': True,
        'message': f'{target["doc_number"]} 삭제 완료',
        'counter_reset': new_counter < current_seq,
        'new_counter': new_counter,
    })


# ─── 커스텀 공문 유형 CRUD API ────────────────────────────

@app.route('/api/custom-templates', methods=['GET'])
def api_custom_templates_list():
    """커스텀 카테고리 목록 반환"""
    data = _load_custom_templates()
    return jsonify(data)


@app.route('/api/custom-templates', methods=['POST'])
def api_custom_templates_add():
    """커스텀 카테고리 추가"""
    body = request.json or {}
    name = body.get('name', '').strip()
    if not name:
        return jsonify({'success': False, 'error': '유형 이름을 입력하세요.'}), 400

    data = _load_custom_templates()
    cat_id = 'custom_' + str(uuid.uuid4())[:8]
    new_cat = {
        'id': cat_id,
        'name': name,
        'icon': body.get('icon', 'fa-file-alt'),
        'color': body.get('color', '#64748b'),
        'description': body.get('description', ''),
        'options': [],
    }
    data['categories'].append(new_cat)
    _save_custom_templates(data)
    return jsonify({'success': True, 'category': new_cat})


@app.route('/api/custom-templates/<cat_id>', methods=['PUT'])
def api_custom_templates_update(cat_id):
    """커스텀 카테고리 수정"""
    body = request.json or {}
    data = _load_custom_templates()
    cat = next((c for c in data['categories'] if c['id'] == cat_id), None)
    if not cat:
        return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 404

    if 'name' in body:        cat['name']        = body['name']
    if 'icon' in body:        cat['icon']        = body['icon']
    if 'color' in body:       cat['color']       = body['color']
    if 'description' in body: cat['description'] = body['description']
    _save_custom_templates(data)
    return jsonify({'success': True, 'category': cat})


@app.route('/api/custom-templates/<cat_id>', methods=['DELETE'])
def api_custom_templates_delete(cat_id):
    """커스텀 카테고리 삭제"""
    data = _load_custom_templates()
    before = len(data['categories'])
    data['categories'] = [c for c in data['categories'] if c['id'] != cat_id]
    if len(data['categories']) == before:
        return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 404
    _save_custom_templates(data)
    return jsonify({'success': True})


@app.route('/api/custom-templates/<cat_id>/options', methods=['POST'])
def api_custom_option_add(cat_id):
    """커스텀 세부 항목 추가"""
    body = request.json or {}
    label = body.get('label', '').strip()
    if not label:
        return jsonify({'success': False, 'error': '항목 이름을 입력하세요.'}), 400

    data = _load_custom_templates()
    cat = next((c for c in data['categories'] if c['id'] == cat_id), None)
    if not cat:
        return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 404

    opt_id = cat_id + '_opt_' + str(uuid.uuid4())[:8]
    now_str = f"{datetime.now().year}. {datetime.now().month}. {datetime.now().day}."
    new_opt = {
        'id': opt_id,
        'label': label,
        'sub_label': body.get('sub_label', ''),
        'data': {
            'title':      body.get('title', ''),
            'body':       body.get('body', ''),
            'date':       now_str,
            'department': body.get('department', ''),
            'receiver':   body.get('receiver', ''),
        },
    }
    cat['options'].append(new_opt)
    _save_custom_templates(data)
    return jsonify({'success': True, 'option': new_opt})


@app.route('/api/custom-templates/<cat_id>/options/<opt_id>', methods=['PUT'])
def api_custom_option_update(cat_id, opt_id):
    """커스텀 세부 항목 수정"""
    body = request.json or {}
    data = _load_custom_templates()
    cat = next((c for c in data['categories'] if c['id'] == cat_id), None)
    if not cat:
        return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 404

    opt = next((o for o in cat['options'] if o['id'] == opt_id), None)
    if not opt:
        return jsonify({'success': False, 'error': '항목을 찾을 수 없습니다.'}), 404

    if 'label' in body:     opt['label']     = body['label']
    if 'sub_label' in body: opt['sub_label'] = body['sub_label']
    for field in ('title', 'body', 'department', 'receiver'):
        if field in body:
            opt['data'][field] = body[field]
    _save_custom_templates(data)
    return jsonify({'success': True, 'option': opt})


@app.route('/api/custom-templates/<cat_id>/options/<opt_id>', methods=['DELETE'])
def api_custom_option_delete(cat_id, opt_id):
    """커스텀 세부 항목 삭제"""
    data = _load_custom_templates()
    cat = next((c for c in data['categories'] if c['id'] == cat_id), None)
    if not cat:
        return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 404

    before = len(cat['options'])
    cat['options'] = [o for o in cat['options'] if o['id'] != opt_id]
    if len(cat['options']) == before:
        return jsonify({'success': False, 'error': '항목을 찾을 수 없습니다.'}), 404
    _save_custom_templates(data)
    return jsonify({'success': True})


# ─── 기본 템플릿 오버라이드 API ─────────────────────────────

@app.route('/api/default-templates')
def api_default_templates():
    """기본 카테고리 목록 + 오버라이드 상태 반환"""
    templates = get_templates()
    defaults = [c for c in templates['categories'] if c.get('is_default')]
    return jsonify({'categories': defaults})


@app.route('/api/default-templates/override', methods=['POST'])
def api_override_option():
    """기본 템플릿의 세부 항목 오버라이드 저장"""
    body = request.json or {}
    opt_id = body.get('opt_id', '').strip()
    if not opt_id:
        return jsonify({'success': False, 'error': '항목 ID가 없습니다.'}), 400

    overrides = _load_overrides()
    ov = overrides.get(opt_id, {})

    if 'label' in body:     ov['label']     = body['label']
    if 'sub_label' in body: ov['sub_label'] = body['sub_label']
    ov_data = ov.get('data', {})
    for field in ('title', 'body', 'department', 'receiver', 'attachments'):
        if field in body:
            ov_data[field] = body[field]
    ov['data'] = ov_data
    overrides[opt_id] = ov
    _save_overrides(overrides)
    return jsonify({'success': True})


@app.route('/api/default-templates/override/<opt_id>', methods=['DELETE'])
def api_reset_override(opt_id):
    """기본 템플릿 오버라이드 초기화 (원본 복원)"""
    overrides = _load_overrides()
    if opt_id in overrides:
        del overrides[opt_id]
        _save_overrides(overrides)
    return jsonify({'success': True})


# ─── 재단보고 리치편집 템플릿 오버라이드 API ──────────────────────

@app.route('/api/foundation-template-override', methods=['GET'])
def api_get_foundation_override():
    """저장된 재단보고서 리치편집 HTML 불러오기"""
    overrides = _load_overrides()
    fd_ov = overrides.get('foundation_report', {})
    return jsonify({
        'success': True,
        'html': fd_ov.get('html', ''),
        'savedBy': fd_ov.get('savedBy', ''),
        'savedAt': fd_ov.get('savedAt', '')
    })


@app.route('/api/foundation-template-override', methods=['POST'])
def api_save_foundation_override():
    """재단보고서 리치편집 HTML 저장"""
    body = request.json or {}
    html = body.get('html', '')
    if not html:
        return jsonify({'success': False, 'error': '저장할 내용이 없습니다.'}), 400

    overrides = _load_overrides()
    overrides['foundation_report'] = {
        'html': html,
        'savedBy': session.get('user_name', '알 수 없음'),
        'savedAt': datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    }
    _save_overrides(overrides)
    return jsonify({'success': True})


@app.route('/api/foundation-template-override', methods=['DELETE'])
def api_reset_foundation_override():
    """재단보고서 리치편집 템플릿 초기화 (원본 복원)"""
    overrides = _load_overrides()
    if 'foundation_report' in overrides:
        del overrides['foundation_report']
        _save_overrides(overrides)
    return jsonify({'success': True})


# ─── 설정·즐겨찾기·통계·내보내기 API ──────────────────────

@app.route('/api/settings', methods=['GET'])
def api_settings_get():
    return jsonify(_load_settings())


@app.route('/api/settings', methods=['POST'])
def api_settings_save():
    body = request.json or {}
    settings = _load_settings()
    for k in ('orgName','orgSub','phone','fax','address','website','reviewer','approver','drafter'):
        if k in body:
            settings[k] = body[k]
    _save_settings(settings)
    return jsonify({'success': True})


@app.route('/api/favorites', methods=['GET'])
def api_favorites_get():
    return jsonify({'favorites': _load_favorites()})


@app.route('/api/favorites', methods=['POST'])
def api_favorites_add():
    body = request.json or {}
    label = body.get('label', '').strip()
    if not label:
        return jsonify({'success': False, 'error': '즐겨찾기 이름을 입력하세요.'}), 400
    favorites = _load_favorites()
    new_fav = {
        'id':         str(uuid.uuid4()),
        'label':      label,
        'receiver':   body.get('receiver', ''),
        'department': body.get('department', ''),
        'drafter':    body.get('drafter', ''),
        'body':       body.get('body', ''),
        'created_at': datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
    }
    favorites.insert(0, new_fav)
    _save_favorites(favorites[:30])
    return jsonify({'success': True, 'favorite': new_fav})


@app.route('/api/favorites/<fav_id>', methods=['DELETE'])
def api_favorites_delete(fav_id):
    favorites = [f for f in _load_favorites() if f.get('id') != fav_id]
    _save_favorites(favorites)
    return jsonify({'success': True})


# ============================================================
# 재단보고 임시저장 API  (/api/fd-drafts)
# ============================================================

@app.route('/api/fd-drafts', methods=['GET'])
@login_required
def api_fd_drafts_list():
    return jsonify(_load_fd_drafts())

@app.route('/api/fd-drafts', methods=['POST'])
@login_required
def api_fd_drafts_save():
    payload = request.get_json(force=True) or {}
    drafts = _load_fd_drafts()
    entry = {
        'savedAt': datetime.now().strftime('%Y. %m. %d. %p %I:%M:%S').replace('AM', '오전').replace('PM', '오후'),
        'savedBy': session.get('user_name', session.get('user_id', '?')),
        'data': payload,
    }
    drafts.insert(0, entry)
    drafts = drafts[:50]
    _save_fd_drafts(drafts)
    return jsonify({'success': True, 'savedAt': entry['savedAt'], 'savedBy': entry['savedBy']})

@app.route('/api/fd-drafts/<int:idx>', methods=['DELETE'])
@login_required
def api_fd_drafts_delete(idx):
    drafts = _load_fd_drafts()
    if 0 <= idx < len(drafts):
        drafts.pop(idx)
        _save_fd_drafts(drafts)
    return jsonify({'success': True})


# ============================================================
# 기안서 임시저장 API  (/api/gianser-drafts)
# ============================================================

@app.route('/api/gianser-drafts', methods=['GET'])
@login_required
def api_gianser_drafts_list():
    return jsonify(_load_gianser_drafts())

@app.route('/api/gianser-drafts', methods=['POST'])
@login_required
def api_gianser_drafts_save():
    payload = request.get_json(force=True) or {}
    docs = _load_gianser_drafts()
    doc_id = payload.get('doc_id')
    form   = payload.get('form', {})
    title  = form.get('gianserTitle') or form.get('title') or '기안서'
    now_str = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    saved_by = session.get('user_name', session.get('user_id', '?'))

    doc = next((d for d in docs if d.get('id') == doc_id), None)
    if doc is None:
        doc_id = str(uuid.uuid4())
        doc = {'id': doc_id, 'title': title, 'createdAt': now_str, 'updatedAt': now_str, 'versions': []}
        docs.insert(0, doc)
    doc['updatedAt'] = now_str
    doc['title'] = title

    next_ver = (max((v['ver'] for v in doc['versions']), default=0)) + 1
    doc['versions'].append({
        'ver': next_ver,
        'savedAt': now_str,
        'savedBy': saved_by,
        'form': form,
    })
    doc['versions'] = doc['versions'][-20:]
    _save_gianser_drafts(docs)
    return jsonify({'success': True, 'doc_id': doc_id, 'ver': next_ver, 'savedAt': now_str, 'savedBy': saved_by})

@app.route('/api/gianser-drafts/<doc_id>', methods=['GET'])
@login_required
def api_gianser_drafts_get(doc_id):
    doc = next((d for d in _load_gianser_drafts() if d.get('id') == doc_id), None)
    if not doc:
        return jsonify({'error': '문서를 찾을 수 없습니다.'}), 404
    return jsonify(doc)

@app.route('/api/gianser-drafts/<doc_id>', methods=['DELETE'])
@login_required
def api_gianser_drafts_delete(doc_id):
    docs = [d for d in _load_gianser_drafts() if d.get('id') != doc_id]
    _save_gianser_drafts(docs)
    return jsonify({'success': True})

@app.route('/api/gianser-drafts/<doc_id>/versions/<int:ver>', methods=['GET'])
@login_required
def api_gianser_drafts_version_get(doc_id, ver):
    doc = next((d for d in _load_gianser_drafts() if d.get('id') == doc_id), None)
    if not doc:
        return jsonify({'error': '문서를 찾을 수 없습니다.'}), 404
    v = next((v for v in doc['versions'] if v['ver'] == ver), None)
    if not v:
        return jsonify({'error': '버전을 찾을 수 없습니다.'}), 404
    return jsonify(v)

@app.route('/api/gianser-drafts/<doc_id>/versions/<int:ver>', methods=['DELETE'])
@login_required
def api_gianser_drafts_version_delete(doc_id, ver):
    docs = _load_gianser_drafts()
    doc = next((d for d in docs if d.get('id') == doc_id), None)
    if doc:
        doc['versions'] = [v for v in doc['versions'] if v['ver'] != ver]
        _save_gianser_drafts(docs)
    return jsonify({'success': True})


# ============================================================
# 사업계획서 임시저장 API  (/api/bizplan-drafts)
# ============================================================

@app.route('/api/bizplan-drafts', methods=['GET'])
@login_required
def api_bizplan_drafts_list():
    return jsonify(_load_bizplan_drafts())

@app.route('/api/bizplan-drafts', methods=['POST'])
@login_required
def api_bizplan_drafts_save():
    payload = request.get_json(force=True) or {}
    docs = _load_bizplan_drafts()
    doc_id = payload.get('doc_id')
    form   = payload.get('form', {})
    yr     = form.get('bpYear', '')
    title  = form.get('bpTitle') or (f"{yr}년 사업계획서" if yr else '사업계획서')
    now_str = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    saved_by = session.get('user_name', session.get('user_id', '?'))

    doc = next((d for d in docs if d.get('id') == doc_id), None)
    if doc is None:
        doc_id = str(uuid.uuid4())
        doc = {'id': doc_id, 'title': title, 'createdAt': now_str, 'updatedAt': now_str, 'versions': []}
        docs.insert(0, doc)
    doc['updatedAt'] = now_str
    doc['title'] = title

    next_ver = (max((v['ver'] for v in doc['versions']), default=0)) + 1
    doc['versions'].append({
        'ver': next_ver,
        'savedAt': now_str,
        'savedBy': saved_by,
        'form': form,
    })
    doc['versions'] = doc['versions'][-20:]
    _save_bizplan_drafts(docs)
    return jsonify({'success': True, 'doc_id': doc_id, 'ver': next_ver, 'savedAt': now_str})

@app.route('/api/bizplan-drafts/<doc_id>', methods=['GET'])
@login_required
def api_bizplan_drafts_get(doc_id):
    doc = next((d for d in _load_bizplan_drafts() if d.get('id') == doc_id), None)
    if not doc:
        return jsonify({'error': '문서를 찾을 수 없습니다.'}), 404
    return jsonify(doc)

@app.route('/api/bizplan-drafts/<doc_id>', methods=['DELETE'])
@login_required
def api_bizplan_drafts_delete(doc_id):
    docs = [d for d in _load_bizplan_drafts() if d.get('id') != doc_id]
    _save_bizplan_drafts(docs)
    return jsonify({'success': True})

@app.route('/api/bizplan-drafts/<doc_id>/versions/<int:ver>', methods=['GET'])
@login_required
def api_bizplan_drafts_version_get(doc_id, ver):
    doc = next((d for d in _load_bizplan_drafts() if d.get('id') == doc_id), None)
    if not doc:
        return jsonify({'error': '문서를 찾을 수 없습니다.'}), 404
    v = next((v for v in doc['versions'] if v['ver'] == ver), None)
    if not v:
        return jsonify({'error': '버전을 찾을 수 없습니다.'}), 404
    return jsonify(v)

@app.route('/api/bizplan-drafts/<doc_id>/versions/<int:ver>', methods=['DELETE'])
@login_required
def api_bizplan_drafts_version_delete(doc_id, ver):
    docs = _load_bizplan_drafts()
    doc = next((d for d in docs if d.get('id') == doc_id), None)
    if doc:
        doc['versions'] = [v for v in doc['versions'] if v['ver'] != ver]
        _save_bizplan_drafts(docs)
    return jsonify({'success': True})


@app.route('/api/stats')
def api_stats():
    data = _load_docnums()
    history = data.get('history', [])
    year_stats = {}
    for h in history:
        y = h.get('year', datetime.now().year)
        svc = h.get('service_name', '-')
        if y not in year_stats:
            year_stats[y] = {'total': 0, 'by_service': {}}
        year_stats[y]['total'] += 1
        year_stats[y]['by_service'][svc] = year_stats[y]['by_service'].get(svc, 0) + 1
    return jsonify({'total': len(history), 'year_stats': year_stats})


@app.route('/api/export/csv')
def api_export_csv():
    data = _load_docnums()
    history = data.get('history', [])
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['문서번호','사업명','제목','수신','부서','작성자','날짜','생성시각'])
    for h in history:
        writer.writerow([
            h.get('doc_number',''),
            h.get('service_name',''),
            h.get('title',''),
            h.get('receiver',''),
            h.get('department',''),
            h.get('drafter',''),
            h.get('date', str(h.get('year',''))),
            h.get('timestamp',''),
        ])
    content = '\ufeff' + output.getvalue()  # UTF-8 BOM for Excel
    from urllib.parse import quote
    csv_filename = 'doc_history.csv'
    csv_encoded = quote('공문발행이력.csv')
    return Response(
        content.encode('utf-8'),
        mimetype='text/csv; charset=utf-8',
        headers={'Content-Disposition': f"attachment; filename=\"{csv_filename}\"; filename*=UTF-8''{csv_encoded}"}
    )


@app.route('/api/docnum/history/<doc_id>', methods=['GET'])
def api_history_detail(doc_id):
    """이력 단건 조회 (공문 복사용)"""
    data = _load_docnums()
    h = next((x for x in data.get('history', []) if x.get('id') == doc_id), None)
    if not h:
        return jsonify({'success': False, 'error': '이력을 찾을 수 없습니다.'}), 404
    return jsonify({'success': True, 'item': h})


def extract_pdf_content(filepath):
    """PDF 파일에서 텍스트 내용을 추출하고 구조화"""
    doc = fitz.open(filepath)
    pages = []
    full_text = ""

    for i, page in enumerate(doc):
        text = page.get_text()
        pages.append({
            'page_num': i + 1,
            'text': text
        })
        full_text += text + "\n"

    doc.close()

    # 구조화된 정보 추출 시도
    parsed = parse_document_structure(full_text)

    return {
        'pages': pages,
        'full_text': full_text,
        'parsed': parsed,
        'page_count': len(pages)
    }


def parse_document_structure(text):
    """공문서 텍스트에서 주요 구성요소 추출"""
    result = {
        'title': '',
        'recipient': '',
        'body': '',
        'items': [],
        'attachments': [],
        'date': '',
        'doc_number': '',
        'department': '',
        'manager': '',
        'director': '',
        'chief': '',
        'phone': '',
        'fax': '',
        'address': ''
    }

    lines = text.split('\n')
    cleaned_lines = [l.strip() for l in lines if l.strip()]

    # 제목 추출
    for i, line in enumerate(cleaned_lines):
        if '제목' in line:
            title = line.replace('제목', '').strip()
            # 특수문자 정리
            title = re.sub(r'[⌄\s]+', ' ', title).strip()
            if not title and i + 1 < len(cleaned_lines):
                title = cleaned_lines[i + 1].strip()
            result['title'] = title
            break

    # 수신 추출
    for line in cleaned_lines:
        if line.startswith('수신'):
            recipient = line.replace('수신', '').strip()
            recipient = re.sub(r'[⌄\s]+', ' ', recipient).strip()
            result['recipient'] = recipient

    # 본문 내용 추출 (제목과 끝 사이)
    body_lines = []
    in_body = False
    for line in cleaned_lines:
        if '제목' in line:
            in_body = True
            continue
        if in_body:
            if line.strip() in ['끝.', '끝']:
                break
            if '담당/' in line or '시행' in line:
                break
            # 특수문자 정리
            cleaned = re.sub(r'[⌄]+', ' ', line)
            cleaned = re.sub(r'\s{3,}', '  ', cleaned)
            body_lines.append(cleaned)

    result['body'] = '\n'.join(body_lines)

    # 날짜 추출
    date_pattern = r'(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.'
    date_match = re.search(date_pattern, text)
    if date_match:
        result['date'] = f"{date_match.group(1)}. {date_match.group(2)}. {date_match.group(3)}."

    # 문서번호 추출
    doc_num_pattern = r'시행\s+(\S+)\('
    doc_num_match = re.search(doc_num_pattern, text)
    if doc_num_match:
        result['doc_number'] = doc_num_match.group(1)

    # 기관명 추출
    for line in cleaned_lines:
        if '센터장' in line or '원장' in line:
            dept = re.sub(r'[장\s]', '', line)
            if len(dept) > 2:
                result['department'] = line.strip()

    # 담당자 정보 추출
    for line in cleaned_lines:
        if '사무국장' in line:
            parts = line.split()
            for j, p in enumerate(parts):
                if p == '사무국장' and j + 1 < len(parts):
                    result['director'] = parts[j + 1]
        if '원장' in line and '센터장' not in line:
            parts = line.split()
            for j, p in enumerate(parts):
                if p == '원장' and j + 1 < len(parts):
                    result['chief'] = parts[j + 1]

    # 전화/전송 추출
    phone_match = re.search(r'전화[:\s]*([(\d)\-\s]+)', text)
    if phone_match:
        result['phone'] = phone_match.group(1).strip()

    fax_match = re.search(r'전송[:\s]*([(\d)\-\s]+)', text)
    if fax_match:
        result['fax'] = fax_match.group(1).strip()

    # 주소 추출
    addr_match = re.search(r'우\d{5}\s+(.+?)(?:http|$)', text, re.DOTALL)
    if addr_match:
        result['address'] = '우' + addr_match.group(0).split('http')[0].strip()

    # 붙임 추출
    attachment_pattern = r'붙임[⌄\s]+(.*?)(?:끝|$)'
    att_match = re.search(attachment_pattern, text, re.DOTALL)
    if att_match:
        att_text = att_match.group(1)
        att_items = re.findall(r'\d+\.\s*(.+?)(?:\n|$)', att_text)
        result['attachments'] = [a.strip() for a in att_items]

    return result


@app.route('/upload', methods=['POST'])
def upload_pdf():
    """PDF 업로드 및 내용 추출"""
    if 'pdf_file' not in request.files:
        return jsonify({'error': 'PDF 파일을 선택해주세요.'}), 400

    file = request.files['pdf_file']
    if file.filename == '':
        return jsonify({'error': '파일이 선택되지 않았습니다.'}), 400

    safe_name = secure_filename(file.filename)
    if not safe_name or not safe_name.lower().endswith('.pdf'):
        return jsonify({'error': 'PDF 파일만 업로드 가능합니다.'}), 400

    filepath = os.path.join(app.config['UPLOAD_FOLDER'], safe_name)
    file.save(filepath)

    try:
        content = extract_pdf_content(filepath)
        return jsonify({
            'success': True,
            'filename': safe_name,
            'content': content
        })
    except Exception as e:
        return jsonify({'error': f'PDF 파싱 실패: {str(e)}'}), 500


@app.route('/generate', methods=['POST'])
def generate_approval():
    """내부결재 문서 HTML 생성"""
    data = request.json

    # 현재 날짜
    now = datetime.now()
    today = f"{now.year}. {now.month}. {now.day}."

    doc_data = {
        'org_name': data.get('org_name', '목련통합재가센터'),
        'org_sub': data.get('org_sub', '하나님의사랑을함께나누는'),
        'doc_type': '내부결재',
        'title': data.get('title', ''),
        'body': data.get('body', ''),
        'date': data.get('date', today),
        'drafter': data.get('drafter', ''),
        'drafter_position': data.get('drafter_position', '담당'),
        'reviewer': data.get('reviewer', ''),
        'reviewer_position': data.get('reviewer_position', '사무국장'),
        'approver': data.get('approver', ''),
        'approver_position': data.get('approver_position', '원장'),
        'doc_number': data.get('doc_number', ''),
        'department': data.get('department', ''),
        'receiver': data.get('receiver', ''),
        'attachments': data.get('attachments', ''),
        'phone': data.get('phone', '(055)736-3700'),
        'fax': data.get('fax', '(055)736-3701'),
        'address': data.get('address', '우53285 경상남도 거제시 거제면 거제남서로 3568'),
        'website': data.get('website', 'http://www.welfarefamily.co.kr'),
        'cooperation': data.get('cooperation', ''),
    }

    return jsonify({
        'success': True,
        'doc_data': doc_data
    })


# ============================================================
# 공단평가 (Evaluation Checklist)
# ============================================================

EVALUATION_FILE = os.path.join(DATA_DIR, 'evaluation_checklist.json')
EVAL_VERSIONS_FILE = os.path.join(DATA_DIR, 'evaluation_versions.json')


def _load_evaluation_checklist():
    """평가 체크리스트 데이터 로드"""
    if os.path.exists(EVALUATION_FILE):
        with open(EVALUATION_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return {}


def _save_evaluation_checklist(data):
    """평가 체크리스트 데이터 저장"""
    with open(EVALUATION_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


@app.route('/evaluation')
@login_required
def evaluation_page():
    """공단평가 페이지"""
    uid = session.get('user_id')
    perms = _get_user_permissions(uid)
    users = _load_users()
    eval_users = [u['name'] for u in users if u.get('active', True)]
    return render_template('evaluation.html',
                           user_name=session.get('user_name', ''),
                           user_role=session.get('user_role', ''),
                           user_perms=perms,
                           user_permissions=json.dumps(perms),
                           eval_users_json=json.dumps(eval_users))


@app.route('/api/evaluation/checklist')
@login_required
def api_evaluation_checklist():
    """평가 체크리스트 반환"""
    data = _load_evaluation_checklist()
    now_str = datetime.now().strftime('%Y-%m-%d %H:%M:%S.%f')
    # 각 카테고리에 _updatedAt 없으면 초기화
    for svc in data:
        for cat in data[svc]:
            if '_updatedAt' not in cat:
                cat['_updatedAt'] = now_str
    return jsonify({'success': True, 'checklist': data})


@app.route('/api/evaluation/checklist/<service>', methods=['GET'])
@login_required
def api_evaluation_checklist_service(service):
    """특정 사업의 평가 체크리스트 반환"""
    data = _load_evaluation_checklist()
    if service not in data:
        return jsonify({'success': False, 'error': '해당 사업의 체크리스트가 없습니다.'}), 404
    return jsonify({'success': True, 'service': service, 'categories': data[service]})


@app.route('/api/evaluation/users', methods=['GET'])
@login_required
def api_evaluation_users():
    """평가 담당자 지정용 사용자 목록 반환"""
    users = _load_users()
    active_users = [u['name'] for u in users if u.get('active', True)]
    return jsonify({'success': True, 'users': active_users})


@app.route('/api/evaluation/active_users', methods=['GET'])
@login_required
def api_evaluation_active_users():
    """현재 접속 중인 사용자 목록 반환"""
    _clean_active_users()
    names = list(_active_users.keys())
    return jsonify({'success': True, 'users': names, 'count': len(names)})


@app.route('/api/evaluation/save', methods=['POST'])
@login_required
def api_evaluation_save():
    """평가 체크리스트 결과 저장 (낙관적 잠금)"""
    body = request.json or {}
    service = body.get('service', '')
    category_idx = body.get('category_idx')
    items = body.get('items', [])
    client_updated_at = body.get('_updatedAt', '')

    data = _load_evaluation_checklist()
    if service not in data:
        return jsonify({'success': False, 'error': '해당 사업이 없습니다.'}), 400
    if category_idx is None or category_idx < 0 or category_idx >= len(data[service]):
        return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 400

    cat_data = data[service][category_idx]

    # ── 낙관적 잠금: 클라이언트가 보낸 _updatedAt과 서버의 현재 _updatedAt 비교
    server_updated_at = cat_data.get('_updatedAt', '')
    if client_updated_at and server_updated_at and client_updated_at != server_updated_at:
        return jsonify({
            'success': False,
            'error': '다른 사용자가 먼저 저장했습니다. 최신 데이터로 다시 불러옵니다.',
            'conflict': True,
            '_updatedAt': server_updated_at
        }), 409

    if category_idx is not None and 0 <= category_idx < len(data[service]):
        for updated in items:
            for i, item in enumerate(cat_data['items']):
                if item['id'] == updated.get('id'):
                    if 'result' in updated:
                        item['result'] = updated['result']
                    if 'remark' in updated:
                        item['remark'] = updated['remark']
                    if 'assignee' in updated:
                        item['assignee'] = updated.get('assignee', '')
                    if 'assignee2' in updated:
                        item['assignee2'] = updated.get('assignee2', '')
                    if 'feedback' in updated:
                        item['feedback'] = updated.get('feedback', '')
                    if 'score' in updated:
                        item['score'] = updated.get('score', 0)
                    if 'subChecks' in updated and updated['subChecks']:
                        item_sub = item.get('subChecks', [])
                        for j, sc_upd in enumerate(updated['subChecks']):
                            if j < len(item_sub):
                                if 'result' in sc_upd:
                                    item_sub[j]['result'] = sc_upd['result']
                                if 'remark' in sc_upd:
                                    item_sub[j]['remark'] = sc_upd.get('remark', '')
                                if 'assignee' in sc_upd:
                                    item_sub[j]['assignee'] = sc_upd.get('assignee', '')
                                if 'assignee2' in sc_upd:
                                    item_sub[j]['assignee2'] = sc_upd.get('assignee2', '')
                                if 'feedback' in sc_upd:
                                    item_sub[j]['feedback'] = sc_upd.get('feedback', '')
                                if 'score' in sc_upd:
                                    item_sub[j]['score'] = sc_upd.get('score', 0)
                    break
        if 'feedback' in body:
            cat_data['feedback'] = body.get('feedback', '')
    # ── 저장 성공 시 _updatedAt 갱신 ──
    new_updated_at = datetime.now().strftime('%Y-%m-%d %H:%M:%S.%f')
    cat_data['_updatedAt'] = new_updated_at
    _save_evaluation_checklist(data)
    return jsonify({'success': True, '_updatedAt': new_updated_at})


@app.route('/api/evaluation/reset', methods=['POST'])
@login_required
def api_evaluation_reset():
    """특정 사업의 체크리스트 결과 초기화"""
    body = request.json or {}
    service = body.get('service', '')

    data = _load_evaluation_checklist()
    if service not in data:
        return jsonify({'success': False, 'error': '해당 사업이 없습니다.'}), 400

    for cat in data[service]:
        for item in cat['items']:
            item['result'] = ''
            item['remark'] = ''
        cat['_updatedAt'] = datetime.now().strftime('%Y-%m-%d %H:%M:%S.%f')
    _save_evaluation_checklist(data)
    return jsonify({'success': True, 'message': f'{service} 체크리스트가 초기화되었습니다.'})


@app.route('/api/evaluation/export', methods=['POST'])
@login_required
def api_evaluation_export():
    """평가 체크리스트 결과를 텍스트로 내보내기"""
    body = request.json or {}
    service = body.get('service', '')
    evaluator = body.get('evaluator', '')
    evaluation_date = body.get('evaluation_date', '')

    data = _load_evaluation_checklist()
    if service not in data:
        return jsonify({'success': False, 'error': '해당 사업이 없습니다.'}), 400

    now = datetime.now()
    date_str = evaluation_date or f"{now.year}. {now.month}. {now.day}."
    svc_name = SERVICES.get(service, {}).get('name', service)

    lines = []
    lines.append("=" * 60)
    lines.append(f"           2026년 공단평가 체크리스트")
    lines.append(f"           사업: {svc_name}")
    lines.append(f"           평가일: {date_str}")
    lines.append(f"           평가자: {evaluator or session.get('user_name', '')}")
    lines.append("=" * 60)
    lines.append("")

    yes_count = 0
    no_count = 0
    na_count = 0
    total = 0
    total_score = 0
    earned_score = 0

    for cat in data[service]:
        lines.append(f"■ {cat['category']}")
        lines.append("-" * 60)
        for item in cat['items']:
            name = item.get('name', '')
            score = item.get('score', 0)
            sub_checks = item.get('subChecks', [])

            if sub_checks:
                total_score += score
                lines.append(f"  {name} [{score}점]")
                lines.append(f"    → {item['check']}")
                for si, sc in enumerate(sub_checks):
                    sc_result = sc.get('result', '')
                    sc_score = sc.get('score', 0)
                    result_label = {'Y': 'Y (충족)', 'N': 'N (미충족)', 'NA': 'N/A (해당없음)', '': ''}.get(sc_result, '')
                    if sc_result == 'Y':
                        yes_count += 1
                        earned_score += sc_score
                    elif sc_result == 'N': no_count += 1
                    elif sc_result == 'NA': na_count += 1
                    total += 1
                    remark = sc.get('remark', '')
                    remark_str = f" → {remark}" if remark else ""
                    lines.append(f"       {si+1}) [{result_label}] {sc['text']} ({sc_score}점){remark_str}")
            else:
                result = item.get('result', '')
                total_score += score
                result_label = {'Y': 'Y (충족)', 'N': 'N (미충족)', 'NA': 'N/A (해당없음)', '': ''}.get(result, '')
                if result == 'Y':
                    yes_count += 1
                    earned_score += score
                elif result == 'N': no_count += 1
                elif result == 'NA': na_count += 1
                total += 1
                remark = item.get('remark', '')
                remark_str = f" → {remark}" if remark else ""
                score_str = f" [{score}점]" if score else ""
                lines.append(f"  {name}{score_str}")
                lines.append(f"    → [{result_label}] {item['check']}{remark_str}")
            lines.append("")

    lines.append("=" * 60)
    lines.append(f"  결과 요약")
    lines.append(f"  총 문항: {total}개")
    lines.append(f"  충족(Y): {yes_count}개 ({yes_count/total*100:.1f}%)" if total else "  총 문항: 0개")
    lines.append(f"  미충족(N): {no_count}개 ({no_count/total*100:.1f}%)" if total else "")
    lines.append(f"  해당없음(NA): {na_count}개 ({na_count/total*100:.1f}%)" if total else "")
    lines.append(f"  총점: {total_score}점 | 획득 점수: {earned_score}점 ({earned_score/total_score*100:.1f}%)" if total_score else "")
    lines.append(f"  충족률(문항): {yes_count/total*100:.1f}%" if total else "")
    # 등급 계산
    if total_score > 0:
        score_pct = earned_score / total_score * 100
        if score_pct >= 90:
            grade = 'A (90점 이상 - 우수)'
        elif score_pct >= 80:
            grade = 'B (80점 이상 90점 미만 - 양호)'
        elif score_pct >= 70:
            grade = 'C (70점 이상 80점 미만 - 보통)'
        elif score_pct >= 60:
            grade = 'D (60점 이상 70점 미만 - 미흡)'
        else:
            grade = 'E (60점 미만 - 매우 미흡)'
        lines.append(f"  등급: {grade}")
    lines.append("=" * 60)

    text = '\n'.join(lines)
    return jsonify({'success': True, 'text': text, 'filename': f'공단평가_{svc_name}_{now.strftime("%Y%m%d")}.txt'})


# ─── 평가 버전 관리 API ────────────────────────────────

def _load_eval_versions():
    if os.path.exists(EVAL_VERSIONS_FILE):
        with open(EVAL_VERSIONS_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return {}

def _save_eval_versions(data):
    with open(EVAL_VERSIONS_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


@app.route('/api/evaluation/versions/<service>', methods=['GET'])
@login_required
def api_eval_versions_list(service):
    """저장된 평가 버전 목록 반환"""
    versions = _load_eval_versions()
    svc_versions = versions.get(service, [])
    return jsonify({'success': True, 'versions': svc_versions})


@app.route('/api/evaluation/versions/save', methods=['POST'])
@login_required
def api_eval_versions_save():
    """현재 체크리스트 상태를 버전으로 저장"""
    body = request.json or {}
    service = body.get('service', '')
    version_name = body.get('name', '').strip()
    if not service or not version_name:
        return jsonify({'success': False, 'error': '사업과 버전명을 입력하세요.'}), 400

    checklist = _load_evaluation_checklist()
    if service not in checklist:
        return jsonify({'success': False, 'error': '해당 사업이 없습니다.'}), 400

    now = datetime.now()
    version_id = now.strftime('%Y%m%d_%H%M%S')
    # 스냅샷에 현재 _updatedAt 포함
    snapshot_data = json.loads(json.dumps(checklist[service]))
    for cat in snapshot_data:
        cat['_updatedAt'] = now.strftime('%Y-%m-%d %H:%M:%S.%f')
    snapshot = {
        'id': version_id,
        'name': version_name,
        'created_at': now.strftime('%Y-%m-%d %H:%M'),
        'evaluator': body.get('evaluator', ''),
        'data': snapshot_data
    }

    versions = _load_eval_versions()
    if service not in versions:
        versions[service] = []
    versions[service].insert(0, snapshot)
    _save_eval_versions(versions)

    return jsonify({'success': True, 'version': {'id': version_id, 'name': version_name, 'created_at': snapshot['created_at']}})


@app.route('/api/evaluation/versions/load', methods=['POST'])
@login_required
def api_eval_versions_load():
    """저장된 버전 불러오기"""
    body = request.json or {}
    service = body.get('service', '')
    version_id = body.get('version_id', '')
    if not service or not version_id:
        return jsonify({'success': False, 'error': '사업과 버전ID를 지정하세요.'}), 400

    versions = _load_eval_versions()
    svc_versions = versions.get(service, [])
    target = next((v for v in svc_versions if v['id'] == version_id), None)
    if not target:
        return jsonify({'success': False, 'error': '해당 버전을 찾을 수 없습니다.'}), 404

    # Restore checklist from version
    checklist = _load_evaluation_checklist()
    checklist[service] = target['data']
    # 버전 복원 시 _updatedAt 초기화 (충돌 방지)
    now_str = datetime.now().strftime('%Y-%m-%d %H:%M:%S.%f')
    for cat in checklist[service]:
        cat['_updatedAt'] = now_str
    _save_evaluation_checklist(checklist)

    return jsonify({'success': True, 'message': f'"{target["name"]}" 버전을 불러왔습니다.'})


@app.route('/api/evaluation/versions/delete', methods=['POST'])
@login_required
def api_eval_versions_delete():
    """저장된 버전 삭제"""
    body = request.json or {}
    service = body.get('service', '')
    version_id = body.get('version_id', '')
    if not service or not version_id:
        return jsonify({'success': False, 'error': '사업과 버전ID를 지정하세요.'}), 400

    versions = _load_eval_versions()
    if service in versions:
        versions[service] = [v for v in versions[service] if v['id'] != version_id]
    _save_eval_versions(versions)

    return jsonify({'success': True, 'message': '버전이 삭제되었습니다.'})


# ─── 평가 항목 편집/삭제 API (관리자 전용) ─────────────

def _require_admin():
    """관리자 권한 확인, 실패 시 403 JSON 반환"""
    if session.get('user_role') != 'admin':
        return jsonify({'success': False, 'error': '관리자 권한이 필요합니다.'}), 403


@app.route('/api/evaluation/checklist/item', methods=['POST', 'PUT'])
@login_required
def api_eval_item():
    """평가 항목 추가/수정 (관리자 전용)"""
    admin_check = _require_admin()
    if admin_check: return admin_check
    body = request.json or {}

    if request.method == 'POST':
        # ── 메인 항목 추가 ──
        service = body.get('service', '')
        category_idx = body.get('category_idx')
        name = body.get('name', '').strip()
        check = body.get('check', '').strip()
        score = body.get('score')
        badge = body.get('badge', [])

        if not name:
            return jsonify({'success': False, 'error': '항목명을 입력하세요.'}), 400

        data = _load_evaluation_checklist()
        if service not in data:
            return jsonify({'success': False, 'error': '해당 사업이 없습니다.'}), 400
        if category_idx is None or category_idx < 0 or category_idx >= len(data[service]):
            return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 400

        cat = data[service][category_idx]

        # 고유 ID 생성
        import uuid
        new_id = f"item_{uuid.uuid4().hex[:8]}"

        new_item = {
            'id': new_id,
            'name': name,
            'check': check or '',
            'score': int(score) if score is not None else 0,
            'badge': badge if isinstance(badge, list) else ([badge] if badge else []),
            'result': '',
            'remark': '',
            'assignee': '',
            'assignee2': '',
            'feedback': '',
            'subChecks': []
        }
        cat['items'].append(new_item)
        cat['_updatedAt'] = datetime.now().strftime('%Y-%m-%d %H:%M:%S.%f')
        _save_evaluation_checklist(data)
        return jsonify({'success': True, 'message': '항목이 추가되었습니다.', 'item': new_item})

    else:
        # ── 메인 항목 수정 (기존 PUT 로직) ──
        service = body.get('service', '')
        category_idx = body.get('category_idx')
        item_id = body.get('item_id', '')
        name = body.get('name', '').strip()
        check = body.get('check', '').strip()
        score = body.get('score')

        data = _load_evaluation_checklist()
        if service not in data:
            return jsonify({'success': False, 'error': '해당 사업이 없습니다.'}), 400
        if category_idx is None or category_idx < 0 or category_idx >= len(data[service]):
            return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 400

        cat = data[service][category_idx]
        item = next((it for it in cat['items'] if it['id'] == item_id), None)
        if not item:
            return jsonify({'success': False, 'error': '항목을 찾을 수 없습니다.'}), 404

        if name:
            item['name'] = name
        if check:
            item['check'] = check
        if score is not None:
            item['score'] = int(score)
        if 'badge' in body:
            badge_val = body.get('badge', [])
            item['badge'] = badge_val if isinstance(badge_val, list) else ([badge_val] if badge_val else [])

        cat['_updatedAt'] = datetime.now().strftime('%Y-%m-%d %H:%M:%S.%f')
        _save_evaluation_checklist(data)
        return jsonify({'success': True, 'message': '항목이 수정되었습니다.'})


@app.route('/api/evaluation/checklist/subitem', methods=['POST', 'PUT'])
@login_required
def api_eval_subitem():
    """세부항목 추가/수정 (관리자 전용)"""
    admin_check = _require_admin()
    if admin_check: return admin_check
    body = request.json or {}

    if request.method == 'POST':
        # ── 세부항목 추가 ──
        service = body.get('service', '')
        category_idx = body.get('category_idx')
        item_id = body.get('item_id', '')
        text = body.get('text', '').strip()
        score = body.get('score', 0)

        if not text:
            return jsonify({'success': False, 'error': '세부항목 내용을 입력하세요.'}), 400

        data = _load_evaluation_checklist()
        if service not in data:
            return jsonify({'success': False, 'error': '해당 사업이 없습니다.'}), 400
        if category_idx is None or category_idx < 0 or category_idx >= len(data[service]):
            return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 400

        cat = data[service][category_idx]
        item = next((it for it in cat['items'] if it['id'] == item_id), None)
        if not item:
            return jsonify({'success': False, 'error': '항목을 찾을 수 없습니다.'}), 404

        if 'subChecks' not in item:
            item['subChecks'] = []

        badge = body.get('badge', [])
        new_sub = {
            'text': text,
            'score': int(score) if score else 0,
            'badge': badge if isinstance(badge, list) else ([badge] if badge else []),
            'result': '',
            'remark': '',
            'assignee': '',
            'assignee2': '',
            'feedback': ''
        }
        item['subChecks'].append(new_sub)
        cat['_updatedAt'] = datetime.now().strftime('%Y-%m-%d %H:%M:%S.%f')
        _save_evaluation_checklist(data)
        return jsonify({'success': True, 'message': '세부항목이 추가되었습니다.', 'new_score': item['score']})

    else:
        # ── 세부항목 수정 ──
        service = body.get('service', '')
        category_idx = body.get('category_idx')
        item_id = body.get('item_id', '')
        sub_idx = body.get('sub_idx')
        text = body.get('text', '').strip()
        score = body.get('score')

        data = _load_evaluation_checklist()
        if service not in data:
            return jsonify({'success': False, 'error': '해당 사업이 없습니다.'}), 400
        if category_idx is None or category_idx < 0 or category_idx >= len(data[service]):
            return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 400

        cat = data[service][category_idx]
        item = next((it for it in cat['items'] if it['id'] == item_id), None)
        if not item or not item.get('subChecks'):
            return jsonify({'success': False, 'error': '항목을 찾을 수 없습니다.'}), 404
        if sub_idx is None or sub_idx < 0 or sub_idx >= len(item['subChecks']):
            return jsonify({'success': False, 'error': '세부항목을 찾을 수 없습니다.'}), 404

        sc = item['subChecks'][sub_idx]
        if text:
            sc['text'] = text
        if score is not None:
            sc['score'] = int(score)
        if 'badge' in body:
            badge_val = body.get('badge', [])
            sc['badge'] = badge_val if isinstance(badge_val, list) else ([badge_val] if badge_val else [])

        cat['_updatedAt'] = datetime.now().strftime('%Y-%m-%d %H:%M:%S.%f')
        _save_evaluation_checklist(data)
        return jsonify({'success': True, 'message': '세부항목이 수정되었습니다.'})


@app.route('/api/evaluation/checklist/item', methods=['DELETE'])
@login_required
def api_eval_delete_item():
    """평가 항목 삭제 (관리자 전용)"""
    admin_check = _require_admin()
    if admin_check: return admin_check
    body = request.json or {}
    service = body.get('service', '')
    category_idx = body.get('category_idx')
    item_id = body.get('item_id', '')

    data = _load_evaluation_checklist()
    if service not in data:
        return jsonify({'success': False, 'error': '해당 사업이 없습니다.'}), 400
    if category_idx is None or category_idx < 0 or category_idx >= len(data[service]):
        return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 400

    cat = data[service][category_idx]
    before = len(cat['items'])
    cat['items'] = [it for it in cat['items'] if it['id'] != item_id]
    if len(cat['items']) == before:
        return jsonify({'success': False, 'error': '항목을 찾을 수 없습니다.'}), 404

    cat['_updatedAt'] = datetime.now().strftime('%Y-%m-%d %H:%M:%S.%f')
    _save_evaluation_checklist(data)
    return jsonify({'success': True, 'message': '항목이 삭제되었습니다.'})


@app.route('/api/evaluation/checklist/subitem', methods=['DELETE'])
@login_required
def api_eval_delete_subitem():
    """세부항목 삭제 (관리자 전용)"""
    admin_check = _require_admin()
    if admin_check: return admin_check
    body = request.json or {}
    service = body.get('service', '')
    category_idx = body.get('category_idx')
    item_id = body.get('item_id', '')
    sub_idx = body.get('sub_idx')

    data = _load_evaluation_checklist()
    if service not in data:
        return jsonify({'success': False, 'error': '해당 사업이 없습니다.'}), 400
    if category_idx is None or category_idx < 0 or category_idx >= len(data[service]):
        return jsonify({'success': False, 'error': '카테고리를 찾을 수 없습니다.'}), 400

    cat = data[service][category_idx]
    item = next((it for it in cat['items'] if it['id'] == item_id), None)
    if not item or not item.get('subChecks'):
        return jsonify({'success': False, 'error': '항목을 찾을 수 없습니다.'}), 404
    if sub_idx is None or sub_idx < 0 or sub_idx >= len(item['subChecks']):
        return jsonify({'success': False, 'error': '세부항목을 찾을 수 없습니다.'}), 404

    deleted = item['subChecks'].pop(sub_idx)

    cat['_updatedAt'] = datetime.now().strftime('%Y-%m-%d %H:%M:%S.%f')
    _save_evaluation_checklist(data)
    return jsonify({'success': True, 'message': f'세부항목이 삭제되었습니다.'})


# ============================================================
# PDF 생성 API (Playwright - 실제 Chromium 렌더링)
# ============================================================
import asyncio
import os as _os
import base64 as _b64
from playwright.async_api import async_playwright

# Playwright 브라우저 경로 설정 (SYSTEM 계정 대응)
_PLAYWRIGHT_BROWSERS = _os.environ.get('PLAYWRIGHT_BROWSERS_PATH', '')
if not _PLAYWRIGHT_BROWSERS:
    # 설치된 브라우저 경로 직접 지정
    _candidates = [
        _os.path.join(_os.environ.get('USERPROFILE', ''), 'AppData', 'Local', 'ms-playwright'),
        r'C:\Users\MR-K\AppData\Local\ms-playwright',
    ]
    for _c in _candidates:
        if _os.path.isdir(_c):
            _os.environ['PLAYWRIGHT_BROWSERS_PATH'] = _c
            break

_STATIC_DIR = _os.path.join(_os.path.dirname(__file__), 'static')

def _embed_images(html):
    """src='/static/img/...' 를 base64 data URI로 변환"""
    def _replace_src(match):
        path = match.group(1)
        # 절대/상대 경로 처리
        if path.startswith('/static/'):
            filepath = _os.path.join(_os.path.dirname(__file__), path.lstrip('/'))
        elif path.startswith('static/'):
            filepath = _os.path.join(_os.path.dirname(__file__), path)
        else:
            return match.group(0)  # 외부 URL은 그대로
        if not _os.path.isfile(filepath):
            return match.group(0)
        with open(filepath, 'rb') as f:
            data = _b64.b64encode(f.read()).decode()
        ext = _os.path.splitext(filepath)[1].lower()
        mime_map = {'.svg': 'image/svg+xml', '.png': 'image/png',
                     '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
                     '.gif': 'image/gif', '.webp': 'image/webp'}
        mime = mime_map.get(ext, 'image/png')
        return f'src="data:{mime};base64,{data}"'
    return re.sub(r'src="(/static/[^"]+)"', _replace_src, html)

@app.route('/api/pdf/generate', methods=['POST'])
@login_required
def api_pdf_generate():
    """HTML을 실제 Chromium으로 렌더링하여 PDF 생성"""
    data = request.get_json(force=True) or {}
    html_content = data.get('html', '')
    if not html_content:
        return jsonify({'success': False, 'error': 'HTML 내용이 없습니다.'}), 400

    settings = data.get('settings', {})
    page_size = settings.get('pageSize', 'A4')
    orientation = settings.get('orientation', 'portrait')
    show_page_num = settings.get('showPageNum', True)
    page_num_bottom = settings.get('pageNumBottom', 5)  # mm
    margin = settings.get('margin', {})

    # 페이지 번호 숨김 처리
    if not show_page_num:
        html_content = re.sub(
            r'<div class="(?:rpt-page-num|bp-page-num)"[^>]*>.*?</div>',
            '', html_content, flags=re.DOTALL
        )

    # 이미지 경로 → base64 data URI 변환 (Playwright에서 로컬 파일 접근)
    html_content = _embed_images(html_content)

    # 인쇄용 전체 HTML 구성
    full_html = f'''<!DOCTYPE html>
<html lang="ko">
<head><meta charset="UTF-8">
<style>
  @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@300;400;500;700;900&display=swap');
  @page {{ size: {page_size} {'landscape' if orientation == 'landscape' else 'portrait'};
          margin: {margin.get('top',10)}mm {margin.get('right',10)}mm {margin.get('bottom',10)}mm {margin.get('left',10)}mm; }}
  * {{ box-sizing: border-box; }}
  html, body {{ margin: 0; padding: 0; background: #fff; font-family: 'Noto Sans KR', 'Malgun Gothic', 'Dotum', sans-serif; }}
  #bp-preview-scaler, #fd-preview-scaler {{ gap: 0 !important; background: #fff !important; }}
  .bp-page {{ width: 21cm; min-height: 29.7cm; height: auto; position: relative; overflow: visible;
              box-sizing: border-box; background: #fff; box-shadow: none !important; }}
  .bp-page-num {{ position: absolute; bottom: {page_num_bottom}mm; left: 0; right: 0;
                  text-align: center; font-size: 8.5pt; color: #555; }}
  .bp-item-block {{ break-inside: avoid-page; page-break-inside: avoid; }}
  .bp-keep-section {{ break-inside: avoid-page; page-break-inside: avoid; }}
  table {{ border-collapse: collapse; }}
  .bp-page, .fd-page-wrap, .rpt-preview-page-wrap {{ box-shadow: none !important; }}
  #bp-preview-scaler, #fd-preview-scaler, #bizplanPreview, #foundationPreview,
  #gianserPreviewArea, #reportPreview, .preview-container, .bp-page,
  #bizplanPreviewSection, #foundationPreviewSection, body, html {{ background: #fff !important; }}
</style></head>
<body>{html_content}</body>
</html>'''

    def _render():
        return asyncio.run(_playwright_pdf(full_html, page_size, orientation))

    try:
        pdf_bytes = _render()
        filename = f'document_{datetime.now().strftime("%Y%m%d_%H%M%S")}.pdf'
        return Response(
            pdf_bytes,
            mimetype='application/pdf',
            headers={'Content-Disposition': f'attachment; filename="{filename}"'}
        )
    except Exception as e:
        return jsonify({'success': False, 'error': f'PDF 생성 실패: {str(e)}'}), 500


async def _playwright_pdf(html, page_size='A4', orientation='portrait'):
    """Playwright로 HTML을 PDF로 변환"""
    # Chromium 실행 파일 직접 지정 (서비스 계정 대응)
    import glob as _glob
    _browser_path = None
    # 여러 경로에서 chromium 실행 파일 탐색
    for _base in [
        r'C:\Users\MR-K\AppData\Local\ms-playwright',
        _os.path.join(_os.environ.get('USERPROFILE', ''), 'AppData', 'Local', 'ms-playwright'),
    ]:
        _found = _glob.glob(_os.path.join(_base, 'chromium-*', 'chrome-win64', 'chrome.exe'))
        if _found:
            _browser_path = _found[0]
            break

    async with async_playwright() as p:
        launch_args = {'headless': True}
        if _browser_path:
            launch_args['executable_path'] = _browser_path
        browser = await p.chromium.launch(**launch_args)
        page = await browser.new_page()
        await page.set_content(html, wait_until='networkidle')
        await page.wait_for_timeout(500)
        pdf_bytes = await page.pdf(
            format=page_size,
            landscape=(orientation == 'landscape'),
            print_background=True,
            prefer_css_page_size=True
        )
        await browser.close()
        return pdf_bytes


if __name__ == '__main__':
    app.run(debug=False, host='0.0.0.0', port=5000)

