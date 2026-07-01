/**
 * ══════════════════════════════════════════════════════════
 *  AIDocuFlux - Inline Rich Text Editor
 *  순수 브라우저 기반 WYSIWYG 편집기 (서버/도커 불필요)
 *  
 *  기능:
 *  - contenteditable 기반 인라인 편집
 *  - 서식 도구모음 (볼드, 이탤릭, 밑줄, 글자크기, 정렬)
 *  - 표 셀 편집
 *  - 편집/미리보기 모드 전환
 * ══════════════════════════════════════════════════════════
 */

'use strict';

class RichEditor {
    constructor() {
        this.isActive = false;
        this.toolbar = null;
        this.targetContainer = null;
        this.originalHTML = '';
        this.currentFormat = {
            bold: false,
            italic: false,
            underline: false,
            fontSize: '11pt',
            textAlign: 'left',
        };
        this._boundKeyHandler = null;
        this._boundSelectionHandler = null;
        this.onSave = null;  // 저장 콜백 (외부에서 설정)
        this.onDeactivate = null;  // 편집 종료 콜백 (외부에서 설정)
    }

    /**
     * 편집 모드 활성화
     * @param {string|Element} containerSelector - 편집할 컨테이너 (CSS 선택자 또는 Element)
     */
    activate(containerSelector) {
        if (this.isActive) this.deactivate();

        const container = typeof containerSelector === 'string'
            ? document.querySelector(containerSelector)
            : containerSelector;

        if (!container) {
            console.warn('[RichEditor] 컨테이너를 찾을 수 없습니다:', containerSelector);
            return false;
        }

        this.targetContainer = container;
        this.originalHTML = container.innerHTML;

        // 편집 가능하게 설정
        this._makeEditable(container);

        // 툴바 생성
        this._createToolbar();

        // 편집 모드 클래스 추가
        document.body.classList.add('rich-edit-mode');
        container.classList.add('rich-editing');

        this.isActive = true;

        // 이벤트 리스너
        this._boundSelectionHandler = () => this._updateToolbarState();
        document.addEventListener('selectionchange', this._boundSelectionHandler);

        // 저장 단축키 (Ctrl+S)
        this._boundKeyHandler = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                e.preventDefault();
                // onSave 콜백이 있으면 저장 후 편집 유지, 없으면 deactivate
                if (typeof this.onSave === 'function') {
                    try { this.onSave(this.targetContainer); } catch(ex) {}
                    this._showToast('저장되었습니다 ✓');
                } else {
                    this.deactivate();
                    this._showToast('편집 내용이 저장되었습니다 ✓');
                }
            }
            if (e.key === 'Escape') {
                this.deactivate();
            }
        };
        document.addEventListener('keydown', this._boundKeyHandler);

        console.log('[RichEditor] 편집 모드 활성화됨');
        return true;
    }

    /**
     * 편집 모드 비활성화
     */
    deactivate() {
        if (!this.isActive) return;

        if (this.targetContainer) {
            this.targetContainer.classList.remove('rich-editing');
            // contenteditable 제거 (하위 요소들)
            this._removeEditable(this.targetContainer);
        }

        // 툴바 제거
        if (this.toolbar) {
            this.toolbar.remove();
            this.toolbar = null;
        }

        document.body.classList.remove('rich-edit-mode');
        this.isActive = false;

        if (this._boundSelectionHandler) {
            document.removeEventListener('selectionchange', this._boundSelectionHandler);
            this._boundSelectionHandler = null;
        }
        if (this._boundKeyHandler) {
            document.removeEventListener('keydown', this._boundKeyHandler);
            this._boundKeyHandler = null;
        }

        // onDeactivate 콜백 호출
        if (typeof this.onDeactivate === 'function') {
            try { this.onDeactivate(this.targetContainer); } catch(e) {}
        }

        console.log('[RichEditor] 편집 모드 비활성화됨');
    }

    /**
     * 토글
     */
    toggle(containerSelector) {
        if (this.isActive) {
            this.deactivate();
        } else {
            this.activate(containerSelector);
        }
        return this.isActive;
    }

    /**
     * 편집 가능 상태로 만들기
     */
    _makeEditable(container) {
        // 텍스트를 포함한 모든 요소를 contenteditable로
        const editTargets = container.querySelectorAll(
            'td, th, p, span, div, h1, h2, h3, h4, h5, h6, li, .fd-cover-title, .fd-cover-item, .fd-page-section-title, .fd-fin-label, .fd-app-label'
        );
        
        editTargets.forEach(el => {
            // 이미 input/select/button이면 건너뜀
            if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'BUTTON' || el.tagName === 'TEXTAREA') {
                return;
            }
            // notes layer는 제외
            if (el.closest('#fdNotesLayer') || el.closest('.fd-notes-layer')) {
                return;
            }
            el.contentEditable = 'true';
            el.classList.add('rich-cell');
        });

        // 커서 스타일
        container.style.cursor = 'text';
    }

    /**
     * 편집 가능 상태 제거
     */
    _removeEditable(container) {
        const editTargets = container.querySelectorAll('.rich-cell');
        editTargets.forEach(el => {
            el.contentEditable = 'false';
            el.classList.remove('rich-cell');
        });
        container.style.cursor = '';
    }

    /**
     * 편집 툴바 생성
     */
    _createToolbar() {
        // 기존 툴바 제거
        if (this.toolbar) this.toolbar.remove();

        this.toolbar = document.createElement('div');
        this.toolbar.className = 'rich-editor-toolbar';
        this.toolbar.innerHTML = `
            <div class="rich-toolbar-group">
                <button type="button" data-cmd="bold" title="굵게 (Ctrl+B)"><b>B</b></button>
                <button type="button" data-cmd="italic" title="기울임 (Ctrl+I)"><i>I</i></button>
                <button type="button" data-cmd="underline" title="밑줄 (Ctrl+U)"><u>U</u></button>
                <button type="button" data-cmd="strikeThrough" title="취소선"><s>S</s></button>
            </div>
            <div class="rich-toolbar-divider"></div>
            <div class="rich-toolbar-group">
                <input type="number" class="rich-fontsize-input" value="11" min="6" max="72" step="0.5"
                    data-cmd="fontSize" title="글자 크기 (pt, 직접 입력)" placeholder="11">
                <span class="rich-fontsize-unit">pt</span>
                <select data-cmd="fontName" title="글꼴">
                    <option value="Noto Sans KR">본문</option>
                    <option value="Malgun Gothic">맑은 고딕</option>
                    <option value="Gulim">굴림</option>
                    <option value="Dotum">돋움</option>
                    <option value="Batang">바탕</option>
                </select>
            </div>
            <div class="rich-toolbar-divider"></div>
            <div class="rich-toolbar-group">
                <button type="button" data-cmd="justifyLeft" title="왼쪽 정렬"><i class="fas fa-align-left"></i></button>
                <button type="button" data-cmd="justifyCenter" title="가운데 정렬"><i class="fas fa-align-center"></i></button>
                <button type="button" data-cmd="justifyRight" title="오른쪽 정렬"><i class="fas fa-align-right"></i></button>
            </div>
            <div class="rich-toolbar-divider"></div>
            <div class="rich-toolbar-group">
                <button type="button" data-cmd="insertUnorderedList" title="글머리 기호"><i class="fas fa-list-ul"></i></button>
                <button type="button" data-cmd="insertOrderedList" title="번호 매기기"><i class="fas fa-list-ol"></i></button>
            </div>
            <div class="rich-toolbar-group rich-spacing-group">
                <span class="rich-spacing-label" title="선택한 요소의 여백 조정">↔ 여백</span>
                <select data-spacing-prop title="여백 종류">
                    <option value="marginTop">위 마진</option>
                    <option value="marginBottom">아래 마진</option>
                    <option value="marginLeft">왼쪽 마진</option>
                    <option value="marginRight">오른쪽 마진</option>
                    <option value="paddingTop">위 패딩</option>
                    <option value="paddingBottom">아래 패딩</option>
                    <option value="paddingLeft">왼쪽 패딩</option>
                    <option value="paddingRight">오른쪽 패딩</option>
                </select>
                <button type="button" data-spacing-dec title="여백 줄이기 (Shift: -5px)">−</button>
                <input type="text" class="rich-spacing-val" value="0" size="3" readonly title="현재 여백값">
                <button type="button" data-spacing-inc title="여백 늘리기 (Shift: +5px)">+</button>
                <span class="rich-spacing-unit">px</span>
            </div>
            <div class="rich-toolbar-group rich-size-group">
                <span class="rich-size-label" title="선택한 요소의 크기 조정 (표 셀 등)">↕ 크기</span>
                <select data-size-prop title="크기 종류">
                    <option value="width">너비</option>
                    <option value="height">높이</option>
                    <option value="minWidth">최소너비</option>
                    <option value="minHeight">최소높이</option>
                </select>
                <button type="button" data-size-dec title="크기 줄이기 (Shift: -50px)">−</button>
                <input type="text" class="rich-size-val" value="0" size="4" readonly title="현재 크기값">
                <button type="button" data-size-inc title="크기 늘리기 (Shift: +50px)">+</button>
                <span class="rich-size-unit">px</span>
            </div>
            <div class="rich-toolbar-group rich-paragraph-group">
                <span class="rich-paragraph-label" title="문단 서식">¶ 문단</span>
                <select data-para-prop="lineHeight" title="줄 간격">
                    <option value="1.0">1.0</option>
                    <option value="1.15">1.15</option>
                    <option value="1.3">1.3</option>
                    <option value="1.5" selected>1.5</option>
                    <option value="1.6">1.6</option>
                    <option value="1.8">1.8</option>
                    <option value="2.0">2.0</option>
                    <option value="2.5">2.5</option>
                </select>
                <span class="rich-paragraph-label" style="margin-left:.2rem">자간</span>
                <select data-para-prop="letterSpacing" title="자간">
                    <option value="0" selected>0</option>
                    <option value="0.5">0.5</option>
                    <option value="1">1</option>
                    <option value="1.5">1.5</option>
                    <option value="2">2</option>
                    <option value="3">3</option>
                </select>
                <span class="rich-paragraph-unit">px</span>
            </div>
            <div class="rich-toolbar-spacer"></div>
            <div class="rich-toolbar-group">
                <span class="rich-mode-label">✏️ 편집 모드</span>
                <button type="button" class="rich-save-btn" title="저장 후 편집 계속 (Ctrl+S)">
                    <i class="fas fa-save"></i> 저장
                </button>
                <button type="button" class="rich-done-btn" title="편집 완료 (Ctrl+S / Esc)">
                    <i class="fas fa-check"></i> 완료
                </button>
            </div>
        `;

        // 클릭 이벤트
        this.toolbar.addEventListener('click', (e) => {
            const btn = e.target.closest('button');
            if (!btn) return;

            if (btn.classList.contains('rich-save-btn')) {
                // 저장 콜백 (편집 모드 유지)
                if (typeof this.onSave === 'function') {
                    try { this.onSave(this.targetContainer); } catch(ex) {}
                }
                this._showToast('저장되었습니다 ✓');
                return;
            }

            if (btn.classList.contains('rich-done-btn')) {
                this.deactivate();
                this._showToast('편집 완료 ✓');
                return;
            }

            const cmd = btn.dataset.cmd;
            if (cmd) {
                e.preventDefault();
                this._execCommand(cmd);
                this._updateToolbarState();
            }

            // 여백 조정 버튼
            if (btn.dataset.spacingDec !== undefined || btn.dataset.spacingInc !== undefined) {
                e.preventDefault();
                this._adjustSpacing(btn.dataset.spacingInc !== undefined, e.shiftKey);
                return;
            }

            // 크기 조정 버튼
            if (btn.dataset.sizeDec !== undefined || btn.dataset.sizeInc !== undefined) {
                e.preventDefault();
                this._adjustSize(btn.dataset.sizeInc !== undefined, e.shiftKey);
                return;
            }
        });

        // select 변경 이벤트
        this.toolbar.addEventListener('change', (e) => {
            const sel = e.target.closest('select');
            if (!sel) return;

            const cmd = sel.dataset.cmd;
            const value = sel.value;

            if (cmd === 'fontName') {
                document.execCommand('fontName', false, value);
            }

            // 여백 종류 변경 시 값 갱신
            if (sel.dataset.spacingProp !== undefined) {
                this._readSpacing();
            }

            // 크기 종류 변경 시 값 갱신
            if (sel.dataset.sizeProp !== undefined) {
                this._readSize();
            }

            // 문단 속성 변경 (줄간격/자간)
            if (sel.dataset.paraProp !== undefined) {
                this._applyParagraphStyle(sel.dataset.paraProp, value);
            }

            this._updateToolbarState();
        });

        // 글자 크기 직접 입력 (Enter / blur 시 적용)
        const fontSizeInput = this.toolbar.querySelector('.rich-fontsize-input');
        if (fontSizeInput) {
            const applyFontSize = () => {
                const val = parseFloat(fontSizeInput.value);
                if (isNaN(val) || val < 1) return;
                const pt = Math.min(Math.max(val, 1), 200);
                fontSizeInput.value = pt;
                this._applyFontSize(pt);
            };
            fontSizeInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); applyFontSize(); }
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    const val = parseFloat(fontSizeInput.value) || 11;
                    const step = e.shiftKey ? 5 : 1;
                    const newVal = e.key === 'ArrowUp' ? val + step : Math.max(1, val - step);
                    fontSizeInput.value = newVal;
                    applyFontSize();
                }
            });
            fontSizeInput.addEventListener('change', applyFontSize);
            fontSizeInput.addEventListener('blur', applyFontSize);
        }

        // 툴바를 body 상단에 고정
        document.body.prepend(this.toolbar);
    }

    /**
     * execCommand 실행
     */
    _execCommand(cmd, value = null) {
        try {
            document.execCommand(cmd, false, value);
        } catch (e) {
            console.warn('[RichEditor] 명령 실행 실패:', cmd, e);
        }
    }

    /**
     * 현재 포커스된 편집 가능 요소 반환
     */
    _getFocusedElement() {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount) return null;
        let node = sel.anchorNode;
        if (!node) return null;
        // 텍스트 노드면 부모 요소 반환
        if (node.nodeType === 3) node = node.parentElement;
        // 편집 컨테이너 내에 있는 요소만 반환
        if (this.targetContainer && this.targetContainer.contains(node)) {
            return node;
        }
        return null;
    }

    /**
     * 여백 조정 (+/-)
     * @param {boolean} increase - true=증가, false=감소
     * @param {boolean} fast - Shift 키 (5px 단위)
     */
    _adjustSpacing(increase, fast = false) {
        const el = this._getFocusedElement();
        if (!el) {
            this._showToast('먼저 편집할 요소를 클릭하세요.');
            return;
        }

        const propSelect = this.toolbar?.querySelector('[data-spacing-prop]');
        const prop = propSelect ? propSelect.value : 'marginTop';
        const step = fast ? 5 : 1;
        const current = parseInt(getComputedStyle(el)[prop]) || 0;
        const newVal = increase ? current + step : Math.max(0, current - step);

        el.style[prop] = newVal + 'px';
        this._readSpacing();
    }

    /**
     * 현재 요소의 여백값 읽어서 표시
     */
    _readSpacing() {
        const el = this._getFocusedElement();
        const valInput = this.toolbar?.querySelector('.rich-spacing-val');
        if (!valInput) return;

        if (!el) {
            valInput.value = '0';
            return;
        }

        const propSelect = this.toolbar?.querySelector('[data-spacing-prop]');
        const prop = propSelect ? propSelect.value : 'marginTop';
        const val = parseInt(getComputedStyle(el)[prop]) || 0;
        valInput.value = val;
    }

    /**
     * 요소 크기 조정 (+/-)
     * @param {boolean} increase - true=증가, false=감소
     * @param {boolean} fast - Shift 키 (50px 단위)
     */
    _adjustSize(increase, fast = false) {
        const el = this._getFocusedElement();
        if (!el) {
            this._showToast('먼저 편집할 요소(셀)를 클릭하세요.');
            return;
        }

        const propSelect = this.toolbar?.querySelector('[data-size-prop]');
        const prop = propSelect ? propSelect.value : 'width';
        const step = fast ? 50 : 10;
        const current = parseInt(getComputedStyle(el)[prop]) || parseInt(el.style[prop]) || 0;
        const newVal = increase ? current + step : Math.max(0, current - step);

        el.style[prop] = newVal + 'px';
        this._readSize();
    }

    /**
     * 현재 요소의 크기값 읽어서 표시
     */
    _readSize() {
        const el = this._getFocusedElement();
        const valInput = this.toolbar?.querySelector('.rich-size-val');
        if (!valInput) return;

        if (!el) {
            valInput.value = '0';
            return;
        }

        const propSelect = this.toolbar?.querySelector('[data-size-prop]');
        const prop = propSelect ? propSelect.value : 'width';
        const val = parseInt(getComputedStyle(el)[prop]) || parseInt(el.style[prop]) || 0;
        valInput.value = val;
    }

    /**
     * 글자 크기 직접 적용 (pt 단위)
     */
    _applyFontSize(pt) {
        const el = this._getFocusedElement();
        if (!el) {
            this._showToast('먼저 텍스트를 선택하거나 요소를 클릭하세요.');
            return;
        }

        // 선택 영역이 있으면 선택된 텍스트에 span으로 적용
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
            // 선택된 텍스트를 span으로 감싸서 font-size 적용
            document.execCommand('fontSize', false, '7'); // 임시 크기
            const fontEls = this.targetContainer.querySelectorAll('font[size="7"]');
            fontEls.forEach(fontEl => {
                fontEl.removeAttribute('size');
                fontEl.style.fontSize = pt + 'pt';
            });
        } else {
            // 선택 없으면 클릭된 요소에 직접 적용
            let target = el;
            // 텍스트 노드이거나 인라인 요소면 부모에 적용
            if (target.nodeType === 3) target = target.parentElement;
            target.style.fontSize = pt + 'pt';
        }
    }

    /**
     * 현재 글자 크기 읽기
     */
    _readFontSize() {
        const input = this.toolbar?.querySelector('.rich-fontsize-input');
        if (!input || document.activeElement === input) return; // 입력 중이면 덮어쓰지 않음

        const el = this._getFocusedElement();
        if (!el) { input.value = '11'; return; }

        let target = el;
        if (target.nodeType === 3) target = target.parentElement;
        const fs = getComputedStyle(target).fontSize;
        const pt = Math.round(parseFloat(fs) * 10) / 10;
        if (pt > 0) input.value = pt;
    }

    /**
     * 문단 스타일 적용 (줄간격, 자간)
     * @param {string} prop - CSS 속성명 (lineHeight, letterSpacing)
     * @param {string} value - 적용할 값
     */
    _applyParagraphStyle(prop, value) {
        const el = this._getFocusedElement();
        if (!el) {
            this._showToast('먼저 편집할 요소를 클릭하세요.');
            return;
        }

        // 현재 요소 또는 가장 가까운 블록 요소에 적용
        let target = el;
        // 인라인 요소(text node의 부모 등)면 부모 블록 찾기
        while (target && target !== this.targetContainer) {
            const display = getComputedStyle(target).display;
            if (display === 'block' || display === 'table-cell' || display === 'flex' || display === 'grid' ||
                target.tagName === 'TD' || target.tagName === 'TH' || target.tagName === 'P' || target.tagName === 'DIV') {
                break;
            }
            target = target.parentElement;
        }
        if (!target || target === this.targetContainer) {
            target = el;  // fallback
        }

        if (prop === 'lineHeight') {
            target.style.lineHeight = value;
        } else if (prop === 'letterSpacing') {
            target.style.letterSpacing = value + 'px';
        }

        // select 값 동기화
        const sel = this.toolbar?.querySelector(`[data-para-prop="${prop}"]`);
        if (sel) sel.value = value;
    }

    /**
     * 툴바 상태 업데이트 (현재 선택 영역 서식 반영)
     */
    _updateToolbarState() {
        if (!this.toolbar) return;

        const states = {
            bold: document.queryCommandState('bold'),
            italic: document.queryCommandState('italic'),
            underline: document.queryCommandState('underline'),
            strikeThrough: document.queryCommandState('strikeThrough'),
            justifyLeft: document.queryCommandState('justifyLeft'),
            justifyCenter: document.queryCommandState('justifyCenter'),
            justifyRight: document.queryCommandState('justifyRight'),
            insertUnorderedList: document.queryCommandState('insertUnorderedList'),
            insertOrderedList: document.queryCommandState('insertOrderedList'),
        };

        // 버튼 active 상태
        this.toolbar.querySelectorAll('button[data-cmd]').forEach(btn => {
            const cmd = btn.dataset.cmd;
            if (states[cmd]) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });

        // fontSize input
        this._readFontSize();

        // 여백값 읽기
        this._readSpacing();

        // 크기값 읽기
        this._readSize();
    }

    /**
     * 토스트 메시지
     */
    _showToast(msg) {
        const toast = document.createElement('div');
        toast.className = 'rich-toast';
        toast.textContent = msg;
        document.body.appendChild(toast);

        requestAnimationFrame(() => toast.classList.add('show'));

        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 2000);
    }

    /**
     * 편집 영역 HTML 수집 (인쇄용)
     */
    collectHTML() {
        if (!this.targetContainer) return '';
        return this.targetContainer.outerHTML;
    }
}

// 글로벌 인스턴스
window.RichEditor = new RichEditor();
