/**
 * ══════════════════════════════════════════════════════════
 *  AIDocuFlux - ONLYOFFICE Integration Client
 *  ONLYOFFICE Document Server 연동 클라이언트 유틸리티
 * ══════════════════════════════════════════════════════════
 */

'use strict';

const OnlyOfficeClient = {
    /**
     * ONLYOFFICE 편집기 열기 (새 창)
     * 
     * @param {Object} options
     * @param {string} options.html - 편집할 HTML 내용
     * @param {string} options.title - 문서 제목
     * @param {string} options.doc - 기존 문서 파일명 (html 대신)
     * @param {string} options.mode - 편집 모드 ('edit', 'view', 'review')
     */
    openEditor: function(options = {}) {
        const { html, title, doc, mode } = options;
        let url = '/onlyoffice/editor?mode=' + (mode || 'edit');

        if (doc) {
            // 기존 문서 편집
            url += '&doc=' + encodeURIComponent(doc);
            if (title) url += '&title=' + encodeURIComponent(title);
        } else if (html) {
            // HTML 내용을 DOCX로 변환하여 편집
            url += '&from_report=1';
            url += '&html=' + encodeURIComponent(html);
            url += '&title=' + encodeURIComponent(title || 'AIDocuFlux_문서');
        } else {
            // 새 문서
            url += '&title=' + encodeURIComponent(title || '새 문서');
        }

        // 새 창에서 열기
        window.open(url, '_blank', 'width=1400,height=900');
    },

    /**
     * HTML 내용을 DOCX로 변환 요청
     * 
     * @param {string} html - HTML 내용
     * @param {string} title - 문서 제목
     * @returns {Promise<Object>} 변환 결과 {success, filename, format}
     */
    convertToDocx: async function(html, title) {
        try {
            const resp = await fetch('/api/onlyoffice/convert-to-docx', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ html, title }),
            });
            return await resp.json();
        } catch (err) {
            console.error('[ONLYOFFICE] 변환 오류:', err);
            return { success: false, error: err.message };
        }
    },

    /**
     * ONLYOFFICE Document Server 연결 상태 확인
     * 
     * @returns {Promise<Object>} 상태 정보
     */
    checkStatus: async function() {
        try {
            const resp = await fetch('/api/onlyoffice/status');
            return await resp.json();
        } catch (err) {
            return { success: false, error: err.message };
        }
    },

    /**
     * 저장된 문서 목록 조회
     * 
     * @returns {Promise<Array>} 문서 목록
     */
    listDocuments: async function() {
        try {
            const resp = await fetch('/api/onlyoffice/documents');
            const data = await resp.json();
            return data.documents || [];
        } catch (err) {
            console.error('[ONLYOFFICE] 목록 조회 오류:', err);
            return [];
        }
    },

    /**
     * 문서 삭제
     * 
     * @param {string} filename - 삭제할 파일명
     * @returns {Promise<Object>}
     */
    deleteDocument: async function(filename) {
        try {
            const resp = await fetch('/api/onlyoffice/documents/' + encodeURIComponent(filename), {
                method: 'DELETE',
            });
            return await resp.json();
        } catch (err) {
            return { success: false, error: err.message };
        }
    },

    /**
     * HTML 테이블 내용 수집 (보고서 페이지에서)
     * 
     * 현재 보고서 페이지의 테이블 내용을 HTML로 수집
     * 
     * @param {string} selector - 수집할 요소의 CSS 선택자
     * @returns {string} HTML 문자열
     */
    collectReportHTML: function(selector) {
        const el = document.querySelector(selector || '.print-area');
        if (!el) return '';

        // 인쇄용 스타일을 포함한 완전한 HTML 생성
        const styles = this._collectStyles();
        return `
<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<style>${styles}</style>
</head>
<body>
${el.outerHTML}
</body>
</html>`;
    },

    /**
     * 페이지 스타일 수집 (인쇄 및 편집 시 스타일 유지)
     */
    _collectStyles: function() {
        let styles = '';
        const styleSheets = document.styleSheets;
        const relevantSelectors = [
            'table', 'td', 'th', 'tr', 'thead', 'tbody',
            '.fd-fin-print-table', '.fd-act-print-table', '.fd-elder-print-table',
            '.print-area', '.doc-preview', '.report-table',
            'body', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
            '.row-gwan', '.row-hang', '.row-mok',
            '.text-right', '.text-center', '.text-left',
            'input', 'select', '.rpt-cell-input',
        ];

        try {
            for (const sheet of styleSheets) {
                try {
                    for (const rule of sheet.cssRules || []) {
                        if (rule.selectorText) {
                            for (const sel of relevantSelectors) {
                                if (rule.selectorText.includes(sel)) {
                                    styles += rule.cssText + '\n';
                                    break;
                                }
                            }
                        }
                    }
                } catch (e) {
                    // CORS 등으로 접근 불가한 스타일시트 무시
                }
            }
        } catch (e) {
            // 스타일 수집 실패 시 기본 스타일
        }

        // 기본 인쇄 스타일 추가
        styles += `
            @page { size: A4; margin: 25mm 20mm 17mm 30mm; }
            body { font-family: 'Noto Sans KR', sans-serif; font-size: 11pt; color: #000; }
            table { border-collapse: collapse; width: 100%; margin: 8px 0; }
            td, th { border: 1px solid #333; padding: 4px 6px; font-size: 10pt; }
            th { background: #f0f0f0; font-weight: 600; text-align: center; }
            .text-right { text-align: right; }
            .text-center { text-align: center; }
            .row-gwan { background: #f8f8f8; font-weight: 700; }
            .row-hang { background: #fcfcfc; }
        `;

        return styles;
    },

    /**
     * ONLYOFFICE 편집기에서 현재 내용 가져오기 (편집기 열린 창에서)
     * 
     * @returns {Promise<string>} DOCX 파일 URL 또는 내용
     */
    getEditorContent: function() {
        return new Promise((resolve, reject) => {
            if (window.docEditor) {
                try {
                    window.docEditor.downloadAs('docx');
                    resolve({ success: true });
                } catch (e) {
                    reject(e);
                }
            } else {
                reject(new Error('편집기가 초기화되지 않았습니다.'));
            }
        });
    },

};

// ── 글로벌 노출 ──
window.OnlyOfficeClient = OnlyOfficeClient;
