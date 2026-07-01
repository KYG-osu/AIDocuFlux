/**
 * AIDocuFlux - 내부결재 자동 생성 클라이언트
 * v2.0 - 공문 유형 선택 기능 추가
 */

// ─── 전역 상태 ───────────────────────────────────────────
let extractedData = null;
let selectedCatId = null;
let selectedTemplateId = null;
let currentStep = 1;
let selectedServiceKey = null;   // 선택된 사업 키 ("주간보호" | "방문요양" | "방문목욕")
let committedDocNum = null;       // 이번 세션에 확정된 문서번호
let peekedDocNum = null;          // peek(미확정) 번호
let historyOpen = false;
let docBatchList = [];             // 공문 목록 (명시적으로 추가된 항목)

// ─── 초기화 ──────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    setTodayDate();
    loadCategories();
    loadServiceBadges();
    initDropZone();
    initFileInput();
    applySettings();   // 저장된 기관 설정 자동 적용

    // 사업 버튼 클릭 이벤트 위임
    document.getElementById('serviceSelector').addEventListener('click', e => {
        const btn = e.target.closest('.svc-btn');
        if (btn) selectService(btn.dataset.svc);
    });

    // 날짜 선택기 연동
    document.getElementById('docDateNative').addEventListener('change', e => {
        const [y, m, d] = e.target.value.split('-');
        document.getElementById('docDate').value = `${y}. ${parseInt(m)}. ${parseInt(d)}.`;
    });

    // 사업별 폼 자동저장 (1.5초 디바운스)
    let autoSaveTimer = null;
    ['docTitle', 'docBody', 'department', 'docDate', 'attachments', 'receiver', 'cooperation'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', () => {
            clearTimeout(autoSaveTimer);
            autoSaveTimer = setTimeout(() => saveServiceDraft(selectedServiceKey), 1500);
        });
    });
});

// ─── 날짜 선택기 ───────────────────────────────────────────
function openDatePicker() {
    const native = document.getElementById('docDateNative');
    const txt = document.getElementById('docDate').value.trim();
    const m = txt.match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/);
    if (m) {
        native.value = m[1] + '-' + String(m[2]).padStart(2,'0') + '-' + String(m[3]).padStart(2,'0');
    }
    if (native.showPicker) { native.showPicker(); } else { native.click(); }
}

// ─── 날짜 설정 ───────────────────────────────────────────
function setTodayDate() {
    const now = new Date();
    document.getElementById('docDate').value =
        `${now.getFullYear()}. ${now.getMonth() + 1}. ${now.getDate()}.`;
}

// ─── 사업 구분 배지 로드 (페이지 진입/갱신 시) ───────────
async function loadServiceBadges() {
    try {
        const res = await fetch('/api/docnum/services');
        const data = await res.json();
        if (data.services) {
            data.services.forEach(svc => {
                const badge = document.getElementById(`svcBadge_${svc.key}`);
                if (badge) badge.textContent = `다음: ${svc.next_number}`;
            });
        }
    } catch (e) { /* 조용히 실패 */ }
}

// ─── 사업별 임시저장 ──────────────────────────────────────
function saveServiceDraft(svc) {
    if (!svc) return;
    const get = id => document.getElementById(id)?.value || '';
    const draft = {
        title:       get('docTitle'),
        body:        get('docBody'),
        department:  get('department'),
        docDate:     get('docDate'),
        attachments: get('attachments'),
        receiver:    get('receiver'),
        cooperation: get('cooperation'),
    };
    localStorage.setItem(`serviceDraft_${svc}`, JSON.stringify(draft));
}

function loadServiceDraft(svc) {
    if (!svc) return;
    const raw = localStorage.getItem(`serviceDraft_${svc}`);
    if (!raw) return;
    try {
        const draft = JSON.parse(raw);
        const set = (id, val) => { const el = document.getElementById(id); if (el && val !== undefined) el.value = val; };
        set('docTitle',    draft.title);
        set('docBody',     draft.body);
        set('department',  draft.department);
        set('docDate',     draft.docDate);
        set('attachments', draft.attachments);
        set('receiver',    draft.receiver);
        set('cooperation', draft.cooperation);
    } catch (e) { /* JSON 파싱 오류 무시 */ }
}

// ─── 사업 선택 ───────────────────────────────────────────
async function selectService(serviceKey) {
    saveServiceDraft(selectedServiceKey);   // 이전 사업 내용 저장
    selectedServiceKey = serviceKey;
    committedDocNum = null;

    // 버튼 active 표시
    document.querySelectorAll('.svc-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.svc === serviceKey);
    });

    // 방문요양/방문목욕은 국장(검토자) 없이 담당자+원장만 표시
    const isVisit = (serviceKey === '방문요양' || serviceKey === '방문목욕');
    const reviewerArrow = document.getElementById('reviewerArrow');
    const reviewerGroup = document.getElementById('reviewerPersonGroup');
    if (reviewerArrow) reviewerArrow.style.display = isVisit ? 'none' : '';
    if (reviewerGroup) reviewerGroup.style.display = isVisit ? 'none' : '';
    if (isVisit) {
        const reviewerEl = document.getElementById('reviewer');
        if (reviewerEl) reviewerEl.value = '';
    } else {
        // 주간보호/통합으로 돌아올 때 설정값 복원
        await applySettings();
    }

    // peek(번호 미리보기) + 부서 자동입력
    try {
        const res = await fetch(`/api/docnum/peek/${serviceKey}`);
        const data = await res.json();
        if (data.success) {
            peekedDocNum = data.next_number;
            document.getElementById('docnumPreview').textContent = data.next_number;
            document.getElementById('docnumDisplay').style.display = 'block';
            document.getElementById('btnRollback').style.display = 'none';
            document.getElementById('docNumber').value = data.next_number;
            // 부서 자동 입력 (사용자가 직접 수정 가능)
            if (data.dept) {
                document.getElementById('department').value = data.dept;
            }
        }
    } catch (e) {
        alert('번호 미리보기 오류: ' + e.message);
    }

    loadServiceDraft(serviceKey);   // 새 사업 임시저장 내용 복원
}

// ─── 마지막 번호 취소 ────────────────────────────────────
async function rollbackDocnum() {
    if (!confirm('마지막으로 발행된 번호를 취소하시겠습니까?\n(문서를 이미 제출한 경우에는 사용하지 마세요.)')) return;
    try {
        const res = await fetch('/api/docnum/rollback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ service_key: selectedServiceKey })
        });
        const data = await res.json();
        if (data.success) {
            alert(data.message || '취소되었습니다.');
            committedDocNum = null;
            document.getElementById('btnRollback').style.display = 'none';
            loadDocnumHistory();
            // 현재 선택된 사업 있으면 peek 재조회
            if (selectedServiceKey) await selectService(selectedServiceKey);
            await loadServiceBadges();
        } else {
            alert(data.error || '취소 실패');
        }
    } catch (e) {
        alert('서버 오류: ' + e.message);
    }
}

// ─── 번호 재발행 (수정 후 새 번호로 교체) ───────────────
async function reissueDocnum() {
    if (!committedDocNum || !selectedServiceKey) return;
    if (!confirm(`발행된 번호 [${committedDocNum}]를 취소하고 새 번호로 교체하시겠습니까?`)) return;
    try {
        const res = await fetch('/api/docnum/rollback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ service_key: selectedServiceKey })
        });
        const data = await res.json();
        if (data.success) {
            committedDocNum = null;
            document.getElementById('docnumWarningBanner').style.display = 'none';
            document.getElementById('btnRollback').style.display = 'none';
            await selectService(selectedServiceKey);
            await loadServiceBadges();
            showToast('번호가 취소되었습니다. 미리보기 생성 시 새 번호가 발행됩니다.');
        } else {
            alert(data.error || '취소 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

// ─── 발행 이력 토글 ──────────────────────────────────────
function toggleHistory() {
    historyOpen = !historyOpen;
    const panel = document.getElementById('docnumHistory');
    const btn   = document.querySelector('.btn-history-toggle');
    panel.style.display = historyOpen ? 'block' : 'none';
    btn.classList.toggle('open', historyOpen);
    if (historyOpen) loadDocnumHistory();
}

async function loadDocnumHistory() {
    try {
        const res = await fetch('/api/docnum/history?limit=10');
        const data = await res.json();
        const list = document.getElementById('historyList');
        if (!data.history || data.history.length === 0) {
            list.innerHTML = '<p style="color:var(--gray-400);font-size:.85rem;text-align:center;padding:1rem">이력 없음</p>';
            return;
        }
        list.innerHTML = data.history.map(h => {
            const dt = new Date(h.timestamp);
            const timeStr = `${dt.getMonth()+1}/${dt.getDate()} ${dt.getHours()}:${String(dt.getMinutes()).padStart(2,'0')}`;
            return `<div class="history-item">
                <span class="hist-num">${h.doc_number}</span>
                <span class="hist-time">${timeStr}</span>
            </div>`;
        }).join('');
    } catch (e) { /* 조용히 */ }
}

// ─── 진행 표시바 업데이트 ────────────────────────────────
function setStep(stepNum) {
    currentStep = stepNum;
    document.querySelectorAll('.progress-step').forEach(el => {
        const s = parseInt(el.dataset.step);
        el.classList.remove('active', 'done');
        if (s === stepNum) el.classList.add('active');
        else if (s < stepNum) el.classList.add('done');
    });
    document.querySelectorAll('.progress-line').forEach((el, i) => {
        el.classList.toggle('done', i < stepNum - 1);
    });
}

// ─── 카테고리 목록 로드 ──────────────────────────────────
async function loadCategories() {
    try {
        const res = await fetch('/api/templates');
        const data = await res.json();
        renderCategoryGrid(data.categories);
    } catch (e) {
        document.getElementById('categoryGrid').innerHTML =
            '<p style="color:red;grid-column:1/-1">템플릿 로드 실패: ' + e.message + '</p>';
    }
}

function renderCategoryGrid(categories) {
    const grid = document.getElementById('categoryGrid');
    grid.innerHTML = '';
    categories.forEach(cat => {
        const card = document.createElement('div');
        card.className = 'cat-card';
        card.style.setProperty('--cat-color', cat.color);
        card.dataset.catId = cat.id;
        card.innerHTML = `
            <div style="display:flex;align-items:center;gap:.75rem;">
                <div class="cat-card-icon" style="background:${cat.color}">
                    <i class="fas ${cat.icon}"></i>
                </div>
                <div class="cat-card-text">
                    <div class="cat-card-name">${cat.name}</div>
                    <div class="cat-card-desc">${cat.description}</div>
                </div>
                <i class="fas fa-chevron-right" style="color:${cat.color};opacity:.5;margin-left:auto;font-size:.85rem;"></i>
            </div>
        `;
        card.addEventListener('click', () => openOptionPanel(cat));
        grid.appendChild(card);
    });
}

// ─── 세부 옵션 패널 ──────────────────────────────────────
function openOptionPanel(cat) {
    // 카드 선택 표시
    document.querySelectorAll('.cat-card').forEach(c => c.classList.remove('selected'));
    const activeCard = document.querySelector(`.cat-card[data-cat-id="${cat.id}"]`);
    if (activeCard) activeCard.classList.add('selected');

    selectedCatId = cat.id;

    const panel = document.getElementById('optionPanel');
    const titleEl = document.getElementById('optionPanelTitle');
    const listEl = document.getElementById('optionList');

    titleEl.innerHTML = `<i class="fas ${cat.icon}" style="color:${cat.color};margin-right:.4rem"></i>${cat.name} — 세부 항목 선택`;
    listEl.innerHTML = '';

    cat.options.forEach(opt => {
        const btn = document.createElement('button');
        btn.className = 'opt-btn';
        btn.innerHTML = `
            <span class="opt-btn-label">${opt.label}</span>
            ${opt.sub_label ? `<span class="opt-btn-sub">${opt.sub_label}</span>` : ''}
        `;
        btn.addEventListener('click', () => selectTemplate(opt, cat.name));
        listEl.appendChild(btn);
    });

    panel.style.display = 'block';
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function closeOptionPanel() {
    document.getElementById('optionPanel').style.display = 'none';
    document.querySelectorAll('.cat-card').forEach(c => c.classList.remove('selected'));
    selectedCatId = null;
}

// ─── 템플릿 선택 → Step 2 이동 ──────────────────────────
async function selectTemplate(opt, catName) {
    selectedTemplateId = opt.id;
    try {
        const svcParam = selectedServiceKey ? `?service_key=${encodeURIComponent(selectedServiceKey)}` : '';
        const res = await fetch(`/api/template/${opt.id}${svcParam}`);
        const result = await res.json();
        if (!result.success) { alert(result.error); return; }

        // 폼 채우기 (문서번호는 사업 선택으로 관리 → 덮어쓰지 않음)
        const d = result.data;
        document.getElementById('docTitle').value    = d.title      || '';
        document.getElementById('docBody').value     = d.body       || '';
        document.getElementById('department').value  = d.department || '';
        document.getElementById('docDate').value     = d.date       || document.getElementById('docDate').value;
        document.getElementById('attachments').value = d.attachments || '';
        if (d.receiver !== undefined) document.getElementById('receiver').value = d.receiver || '내부결재';

        // 선택 태그 표시
        const tag = document.getElementById('selectedTemplateTag');
        document.getElementById('selectedTemplateLabel').textContent = `${catName} > ${opt.label}`;
        tag.style.display = 'flex';

        goToStep2();
    } catch (e) {
        alert('템플릿 로드 오류: ' + e.message);
    }
}

// ─── 스텝 이동 ───────────────────────────────────────────
function goToStep2() {
    document.getElementById('step2').style.display = 'block';
    setStep(2);
    document.getElementById('step2').scrollIntoView({ behavior: 'smooth' });
}

function backToStep1() {
    document.getElementById('step2').style.display = 'none';
    document.getElementById('step3').style.display = 'none';
    closeOptionPanel();
    setStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function backToStep2() {
    document.getElementById('step3').style.display = 'none';
    document.getElementById('step2').style.display = 'block';
    setStep(2);
    // 이미 번호가 확정된 경우 경고 배너 표시
    if (committedDocNum) {
        document.getElementById('docnumWarningText').textContent =
            `번호 [${committedDocNum}]이(가) 이미 발행되었습니다. 내용 수정 후 미리보기 재생성 시 같은 번호가 사용됩니다.`;
        document.getElementById('docnumWarningBanner').style.display = 'flex';
    }
    document.getElementById('step2').scrollIntoView({ behavior: 'smooth' });
}

// ─── 폼 내용 지우기 ──────────────────────────────────────
function clearForm() {
    if (!confirm('입력한 내용을 모두 지우시겠습니까?')) return;
    document.getElementById('docTitle').value = '';
    document.getElementById('docBody').value = '';
    document.getElementById('receiver').value = '내부결재';
    document.getElementById('docNumber').value = '';
    document.getElementById('selectedServiceKey').value = '';
    document.getElementById('department').value = '';
    document.getElementById('cooperation').value = '';
    document.getElementById('attachments').value = '';
    // 사업 선택 초기화
    selectedServiceKey = null;
    committedDocNum = null;
    peekedDocNum = null;
    document.querySelectorAll('.svc-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('docnumDisplay').style.display = 'none';
    document.getElementById('docnumWarningBanner').style.display = 'none';
    setTodayDate();
}

// ─── 드래그 & 드롭 ───────────────────────────────────────
function initDropZone() {
    const dropZone = document.getElementById('dropZone');
    ['dragenter', 'dragover'].forEach(evt => {
        dropZone.addEventListener(evt, e => { e.preventDefault(); dropZone.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach(evt => {
        dropZone.addEventListener(evt, e => { e.preventDefault(); dropZone.classList.remove('dragover'); });
    });
    dropZone.addEventListener('drop', e => {
        const files = e.dataTransfer.files;
        if (files.length > 0 && files[0].type === 'application/pdf') handleFile(files[0]);
    });
    dropZone.addEventListener('click', e => {
        if (e.target.tagName !== 'BUTTON' && e.target.tagName !== 'I')
            document.getElementById('pdfInput').click();
    });
}

function initFileInput() {
    document.getElementById('pdfInput').addEventListener('change', e => {
        if (e.target.files.length > 0) handleFile(e.target.files[0]);
    });
}

// ─── PDF 파일 처리 ───────────────────────────────────────
async function handleFile(file) {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
        alert('PDF 파일만 업로드 가능합니다.'); return;
    }
    document.getElementById('dropZone').style.display = 'none';
    document.getElementById('loading').style.display = 'flex';

    const formData = new FormData();
    formData.append('pdf_file', file);

    try {
        const response = await fetch('/upload', { method: 'POST', body: formData });
        const result = await response.json();

        if (result.success) {
            extractedData = result.content;
            document.getElementById('fileName').textContent = result.filename;
            document.getElementById('pageCount').textContent = `${result.content.page_count}페이지`;
            document.getElementById('fileInfo').style.display = 'flex';
            document.getElementById('loading').style.display = 'none';

            fillFormFromExtracted(result.content.parsed);

            // 태그 표시
            const tag = document.getElementById('selectedTemplateTag');
            document.getElementById('selectedTemplateLabel').textContent = `PDF: ${result.filename}`;
            tag.style.display = 'flex';

            goToStep2();
        } else {
            alert(result.error || 'PDF 처리 중 오류가 발생했습니다.');
            resetUpload();
        }
    } catch (err) {
        alert('서버 연결 오류: ' + err.message);
        resetUpload();
    }
}

function fillFormFromExtracted(parsed) {
    if (!parsed) return;
    if (parsed.title)         document.getElementById('docTitle').value    = parsed.title;
    if (parsed.body)          document.getElementById('docBody').value     = parsed.body;
    if (parsed.receiver)      document.getElementById('receiver').value    = parsed.receiver;
    // doc_number는 사업 선택 UI에서 관리하므로 PDF 파싱값 무시
    if (parsed.director)      document.getElementById('reviewer').value    = parsed.director;
    if (parsed.chief)         document.getElementById('approver').value    = parsed.chief;
    if (parsed.phone)         document.getElementById('phone').value       = parsed.phone;
    if (parsed.fax)           document.getElementById('fax').value         = parsed.fax;
    if (parsed.address)       document.getElementById('address').value     = parsed.address;
    if (parsed.attachments && parsed.attachments.length > 0)
        document.getElementById('attachments').value =
            parsed.attachments.map((a, i) => `${i + 1}. ${a}`).join('\n');
}

function resetUpload() {
    document.getElementById('dropZone').style.display = '';
    document.getElementById('fileInfo').style.display = 'none';
    document.getElementById('loading').style.display = 'none';
    document.getElementById('pdfInput').value = '';
    extractedData = null;
}

// ─── 미리보기 생성 ───────────────────────────────────────
async function generatePreview() {
    const title = document.getElementById('docTitle').value.trim();
    if (!title) {
        alert('제목을 입력해주세요.');
        document.getElementById('docTitle').focus();
        return;
    }

    // 사업 선택 없으면 경고
    if (!selectedServiceKey) {
        alert('사업 구분을 먼저 선택해주세요. (목련주간보호 / 목련방문요양 / 목련방문목욕 / 목련통합재가)');
        document.getElementById('serviceSelector').scrollIntoView({ behavior: 'smooth' });
        return;
    }

    // 수신 값을 현재 템플릿 override에 자동 저장 (다음 선택 시 복원)
    if (selectedTemplateId) {
        const receiverVal = document.getElementById('receiver').value.trim();
        fetch('/api/default-templates/override', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ opt_id: selectedTemplateId, receiver: receiverVal })
        }).catch(() => {});
    }

    const data = {
        org_name:    document.getElementById('orgName').value,
        org_sub:     document.getElementById('orgSub').value,
        title,
        body:        document.getElementById('docBody').value,
        date:        document.getElementById('docDate').value,
        drafter:     document.getElementById('drafter').value,
        reviewer:    document.getElementById('reviewer').value,
        approver:    document.getElementById('approver').value,
        doc_number:  committedDocNum || peekedDocNum || document.getElementById('docNumber').value,
        department:  document.getElementById('department').value,
        receiver:    document.getElementById('receiver').value,
        attachments: document.getElementById('attachments').value,
        phone:       document.getElementById('phone').value,
        fax:         document.getElementById('fax').value,
        address:     document.getElementById('address').value,
        website:     document.getElementById('website').value,
        cooperation: document.getElementById('cooperation').value,
    };

    try {
        const res = await fetch('/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        const result = await res.json();
        if (result.success) {
            renderApprovalDocument(result.doc_data);
            document.getElementById('step3').style.display = 'block';
            setStep(3);
            document.getElementById('step3').scrollIntoView({ behavior: 'smooth' });
            // 눈금자 및 인쇄 레이아웃 파란선 추가
            setTimeout(() => {
                addRulerAndPrintLayout(
                    document.getElementById('previewPage'),
                    '.a4-page'
                );
            }, 150);
        }
    } catch (err) {
        alert('문서 생성 오류: ' + err.message);
    }
}

// ─── 내부결재 문서 렌더링 ───────────────────────────────
function renderApprovalDocument(data) {
    const page = document.getElementById('previewPage');
    const formattedBody = formatBody(data.body);

    let attachmentHtml = '';
    if (data.attachments && data.attachments.trim()) {
        const attLines = data.attachments.trim().split('\n');
        const attBody = attLines.join('<br>');
        attachmentHtml = `
            <div class="doc-attachment">
                <span class="doc-attachment-label">붙임</span>
                <div class="doc-attachment-body">${attBody}<span style="margin-left:10px;font-weight:bold;">끝.</span></div>
            </div>`;
    }

    const endMark = (data.attachments && data.attachments.trim())
        ? '' : '<div class="doc-end">끝.</div>';

    page.innerHTML = `
        <!-- 기관 헤더 -->
        <div class="doc-header">
            <div class="doc-header-main">
                <img class="doc-logo" src="/static/img/logo.svg" alt="목련 로고" onerror="this.style.display='none'">
                <div class="doc-header-text">
                    <div class="doc-org-sub">${data.org_sub}</div>
                    <div class="doc-org-name">${data.org_name}</div>
                </div>
            </div>
        </div>

        ${data.receiver ? `<div class="doc-info-line"><span class="doc-info-label">수신</span><span class="doc-info-value">${data.receiver}</span></div>` : ''}

        <div class="doc-title-row">
            <span class="doc-title-label">제목</span>
            <span class="doc-title-text">${data.title}</span>
        </div>

        <hr class="doc-divider-bold">

        <div class="doc-body">${formattedBody}</div>

        ${endMark}
        ${attachmentHtml}

        <!-- 하단 기관장 + 정보 -->
        <div class="doc-bottom-info">
            <div class="doc-footer-org">${data.org_name.split('').join(' ')} 장</div>
            <hr class="doc-bottom-divider">
            <div class="doc-bottom-row">
                <span class="bitem">담당/&nbsp;${data.drafter || ''}</span>
                ${data.reviewer ? `<span class="bitem">${data.reviewer_position}&nbsp;${data.reviewer}</span>` : ''}
                <span class="bitem">${data.approver_position}&nbsp;${data.approver || ''}</span>
            </div>
            <div class="doc-bottom-row doc-bottom-row-sm">
                <span class="bitem">시행&nbsp;${data.doc_number}(${data.date})</span>
                <span class="bitem">전화:&nbsp;${data.phone}</span>
                <span class="bitem">전송:&nbsp;${data.fax}</span>
            </div>
            <div class="doc-bottom-address">
                ${data.address}&nbsp;&nbsp;${data.website}
            </div>
        </div>
    `;
}

// ─── 본문 포맷팅 ─────────────────────────────────────────
function formatBody(text) {
    if (!text) return '';
    const lines = text.split('\n');
    let html = '';
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        if (/^\|.+\|$/.test(line.trim())) {
            // 파이프 테이블 행 수집
            const tableRows = [];
            while (i < lines.length && /^\|.+\|$/.test(lines[i].trim())) {
                tableRows.push(lines[i].trim());
                i++;
            }
            // HTML 테이블 생성
            html += '<table class="doc-table">';
            tableRows.forEach((row, idx) => {
                const cells = row.slice(1, -1).split('|');
                const tag = idx === 0 ? 'th' : 'td';
                html += '<tr>' + cells.map(c => {
                    const esc = c.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                    return `<${tag}>${esc}</${tag}>`;
                }).join('') + '</tr>';
            });
            html += '</table>';
        } else {
            const escaped = line
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
            // "- 아 래 -" 같은 패턴(앞뒤 대시로 감싼 텍스트)은 가운데 정렬
            if (/^\s*-\s+\S.*\S\s+-\s*$/.test(line)) {
                html += `<div style="text-align:center">${escaped.trim()}</div>`;
            // "(단위: 원)" / "(단위: 천원)" 패턴은 표 너비에 맞춰 우측 정렬
            } else if (/^\(단위\s*:\s*\S+\)/.test(line)) {
                html += `<div style="width:80%;margin:0 auto 2px auto;text-align:right;font-size:0.9em">${escaped.trim()}</div>`;
            } else {
                html += escaped + '<br>';
            }
            i++;
        }
    }
    return html.replace(/<br>$/, '');
}

// ─── 표 삽입 ─────────────────────────────────────────────
function showTableInsertPanel() {
    const panel = document.getElementById('tableInsertPanel');
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    if (panel.style.display === 'block') {
        document.getElementById('tableRowCount').focus();
    }
}

function hideTableInsertPanel() {
    document.getElementById('tableInsertPanel').style.display = 'none';
}

function insertTable() {
    const rows = Math.max(1, parseInt(document.getElementById('tableRowCount').value) || 3);
    const unit = document.getElementById('tableUnit').value;
    const textarea = document.getElementById('docBody');

    let table = '';
    if (unit) {
        table += `(단위: ${unit})\n`;
    }
    table += '|순번|직종|이름|금액|날짜|비고|\n';
    for (let i = 1; i <= rows; i++) {
        table += `|${i}|요양보호사||30,000||계좌이체|\n`;
    }
    const total = (rows * 30000).toLocaleString();
    table += `||합계||${total}|||`;

    const start = textarea.selectionStart;
    const end   = textarea.selectionEnd;
    const val   = textarea.value;
    const before = val.substring(0, start);
    const after  = val.substring(end);
    const sep = (before.length > 0 && !before.endsWith('\n')) ? '\n' : '';

    textarea.value = before + sep + table + after;
    const pos = before.length + sep.length + table.length;
    textarea.setSelectionRange(pos, pos);
    textarea.focus();
    hideTableInsertPanel();
}

// ─── 인쇄 ────────────────────────────────────────────────
function printDocument() {
    window.print();
}

// ─── 공문 목록 (배치) ───────────────────────────────────
async function addToDocBatch() {
    if (!peekedDocNum && !committedDocNum) {
        alert('먼저 미리보기를 생성하세요.');
        return;
    }

    // 번호가 아직 확정 안 된 경우 → 이 시점에 commit
    if (!committedDocNum) {
        try {
            const cr = await fetch('/api/docnum/commit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    service_key: selectedServiceKey,
                    title:       document.getElementById('docTitle').value.trim(),
                    receiver:    document.getElementById('receiver').value.trim(),
                    body:        document.getElementById('docBody').value,
                    department:  document.getElementById('department').value,
                    drafter:     document.getElementById('drafter').value,
                    reviewer:    document.getElementById('reviewer').value,
                    approver:    document.getElementById('approver').value,
                    date:        document.getElementById('docDate').value,
                    cooperation: document.getElementById('cooperation').value,
                    attachments: document.getElementById('attachments').value,
                    org_name:    document.getElementById('orgName').value,
                    org_sub:     document.getElementById('orgSub').value,
                    phone:       document.getElementById('phone').value,
                    fax:         document.getElementById('fax').value,
                    address:     document.getElementById('address').value,
                    website:     document.getElementById('website').value,
                })
            });
            const cd = await cr.json();
            if (!cd.success) { alert('번호 발행 오류: ' + (cd.error || '')); return; }
            committedDocNum = cd.doc_number;
            document.getElementById('docNumber').value = committedDocNum;
            document.getElementById('docnumPreview').textContent = committedDocNum;
            document.getElementById('btnRollback').style.display = 'inline-flex';
            await loadServiceBadges();
            // 미리보기 번호 갱신
            const sihaeng = document.querySelector('.doc-bottom-row-sm .bitem:first-child');
            if (sihaeng) sihaeng.textContent = '시행\u00a0' + committedDocNum + '(' + document.getElementById('docDate').value + ')';
        } catch (e) {
            alert('번호 발행 서버 오류: ' + e.message);
            return;
        }
    }

    const item = {
        doc_number: committedDocNum,
        title:      document.getElementById('docTitle').value.trim(),
        date:       document.getElementById('docDate').value.trim(),
        service:    selectedServiceKey || '',
        receiver:   document.getElementById('receiver').value.trim(),
    };
    if (docBatchList.some(d => d.doc_number === item.doc_number)) {
        showToast('이미 목록에 추가된 공문입니다.');
        document.getElementById('docBatchSection').style.display = 'block';
        document.getElementById('docBatchSection').scrollIntoView({ behavior: 'smooth' });
        return;
    }
    docBatchList.push(item);
    renderDocBatch();
    document.getElementById('docBatchSection').style.display = 'block';
    showToast('공문 목록에 추가되었습니다.');
    document.getElementById('docBatchSection').scrollIntoView({ behavior: 'smooth' });

    // 현재 폼 데이터를 템플릿 override로 저장 (selectedTemplateId 기준)
    if (selectedTemplateId) {
        fetch('/api/default-templates/override', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                opt_id:      selectedTemplateId,
                title:       document.getElementById('docTitle').value.trim(),
                body:        document.getElementById('docBody').value,
                receiver:    document.getElementById('receiver').value.trim(),
                department:  document.getElementById('department').value.trim(),
                attachments: document.getElementById('attachments').value.trim(),
            })
        }).catch(() => {});
    }
}

function renderDocBatch() {
    const list = document.getElementById('docBatchList');
    const badge = document.getElementById('batchCountBadge');
    if (badge) badge.textContent = docBatchList.length + '건';
    if (!docBatchList.length) {
        list.innerHTML = '<p class="doc-batch-empty">목록에 추가된 공문이 없습니다.</p>';
        return;
    }
    list.innerHTML = `
        <table class="batch-table">
            <thead>
                <tr>
                    <th>번호</th>
                    <th>제목</th>
                    <th>사업</th>
                    <th>수신</th>
                    <th>날짜</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>
                ${docBatchList.map((item, idx) => `
                <tr class="batch-row" id="batch-row-${idx}">
                    <td class="batch-num">${item.doc_number}</td>
                    <td class="batch-title">${item.title || '(제목 없음)'}</td>
                    <td class="batch-svc">${item.service}</td>
                    <td class="batch-receiver">${item.receiver || ''}</td>
                    <td class="batch-date">${item.date}</td>
                    <td><button class="btn-delete-doc" onclick="removeFromBatch(${idx})" title="목록에서 제거"><i class="fas fa-times"></i></button></td>
                </tr>`).join('')}
            </tbody>
        </table>`;
}

function removeFromBatch(idx) {
    docBatchList.splice(idx, 1);
    renderDocBatch();
    if (!docBatchList.length) {
        document.getElementById('docBatchSection').style.display = 'none';
    }
}

function clearDocBatch() {
    if (!docBatchList.length) return;
    if (!confirm('공문 목록을 초기화하시겠습니까?')) return;
    docBatchList = [];
    renderDocBatch();
    document.getElementById('docBatchSection').style.display = 'none';
}

// ─── 공문 목록 모달 ─────────────────────────────────────
function openDocList() {
    document.getElementById('docListModal').classList.add('open');
    loadDocList();
}

function closeDocList(e) {
    if (!e || e.target === document.getElementById('docListModal')) {
        document.getElementById('docListModal').classList.remove('open');
    }
}

async function loadDocList() {
    const body = document.getElementById('docListBody');
    body.innerHTML = '<p class="doc-list-empty"><i class="fas fa-spinner fa-spin"></i> 로딩 중...</p>';
    try {
        const res = await fetch('/api/docnum/history?limit=50');
        const data = await res.json();
        _cachedDocList = data.history || [];
        if (_cachedDocList.length === 0) {
            body.innerHTML = '<p class="doc-list-empty">생성된 공문이 없습니다.</p>';
            return;
        }
        const searchEl = document.getElementById('docSearchInput');
        if (searchEl) searchEl.value = '';
        renderDocListItems(_cachedDocList, body);
    } catch (e) {
        body.innerHTML = `<p class="doc-list-empty" style="color:red">로드 실패: ${e.message}</p>`;
    }
}

async function deleteDoc(docId, docNumber) {
    if (!confirm(`[​${docNumber}]​ 공문을 삭제하시겠습니까?\n\n삭제 시 해당 번호가 사라지고, 운용에 따라 발행 카운터가 재조정됩니다.`)) return;
    try {
        const res = await fetch(`/api/docnum/history/${docId}`, { method: 'DELETE' });
        const result = await res.json();
        if (result.success) {
            // 목록에서 아이템 정제거
            const item = document.getElementById(`item-${docId}`);
            if (item) {
                item.style.transition = 'opacity .3s';
                item.style.opacity = '0';
                setTimeout(() => item.remove(), 300);
            }
            // 콴일 내 목록이 비면 안내
            if (document.querySelectorAll('.doc-list-item').length <= 1) {
                setTimeout(() => {
                    document.getElementById('docListBody').innerHTML = '<p class="doc-list-empty">생성된 공문이 없습니다.</p>';
                }, 350);
            }
            // 서비스 배지 및 현재선택 미리보기 갱신
            await loadServiceBadges();
            if (result.counter_reset && selectedServiceKey) {
                await selectService(selectedServiceKey);
            }
        } else {
            alert('삭제 실패: ' + (result.error || ''));
        }
    } catch (e) {
        alert('서버 오류: ' + e.message);
    }
}

// ═══════════════════════════════════════════════════════════
//  공문 유형 관리 (커스텀 템플릿 CRUD)
// ═══════════════════════════════════════════════════════════

// ─── 모달 열기/닫기 ─────────────────────────────────────

function openTemplateManager() {
    document.getElementById('tmplMgrModal').style.display = 'flex';
    loadDefaultCategories();
    loadCustomCategories();
}

function closeTmplMgr(e) {
    if (e && e.target !== document.getElementById('tmplMgrModal')) return;
    document.getElementById('tmplMgrModal').style.display = 'none';
    // 카테고리 그리드 새로고침
    loadCategories();
}

// 색상 프리셋 클릭 → color input 동기화
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.preset-color').forEach(el => {
        el.addEventListener('click', () => {
            document.getElementById('newCatColor').value = el.dataset.color;
        });
    });
});

// ─── 커스텀 카테고리 목록 렌더 ──────────────────────────

async function loadCustomCategories() {
    try {
        const res = await fetch('/api/custom-templates');
        const data = await res.json();
        renderCustomCatList(data.categories || []);
    } catch (e) {
        document.getElementById('customCatList').innerHTML =
            `<p style="color:red">로드 실패: ${e.message}</p>`;
    }
}

function renderCustomCatList(cats) {
    const wrap = document.getElementById('customCatList');
    if (!cats.length) {
        wrap.innerHTML = '<p class="tmgr-empty">추가된 공문 유형이 없습니다.</p>';
        return;
    }
    wrap.innerHTML = cats.map(cat => `
        <div class="tmgr-cat-card" id="tmgr-cat-${cat.id}">
            <div class="tmgr-cat-header">
                <div style="display:flex;align-items:center;gap:.6rem">
                    <span class="tmgr-cat-icon-dot" style="background:${cat.color}">
                        <i class="fas ${cat.icon}"></i>
                    </span>
                    <div>
                        <div class="tmgr-cat-name">${cat.name}</div>
                        <div class="tmgr-cat-desc">${cat.description || ''}</div>
                    </div>
                </div>
                <div class="tmgr-cat-actions">
                    <button class="btn btn-sm btn-outline" onclick="openEditCat('${cat.id}','${escHtml(cat.name)}','${escHtml(cat.description||'')}','${cat.icon}','${cat.color}')">
                        <i class="fas fa-edit"></i> 편집
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="deleteCustomCategory('${cat.id}')">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>

            <!-- 세부 항목 목록 -->
            <div class="tmgr-options-wrap">
                ${cat.options.length ? cat.options.map(opt => `
                    <div class="tmgr-opt-row" id="tmgr-opt-${opt.id}">
                        <span class="tmgr-opt-label">${opt.label}</span>
                        ${opt.sub_label ? `<span class="tmgr-opt-sub">${opt.sub_label}</span>` : ''}
                        <span class="tmgr-opt-title-preview">${opt.data?.title || ''}</span>
                        <div class="tmgr-opt-actions">
                            <button class="btn btn-sm btn-outline" onclick='openEditOption("${cat.id}", ${JSON.stringify(opt).replace(/'/g,"&#39;")})'>
                                <i class="fas fa-edit"></i>
                            </button>
                            <button class="btn btn-sm btn-danger" onclick="deleteCustomOption('${cat.id}','${opt.id}')">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    </div>
                `).join('') : '<p class="tmgr-opt-empty">세부 항목 없음</p>'}
                <button class="btn btn-sm btn-outline tmgr-add-opt-btn" onclick="openAddOption('${cat.id}')">
                    <i class="fas fa-plus"></i> 세부 항목 추가
                </button>
            </div>
        </div>
    `).join('');
}

function escHtml(str) {
    return String(str).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ─── 카테고리 추가 ──────────────────────────────────────

async function addCustomCategory() {
    const name  = document.getElementById('newCatName').value.trim();
    const desc  = document.getElementById('newCatDesc').value.trim();
    const icon  = document.getElementById('newCatIcon').value.trim() || 'fa-file-alt';
    const color = document.getElementById('newCatColor').value;

    if (!name) { alert('유형 이름을 입력하세요.'); return; }

    try {
        const res = await fetch('/api/custom-templates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, description: desc, icon, color }),
        });
        const data = await res.json();
        if (!data.success) { alert(data.error); return; }

        // 입력 초기화
        ['newCatName','newCatDesc'].forEach(id => document.getElementById(id).value = '');
        document.getElementById('newCatIcon').value = 'fa-file-alt';
        document.getElementById('newCatColor').value = '#2563eb';

        loadCustomCategories();
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

// ─── 카테고리 편집 인라인 폼 ─────────────────────────────

function openEditCat(catId, name, desc, icon, color) {
    const wrap = document.getElementById(`tmgr-cat-${catId}`);
    const header = wrap.querySelector('.tmgr-cat-header');
    // 이미 편집 중이면 닫기
    if (wrap.querySelector('.tmgr-inline-edit')) {
        wrap.querySelector('.tmgr-inline-edit').remove();
        return;
    }
    const form = document.createElement('div');
    form.className = 'tmgr-inline-edit';
    form.innerHTML = `
        <div class="tmgr-form-row">
            <div class="tmgr-form-group">
                <label>이름</label>
                <input type="text" id="editCatName_${catId}" class="form-control" value="${escHtml(name)}">
            </div>
            <div class="tmgr-form-group">
                <label>설명</label>
                <input type="text" id="editCatDesc_${catId}" class="form-control" value="${escHtml(desc)}">
            </div>
        </div>
        <div class="tmgr-form-row">
            <div class="tmgr-form-group">
                <label>아이콘</label>
                <input type="text" id="editCatIcon_${catId}" class="form-control" value="${icon}">
            </div>
            <div class="tmgr-form-group tmgr-color-group">
                <label>색상</label>
                <input type="color" id="editCatColor_${catId}" value="${color}" class="tmgr-color-input">
            </div>
        </div>
        <div style="display:flex;gap:.5rem;margin-top:.5rem">
            <button class="btn btn-primary btn-sm" onclick="saveEditCat('${catId}')"><i class="fas fa-save"></i> 저장</button>
            <button class="btn btn-secondary btn-sm" onclick="this.closest('.tmgr-inline-edit').remove()">취소</button>
        </div>
    `;
    header.after(form);
}

async function saveEditCat(catId) {
    const name  = document.getElementById(`editCatName_${catId}`).value.trim();
    const desc  = document.getElementById(`editCatDesc_${catId}`).value.trim();
    const icon  = document.getElementById(`editCatIcon_${catId}`).value.trim();
    const color = document.getElementById(`editCatColor_${catId}`).value;
    if (!name) { alert('이름을 입력하세요.'); return; }

    try {
        const res = await fetch(`/api/custom-templates/${catId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, description: desc, icon, color }),
        });
        const data = await res.json();
        if (!data.success) { alert(data.error); return; }
        loadCustomCategories();
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

// ─── 카테고리 삭제 ──────────────────────────────────────

async function deleteCustomCategory(catId) {
    if (!confirm('이 공문 유형과 모든 세부 항목을 삭제하시겠습니까?')) return;
    try {
        const res = await fetch(`/api/custom-templates/${catId}`, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) loadCustomCategories();
        else alert(data.error);
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

// ─── 세부 항목 추가/편집 모달 ────────────────────────────

function openAddOption(catId) {
    document.getElementById('optEditTitle').innerHTML = '<i class="fas fa-plus"></i> 세부 항목 추가';
    document.getElementById('optEditCatId').value  = catId;
    document.getElementById('optEditOptId').value  = '';
    ['optEditLabel','optEditSubLabel','optEditDocTitle','optEditBody','optEditDept','optEditReceiver']
        .forEach(id => document.getElementById(id).value = '');
    document.getElementById('optionEditModal').style.display = 'flex';
}

function openEditOption(catId, opt) {
    document.getElementById('optEditTitle').innerHTML = '<i class="fas fa-edit"></i> 세부 항목 편집';
    document.getElementById('optEditCatId').value         = catId;
    document.getElementById('optEditOptId').value         = opt.id;
    document.getElementById('optEditLabel').value         = opt.label || '';
    document.getElementById('optEditSubLabel').value      = opt.sub_label || '';
    document.getElementById('optEditDocTitle').value      = opt.data?.title || '';
    document.getElementById('optEditBody').value          = opt.data?.body || '';
    document.getElementById('optEditDept').value          = opt.data?.department || '';
    document.getElementById('optEditReceiver').value      = opt.data?.receiver || '';
    document.getElementById('optionEditModal').style.display = 'flex';
}

function closeOptionEditModal(e) {
    if (e && e.target !== document.getElementById('optionEditModal')) return;
    document.getElementById('optionEditModal').style.display = 'none';
}

async function saveOptionEdit() {
    const catId    = document.getElementById('optEditCatId').value;
    const optId    = document.getElementById('optEditOptId').value;
    const label    = document.getElementById('optEditLabel').value.trim();
    if (!label) { alert('항목 이름을 입력하세요.'); return; }

    const payload = {
        label,
        sub_label:  document.getElementById('optEditSubLabel').value.trim(),
        title:      document.getElementById('optEditDocTitle').value.trim(),
        body:       document.getElementById('optEditBody').value,
        department: document.getElementById('optEditDept').value.trim(),
        receiver:   document.getElementById('optEditReceiver').value.trim(),
    };

    try {
        let url, method;

        // 기본 유형 오버라이드인 경우
        if (catId === '__default__') {
            payload.opt_id = optId;
            url    = '/api/default-templates/override';
            method = 'POST';
        } else if (optId) {
            url    = `/api/custom-templates/${catId}/options/${optId}`;
            method = 'PUT';
        } else {
            url    = `/api/custom-templates/${catId}/options`;
            method = 'POST';
        }
        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!data.success) { alert(data.error); return; }
        document.getElementById('optionEditModal').style.display = 'none';

        // 기본 유형이면 기본 목록 갱신, 커스텀이면 커스텀 목록 갱신
        if (catId === '__default__') {
            loadDefaultCategories();
        } else {
            loadCustomCategories();
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

// ─── 세부 항목 삭제 ─────────────────────────────────────

async function deleteCustomOption(catId, optId) {
    if (!confirm('이 세부 항목을 삭제하시겠습니까?')) return;
    try {
        const res = await fetch(`/api/custom-templates/${catId}/options/${optId}`, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) loadCustomCategories();
        else alert(data.error);
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

// ═══════════════════════════════════════════════════════════
//  기본 공문 유형 편집 (오버라이드)
// ═══════════════════════════════════════════════════════════

async function loadDefaultCategories() {
    try {
        const res = await fetch('/api/default-templates');
        const data = await res.json();
        renderDefaultCatList(data.categories || []);
    } catch (e) {
        document.getElementById('defaultCatList').innerHTML =
            `<p style="color:red">로드 실패: ${e.message}</p>`;
    }
}

function renderDefaultCatList(cats) {
    const wrap = document.getElementById('defaultCatList');
    if (!cats.length) {
        wrap.innerHTML = '<p class="tmgr-empty">기본 공문 유형이 없습니다.</p>';
        return;
    }
    wrap.innerHTML = cats.map(cat => `
        <div class="tmgr-cat-card tmgr-cat-default" id="tmgr-def-${cat.id}">
            <div class="tmgr-cat-header">
                <div style="display:flex;align-items:center;gap:.6rem">
                    <span class="tmgr-cat-icon-dot" style="background:${cat.color}">
                        <i class="fas ${cat.icon}"></i>
                    </span>
                    <div>
                        <div class="tmgr-cat-name">${cat.name}</div>
                        <div class="tmgr-cat-desc">${cat.description || ''}</div>
                    </div>
                </div>
                <span class="tmgr-badge-default">기본</span>
            </div>
            <div class="tmgr-options-wrap">
                ${cat.options.map(opt => `
                    <div class="tmgr-opt-row ${opt.overridden ? 'tmgr-opt-overridden' : ''}" id="tmgr-def-opt-${opt.id}">
                        <span class="tmgr-opt-label">${opt.label}</span>
                        ${opt.sub_label ? `<span class="tmgr-opt-sub">${opt.sub_label}</span>` : ''}
                        <span class="tmgr-opt-title-preview">${opt.data?.title || ''}</span>
                        ${opt.overridden ? '<span class="tmgr-badge-edited" title="편집됨">편집됨</span>' : ''}
                        <div class="tmgr-opt-actions">
                            <button class="btn btn-sm btn-outline" onclick='openEditDefaultOption("${cat.id}", ${JSON.stringify(opt).replace(/'/g,"&#39;")})'>
                                <i class="fas fa-edit"></i>
                            </button>
                            ${opt.overridden ? `<button class="btn btn-sm btn-warning" onclick="resetDefaultOption('${opt.id}')" title="원본 복원"><i class="fas fa-undo"></i></button>` : ''}
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>
    `).join('');
}

function openEditDefaultOption(catId, opt) {
    document.getElementById('optEditTitle').innerHTML = '<i class="fas fa-edit"></i> 기본 세부 항목 편집';
    document.getElementById('optEditCatId').value         = '__default__';
    document.getElementById('optEditOptId').value         = opt.id;
    document.getElementById('optEditLabel').value         = opt.label || '';
    document.getElementById('optEditSubLabel').value      = opt.sub_label || '';
    document.getElementById('optEditDocTitle').value      = opt.data?.title || '';
    document.getElementById('optEditBody').value          = opt.data?.body || '';
    document.getElementById('optEditDept').value          = opt.data?.department || '';
    document.getElementById('optEditReceiver').value      = opt.data?.receiver || '';
    document.getElementById('optionEditModal').style.display = 'flex';
}

async function resetDefaultOption(optId) {
    if (!confirm('이 항목을 원본(초기값)으로 복원하시겠습니까?')) return;
    try {
        const res = await fetch(`/api/default-templates/override/${optId}`, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) loadDefaultCategories();
        else alert(data.error || '복원 실패');
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

// ═══════════════════════════════════════════════════════
//   신규 기능: 설정, 즐겨찾기, PDF저장, 복사, 검색, 통계
// ═══════════════════════════════════════════════════════

//  설정 

async function applySettings() {
    try {
        const res = await fetch('/api/settings');
        const cfg = await res.json();
        const map = {
            orgName: 'orgName', orgSub: 'orgSub',
            phone: 'phone', fax: 'fax',
            address: 'address', website: 'website',
            reviewer: 'reviewer', approver: 'approver', drafter: 'drafter',
        };
        for (const [k, id] of Object.entries(map)) {
            const el = document.getElementById(id);
            if (el && cfg[k] !== undefined) el.value = cfg[k];
        }
        const cfgMap = {
            orgName: 'cfg_orgName', orgSub: 'cfg_orgSub',
            phone: 'cfg_phone', fax: 'cfg_fax',
            address: 'cfg_address', website: 'cfg_website',
            reviewer: 'cfg_reviewer', approver: 'cfg_approver', drafter: 'cfg_drafter',
        };
        for (const [k, id] of Object.entries(cfgMap)) {
            const el = document.getElementById(id);
            if (el && cfg[k] !== undefined) el.value = cfg[k];
        }
    } catch (e) { /* 조용히 실패 */ }
}

function openSettings() {
    applySettings();
    // 관리자인 경우 계정 관리 탭 표시
    const accountsTab = document.getElementById('stabAccounts');
    if (accountsTab) {
        accountsTab.style.display = (typeof USER_ROLE !== 'undefined' && USER_ROLE === 'admin') ? '' : 'none';
    }
    switchSettingsTab('org');
    document.getElementById('settingsModal').style.display = 'flex';
}

function switchSettingsTab(tab) {
    document.querySelectorAll('.stab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.settings-tab-panel').forEach(p => p.style.display = 'none');
    if (tab === 'org') {
        document.querySelector('.stab[onclick*="org"]').classList.add('active');
        document.getElementById('stpOrg').style.display = '';
    } else if (tab === 'accounts') {
        document.querySelector('.stab[onclick*="accounts"]').classList.add('active');
        document.getElementById('stpAccounts').style.display = '';
        loadUserList();
    }
}

function closeSettings(e) {
    if (e && e.target !== document.getElementById('settingsModal')) return;
    document.getElementById('settingsModal').style.display = 'none';
}

async function saveSettings() {
    const payload = {
        orgName:  document.getElementById('cfg_orgName').value,
        orgSub:   document.getElementById('cfg_orgSub').value,
        phone:    document.getElementById('cfg_phone').value,
        fax:      document.getElementById('cfg_fax').value,
        address:  document.getElementById('cfg_address').value,
        website:  document.getElementById('cfg_website').value,
        reviewer: document.getElementById('cfg_reviewer').value,
        approver: document.getElementById('cfg_approver').value,
        drafter:  document.getElementById('cfg_drafter').value,
    };
    try {
        const res  = await fetch('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (data.success) {
            await applySettings();
            document.getElementById('settingsModal').style.display = 'none';
            showToast('설정이 저장되었습니다.');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

//  즐겨찾기 

async function openFavorites() {
    document.getElementById('favoritesModal').style.display = 'flex';
    try {
        const res  = await fetch('/api/favorites');
        const data = await res.json();
        const list = data.favorites || [];
        const body = document.getElementById('favListBody');
        if (!list.length) {
            body.innerHTML = '<p class="doc-list-empty">저장된 즐겨찾기가 없습니다.</p>';
            return;
        }
        body.innerHTML = list.map(f => `
            <div class="fav-item" id="fav-${f.id}">
                <div class="fav-info" onclick='applyFavorite(${JSON.stringify(f).replace(/'/g,"&#39;")})' title="클릭하면 폼에 적용">
                    <div class="fav-label"><i class="fas fa-star" style="color:#f59e0b"></i> ${f.label}</div>
                    <div class="fav-meta">
                        ${f.receiver   ? '<span>수신: '  + f.receiver   + '</span>' : ''}
                        ${f.department ? '<span>부서: '  + f.department + '</span>' : ''}
                        <span>${(f.created_at||'').slice(0,10)}</span>
                    </div>
                </div>
                <button class="btn-delete-doc" onclick="deleteFavorite('${f.id}')"><i class="fas fa-trash"></i></button>
            </div>
        `).join('');
    } catch (e) {
        document.getElementById('favListBody').innerHTML = `<p style="color:red">오류: ${e.message}</p>`;
    }
}

function closeFavorites(e) {
    if (e && e.target !== document.getElementById('favoritesModal')) return;
    document.getElementById('favoritesModal').style.display = 'none';
}

function applyFavorite(fav) {
    if (fav.receiver)   document.getElementById('receiver').value   = fav.receiver;
    if (fav.department) document.getElementById('department').value = fav.department;
    if (fav.drafter)    document.getElementById('drafter').value    = fav.drafter;
    if (fav.body)       document.getElementById('docBody').value    = fav.body;
    document.getElementById('favoritesModal').style.display = 'none';
    showToast('"' + fav.label + '" 적용되었습니다.');
}

async function saveFavorite() {
    const label = prompt('즐겨찾기 이름을 입력하세요:');
    if (!label) return;
    const payload = {
        label,
        receiver:   document.getElementById('receiver').value.trim(),
        department: document.getElementById('department').value.trim(),
        drafter:    document.getElementById('drafter').value.trim(),
        body:       document.getElementById('docBody').value,
    };
    try {
        const res  = await fetch('/api/favorites', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (data.success) showToast('즐겨찾기에 저장되었습니다.');
        else alert(data.error);
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

async function deleteFavorite(favId) {
    if (!confirm('이 즐겨찾기를 삭제하시겠습니까?')) return;
    await fetch('/api/favorites/' + favId, { method: 'DELETE' });
    openFavorites();
}

//  PDF 다운로드 

function downloadPdf() {
    const el    = document.getElementById('previewPage');
    const title = (document.getElementById('docTitle').value || '내부결재').slice(0, 40);
    const opt   = {
        margin:      [10, 10, 10, 10],
        filename:    title + '.pdf',
        image:       { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF:       { unit: 'mm', format: 'a4', orientation: 'portrait' },
    };
    html2pdf().set(opt).from(el).save();
}

//  공문 복사 재사용 

async function copyDoc(docId) {
    try {
        const res  = await fetch('/api/docnum/history/' + docId);
        const data = await res.json();
        if (!data.success) { alert(data.error); return; }
        const h = data.item;

        if (h.title)       document.getElementById('docTitle').value    = h.title;
        if (h.receiver)    document.getElementById('receiver').value    = h.receiver;
        if (h.body)        document.getElementById('docBody').value     = h.body;
        if (h.department)  document.getElementById('department').value  = h.department;
        if (h.drafter)     document.getElementById('drafter').value     = h.drafter;
        if (h.reviewer)    document.getElementById('reviewer').value    = h.reviewer;
        if (h.approver)    document.getElementById('approver').value    = h.approver;
        if (h.cooperation) document.getElementById('cooperation').value = h.cooperation;
        if (h.attachments) document.getElementById('attachments').value = h.attachments;
        if (h.org_name)    document.getElementById('orgName').value     = h.org_name;
        if (h.org_sub)     document.getElementById('orgSub').value      = h.org_sub;
        if (h.phone)       document.getElementById('phone').value       = h.phone;
        if (h.fax)         document.getElementById('fax').value         = h.fax;
        if (h.address)     document.getElementById('address').value     = h.address;
        if (h.website)     document.getElementById('website').value     = h.website;

        if (h.service_key) await selectService(h.service_key);

        document.getElementById('docListModal').classList.remove('open');
        setStep(2);
        document.getElementById('step2').scrollIntoView({ behavior: 'smooth' });
        showToast('공문 내용이 복사되었습니다. 수정 후 새로 발행하세요.');
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

//  공문 목록 검색 

let _cachedDocList = [];

function filterDocList() {
    const q    = (document.getElementById('docSearchInput')?.value || '').toLowerCase();
    const body = document.getElementById('docListBody');
    const filtered = q
        ? _cachedDocList.filter(h =>
            (h.title      || '').toLowerCase().includes(q) ||
            (h.doc_number || '').toLowerCase().includes(q) ||
            (h.receiver   || '').toLowerCase().includes(q)
          )
        : _cachedDocList;
    if (!filtered.length) {
        body.innerHTML = '<p class="doc-list-empty">검색 결과가 없습니다.</p>';
        return;
    }
    renderDocListItems(filtered, body);
}

function renderDocListItems(list, container) {
    container.innerHTML = list.map(h => {
        const dt      = new Date(h.timestamp);
        const timeStr = `${dt.getFullYear()}.${dt.getMonth()+1}.${dt.getDate()} ${dt.getHours()}:${String(dt.getMinutes()).padStart(2,'0')}`;
        const safeNum = (h.doc_number || '').replace(/'/g, '\\u0027');
        const hasDetail = h.body || h.receiver || h.department;
        const detailHtml = hasDetail ? `
            <div class="doc-detail-panel" id="detail-${h.id}" style="display:none;">
                ${h.receiver   ? `<div class="doc-detail-row"><span class="doc-detail-label">수신</span><span>${h.receiver}</span></div>` : ''}
                ${h.department ? `<div class="doc-detail-row"><span class="doc-detail-label">부서</span><span>${h.department}</span></div>` : ''}
                ${h.body       ? `<div class="doc-detail-row"><span class="doc-detail-label">본문</span><pre class="doc-detail-body">${h.body.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</pre></div>` : ''}
            </div>` : '';
        return `
            <div class="doc-list-item" id="item-${h.id}">
                <span class="doc-list-num">${h.doc_number}</span>
                <div class="doc-list-info">
                    <div class="doc-list-title">${h.title || '(제목 없음)'}</div>
                    <div class="doc-list-meta">${timeStr}${h.receiver ? '&nbsp;&nbsp;| 수신: ' + h.receiver : ''}</div>
                </div>
                ${hasDetail ? `<button class="btn-detail-doc" onclick="toggleDocDetail('${h.id}')" title="상세보기"><i class="fas fa-chevron-down"></i></button>` : ''}
                <button class="btn-copy-doc" onclick="copyDoc('${h.id}')" title="이 공문 복사">
                    <i class="fas fa-copy"></i>
                </button>
                <button class="btn-delete-doc" onclick="deleteDoc('${h.id}', '${safeNum}')">
                    <i class="fas fa-trash"></i> 삭제
                </button>
            </div>
            ${detailHtml}`;
    }).join('');
}

function toggleDocDetail(id) {
    const panel = document.getElementById(`detail-${id}`);
    const icon  = document.querySelector(`#item-${id} .btn-detail-doc i`);
    if (!panel) return;
    const isOpen = panel.style.display !== 'none';
    panel.style.display = isOpen ? 'none' : 'block';
    if (icon) icon.className = isOpen ? 'fas fa-chevron-down' : 'fas fa-chevron-up';
}

//  통계 

async function loadStats() {
    const body = document.getElementById('statsBody');
    body.innerHTML = '<p class="doc-list-empty"><i class="fas fa-spinner fa-spin"></i> 집계 중...</p>';
    try {
        const res  = await fetch('/api/stats');
        const data = await res.json();
        if (!data.total) {
            body.innerHTML = '<p class="doc-list-empty">통계 데이터가 없습니다.</p>';
            return;
        }
        const years = Object.keys(data.year_stats).sort((a, b) => b - a);
        let html = `<div class="stats-total">전체 발행 <strong>${data.total}건</strong></div>`;
        years.forEach(yr => {
            const ys = data.year_stats[yr];
            html += `<div class="stats-year-block">
                <div class="stats-year-title">${yr}년 &mdash; 합계 ${ys.total}건</div>
                <div class="stats-svc-list">`;
            for (const [svc, cnt] of Object.entries(ys.by_service)) {
                const pct = Math.round((cnt / ys.total) * 100);
                html += `<div class="stats-svc-row">
                    <span class="stats-svc-name">${svc}</span>
                    <div class="stats-bar-wrap"><div class="stats-bar" style="width:${pct}%"></div></div>
                    <span class="stats-cnt">${cnt}건</span>
                </div>`;
            }
            html += `</div></div>`;
        });
        body.innerHTML = html;
    } catch (e) {
        body.innerHTML = `<p style="color:red">오류: ${e.message}</p>`;
    }
}

function switchDocListTab(tab, btn) {
    document.querySelectorAll('.dltab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('doclist-tab-list').style.display  = tab === 'list'  ? 'block' : 'none';
    document.getElementById('doclist-tab-stats').style.display = tab === 'stats' ? 'block' : 'none';
    if (tab === 'stats') loadStats();
}

//  Toast 알림 

function showToast(msg) {
    let toast = document.getElementById('toastMsg');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'toastMsg';
        document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.className = 'toast-show';
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => { toast.className = ''; }, 2600);
}

// ═══════════════════════════════════════════════════════════
//   계정 관리 (관리자 전용)
// ═══════════════════════════════════════════════════════════

const DOC_TYPE_LABELS = {
    committee:    '운영위원회',
    staff_meeting:'직원회의',
    education:    '직원교육',
    event:        '행사',
    report:       '결과보고',
    plan:         '계획·결재',
    hire:         '입퇴사',
    welfare:      '직원복지',
    salary:       '급여',
    settlement:   '결산·예산',
};
const RPT_TYPES = ['이사회', '기안서', '사업계획서', '재단보고'];

let _editingUserId = null;

async function loadUserList() {
    const body = document.getElementById('userListBody');
    if (!body) return;
    try {
        const res  = await fetch('/api/admin/users');
        const data = await res.json();
        if (!res.ok) { body.innerHTML = `<p style="color:red">${data.error || '오류'}</p>`; return; }
        const users = data.users || [];
        if (!users.length) {
            body.innerHTML = '<p style="text-align:center;color:#999;padding:1.5rem">등록된 계정이 없습니다.</p>';
            return;
        }
        body.innerHTML = users.map(u => `
            <div style="display:flex;align-items:center;gap:.6rem;padding:.55rem .25rem;border-bottom:1px solid #f0f0f0">
                <div style="width:2rem;height:2rem;border-radius:50%;background:${u.role==='admin'?'#7c3aed':'#0369a1'};display:flex;align-items:center;justify-content:center;color:#fff;font-size:.75rem;flex-shrink:0">
                    <i class="fas ${u.role==='admin'?'fa-crown':'fa-user'}"></i>
                </div>
                <div style="flex:1;min-width:0">
                    <div style="font-weight:600;font-size:.88rem">${_esc(u.name)} <span style="font-size:.73rem;color:#888;font-weight:400">(${_esc(u.id)})</span></div>
                    <div style="font-size:.73rem;color:${u.active?'#10b981':'#ef4444'}">${u.role==='admin'?'관리자':'일반 사용자'} · ${u.active?'활성':'비활성'}</div>
                </div>
                <button class="btn btn-sm btn-outline" style="flex-shrink:0" onclick='_openEditUser(${JSON.stringify(u).replace(/'/g,"&#39;")})'>
                    <i class="fas fa-edit"></i>
                </button>
            </div>
        `).join('');
    } catch(e) {
        body.innerHTML = `<p style="color:red">오류: ${e.message}</p>`;
    }
}

function _esc(s) {
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function _buildDocTypeCheckboxes(checkedIds) {
    return Object.entries(DOC_TYPE_LABELS).map(([id, label]) => `
        <label class="perm-checkbox-item">
            <input type="checkbox" name="doc_type" value="${id}" ${(!checkedIds || checkedIds.includes(id)) ? 'checked' : ''}>
            <span>${label}</span>
        </label>`).join('');
}

function _buildRptTypeCheckboxes(checkedTypes) {
    return RPT_TYPES.map(t => `
        <label class="perm-checkbox-item">
            <input type="checkbox" name="rpt_type" value="${t}" ${(!checkedTypes || checkedTypes.includes(t)) ? 'checked' : ''}>
            <span>${t}</span>
        </label>`).join('');
}

function openAddUserForm() {
    _editingUserId = null;
    document.getElementById('userEditTitle').textContent = '계정 추가';
    document.getElementById('uf_id').value      = '';
    document.getElementById('uf_id').disabled   = false;
    document.getElementById('uf_name').value    = '';
    document.getElementById('uf_password').value= '';
    document.getElementById('uf_pw_hint').style.display = 'none';
    document.getElementById('uf_role').value    = 'user';
    document.getElementById('activeToggleRow').style.display = 'none';
    document.getElementById('uf_delete_btn').style.display   = 'none';
    document.getElementById('uf_error').style.display = 'none';
    document.getElementById('permSection').style.display = '';
    document.getElementById('docTypePermGrid').innerHTML = _buildDocTypeCheckboxes(null);
    document.getElementById('rptTypePermGrid').innerHTML = _buildRptTypeCheckboxes(null);
    document.getElementById('userListPanel').style.display  = 'none';
    document.getElementById('userEditPanel').style.display  = '';
}

function _openEditUser(u) {
    _editingUserId = u.id;
    document.getElementById('userEditTitle').textContent = '계정 수정';
    document.getElementById('uf_id').value      = u.id;
    document.getElementById('uf_id').disabled   = false;
    document.getElementById('uf_name').value    = u.name || '';
    document.getElementById('uf_password').value= '';
    document.getElementById('uf_pw_hint').style.display = '';
    document.getElementById('uf_role').value    = u.role || 'user';
    document.getElementById('uf_active').checked = u.active !== false;
    document.getElementById('activeToggleRow').style.display = 'flex';
    document.getElementById('uf_delete_btn').style.display   = '';
    document.getElementById('uf_error').style.display = 'none';
    const isAdmin = u.role === 'admin';
    document.getElementById('permSection').style.display = isAdmin ? 'none' : '';
    const docTypes = (u.permissions || {}).doc_types;
    const rptTypes = (u.permissions || {}).report_types;
    document.getElementById('docTypePermGrid').innerHTML = _buildDocTypeCheckboxes(docTypes);
    document.getElementById('rptTypePermGrid').innerHTML = _buildRptTypeCheckboxes(rptTypes);
    document.getElementById('userListPanel').style.display  = 'none';
    document.getElementById('userEditPanel').style.display  = '';
}

function onUfRoleChange() {
    const isAdmin = document.getElementById('uf_role').value === 'admin';
    document.getElementById('permSection').style.display = isAdmin ? 'none' : '';
}

function backToUserList() {
    document.getElementById('userEditPanel').style.display  = 'none';
    document.getElementById('userListPanel').style.display  = '';
    loadUserList();
}

async function saveUser() {
    const userId = document.getElementById('uf_id').value.trim();
    const name   = document.getElementById('uf_name').value.trim();
    const pw     = document.getElementById('uf_password').value;
    const role   = document.getElementById('uf_role').value;
    const active = _editingUserId ? document.getElementById('uf_active').checked : true;
    const errEl  = document.getElementById('uf_error');

    errEl.style.display = 'none';
    if (!userId) { errEl.textContent = '아이디를 입력해 주세요.'; errEl.style.display = ''; return; }
    if (!name)   { errEl.textContent = '이름을 입력해 주세요.';   errEl.style.display = ''; return; }
    if (!_editingUserId && !pw)        { errEl.textContent = '비밀번호를 입력해 주세요.';      errEl.style.display = ''; return; }
    if (!_editingUserId && pw.length < 6) { errEl.textContent = '비밀번호는 6자 이상이어야 합니다.'; errEl.style.display = ''; return; }
    if (pw && pw.length > 0 && pw.length < 6) { errEl.textContent = '비밀번호는 6자 이상이어야 합니다.'; errEl.style.display = ''; return; }

    const payload = { name, role, active };
    if (pw) payload.password = pw;
    if (role !== 'admin') {
        const docTypes = [...document.querySelectorAll('input[name="doc_type"]:checked')].map(c => c.value);
        const rptTypes = [...document.querySelectorAll('input[name="rpt_type"]:checked')].map(c => c.value);
        payload.permissions = { doc_types: docTypes, report_types: rptTypes };
    } else {
        payload.permissions = null;
    }

    try {
        let res;
        if (_editingUserId) {
            payload.id = userId;
            res = await fetch(`/api/admin/users/${encodeURIComponent(_editingUserId)}`, {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(payload),
            });
        } else {
            payload.id = userId;
            res = await fetch('/api/admin/users', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(payload),
            });
        }
        const data = await res.json();
        if (data.success) {
            showToast(_editingUserId ? '계정이 수정되었습니다.' : '계정이 추가되었습니다.');
            backToUserList();
        } else {
            errEl.textContent = data.error || '저장에 실패했습니다.';
            errEl.style.display = '';
        }
    } catch(e) {
        errEl.textContent = '서버 오류: ' + e.message;
        errEl.style.display = '';
    }
}

async function deleteUserConfirm() {
    if (!_editingUserId) return;
    if (!confirm(`"${_editingUserId}" 계정을 삭제하시겠습니까?`)) return;
    try {
        const res  = await fetch(`/api/admin/users/${encodeURIComponent(_editingUserId)}`, {method: 'DELETE'});
        const data = await res.json();
        if (data.success) {
            showToast('계정이 삭제되었습니다.');
            backToUserList();
        } else {
            document.getElementById('uf_error').textContent  = data.error || '삭제 실패';
            document.getElementById('uf_error').style.display = '';
        }
    } catch(e) {
        document.getElementById('uf_error').textContent  = '서버 오류: ' + e.message;
        document.getElementById('uf_error').style.display = '';
    }
}

/* ═══════════════════════════════════════════════════
   미리보기 눈금자 & 인쇄 레이아웃 파란선 추가 (공통)
   ───────────────────────────────────────────────── */
function addRulerAndPrintLayout(previewEl, pageItemSelector) {
    if (!previewEl) return;

    // 이미 눈금자가 추가되어 있으면 중복 방지
    if (previewEl.querySelector('.preview-ruler-h')) return;

    const CM = 37.795; // 1cm in CSS px

    // 부모 래퍼 생성
    const wrapper = document.createElement('div');
    wrapper.className = 'preview-ruler-wrap';
    wrapper.style.display = 'inline-block';
    previewEl.parentNode.insertBefore(wrapper, previewEl);
    wrapper.appendChild(previewEl);

    // 상단 가로 눈금자
    const rulerH = document.createElement('div');
    rulerH.className = 'preview-ruler-h';
    rulerH.style.width = (previewEl.offsetWidth || previewEl.scrollWidth || 800) + 'px';
    wrapper.insertBefore(rulerH, previewEl);

    // 상단 눈금자 숫자 레이블
    const rulerHLabels = document.createElement('div');
    rulerHLabels.className = 'preview-ruler-h-labels';
    rulerHLabels.style.width = rulerH.style.width;
    wrapper.insertBefore(rulerHLabels, previewEl);

    // 좌측 세로 눈금자
    const rulerV = document.createElement('div');
    rulerV.className = 'preview-ruler-v';
    const previewH = previewEl.scrollHeight || previewEl.offsetHeight || 1200;
    rulerV.style.height = previewH + 'px';
    wrapper.appendChild(rulerV);

    // 좌측 눈금자 숫자 레이블
    const rulerVLabels = document.createElement('div');
    rulerVLabels.className = 'preview-ruler-v-labels';
    rulerVLabels.style.height = previewH + 'px';
    wrapper.appendChild(rulerVLabels);

    // 모서리 박스
    const corner = document.createElement('div');
    corner.className = 'preview-ruler-corner';
    wrapper.insertBefore(corner, rulerH);

    // cm 눈금 숫자 생성 (가로)
    const previewW = parseFloat(rulerH.style.width) || 800;
    const cmCountH = Math.floor(previewW / CM);
    for (let i = 1; i <= cmCountH; i++) {
        const label = document.createElement('div');
        label.className = 'preview-ruler-h-label';
        label.style.left = (i * CM) + 'px';
        label.textContent = i;
        rulerHLabels.appendChild(label);
    }

    // cm 눈금 숫자 생성 (세로)
    const previewHPx = parseFloat(rulerV.style.height) || 1200;
    const cmCountV = Math.floor(previewHPx / CM);
    for (let i = 1; i <= cmCountV; i++) {
        const label = document.createElement('div');
        label.className = 'preview-ruler-v-label';
        label.style.top = (i * CM - 7) + 'px';
        label.textContent = i;
        rulerVLabels.appendChild(label);
    }

    // 인쇄 레이아웃 파란 점선 - 각 페이지 항목에 추가
    if (pageItemSelector) {
        const pageItems = previewEl.querySelectorAll(pageItemSelector);
        pageItems.forEach(item => {
            item.classList.add('print-layout-border');
        });
    }

    // 리사이즈 시 눈금자 크기 동기화
    setTimeout(() => {
        rulerH.style.width = (previewEl.offsetWidth || previewEl.scrollWidth || 800) + 'px';
        rulerHLabels.style.width = rulerH.style.width;
        rulerV.style.height = (previewEl.scrollHeight || previewEl.offsetHeight || 1200) + 'px';
        rulerVLabels.style.height = rulerV.style.height;
    }, 500);
}
