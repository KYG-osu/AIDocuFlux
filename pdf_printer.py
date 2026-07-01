"""
AIDocuFlux PDF Printer Module
Cube.Pdf (CubePDF Utility) 참고 기반 인쇄/PDF 생성 기능

주요 기능 (Cube.Pdf 참조):
- 서버사이드 HTML → PDF 변환 (Ghostscript 컨셉: 가상 프린터)
- PDF 병합 (Merge)
- PDF 분할/페이지 추출 (Split/Extract)
- PDF 메타데이터 관리 (Title, Author, Subject, Keywords)
- PDF 페이지 조작 (회전, 삭제, 순서 변경)
- PDF 암호화 (암호 설정)
- PDF 페이지 정보 조회
"""

import os
import uuid
import io
import base64
from datetime import datetime
from werkzeug.utils import secure_filename
import fitz  # PyMuPDF


# ============================================================
# 상수
# ============================================================
A4_WIDTH = 595.28   # A4 가로 (points)
A4_HEIGHT = 841.89  # A4 세로 (points)
MM_TO_PT = 2.83464566929  # 1mm to points

# 용지 크기 정의 (Cube.Pdf Paper enum 참조)
PAPER_SIZES = {
    'A4':          (595.28, 841.89),
    'A3':          (841.89, 1190.55),
    'A5':          (420.94, 595.28),
    'B4':          (728.50, 1031.81),
    'B5':          (515.91, 728.50),
    'Letter':      (612.00, 792.00),
    'Legal':       (612.00, 1008.00),
    'Executive':   (522.00, 756.00),
}


# ============================================================
# PDF 생성 (HTML → PDF)
# Cube.Pdf 참조: PdfConverter + Ghostscript
# ============================================================
def html_to_pdf(html_content, output_path=None, metadata=None, page_size='A4',
                margin_left=25, margin_right=20, margin_top=30, margin_bottom=17,
                orientation='portrait', encryption=None):
    """
    HTML 내용을 PDF로 변환 (서버사이드)
    
    Cube.Pdf 참조:
    - PdfConverter: PostScript → PDF 변환
    - Paper, Orientation, ColorMode 설정
    
    Args:
        html_content: HTML 문자열
        output_path: 저장 경로 (None이면 BytesIO 반환)
        metadata: {'title': '', 'author': '', 'subject': '', 'keywords': '', 'creator': ''}
        page_size: 용지 크기 ('A4', 'A3', 'Letter' 등)
        margin_*: 여백 (mm 단위)
        orientation: 'portrait' 또는 'landscape'
        encryption: {'owner_password': '', 'user_password': '', 'permissions': int}
    
    Returns:
        bytes 또는 저장된 파일 경로
    """
    import re
    
    doc = fitz.open()
    
    # 용지 크기 설정
    width, height = PAPER_SIZES.get(page_size, PAPER_SIZES['A4'])
    if orientation == 'landscape':
        width, height = height, width
    
    # 여백 계산 (mm → pt)
    ml = margin_left * MM_TO_PT
    mr = margin_right * MM_TO_PT
    mt = margin_top * MM_TO_PT
    mb = margin_bottom * MM_TO_PT
    
    # HTML → 구조화된 텍스트 블록으로 파싱
    html = html_content
    
    # HTML 엔티티 디코딩
    html = re.sub(r'&nbsp;', ' ', html)
    html = re.sub(r'&amp;', '&', html)
    html = re.sub(r'&lt;', '<', html)
    html = re.sub(r'&gt;', '>', html)
    html = re.sub(r'&quot;', '"', html)
    
    # <br> → 줄바꿈
    html = re.sub(r'<br\s*/?>', '\n', html)
    
    # <div>, <p>, <h1>-<h6>, <tr> → 앞뒤 줄바꿈
    html = re.sub(r'</?(?:div|p|h[1-6]|tr|section|article|li)[^>]*>', '\n', html)
    
    # <td>, <th> → 구분자
    html = re.sub(r'</t[dh]>', ' | ', html)
    html = re.sub(r'<t[dh][^>]*>', '', html)
    
    # 나머지 태그 제거
    html = re.sub(r'<[^>]+>', '', html)
    
    # 연속 공백/줄바꿈 정리
    html = re.sub(r'[ \t]+', ' ', html)
    html = re.sub(r'\n{3,}', '\n\n', html)
    html = html.strip()
    
    if not html or len(html) < 10:
        # 내용이 너무 짧으면 오류
        raise ValueError('변환할 내용이 충분하지 않습니다.')
    
    # 폰트 설정 (한글 지원 폰트 찾기)
    font_name = _find_korean_font(doc)
    
    # 여러 페이지에 걸쳐 텍스트 삽입
    current_page = doc.new_page(width=width, height=height)
    text_rect = fitz.Rect(ml, mt, width - mr, height - mb)
    
    # 텍스트를 페이지에 맞춰 삽입
    _insert_text_across_pages(doc, current_page, html, text_rect, font_name, 11,
                              width, height, mt, mb)
    
    # 메타데이터 설정 (Cube.Pdf 참조: Metadata)
    if metadata:
        doc.set_metadata({
            'title': metadata.get('title', ''),
            'author': metadata.get('author', 'AIDocuFlux'),
            'subject': metadata.get('subject', ''),
            'keywords': metadata.get('keywords', ''),
            'creator': metadata.get('creator', 'AIDocuFlux PDF Printer'),
            'producer': 'AIDocuFlux (PyMuPDF)',
        })
    else:
        doc.set_metadata({
            'creator': 'AIDocuFlux PDF Printer',
            'producer': 'AIDocuFlux (PyMuPDF)',
        })
    
    # 암호화 설정 (Cube.Pdf 참조: Encryption)
    if encryption:
        owner_pw = encryption.get('owner_password', '')
        user_pw = encryption.get('user_password', '')
        perms = encryption.get('permissions', 
            fitz.PDF_PERM_PRINT | fitz.PDF_PERM_COPY | fitz.PDF_PERM_ANNOTATE)
        
        if owner_pw:
            doc.save(
                output_path or io.BytesIO(),
                encryption=fitz.PDF_ENCRYPT_AES_256,
                owner_pw=owner_pw,
                user_pw=user_pw or owner_pw,
                permissions=perms,
            )
        else:
            _save_doc(doc, output_path)
    else:
        _save_doc(doc, output_path)
    
    return _finalize(doc, output_path)


def html_batch_to_pdf(html_pages, output_path=None, metadata=None, page_size='A4',
                      margin_left=25, margin_right=20, margin_top=30, margin_bottom=17,
                      encryption=None):
    """
    여러 HTML 페이지를 하나의 PDF로 변환 (배치 인쇄)
    
    Cube.Pdf 참조: DocumentWriter.Add() - 여러 페이지 추가
    
    Args:
        html_pages: HTML 문자열 리스트
        기타 인자: html_to_pdf 참조
    """
    doc = fitz.open()
    
    width, height = PAPER_SIZES.get(page_size, PAPER_SIZES['A4'])
    ml = margin_left * MM_TO_PT
    mr = margin_right * MM_TO_PT
    mt = margin_top * MM_TO_PT
    mb = margin_bottom * MM_TO_PT
    text_rect = fitz.Rect(ml, mt, width - mr, height - mb)
    
    import re
    
    for html_content in html_pages:
        page = doc.new_page(width=width, height=height)
        text = re.sub(r'<[^>]+>', '', html_content)
        text = re.sub(r'&nbsp;', ' ', text)
        text = re.sub(r'&amp;', '&', text)
        text = re.sub(r'&lt;', '<', text)
        text = re.sub(r'&gt;', '>', text)
        text = text.strip()
        
        page.insert_textbox(text_rect, text, fontname='ko', fontsize=11)
    
    if metadata:
        doc.set_metadata({
            'title': metadata.get('title', ''),
            'author': metadata.get('author', 'AIDocuFlux'),
            'subject': metadata.get('subject', ''),
            'keywords': metadata.get('keywords', ''),
            'creator': metadata.get('creator', 'AIDocuFlux PDF Printer'),
        })
    
    if encryption:
        owner_pw = encryption.get('owner_password', '')
        user_pw = encryption.get('user_password', '')
        perms = encryption.get('permissions', fitz.PDF_PERM_PRINT | fitz.PDF_PERM_COPY)
        doc.save(output_path or io.BytesIO(),
                 encryption=fitz.PDF_ENCRYPT_AES_256,
                 owner_pw=owner_pw,
                 user_pw=user_pw or owner_pw,
                 permissions=perms)
    else:
        _save_doc(doc, output_path)
    
    return _finalize(doc, output_path)


# ============================================================
# PDF 병합 (Merge)
# Cube.Pdf 참조: DocumentWriter.Add(), Page.Merge()
# ============================================================
def merge_pdfs(pdf_paths, output_path=None, metadata=None, encryption=None,
               remove_after_merge=False):
    """
    여러 PDF 파일을 하나로 병합
    
    Cube.Pdf 참조:
    - CubePDF Page: 파일 기반 병합
    - DocumentWriter.Add(src.Pages[0], src)
    
    Args:
        pdf_paths: PDF 파일 경로 리스트
        output_path: 출력 경로
        metadata: 메타데이터 dict
        encryption: 암호화 설정
        remove_after_merge: 병합 후 원본 삭제 여부
    """
    merged = fitz.open()
    
    for path in pdf_paths:
        if not os.path.exists(path):
            continue
        src = fitz.open(path)
        merged.insert_pdf(src)
        src.close()
    
    if metadata:
        merged.set_metadata({
            'title': metadata.get('title', '병합 문서'),
            'author': metadata.get('author', 'AIDocuFlux'),
            'subject': metadata.get('subject', ''),
            'keywords': metadata.get('keywords', ''),
            'creator': metadata.get('creator', 'AIDocuFlux PDF Merge'),
        })
    
    if encryption:
        owner_pw = encryption.get('owner_password', '')
        user_pw = encryption.get('user_password', '')
        perms = encryption.get('permissions', fitz.PDF_PERM_PRINT | fitz.PDF_PERM_COPY)
        merged.save(output_path or io.BytesIO(),
                    encryption=fitz.PDF_ENCRYPT_AES_256,
                    owner_pw=owner_pw,
                    user_pw=user_pw or owner_pw,
                    permissions=perms)
    else:
        _save_doc(merged, output_path)
    
    result = _finalize(merged, output_path)
    
    if remove_after_merge:
        for path in pdf_paths:
            try:
                os.remove(path)
            except OSError:
                pass
    
    return result


# ============================================================
# PDF 페이지 추출 (Extract)
# Cube.Pdf 참조: 페이지 추출 기능
# ============================================================
def extract_pages(pdf_path, page_numbers, output_path=None, metadata=None):
    """
    PDF에서 특정 페이지만 추출하여 새 PDF 생성
    
    Args:
        pdf_path: 원본 PDF 경로
        page_numbers: 추출할 페이지 번호 리스트 (1-based)
        output_path: 출력 경로
        metadata: 메타데이터
    """
    src = fitz.open(pdf_path)
    dst = fitz.open()
    
    for num in page_numbers:
        if 1 <= num <= len(src):
            dst.insert_pdf(src, from_page=num-1, to_page=num-1)
    
    src.close()
    
    if metadata:
        dst.set_metadata(metadata)
    
    _save_doc(dst, output_path)
    return _finalize(dst, output_path)


# ============================================================
# PDF 페이지 삭제 (Delete)
# Cube.Pdf 참조: Remove pages
# ============================================================
def delete_pages(pdf_path, page_numbers, output_path=None):
    """
    PDF에서 특정 페이지 삭제
    
    Args:
        pdf_path: 원본 PDF 경로
        page_numbers: 삭제할 페이지 번호 리스트 (1-based)
        output_path: 출력 경로
    """
    src = fitz.open(pdf_path)
    
    # 삭제할 페이지 인덱스 (0-based, 역순 정렬)
    delete_indices = sorted([n-1 for n in page_numbers if 1 <= n <= len(src)], reverse=True)
    
    for idx in delete_indices:
        src.delete_page(idx)
    
    _save_doc(src, output_path)
    return _finalize(src, output_path)


# ============================================================
# PDF 페이지 회전 (Rotate)
# Cube.Pdf 참조: Rotate pages
# ============================================================
def rotate_pages(pdf_path, rotation, page_numbers=None, output_path=None):
    """
    PDF 페이지 회전
    
    Args:
        pdf_path: PDF 경로
        rotation: 회전 각도 (0, 90, 180, 270)
        page_numbers: 회전할 페이지 (None이면 전체)
        output_path: 출력 경로
    """
    src = fitz.open(pdf_path)
    
    pages = page_numbers if page_numbers else list(range(1, len(src) + 1))
    for num in pages:
        if 1 <= num <= len(src):
            src[num-1].set_rotation(rotation)
    
    _save_doc(src, output_path)
    return _finalize(src, output_path)


# ============================================================
# PDF 페이지 순서 변경 (Reorder)
# Cube.Pdf 참조: Move pages (순서 변경)
# ============================================================
def reorder_pages(pdf_path, new_order, output_path=None):
    """
    PDF 페이지 순서 재배열
    
    Args:
        pdf_path: PDF 경로
        new_order: 새 페이지 순서 (1-based 인덱스 리스트)
        output_path: 출력 경로
    """
    src = fitz.open(pdf_path)
    dst = fitz.open()
    
    for num in new_order:
        if 1 <= num <= len(src):
            dst.insert_pdf(src, from_page=num-1, to_page=num-1)
    
    src.close()
    
    _save_doc(dst, output_path)
    return _finalize(dst, output_path)


# ============================================================
# PDF 메타데이터 관리
# Cube.Pdf 참조: Metadata (version, title, author, subject, keywords, creator)
# ============================================================
def get_pdf_metadata(pdf_path):
    """PDF 메타데이터 조회"""
    doc = fitz.open(pdf_path)
    meta = doc.metadata
    info = {
        'title': meta.get('title', ''),
        'author': meta.get('author', ''),
        'subject': meta.get('subject', ''),
        'keywords': meta.get('keywords', ''),
        'creator': meta.get('creator', ''),
        'producer': meta.get('producer', ''),
        'format': meta.get('format', ''),
        'page_count': len(doc),
        'file_size': os.path.getsize(pdf_path) if os.path.exists(pdf_path) else 0,
        'encrypted': doc.is_encrypted,
    }
    doc.close()
    return info


def set_pdf_metadata(pdf_path, metadata, output_path=None):
    """PDF 메타데이터 설정"""
    doc = fitz.open(pdf_path)
    doc.set_metadata({
        'title': metadata.get('title', ''),
        'author': metadata.get('author', ''),
        'subject': metadata.get('subject', ''),
        'keywords': metadata.get('keywords', ''),
        'creator': metadata.get('creator', 'AIDocuFlux'),
    })
    _save_doc(doc, output_path or pdf_path)
    doc.close()
    return output_path or pdf_path


# ============================================================
# PDF 암호화/보안
# Cube.Pdf 참조: Encryption (owner/user password, permissions)
# ============================================================
def encrypt_pdf(pdf_path, owner_password, user_password=None, permissions=None,
                output_path=None):
    """
    PDF 암호화 설정
    
    Cube.Pdf 참조: Encryption settings
    
    Args:
        pdf_path: PDF 경로
        owner_password: 소유자 암호
        user_password: 사용자 암호 (None이면 owner_password와 동일)
        permissions: 권한 플래그 (fitz.PDF_PERM_* 조합)
        output_path: 출력 경로
    """
    doc = fitz.open(pdf_path)
    
    perms = permissions if permissions is not None else (
        fitz.PDF_PERM_PRINT | fitz.PDF_PERM_COPY | fitz.PDF_PERM_ANNOTATE)
    
    user_pw = user_password if user_password else owner_password
    
    doc.save(
        output_path or io.BytesIO(),
        encryption=fitz.PDF_ENCRYPT_AES_256,
        owner_pw=owner_password,
        user_pw=user_pw,
        permissions=perms,
    )
    
    result = _finalize(doc, output_path)
    doc.close()
    return result


# ============================================================
# PDF 페이지 정보 (문서 속성)
# Cube.Pdf 참조: PdfFile (Count, FullAccess 등)
# ============================================================
def get_pdf_page_info(pdf_path):
    """PDF 페이지별 정보 조회"""
    doc = fitz.open(pdf_path)
    pages_info = []
    for i, page in enumerate(doc):
        rect = page.rect
        pages_info.append({
            'page_num': i + 1,
            'width': round(rect.width, 1),
            'height': round(rect.height, 1),
            'rotation': page.rotation,
            'text_length': len(page.get_text()),
        })
    doc.close()
    return {
        'total_pages': len(pages_info),
        'pages': pages_info,
        'encrypted': doc.is_encrypted if hasattr(doc, 'is_encrypted') else False,
    }


# ============================================================
# HTML to PDF (실제 렌더링) - textbox 방식
# ============================================================
def render_html_to_pdf(html_content, output_path=None, metadata=None,
                       page_size='A4', orientation='portrait',
                       margin_left=25, margin_right=20,
                       margin_top=30, margin_bottom=17):
    """
    HTML을 PDF로 렌더링 (A4 문서 양식에 맞춤)
    내부결재 문서용 - fitz textbox로 텍스트 삽입
    """
    doc = fitz.open()
    width, height = PAPER_SIZES.get(page_size, PAPER_SIZES['A4'])
    if orientation == 'landscape':
        width, height = height, width
    
    ml = margin_left * MM_TO_PT
    mr = margin_right * MM_TO_PT
    mt = margin_top * MM_TO_PT
    mb = margin_bottom * MM_TO_PT
    
    # HTML 파싱하여 구조화된 콘텐츠 추출
    import re
    
    # 주요 섹션 분리
    sections = _parse_html_sections(html_content)
    
    current_page = doc.new_page(width=width, height=height)
    current_y = mt
    page_num = 1
    
    for section in sections:
        text = section.get('text', '')
        font_size = section.get('font_size', 11)
        font_bold = section.get('bold', False)
        align = section.get('align', fitz.TEXT_ALIGN_LEFT)
        
        if not text.strip():
            current_y += 5
            continue
        
        # 텍스트가 페이지를 넘어가면 새 페이지
        estimated_height = _estimate_text_height(text, width - ml - mr, font_size)
        if current_y + estimated_height > height - mb:
            current_page = doc.new_page(width=width, height=height)
            current_y = mt
            page_num += 1
        
        rect = fitz.Rect(ml, current_y, width - mr, current_y + estimated_height + 10)
        try:
            current_page.insert_textbox(
                rect, text,
                fontname='ko',
                fontsize=font_size,
                align=align
            )
        except Exception:
            # 텍스트가 너무 길면 잘라서 삽입
            current_page.insert_text(
                fitz.Point(ml, current_y + font_size),
                text[:500],
                fontname='ko',
                fontsize=font_size
            )
        
        current_y += estimated_height + 5
    
    if metadata:
        doc.set_metadata({
            'title': metadata.get('title', ''),
            'author': metadata.get('author', 'AIDocuFlux'),
            'subject': metadata.get('subject', ''),
            'keywords': metadata.get('keywords', ''),
            'creator': 'AIDocuFlux PDF Printer',
            'producer': 'AIDocuFlux (PyMuPDF)',
        })
    
    _save_doc(doc, output_path)
    return _finalize(doc, output_path)


def _parse_html_sections(html):
    """HTML을 텍스트 섹션으로 분리"""
    import re
    sections = []
    
    # 주요 태그 기반 분리
    # 제목 태그
    for match in re.finditer(r'<h[1-6][^>]*>(.*?)</h[1-6]>', html, re.DOTALL):
        text = re.sub(r'<[^>]+>', '', match.group(1)).strip()
        if text:
            sections.append({'text': text, 'font_size': 16, 'bold': True, 'align': fitz.TEXT_ALIGN_CENTER})
    
    # div, p 태그
    for match in re.finditer(r'<(?:div|p)[^>]*>(.*?)</(?:div|p)>', html, re.DOTALL):
        text = re.sub(r'<[^>]+>', '', match.group(1)).strip()
        text = re.sub(r'&nbsp;', ' ', text)
        text = re.sub(r'&amp;', '&', text)
        if text:
            sections.append({'text': text, 'font_size': 10, 'bold': False})
    
    # 테이블 처리
    for match in re.finditer(r'<table[^>]*>(.*?)</table>', html, re.DOTALL):
        text = _table_to_text(match.group(1))
        if text.strip():
            sections.append({'text': text, 'font_size': 9, 'bold': False})
    
    return sections


def _table_to_text(table_html):
    """HTML 테이블을 텍스트로 변환"""
    import re
    rows = re.findall(r'<tr[^>]*>(.*?)</tr>', table_html, re.DOTALL)
    lines = []
    for row in rows:
        cells = re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', row, re.DOTALL)
        cell_texts = [re.sub(r'<[^>]+>', '', c).strip() for c in cells]
        lines.append(' | '.join(cell_texts))
    return '\n'.join(lines)


def _estimate_text_height(text, max_width, font_size):
    """텍스트 높이 추정"""
    lines = text.count('\n') + 1
    # 대략적인 줄당 높이 계산
    chars_per_line = max(1, int(max_width / (font_size * 0.5)))
    for line in text.split('\n'):
        if len(line) > chars_per_line:
            lines += len(line) // chars_per_line
    return lines * font_size * 1.5


def _find_korean_font(doc):
    """한글 지원 폰트 찾기 및 반환"""
    # 시스템 한글 폰트 경로 목록
    korean_fonts = [
        'C:/Windows/Fonts/malgun.ttf',      # 맑은 고딕
        'C:/Windows/Fonts/malgunsl.ttf',     # 맑은 고딕 Semilight
        'C:/Windows/Fonts/gulim.ttc',        # 굴림
        'C:/Windows/Fonts/batang.ttc',       # 바탕
        'C:/Windows/Fonts/NanumGothic.ttf',  # 나눔고딕
        'C:/Windows/Fonts/NanumBarunGothic.ttf',
    ]
    for font_path in korean_fonts:
        if os.path.exists(font_path):
            return font_path
    # 시스템에 한글 폰트가 없으면 내장 폰트 사용 (한글 깨짐)
    print('[PDF Printer] WARNING: No Korean font found, text may be garbled')
    return None


def _get_korean_fontname(doc, font_path=None):
    """한글 폰트를 PyMuPDF 문서에 등록하고 폰트명 반환"""
    if font_path and os.path.exists(font_path):
        try:
            # PyMuPDF에서 외부 폰트 사용: insert_text에 fontfile 파라미터 사용
            return 'ko'
        except Exception:
            pass
    return 'helv'


def _parse_html_table(table_html):
    """HTML 테이블을 파싱하여 구조화된 데이터로 반환"""
    import re
    rows = []
    col_count = 0
    
    # thead/tbody 처리
    for row_match in re.finditer(r'<tr[^>]*>(.*?)</tr>', table_html, re.DOTALL):
        cells = []
        for cell_match in re.finditer(r'<(td|th)([^>]*)>(.*?)</\1>', row_match.group(1), re.DOTALL):
            tag = cell_match.group(1)
            attrs = cell_match.group(2)
            content = cell_match.group(3)
            
            # colspan, rowspan
            colspan = 1
            rowspan = 1
            colspan_m = re.search(r'colspan\s*=\s*["\']?(\d+)', attrs)
            rowspan_m = re.search(r'rowspan\s*=\s*["\']?(\d+)', attrs)
            if colspan_m:
                colspan = int(colspan_m.group(1))
            if rowspan_m:
                rowspan = int(rowspan_m.group(1))
            
            # 스타일에서 text-align 추출
            align = 'left'
            if re.search(r'text-align\s*:\s*center', attrs):
                align = 'center'
            elif re.search(r'text-align\s*:\s*right', attrs):
                align = 'right'
            
            # 순수 텍스트 추출 (내부 HTML 태그 제거)
            text = re.sub(r'<[^>]+>', '', content)
            text = re.sub(r'&nbsp;', ' ', text)
            text = re.sub(r'&amp;', '&', text)
            text = re.sub(r'&lt;', '<', text)
            text = re.sub(r'&gt;', '>', text)
            text = re.sub(r'&quot;', '"', text)
            text = text.strip()
            
            # 굵기 확인
            bold = bool(re.search(r'font-weight\s*:\s*(bold|700|800|900)', attrs)) or tag == 'th'
            
            cells.append({
                'text': text,
                'colspan': colspan,
                'rowspan': rowspan,
                'align': align,
                'bold': bold,
                'tag': tag,
            })
        
        if cells:
            rows.append(cells)
            col_count = max(col_count, sum(c.get('colspan', 1) for c in cells))
    
    return rows, col_count


def _render_table_to_pdf(page, table_data, x, y, max_width, font_name='helv', base_fontsize=9):
    """테이블을 PDF 페이지에 렌더링 (테두리 포함)"""
    rows, col_count = table_data
    if not rows:
        return y
    
    # 컬럼 너비 계산 (균등 분배)
    col_width = max_width / max(1, col_count)
    row_height = base_fontsize * 1.8
    line_height = base_fontsize * 0.5
    
    current_y = y
    
    for row_idx, row in enumerate(rows):
        col_x = x
        max_row_h = row_height
        
        for cell_idx, cell in enumerate(row):
            cw = col_width * cell.get('colspan', 1)
            cy = current_y
            
            # 셀 배경 (헤더)
            if cell.get('tag') == 'th':
                page.draw_rect(fitz.Rect(col_x, cy, col_x + cw, cy + max_row_h),
                             color=None, fill=(0.9, 0.9, 0.9))
            
            # 셀 테두리
            page.draw_rect(fitz.Rect(col_x, cy, col_x + cw, cy + max_row_h),
                         color=(0, 0, 0), width=0.5)
            
            # 텍스트 삽입
            if cell['text']:
                text_rect = fitz.Rect(col_x + 2, cy + 1, col_x + cw - 2, cy + max_row_h - 1)
                align = fitz.TEXT_ALIGN_LEFT
                if cell['align'] == 'center':
                    align = fitz.TEXT_ALIGN_CENTER
                elif cell['align'] == 'right':
                    align = fitz.TEXT_ALIGN_RIGHT
                
                fontsize = base_fontsize + 1 if cell.get('bold') else base_fontsize
                
                try:
                    page.insert_textbox(
                        text_rect,
                        cell['text'],
                        fontname=font_name,
                        fontsize=fontsize,
                        align=align,
                    )
                except Exception:
                    # 너무 긴 텍스트는 짧게
                    try:
                        page.insert_text(
                            fitz.Point(col_x + 2, cy + fontsize + 1),
                            cell['text'][:80],
                            fontname=font_name,
                            fontsize=fontsize,
                        )
                    except Exception:
                        pass
            
            col_x += cw
        
        current_y += max_row_h
    
    return current_y


def _extract_html_text(html):
    """HTML에서 순수 텍스트 추출 (간단한 태그 처리)"""
    import re
    text = html
    # 줄바꿈 태그
    text = re.sub(r'<br\s*/?>', '\n', text)
    text = re.sub(r'</?(?:div|p|h[1-6]|tr|section|article|li|ul|ol)[^>]*>', '\n', text)
    text = re.sub(r'</t[dh]>', ' ', text)
    # 나머지 태그 제거
    text = re.sub(r'<[^>]+>', '', text)
    # 엔티티
    text = re.sub(r'&nbsp;', ' ', text)
    text = re.sub(r'&amp;', '&', text)
    text = re.sub(r'&lt;', '<', text)
    text = re.sub(r'&gt;', '>', text)
    text = re.sub(r'&quot;', '"', text)
    # 연속 공백/줄바꿈 정리
    text = re.sub(r'[ \t]+', ' ', text)
    text = re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()


# ============================================================
# 향상된 HTML → PDF 변환 (테이블, 페이지분리 지원)
# ============================================================
def html_to_pdf_enhanced(html_content, output_path=None, metadata=None,
                         page_size='A4', orientation='portrait',
                         margin_left=15, margin_right=15,
                         margin_top=15, margin_bottom=15):
    """
    HTML을 PDF로 변환 (향상된 버전 - 테이블/페이지분리 지원)
    
    HTML 내 .fd-page-wrap, .rpt-preview-page-wrap, .bp-page, .a4-page 등의
    클래스를 페이지 구분자로 인식하여 각각 별도 PDF 페이지로 렌더링합니다.
    테이블은 선과 함께 렌더링됩니다.
    """
    import re
    
    doc = fitz.open()
    width, height = PAPER_SIZES.get(page_size, PAPER_SIZES['A4'])
    if orientation == 'landscape':
        width, height = height, width
    
    ml = margin_left * MM_TO_PT
    mr = margin_right * MM_TO_PT
    mt = margin_top * MM_TO_PT
    mb = margin_bottom * MM_TO_PT
    
    text_area_w = width - ml - mr
    text_area_h = height - mt - mb
    
    # 한글 폰트 경로 찾기
    font_path = _find_korean_font(doc)
    
    # ── 페이지 래퍼(.fd-page-wrap 등) 기준으로 페이지 분리 ──
    page_break_pattern = r'<div\s+class="[^"]*(?:fd-page-wrap|rpt-preview-page-wrap|bp-page|a4-page|gianser-doc)[^"]*"[^>]*>'
    page_blocks = re.split(page_break_pattern, html_content)
    
    # 페이지 래퍼가 없으면 전체를 한 페이지로
    if len(page_blocks) <= 1:
        page_blocks = [html_content]
    else:
        # 첫 번째 빈 블록 제거 (첫 래퍼 이전 내용)
        page_blocks = [b for b in page_blocks if b.strip()]
    
    for block in page_blocks:
        if not block.strip():
            continue
        
        page = doc.new_page(width=width, height=height)
        
        # 페이지에 한글 폰트 임베드 (page.insert_font 사용)
        font_name = 'helv'
        if font_path and os.path.exists(font_path):
            try:
                page.insert_font(fontname='kofont', fontfile=font_path)
                font_name = 'kofont'
            except Exception:
                pass
        
        current_y = mt
        
        # ── 블록 내 콘텐츠 파싱 ──
        # 1. 테이블 추출
        table_pattern = r'<table[^>]*>(.*?)</table>'
        tables = list(re.finditer(table_pattern, block, re.DOTALL))
        
        # 2. 테이블 위치 파악 (테이블 이전/사이/이후 텍스트)
        last_end = 0
        for ti, table_match in enumerate(tables):
            # 테이블 이전 텍스트
            pre_text = block[last_end:table_match.start()]
            pre_text = _extract_html_text(pre_text)
            if pre_text:
                for line in pre_text.split('\n'):
                    line = line.strip()
                    if not line:
                        current_y += 5
                        continue
                    
                    # 제목 스타일 (굵은 텍스트)
                    fontsize = 10
                    is_title = False
                    if re.search(r'font-weight\s*:\s*(bold|700)', line) or '<h' in line or '<strong>' in line:
                        fontsize = 14
                        is_title = True
                    
                    if current_y + fontsize * 2 > height - mb:
                        page = doc.new_page(width=width, height=height)
                        # 새 페이지에도 폰트 임베드
                        if font_path and os.path.exists(font_path):
                            try:
                                page.insert_font(fontname='kofont', fontfile=font_path)
                                font_name = 'kofont'
                            except Exception:
                                pass
                        current_y = mt
                    
                    text_rect = fitz.Rect(ml, current_y, width - mr, current_y + fontsize * 2)
                    try:
                        page.insert_textbox(
                            text_rect, line,
                            fontname=font_name,
                            fontsize=fontsize,
                            align=fitz.TEXT_ALIGN_LEFT if not is_title else fitz.TEXT_ALIGN_CENTER,
                        )
                    except Exception:
                        pass
                    current_y += fontsize * 1.6
            
            # 테이블 렌더링
            table_html = table_match.group(0)
            table_data = _parse_html_table(table_html)
            
            # 테이블 높이 추정
            table_rows, table_cols = table_data
            est_table_h = len(table_rows) * 10 * 1.8
            
            if current_y + est_table_h > height - mb:
                page = doc.new_page(width=width, height=height)
                # 새 페이지에도 폰트 임베드
                if font_path and os.path.exists(font_path):
                    try:
                        page.insert_font(fontname='kofont', fontfile=font_path)
                        font_name = 'kofont'
                    except Exception:
                        pass
                current_y = mt
            
            current_y = _render_table_to_pdf(
                page, table_data, ml, current_y, text_area_w,
                font_name=font_name, base_fontsize=9
            )
            current_y += 8
            
            last_end = table_match.end()
        
        # 마지막 테이블 이후 텍스트
        post_text = block[last_end:]
        post_text = _extract_html_text(post_text)
        if post_text:
            for line in post_text.split('\n'):
                line = line.strip()
                if not line:
                    current_y += 5
                    continue
                if current_y + 20 > height - mb:
                    page = doc.new_page(width=width, height=height)
                    # 새 페이지에도 폰트 임베드
                    if font_path and os.path.exists(font_path):
                        try:
                            page.insert_font(fontname='kofont', fontfile=font_path)
                            font_name = 'kofont'
                        except Exception:
                            pass
                    current_y = mt
                try:
                    page.insert_textbox(
                        fitz.Rect(ml, current_y, width - mr, current_y + 20),
                        line,
                        fontname=font_name,
                        fontsize=10,
                    )
                except Exception:
                    pass
                current_y += 16
    
    # 메타데이터
    if metadata:
        doc.set_metadata({
            'title': metadata.get('title', ''),
            'author': metadata.get('author', 'AIDocuFlux'),
            'subject': metadata.get('subject', ''),
            'keywords': metadata.get('keywords', ''),
            'creator': metadata.get('creator', 'AIDocuFlux PDF Printer'),
            'producer': 'AIDocuFlux (PyMuPDF)',
        })
    else:
        doc.set_metadata({
            'creator': 'AIDocuFlux PDF Printer',
            'producer': 'AIDocuFlux (PyMuPDF)',
        })
    
    if output_path:
        os.makedirs(os.path.dirname(output_path) if os.path.dirname(output_path) else '.', exist_ok=True)
        doc.save(output_path)
        doc.close()
        return output_path
    else:
        buf = io.BytesIO()
        doc.save(buf)
        doc.close()
        buf.seek(0)
        return buf.getvalue()


def _insert_text_across_pages(doc, start_page, text, text_rect, font_name, font_size,
                               page_width, page_height, margin_top, margin_bottom):
    """텍스트를 여러 페이지에 걸쳐 삽입"""
    current_page = start_page
    paragraphs = text.split('\n')
    
    y = text_rect.y0
    x0 = text_rect.x0
    x1 = text_rect.x1
    
    for para in paragraphs:
        if not para.strip():
            y += font_size * 0.5
            continue
        
        # 페이지 바닥 도달 → 새 페이지
        if y + font_size * 2 > page_height - margin_bottom:
            current_page = doc.new_page(width=page_width, height=page_height)
            y = margin_top
        
        # 텍스트 삽입 (짧은 줄 단위로)
        para_rect = fitz.Rect(x0, y, x1, y + font_size * 3)
        try:
            # 줄이 길면 분할
            max_chars_per_line = max(10, int((x1 - x0) / (font_size * 0.55)))
            wrapped_lines = []
            for line in para.split('\n'):
                line = line.strip()
                while len(line) > max_chars_per_line:
                    wrapped_lines.append(line[:max_chars_per_line])
                    line = line[max_chars_per_line:]
                wrapped_lines.append(line)
            
            for wline in wrapped_lines:
                if y + font_size * 1.5 > page_height - margin_bottom:
                    current_page = doc.new_page(width=page_width, height=page_height)
                    y = margin_top
                
                line_rect = fitz.Rect(x0, y, x1, y + font_size * 1.5)
                current_page.insert_textbox(
                    line_rect,
                    wline,
                    fontname=font_name,
                    fontsize=font_size,
                    align=fitz.TEXT_ALIGN_LEFT
                )
                y += font_size * 1.4
        except Exception:
            # 텍스트 삽입 실패 시 기본 텍스트로 시도
            try:
                current_page.insert_text(
                    fitz.Point(x0, y + font_size),
                    para[:200],
                    fontname=font_name,
                    fontsize=font_size
                )
                y += font_size * 1.4
            except Exception:
                y += font_size


def _save_doc(doc, output_path):
    """문서 저장 헬퍼"""
    if output_path:
        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        doc.save(output_path)
    else:
        buf = io.BytesIO()
        doc.save(buf)
        buf.seek(0)
        return buf
    return None


def _finalize(doc, output_path):
    """문서 마무리 및 결과 반환"""
    if output_path:
        doc.close()
        return output_path
    else:
        buf = io.BytesIO()
        doc.save(buf)
        doc.close()
        buf.seek(0)
        return buf.getvalue()
