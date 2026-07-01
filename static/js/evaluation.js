/**
 * AIDocuFlux - 공단평가 체크리스트
 * 2026년 기준 건강보험공단 평가 대비 체크리스트
 */

// ─── 전역 상태 ───────────────────────────────────────────
let currentService = null;
let checklistData = {};
let currentStep = 1;
let totalItems = 0;
let answeredItems = 0;
let evalUserList = (typeof EVAL_USERS !== 'undefined') ? EVAL_USERS : [];
const isAdmin = (typeof USER_ROLE !== 'undefined') ? USER_ROLE === 'admin' : false;
let _categoryUpdatedAt = {};  // 서비스별 카테고리별 _updatedAt 추적 (낙관적 잠금용)

// ─── 초기화 ──────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    setDefaultDate();
    loadChecklist().then(() => updateBadgeCounts());
    if (evalUserList.length === 0) loadEvalUsers();
});

async function loadEvalUsers() {
    try {
        const res = await fetch('/api/evaluation/users');
        const data = await res.json();
        if (data.success) evalUserList = data.users;
    } catch (e) {
        console.error('사용자 목록 로드 오류:', e);
        evalUserList = [];
    }
}

function updateBadgeCounts() {
    const svcKeys = Object.keys(checklistData);
    svcKeys.forEach(svc => {
        const badge = document.querySelector(`.eval-svc-card[data-svc="${svc}"] .eval-svc-badge`);
        if (!badge) return;
        let count = 0;
        checklistData[svc].forEach(cat => {
            cat.items.forEach(item => {
                if (item.subChecks && item.subChecks.length > 0) {
                    count += item.subChecks.length;
                } else {
                    count += 1;
                }
            });
        });
        badge.textContent = `${count}개 항목`;
    });
}

function setDefaultDate() {
    const now = new Date();
    document.getElementById('evalDate').value = `${now.getFullYear()}. ${now.getMonth() + 1}. ${now.getDate()}.`;
}

// ─── 체크리스트 로드 ─────────────────────────────────────
async function loadChecklist() {
    try {
        const res = await fetch('/api/evaluation/checklist');
        const data = await res.json();
        if (data.success) {
            checklistData = data.checklist;
            // _updatedAt 추적 초기화
            _categoryUpdatedAt = {};
            Object.keys(checklistData).forEach(svc => {
                _categoryUpdatedAt[svc] = {};
                (checklistData[svc] || []).forEach((cat, idx) => {
                    _categoryUpdatedAt[svc][idx] = cat._updatedAt || '';
                });
            });
        }
    } catch (e) {
        console.error('체크리스트 로드 오류:', e);
    }
}

// ─── 진행 표시바 ─────────────────────────────────────────
function setEvalStep(step) {
    currentStep = step;
    document.querySelectorAll('.eval-ps').forEach(el => {
        const s = parseInt(el.dataset.step);
        el.classList.remove('active', 'done');
        if (s === step) el.classList.add('active');
        else if (s < step) el.classList.add('done');
    });
    document.querySelectorAll('.eval-pl').forEach((el, i) => {
        el.classList.toggle('done', i < step - 1);
    });
}

// ─── Step 1: 사업 선택 ───────────────────────────────────
async function selectEvalService(service) {
    currentService = service;

    // 사용자 목록이 아직 없으면 로드
    if (evalUserList.length === 0) await loadEvalUsers();

    // 카드 선택 표시
    document.querySelectorAll('.eval-svc-card').forEach(c => c.classList.remove('selected'));
    document.querySelector(`.eval-svc-card[data-svc="${service}"]`).classList.add('selected');

    // 체크리스트 타이틀 설정
    const svcNames = {'주야간보호': '목련주야간보호', '주간보호': '목련주간보호', '방문요양': '목련방문요양', '방문목욕': '목련방문목욕'};
    document.getElementById('evalChecklistTitle').textContent =
        `2026년 공단평가 체크리스트 - ${svcNames[service] || service}`;

    // Step 2로 이동
    document.getElementById('evalStep1').style.display = 'none';
    document.getElementById('evalStep2').style.display = 'block';
    setEvalStep(2);

    // 항상 최신 작업본(evaluation_checklist.json) 사용
    // ※ saveCategory()로 자동저장된 모든 카테고리 변경사항이 반영됨
    //    버전 스냅샷은 '불러오기' 버튼으로 수동 복원 가능
    renderChecklist();
}

function backToStep1() {
    currentService = null;
    document.querySelectorAll('.eval-svc-card').forEach(c => c.classList.remove('selected'));
    document.getElementById('evalStep2').style.display = 'none';
    document.getElementById('evalStep3').style.display = 'none';
    document.getElementById('evalStep1').style.display = 'block';
    setEvalStep(1);
}

// ─── Step 2: 체크리스트 렌더링 ──────────────────────────
function renderChecklist() {
    const container = document.getElementById('evalCategoryList');
    const svcData = checklistData[currentService];

    if (!svcData) {
        container.innerHTML = '<p class="eval-error">체크리스트 데이터를 불러올 수 없습니다.</p>';
        return;
    }

    // 전체 문항 수 계산
    totalItems = 0;
    svcData.forEach(cat => {
        cat.items.forEach(item => {
            if (item.subChecks && item.subChecks.length > 0) {
                totalItems += item.subChecks.length;
            } else {
                totalItems++;
            }
        });
    });
    updateProgress();

    let html = '';
    let globalNum = 0;
    svcData.forEach((cat, catIdx) => {
        html += `
        <div class="eval-category-card" data-cat-idx="${catIdx}">
            <div class="eval-category-header" onclick="toggleCategory(${catIdx})">
                <div class="eval-category-title">
                    <i class="fas fa-folder-open"></i>
                    ${cat.category}
                </div>
                <div class="eval-category-meta">
                    <span class="eval-category-count" id="catCount_${catIdx}">0/${cat.items.length}</span>
                    <i class="fas fa-chevron-down eval-category-chevron" id="catChevron_${catIdx}"></i>
                </div>
            </div>
            <div class="eval-category-body" id="catBody_${catIdx}" style="display:none;">
                <table class="eval-table">
                    <thead>
                        <tr>
                            <th class="eval-th-num">지표번호</th>
                            <th class="eval-th-name">항목명</th>
                            <th class="eval-th-check">평가 항목</th>
                            <th class="eval-th-score">배점</th>
                            <th class="eval-th-result">판정</th>
                            <th class="eval-th-a1">1차 담당자</th>
                            <th class="eval-th-a2">2차 담당자</th>
                            <th class="eval-th-fb">피드백</th>
                        </tr>
                    </thead>
                    <tbody>
        `;
        cat.items.forEach((item, itemIdx) => {
            const name = item.name || '';
            const hasSubChecks = item.subChecks && item.subChecks.length > 0;

            if (hasSubChecks) {
                // 하위항목 배점 합산 → 있으면 자동계산, 없으면 수동값 유지
                const subTotal = item.subChecks.reduce((sum, s) => sum + (Number(s.score) || 0), 0);
                if (subTotal > 0) item.score = subTotal;  // 데이터 동기화
                const totalScore = fmtScore(subTotal > 0 ? subTotal : (item.score || 0));
                const assignee = item.assignee || '';
                const itemFeedback = item.feedback || '';
                const itemFbId = `${item.id}_fb`;
                // Parent row - no Y/N buttons
                const adminBtns = isAdmin ? `<button class="eval-admin-btn eval-admin-edit" onclick="event.stopPropagation();openEditItemModal('${item.id}',${catIdx})" title="항목 수정"><i class="fas fa-pen"></i></button><button class="eval-admin-btn eval-admin-add" onclick="event.stopPropagation();openAddSubItemModal('${item.id}',${catIdx})" title="세부항목 추가"><i class="fas fa-plus"></i></button><button class="eval-admin-btn eval-admin-del" onclick="event.stopPropagation();deleteEvalItem('${item.id}',${catIdx})" title="항목 삭제"><i class="fas fa-trash"></i></button>` : '';
                html += `
                <tr class="eval-item-row eval-item-parent" data-cat-idx="${catIdx}" data-item-id="${item.id}" onclick="toggleParentItem('${item.id}')">
                    <td class="eval-td-num">${++globalNum}</td>
                    <td class="eval-td-name"><i class="fas fa-chevron-down eval-parent-chevron" id="parentChevron_${item.id}"></i> ${name}${adminBtns ? `<span class="eval-admin-inline">${adminBtns}</span>` : ''}</td>
                    <td class="eval-td-check eval-td-check-main">${item.check}</td>
                    <td class="eval-td-score"><input type="number" class="eval-score-input eval-score-total" value="${totalScore}" min="0" step="any" onchange="setItemScore('${item.id}', ${catIdx}, this.value)" onclick="event.stopPropagation()"></td>
                    <td class="eval-td-result"></td>
                    <td class="eval-td-a1">${buildAssigneeSelect(item.id + '_a1', catIdx, assignee)}</td>
                    <td class="eval-td-a2">${buildAssigneeSelect(item.id + '_a2', catIdx, item.assignee2 || '', null)}</td>
                    <td class="eval-td-fb">
                        <button type="button" class="eval-fb-toggle" id="fbBtn_${itemFbId}" onclick="toggleSubFeedback('${itemFbId}')" title="피드백">&#9998;</button>
                    </td>
                </tr>
                <tr class="eval-fb-row eval-parent-sub" id="fbRow_${itemFbId}" data-parent-id="${item.id}" style="display:none;">
                    <td class="eval-fb-spacer" colspan="7">
                        <textarea class="eval-sub-feedback" id="fbText_${itemFbId}" placeholder="항목 전체 피드백을 입력하세요..." onchange="setItemFeedback('${item.id}', ${catIdx}, this.value)">${itemFeedback}</textarea>
                    </td>
                </tr>`;
                // Sub-check rows
                item.subChecks.forEach((sc, sci) => {
                    const subResult = sc.result || '';
                    const subAssignee = sc.assignee || '';
                    const subAssignee2 = sc.assignee2 || '';
                    const subFeedback = sc.feedback || '';
                    const subFbId = `${item.id}_sub${sci}_fb`;
                    const subBadge = sc.badge || '';
                    const subBadgeHtml = buildBadgeHtml(subBadge);
                    const subAdminBtns = isAdmin ? `<span class="eval-admin-inline"><button class="eval-admin-btn eval-admin-edit" onclick="event.stopPropagation();openEditSubItemModal('${item.id}',${catIdx},${sci})" title="세부항목 수정"><i class="fas fa-pen"></i></button><button class="eval-admin-btn eval-admin-del" onclick="event.stopPropagation();deleteEvalSubItem('${item.id}',${catIdx},${sci})" title="세부항목 삭제"><i class="fas fa-trash"></i></button></span>` : '';
                    html += `
                <tr class="eval-item-row eval-item-sub eval-parent-sub" data-cat-idx="${catIdx}" data-item-id="${item.id}" data-sub-idx="${sci}" data-parent-id="${item.id}">
                    <td class="eval-td-num"></td>
                    <td class="eval-td-name eval-td-name-sub" colspan="2">${String.fromCharCode(0x2460 + sci)} ${subBadgeHtml}${sc.text}${subAdminBtns}</td>
                    <td class="eval-td-score"><input type="number" class="eval-score-input" value="${sc.score || ''}" min="0" step="any" onchange="setSubScore('${item.id}', ${catIdx}, ${sci}, this.value)" onclick="event.stopPropagation()"></td>
                    <td class="eval-td-result">
                        <div class="eval-result-btns">
                            <button type="button" class="eval-rb ${subResult === 'Y' ? 'active yes' : ''}" data-value="Y" onclick="setSubResult('${item.id}', ${catIdx}, ${sci}, 'Y')">Y</button>
                            <button type="button" class="eval-rb ${subResult === 'N' ? 'active no' : ''}" data-value="N" onclick="setSubResult('${item.id}', ${catIdx}, ${sci}, 'N')">N</button>
                        </div>
                    </td>
                    <td class="eval-td-a1">${buildAssigneeSelect(item.id + '_sub' + sci + '_a1', catIdx, subAssignee, 'sub')}</td>
                    <td class="eval-td-a2">${buildAssigneeSelect(item.id + '_sub' + sci + '_a2', catIdx, subAssignee2, 'sub')}</td>
                    <td class="eval-td-fb">
                        <button type="button" class="eval-fb-toggle" id="fbBtn_${subFbId}" onclick="toggleSubFeedback('${subFbId}')" title="피드백">&#9998;</button>
                    </td>
                </tr>
                <tr class="eval-fb-row eval-parent-sub" id="fbRow_${subFbId}" data-parent-id="${item.id}" style="display:none;">
                    <td class="eval-fb-spacer" colspan="7">
                        <textarea class="eval-sub-feedback" id="fbText_${subFbId}" placeholder="피드백 및 중요사항을 입력하세요..." onchange="setSubFeedback('${item.id}', ${catIdx}, ${sci}, this.value)">${subFeedback}</textarea>
                    </td>
                </tr>`;
                });
            } else {
                const result = item.result || '';
                const score = item.score || '';
                const assignee = item.assignee || '';
                const feedback = item.feedback || '';
                const fbId = `${item.id}_fb`;
                const adminBtns = isAdmin ? `<button class="eval-admin-btn eval-admin-edit" onclick="event.stopPropagation();openEditItemModal('${item.id}',${catIdx})" title="항목 수정"><i class="fas fa-pen"></i></button><button class="eval-admin-btn eval-admin-add" onclick="event.stopPropagation();openAddSubItemModal('${item.id}',${catIdx})" title="세부항목 추가"><i class="fas fa-plus"></i></button><button class="eval-admin-btn eval-admin-del" onclick="event.stopPropagation();deleteEvalItem('${item.id}',${catIdx})" title="항목 삭제"><i class="fas fa-trash"></i></button>` : '';
                html += `
                <tr class="eval-item-row" data-cat-idx="${catIdx}" data-item-id="${item.id}">
                    <td class="eval-td-num">${++globalNum}</td>
                    <td class="eval-td-name">${name}${adminBtns ? `<span class="eval-admin-inline">${adminBtns}</span>` : ''}</td>
                    <td class="eval-td-check">${item.check}</td>
                    <td class="eval-td-score"><input type="number" class="eval-score-input" value="${score}" min="0" step="any" onchange="setItemScore('${item.id}', ${catIdx}, this.value)" onclick="event.stopPropagation()"></td>
                    <td class="eval-td-result">
                        <div class="eval-result-btns">
                            <button type="button" class="eval-rb ${result === 'Y' ? 'active yes' : ''}" data-value="Y" onclick="setResult('${item.id}', ${catIdx}, 'Y')">Y</button>
                            <button type="button" class="eval-rb ${result === 'N' ? 'active no' : ''}" data-value="N" onclick="setResult('${item.id}', ${catIdx}, 'N')">N</button>
                        </div>
                    </td>
                    <td class="eval-td-a1">${buildAssigneeSelect(item.id + '_a1', catIdx, assignee)}</td>
                    <td class="eval-td-a2">${buildAssigneeSelect(item.id + '_a2', catIdx, item.assignee2 || '', null)}</td>
                    <td class="eval-td-fb">
                        <button type="button" class="eval-fb-toggle" id="fbBtn_${fbId}" onclick="toggleSubFeedback('${fbId}')" title="피드백">&#9998;</button>
                    </td>
                </tr>
                <tr class="eval-fb-row" id="fbRow_${fbId}" style="display:none;">
                    <td class="eval-fb-spacer" colspan="7">
                        <textarea class="eval-sub-feedback" id="fbText_${fbId}" placeholder="피드백 및 중요사항을 입력하세요..." onchange="setItemFeedback('${item.id}', ${catIdx}, this.value)">${feedback}</textarea>
                    </td>
                </tr>`;
            }
        });
        html += `
                    </tbody>
                </table>
                ${isAdmin ? `<div class="eval-add-item-wrap"><button class="btn btn-sm btn-outline eval-add-item-btn" onclick="openAddItemModal(${catIdx})"><i class="fas fa-plus"></i> 하단 항목 추가</button></div>` : ''}
                <div class="eval-feedback-wrap">
                    <textarea class="eval-feedback-textarea" id="evalFeedback_${catIdx}" placeholder="카테고리별 피드백 및 중요사항을 입력하세요..." onchange="saveCategory(${catIdx})">${cat.feedback || ''}</textarea>
                </div>
            </div>
        </div>
        `;
    });

    container.innerHTML = html;

    // 저장된 접기 상태 복원
    document.querySelectorAll('.eval-item-parent').forEach(parentRow => {
        const itemId = parentRow.dataset.itemId;
        const key = `eval_fold_${currentService}_${itemId}`;
        if (localStorage.getItem(key) === '1') {
            const subRows = document.querySelectorAll(`.eval-item-sub[data-parent-id="${itemId}"]`);
            const chevron = document.getElementById(`parentChevron_${itemId}`);
            subRows.forEach(row => { row.style.display = 'none'; });
            if (chevron) chevron.style.transform = 'rotate(-90deg)';
        }
    });

    // 저장된 결과가 있으면 첫 번째 카테고리 열기
    if (svcData.length > 0) {
        toggleCategory(0);
    }

    updateAllCategoryCounts();
}

// ─── 카테고리 토글 ───────────────────────────────────────
function toggleCategory(catIdx) {
    const body = document.getElementById(`catBody_${catIdx}`);
    const chevron = document.getElementById(`catChevron_${catIdx}`);
    const isOpen = body.style.display !== 'none';
    body.style.display = isOpen ? 'none' : 'block';
    chevron.style.transform = isOpen ? 'rotate(0deg)' : 'rotate(180deg)';
}

// ─── 중간 항목(부모) 토글 ────────────────────────────────
function toggleParentItem(itemId) {
    const chevron = document.getElementById(`parentChevron_${itemId}`);
    const subRows = document.querySelectorAll(`.eval-item-sub[data-parent-id="${itemId}"]`);
    if (subRows.length === 0) return;
    const isOpen = subRows[0].style.display !== 'none';
    subRows.forEach(row => {
        row.style.display = isOpen ? 'none' : '';
    });
    if (chevron) {
        chevron.style.transform = isOpen ? 'rotate(-90deg)' : 'rotate(0deg)';
    }
    // 상태 저장 (true=접힘)
    const key = `eval_fold_${currentService}_${itemId}`;
    localStorage.setItem(key, isOpen ? '1' : '0');
}

// ─── 판정 결과 설정 ──────────────────────────────────────
function setResult(itemId, catIdx, value) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item) return;

    // 이전 값과 같으면 해제 (토글)
    if (item.result === value) {
        item.result = '';
    } else {
        item.result = value;
    }

    // 버튼 UI 업데이트
    const row = document.querySelector(`.eval-item-row[data-item-id="${itemId}"]`);
    if (row) {
        row.querySelectorAll('.eval-rb').forEach(btn => {
            btn.classList.remove('active', 'yes', 'no', 'na');
            if (btn.dataset.value === item.result) {
                btn.classList.add('active');
                if (item.result === 'Y') btn.classList.add('yes');
                else if (item.result === 'N') btn.classList.add('no');
                else if (item.result === 'NA') btn.classList.add('na');
            }
        });
    }

    // 저장
    saveCategory(catIdx);
    updateProgress();
    updateCategoryCount(catIdx);
}

// ─── 비고 설정 ───────────────────────────────────────────
function setRemark(itemId, catIdx, value) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item) return;
    item.remark = value;
    saveCategory(catIdx);
}

// ─── 하위항목 판정 결과 설정 ─────────────────────────────
function setSubResult(itemId, catIdx, subIdx, value) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item || !item.subChecks) return;
    const sc = item.subChecks[subIdx];
    if (!sc) return;

    if (sc.result === value) {
        sc.result = '';
    } else {
        sc.result = value;
    }

    const row = document.querySelector(`.eval-item-row[data-item-id="${itemId}"][data-sub-idx="${subIdx}"]`);
    if (row) {
        row.querySelectorAll('.eval-rb').forEach(btn => {
            btn.classList.remove('active', 'yes', 'no', 'na');
            if (btn.dataset.value === sc.result) {
                btn.classList.add('active');
                if (sc.result === 'Y') btn.classList.add('yes');
                else if (sc.result === 'N') btn.classList.add('no');
                else if (sc.result === 'NA') btn.classList.add('na');
            }
        });
    }

    saveCategory(catIdx);
    updateProgress();
    updateCategoryCount(catIdx);
}

// ─── 하위항목 비고 설정 ──────────────────────────────────
function setSubRemark(itemId, catIdx, subIdx, value) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item || !item.subChecks) return;
    const sc = item.subChecks[subIdx];
    if (!sc) return;
    sc.remark = value;
    saveCategory(catIdx);
}

// ─── 피드백 토글 ─────────────────────────────────────────
function toggleSubFeedback(fbId) {
    const row = document.getElementById(`fbRow_${fbId}`);
    const btn = document.getElementById(`fbBtn_${fbId}`);
    if (!row) return;
    const isOpen = row.style.display !== 'none';
    row.style.display = isOpen ? 'none' : 'table-row';
    if (btn) btn.classList.toggle('active', !isOpen);
}

// ─── 하위항목 피드백 저장 ────────────────────────────────
function setSubFeedback(itemId, catIdx, subIdx, value) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item || !item.subChecks) return;
    const sc = item.subChecks[subIdx];
    if (!sc) return;
    sc.feedback = value;
    saveCategory(catIdx);
}

// ─── 단일항목 피드백 저장 ────────────────────────────────
function setItemFeedback(itemId, catIdx, value) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item) return;
    item.feedback = value;
    saveCategory(catIdx);
}

// ─── 항목 배점 설정 ──────────────────────────────────────
function setItemScore(itemId, catIdx, value) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item) return;
    const numVal = value === '' ? 0 : parseFloat(value);
    item.score = isNaN(numVal) ? 0 : numVal;
    saveCategory(catIdx);
    updateScoreGradeInfo();
}

// ─── 점수 표시 포맷 (소수점 있으면 첫째자리까지만, 없으면 정수) ───
function fmtScore(n) {
    const rounded = Math.round(n * 10) / 10;
    return rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1);
}

// ─── 배지 HTML 생성 ─────────────────────────────────────
const BADGE_MAP = {
    '면담': 'gray', '시연': 'gray',
    '현장': 'yellow',
    '기록': 'green',
    '연동': 'orange',
    '신설': 'blue',
    '전산': 'purple'
};
const BADGE_OPTIONS = ['면담', '현장', '시연', '기록', '연동', '신설', '전산'];

function buildBadgeHtml(badges) {
    if (!badges) return '';
    const arr = Array.isArray(badges) ? badges : [badges];
    return arr.filter(Boolean).map(b => {
        const cls = BADGE_MAP[b] || 'gray';
        return `<span class="eval-badge eval-badge-${cls}">${b}</span>`;
    }).join('');
}

function buildBadgeCheckboxHtml(selectedBadges) {
    const sel = Array.isArray(selectedBadges) ? selectedBadges : (selectedBadges ? [selectedBadges] : []);
    return BADGE_OPTIONS.map(b => {
        const checked = sel.includes(b) ? ' checked' : '';
        return `<label style="display:inline-flex;align-items:center;gap:.25rem;margin-right:.75rem;font-size:.85rem;cursor:pointer"><input type="checkbox" class="subBadgeCb" value="${b}"${checked}> ${b}</label>`;
    }).join('');
}

// ─── 하위항목 배점 설정 ──────────────────────────────────
function setSubScore(itemId, catIdx, subIdx, value) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item || !item.subChecks) return;
    const sc = item.subChecks[subIdx];
    if (!sc) return;
    const numVal = value === '' ? 0 : parseFloat(value);
    sc.score = isNaN(numVal) ? 0 : numVal;

    // 하위항목 배점 합산 → 상위항목 자동 계산
    const subTotal = item.subChecks.reduce((sum, s) => sum + (Number(s.score) || 0), 0);
    if (subTotal > 0) {
        item.score = subTotal;
        // UI의 상위 배점 input 업데이트
        const parentInput = document.querySelector(`.eval-item-parent[data-item-id="${itemId}"] .eval-score-total`);
        if (parentInput) parentInput.value = fmtScore(subTotal);
    }
    // subTotal === 0 이면 상위항목 수동 입력값 유지 (아무것도 안 함)

    saveCategory(catIdx);
    updateScoreGradeInfo();
}

// ─── 담당자 드롭다운 생성 ────────────────────────────────
function buildAssigneeSelect(itemId, catIdx, assignee, type) {
    const uid = `assign_${itemId}_${catIdx}`.replace(/[^a-zA-Z0-9_]/g, '_');
    if (evalUserList.length > 0) {
        let options = '<option value="">-</option>';
        evalUserList.forEach(u => {
            const sel = u === assignee ? ' selected' : '';
            options += `<option value="${u}"${sel}>${u}</option>`;
        });
        return `<select class="eval-assign-select" id="${uid}" onchange="setAssignee('${itemId}', ${catIdx}, this.value${type === 'sub' ? ', true' : ''})">${options}</select>`;
    } else {
        return `<input type="text" class="eval-assign-input" id="${uid}" value="${assignee || ''}" placeholder="담당자" onchange="setAssignee('${itemId}', ${catIdx}, this.value${type === 'sub' ? ', true' : ''})">`;
    }
}

// ─── 담당자 설정 ──────────────────────────────────────────
function setAssignee(itemId, catIdx, value, isSub) {
    const catData = checklistData[currentService][catIdx];
    const isA2 = itemId.endsWith('_a2');
    const isA1 = itemId.endsWith('_a1');
    let cleanId = itemId;
    if (isA2) cleanId = itemId.slice(0, -3);
    else if (isA1) cleanId = itemId.slice(0, -3);
    if (isSub) {
        const parts = cleanId.split('_sub');
        const parentId = parts[0];
        const subIdx = parseInt(parts[1]);
        const item = catData.items.find(i => i.id === parentId);
        if (item && item.subChecks && item.subChecks[subIdx]) {
            if (isA2) item.subChecks[subIdx].assignee2 = value;
            else item.subChecks[subIdx].assignee = value;
        }
    } else {
        const item = catData.items.find(i => i.id === cleanId);
        if (item) {
            if (isA2) item.assignee2 = value;
            else item.assignee = value;
        }
    }
    saveCategory(catIdx);
}

// ─── 카테고리 저장 ───────────────────────────────────────
async function saveCategory(catIdx) {
    const catData = checklistData[currentService][catIdx];
    // 낙관적 잠금: 현재 알고 있는 _updatedAt 전송
    const clientUpdatedAt = (_categoryUpdatedAt[currentService] || {})[catIdx] || '';
    try {
        const res = await fetch('/api/evaluation/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                service: currentService,
                category_idx: catIdx,
                _updatedAt: clientUpdatedAt,
                items: catData.items.map(item => ({
                    id: item.id,
                    result: item.result,
                    remark: item.remark,
                    score: item.score,
                    assignee: item.assignee || '',
                    assignee2: item.assignee2 || '',
                    subChecks: item.subChecks ? item.subChecks.map(sc => ({
                        result: sc.result,
                        remark: sc.remark || '',
                        score: sc.score,
                        assignee: sc.assignee || '',
                        assignee2: sc.assignee2 || '',
                        feedback: sc.feedback || ''
                    })) : undefined,
                    feedback: item.feedback || ''
                })),
                feedback: document.getElementById(`evalFeedback_${catIdx}`)?.value || ''
            })
        });

        if (res.status === 409) {
            // ── 충돌 발생: 다른 사용자가 먼저 저장함 ──
            const conflictData = await res.json();
            showToast('⚠️ 다른 사용자가 먼저 저장했습니다. 최신 데이터로 다시 불러옵니다.', true);
            console.warn('저장 충돌:', conflictData.error);
            // 최신 데이터 다시 로드
            await loadChecklist();
            renderChecklist();
            updateProgress();
            updateAllCategoryCounts();
            // 충돌난 카테고리 자동 열기
            const body = document.getElementById(`catBody_${catIdx}`);
            if (body && body.style.display === 'none') {
                toggleCategory(catIdx);
            }
            // 자동 재저장 시도 (사용자 변경사항은 로컬에 남아있으므로)
            // 단, UI가 다시 렌더링되었으므로 사용자에게 알리고 중단
            return;
        }

        if (res.ok) {
            const data = await res.json();
            if (data.success && data._updatedAt) {
                // 저장 성공 시 _updatedAt 갱신
                if (!_categoryUpdatedAt[currentService]) _categoryUpdatedAt[currentService] = {};
                _categoryUpdatedAt[currentService][catIdx] = data._updatedAt;
            }
        }
    } catch (e) {
        console.error('저장 오류:', e);
    }
}

// ─── 전체 항목 수 계산 (하위항목 포함) ──────────────────
function countAllItems() {
    if (!checklistData[currentService]) return 0;
    let count = 0;
    checklistData[currentService].forEach(cat => {
        cat.items.forEach(item => {
            if (item.subChecks && item.subChecks.length > 0) {
                count += item.subChecks.length;
            } else {
                count++;
            }
        });
    });
    return count;
}

// ─── 진행률 업데이트 ─────────────────────────────────────
function updateProgress() {
    if (!checklistData[currentService]) return;

    answeredItems = 0;
    checklistData[currentService].forEach(cat => {
        cat.items.forEach(item => {
            if (item.subChecks && item.subChecks.length > 0) {
                item.subChecks.forEach(sc => {
                    if (sc.result) answeredItems++;
                });
            } else if (item.result) {
                answeredItems++;
            }
        });
    });

    totalItems = countAllItems();
    const pct = totalItems > 0 ? Math.round((answeredItems / totalItems) * 100) : 0;
    const fill = document.getElementById('evalProgressFill');
    const text = document.getElementById('evalProgressText');
    if (fill) fill.style.width = pct + '%';
    if (text) text.textContent = `${answeredItems}/${totalItems} (${pct}%)`;

    // 점수/등급 정보도 함께 업데이트
    updateScoreGradeInfo();
}

// ─── 상단 점수/등급 정보 업데이트 ────────────────────────
function updateScoreGradeInfo() {
    if (!checklistData[currentService]) return;

    let totalScore = 0, earnedScore = 0;
    checklistData[currentService].forEach(cat => {
        cat.items.forEach(item => {
            if (item.subChecks && item.subChecks.length > 0) {
                item.subChecks.forEach(sc => {
                    const scScore = sc.score || 0;
                    totalScore += scScore;
                    if (sc.result === 'Y') earnedScore += scScore;
                });
            } else {
                const score = item.score || 0;
                totalScore += score;
                if (item.result === 'Y') earnedScore += score;
            }
        });
    });

    const scorePct = totalScore > 0 ? Math.round((earnedScore / totalScore) * 100) : 0;

    // 등급 계산
    let grade = '-', gradeColor = '#9ca3af';
    if (totalScore > 0) {
        if (scorePct >= 90)      { grade = 'A'; gradeColor = '#059669'; }
        else if (scorePct >= 80) { grade = 'B'; gradeColor = '#2563eb'; }
        else if (scorePct >= 70) { grade = 'C'; gradeColor = '#d97706'; }
        else if (scorePct >= 60) { grade = 'D'; gradeColor = '#dc2626'; }
        else                     { grade = 'E'; gradeColor = '#991b1b'; }
    }

    const scoreText = document.getElementById('evalInfoScoreText');
    const gradeBadge = document.getElementById('evalInfoGradeBadge');
    if (scoreText) {
        scoreText.textContent = `${earnedScore} / ${totalScore}점`;
    }
    if (gradeBadge) {
        gradeBadge.textContent = grade;
        gradeBadge.style.background = gradeColor;
    }
}

function updateCategoryCount(catIdx) {
    const catData = checklistData[currentService][catIdx];
    let answered = 0, total = 0;
    catData.items.forEach(item => {
        if (item.subChecks && item.subChecks.length > 0) {
            total += item.subChecks.length;
            item.subChecks.forEach(sc => { if (sc.result) answered++; });
        } else {
            total++;
            if (item.result) answered++;
        }
    });
    const el = document.getElementById(`catCount_${catIdx}`);
    if (el) el.textContent = `${answered}/${total}`;
}

function updateAllCategoryCounts() {
    if (!checklistData[currentService]) return;
    checklistData[currentService].forEach((cat, idx) => updateCategoryCount(idx));
}

// ─── 초기화 ──────────────────────────────────────────────
async function resetCurrentChecklist() {
    if (!currentService) return;
    if (!confirm(`[${currentService}] 체크리스트의 모든 결과를 초기화하시겠습니까?`)) return;

    try {
        const res = await fetch('/api/evaluation/reset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ service: currentService })
        });
        const data = await res.json();
        if (data.success) {
            // 서버에서 최신 데이터 다시 로드 (_updatedAt 동기화)
            await loadChecklist();
            renderChecklist();
            updateProgress();
            updateAllCategoryCounts();
            showToast(data.message || '초기화되었습니다.');
        } else {
            alert(data.error || '초기화 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

// ─── Step 3: 결과 확인 ──────────────────────────────────
function goToStep3() {
    if (!checklistData[currentService]) return;

    let yesCount = 0, noCount = 0, naCount = 0, totalCount = 0;
    let totalScore = 0, earnedScore = 0;

    checklistData[currentService].forEach(cat => {
        cat.items.forEach(item => {
            if (item.subChecks && item.subChecks.length > 0) {
                item.subChecks.forEach(sc => {
                    totalCount++;
                    const scScore = sc.score || 0;
                    totalScore += scScore;
                    if (sc.result === 'Y') { yesCount++; earnedScore += scScore; }
                    else if (sc.result === 'N') noCount++;
                    else if (sc.result === 'NA') naCount++;
                });
            } else {
                totalCount++;
                const score = item.score || 0;
                totalScore += score;
                if (item.result === 'Y') { yesCount++; earnedScore += score; }
                else if (item.result === 'N') noCount++;
                else if (item.result === 'NA') naCount++;
            }
        });
    });

    document.getElementById('resultYesCount').textContent = yesCount;
    document.getElementById('resultNoCount').textContent = noCount;
    document.getElementById('resultNaCount').textContent = naCount;
    document.getElementById('resultTotalCount').textContent = totalCount;

    // 점수 정보 표시
    const scoreInfo = document.getElementById('evalScoreInfo');
    if (scoreInfo) {
        scoreInfo.innerHTML = `<i class="fas fa-star"></i> 획득 점수: <strong>${earnedScore}</strong> / ${totalScore}점 (${totalScore > 0 ? Math.round(earnedScore/totalScore*100) : 0}%)`;
    }

    const pct = totalCount > 0 ? Math.round((yesCount / totalCount) * 100) : 0;
    const scorePct = totalScore > 0 ? Math.round((earnedScore / totalScore) * 100) : 0;

    // 등급 계산 (A:90이상, B:80~89, C:70~79, D:60~69, E:60미만)
    let grade = '-', gradeColor = '#6b7280', gradeDesc = '';
    if (totalScore > 0) {
        if (scorePct >= 90)      { grade = 'A'; gradeColor = '#059669'; gradeDesc = '90점 이상 - 우수'; }
        else if (scorePct >= 80) { grade = 'B'; gradeColor = '#2563eb'; gradeDesc = '80점 이상 90점 미만 - 양호'; }
        else if (scorePct >= 70) { grade = 'C'; gradeColor = '#d97706'; gradeDesc = '70점 이상 80점 미만 - 보통'; }
        else if (scorePct >= 60) { grade = 'D'; gradeColor = '#dc2626'; gradeDesc = '60점 이상 70점 미만 - 미흡'; }
        else                     { grade = 'E'; gradeColor = '#991b1b'; gradeDesc = '60점 미만 - 매우 미흡'; }
    }
    const gradeBadge = document.getElementById('evalGradeBadge');
    const gradeDescEl = document.getElementById('evalGradeDesc');
    if (gradeBadge) {
        gradeBadge.textContent = grade;
        gradeBadge.style.background = gradeColor;
    }
    if (gradeDescEl) {
        gradeDescEl.textContent = gradeDesc;
    }

    document.getElementById('evalGaugeFill').style.width = scorePct + '%';
    document.getElementById('evalGaugePercent').textContent = scorePct + '%';

    // 카테고리별 결과
    let catHtml = '';
    checklistData[currentService].forEach((cat, idx) => {
        let catYes = 0, catNo = 0, catNa = 0;
        let catTotalScore = 0, catEarned = 0;
        cat.items.forEach(item => {
            if (item.subChecks && item.subChecks.length > 0) {
                item.subChecks.forEach(sc => {
                    const scScore = sc.score || 0;
                    catTotalScore += scScore;
                    if (sc.result === 'Y') { catYes++; catEarned += scScore; }
                    else if (sc.result === 'N') catNo++;
                    else if (sc.result === 'NA') catNa++;
                });
            } else {
                const sc = item.score || 0;
                catTotalScore += sc;
                if (item.result === 'Y') { catYes++; catEarned += sc; }
                else if (item.result === 'N') catNo++;
                else if (item.result === 'NA') catNa++;
            }
        });
        const catScorePct = catTotalScore > 0 ? Math.round(catEarned / catTotalScore * 100) : 0;
        catHtml += `
        <div class="eval-cat-result-row">
            <div class="eval-cat-result-name">${cat.category}</div>
            <div class="eval-cat-result-bar-wrap">
                <div class="eval-cat-result-bar">
                    <div class="eval-cat-result-fill" style="width:${catScorePct}%"></div>
                </div>
            </div>
            <div class="eval-cat-result-stat">${catEarned}/${catTotalScore}점</div>
            <div class="eval-cat-result-detail">
                <span class="ecr-y">Y:${catYes}</span>
                <span class="ecr-n">N:${catNo}</span>
                <span class="ecr-na">N/A:${catNa}</span>
                <span style="margin-left:.5rem;color:#059669;font-weight:600">${catScorePct}%</span>
            </div>
        </div>
        `;
    });
    document.getElementById('evalCategoryResult').innerHTML = catHtml;

    document.getElementById('evalStep2').style.display = 'none';
    document.getElementById('evalStep3').style.display = 'block';
    setEvalStep(3);
}

function backToStep2() {
    document.getElementById('evalStep3').style.display = 'none';
    document.getElementById('evalStep2').style.display = 'block';
    setEvalStep(2);
    renderChecklist();
}

// ─── 결과 내보내기 ───────────────────────────────────────
async function exportResult() {
    if (!currentService) return;

    const evaluator = document.getElementById('evalEvaluator').value || '';
    const evalDate = document.getElementById('evalDate').value || '';

    try {
        const res = await fetch('/api/evaluation/export', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                service: currentService,
                evaluator: evaluator,
                evaluation_date: evalDate
            })
        });
        const data = await res.json();
        if (data.success) {
            document.getElementById('evalExportText').value = data.text;
            const link = document.getElementById('evalDownloadLink');
            link.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(data.text);
            link.download = data.filename;
            document.getElementById('evalExportModal').classList.add('open');
        } else {
            alert(data.error || '내보내기 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

function closeEvalExport(e) {
    if (e && e.target !== document.getElementById('evalExportModal')) return;
    document.getElementById('evalExportModal').classList.remove('open');
}

function copyExportText() {
    const textarea = document.getElementById('evalExportText');
    textarea.select();
    document.execCommand('copy');
    showToast('클립보드에 복사되었습니다.');
}

// ─── 체크리스트 인쇄 ────────────────────────────────────
function prepareForPrint() {
    if (!currentService) return false;

    // 모든 카테고리 열기
    document.querySelectorAll('.eval-category-body').forEach(body => {
        body.style.display = 'block';
    });
    document.querySelectorAll('.eval-category-chevron').forEach(ch => {
        ch.style.transform = 'rotate(180deg)';
    });

    // 모든 피드백 행 열기
    document.querySelectorAll('.eval-fb-row').forEach(row => {
        row.style.display = 'table-row';
    });

    // 모든 부모 항목의 하위 항목 열기
    document.querySelectorAll('.eval-parent-sub').forEach(el => {
        el.style.display = '';
    });

    // 점수/등급 다시 계산
    updateScoreGradeInfo();

    // 인쇄용 헤더 추가
    const step2 = document.getElementById('evalStep2');
    let printHeader = document.getElementById('evalPrintHeader');
    if (!printHeader) {
        printHeader = document.createElement('div');
        printHeader.id = 'evalPrintHeader';
        printHeader.className = 'eval-print-header';
        printHeader.style.display = 'none';
        printHeader.innerHTML = `
            <div class="eval-print-title"></div>
            <div class="eval-print-subtitle"></div>
            <div class="eval-print-score"></div>
        `;
        step2.insertBefore(printHeader, step2.firstChild);
    }
    const title = document.getElementById('evalChecklistTitle')?.textContent || '공단평가 체크리스트';
    printHeader.querySelector('.eval-print-title').textContent = title;
    printHeader.querySelector('.eval-print-subtitle').textContent = 
        '목련통합재가센터 · 2026년 장기요양기관 평가 체크리스트';

    // 인쇄 헤더에 점수/등급 표시
    const scoreText = document.getElementById('evalInfoScoreText')?.textContent || '';
    const gradeText = document.getElementById('evalInfoGradeBadge')?.textContent || '';
    printHeader.querySelector('.eval-print-score').textContent = 
        `총점: ${scoreText} | 등급: ${gradeText}`;

    // 페이지 번호 추가
    const categoryList = document.getElementById('evalCategoryList');
    let pageNumEl = document.getElementById('evalPageNum');
    if (!pageNumEl) {
        pageNumEl = document.createElement('div');
        pageNumEl.id = 'evalPageNum';
        pageNumEl.className = 'eval-page-num';
        pageNumEl.textContent = '';
        categoryList.appendChild(pageNumEl);
    }

    document.title = title;
    return true;
}

function printChecklist() {
    if (!prepareForPrint()) return;
    setTimeout(() => window.print(), 300);
}

function previewChecklist() {
    if (!prepareForPrint()) return;
    // 인쇄 미리보기: body에 print 클래스를 추가하여 화면에서 인쇄 레이아웃 미리보기
    document.body.classList.add('eval-print-preview');
    // 인쇄 헤더 표시
    const printHeader = document.getElementById('evalPrintHeader');
    if (printHeader) printHeader.style.display = 'block';
    // 스크롤 최상단으로
    window.scrollTo(0, 0);
    showToast('인쇄 미리보기 모드 (새로고침 또는 "인쇄" 버튼으로 해제)');
}

// 인쇄 후 정리
window.addEventListener('afterprint', () => {
    document.body.classList.remove('eval-print-preview');
    const printHeader = document.getElementById('evalPrintHeader');
    if (printHeader) printHeader.style.display = 'none';
});

// ─── 버전 관리 ──────────────────────────────────────────
let versionMode = 'save';

async function autoLoadLatestVersion() {
    if (!currentService) return false;
    try {
        const res = await fetch(`/api/evaluation/versions/${currentService}`);
        const data = await res.json();
        if (data.success && data.versions.length > 0) {
            const latest = data.versions[0];
            const loadRes = await fetch('/api/evaluation/versions/load', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({service: currentService, version_id: latest.id})
            });
            const loadData = await loadRes.json();
            if (loadData.success) {
                await loadChecklist();
                renderChecklist();
                updateProgress();
                updateAllCategoryCounts();
                showToast(`"${latest.name}" 불러옴`);
                return true;
            }
        }
    } catch (e) {
        // Silent fail
    }
    return false;
}

async function openVersionModal(mode) {
    versionMode = mode;
    const modal = document.getElementById('evalVersionModal');
    const title = document.getElementById('versionModalTitle');
    const body = document.getElementById('versionModalBody');

    if (mode === 'save') {
        title.innerHTML = '<i class="fas fa-save"></i> 평가 저장';
        const now = new Date();
        const defaultName = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')} 평가`;
        body.innerHTML = `
            <div style="margin-bottom:1rem">
                <label style="font-weight:600;display:block;margin-bottom:.3rem">버전 이름</label>
                <input type="text" id="versionNameInput" class="form-control" value="${defaultName}" placeholder="예: 2026-06-09 자체평가">
            </div>
            <div class="action-bar" style="padding:0">
                <button class="btn btn-secondary" onclick="closeVersionModal()">취소</button>
                <button class="btn btn-primary" onclick="saveVersion()"><i class="fas fa-save"></i> 저장</button>
            </div>`;
    } else {
        title.innerHTML = '<i class="fas fa-folder-open"></i> 평가 불러오기';
        body.innerHTML = '<div style="text-align:center;padding:1rem"><i class="fas fa-spinner fa-spin"></i> 목록 불러오는 중...</div>';
        await loadVersionList();
    }
    modal.classList.add('open');
}

async function loadVersionList() {
    if (!currentService) return;
    try {
        const res = await fetch(`/api/evaluation/versions/${currentService}`);
        const data = await res.json();
        const body = document.getElementById('versionModalBody');
        if (!data.success || !data.versions.length) {
            body.innerHTML = '<p style="text-align:center;padding:1rem;color:var(--gray-500)">저장된 버전이 없습니다.</p>';
            return;
        }
        let html = '<div class="eval-version-list">';
        data.versions.forEach(v => {
            html += `
            <div class="eval-version-item">
                <div class="eval-version-info">
                    <div class="eval-version-name"><i class="fas fa-history"></i> ${v.name}</div>
                    <div class="eval-version-meta">${v.created_at} · 평가자: ${v.evaluator || '-'}</div>
                </div>
                <div class="eval-version-actions">
                    <button class="btn btn-sm btn-primary" onclick="loadVersion('${v.id}')"><i class="fas fa-download"></i> 불러오기</button>
                    <button class="btn btn-sm btn-danger-text" onclick="deleteVersion('${v.id}')"><i class="fas fa-trash"></i></button>
                </div>
            </div>`;
        });
        html += '</div>';
        body.innerHTML = html;
    } catch (e) {
        document.getElementById('versionModalBody').innerHTML = '<p style="text-align:center;padding:1rem;color:var(--danger)">목록 로드 오류</p>';
    }
}

async function saveVersion() {
    if (!currentService) return;
    const nameInput = document.getElementById('versionNameInput');
    const name = nameInput?.value?.trim();
    if (!name) { alert('버전 이름을 입력하세요.'); return; }

    // Force save current state first
    if (checklistData[currentService]) {
        for (let ci = 0; ci < checklistData[currentService].length; ci++) {
            await saveCategory(ci);
        }
    }

    try {
        const evaluator = document.getElementById('evalEvaluator')?.value || '';
        const res = await fetch('/api/evaluation/versions/save', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({service: currentService, name, evaluator})
        });
        const data = await res.json();
        if (data.success) {
            showToast(`"${name}" 저장 완료`);
            closeVersionModal();
        } else {
            alert(data.error || '저장 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

async function loadVersion(versionId) {
    if (!currentService) return;
    if (!confirm('현재 체크리스트 상태를 불러온 버전으로 덮어씁니다. 계속하시겠습니까?')) return;

    try {
        const res = await fetch('/api/evaluation/versions/load', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({service: currentService, version_id: versionId})
        });
        const data = await res.json();
        if (data.success) {
            await loadChecklist();
            renderChecklist();
            updateProgress();
            updateAllCategoryCounts();
            closeVersionModal();
            showToast(data.message);
        } else {
            alert(data.error || '불러오기 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

async function deleteVersion(versionId) {
    if (!confirm('이 버전을 삭제하시겠습니까?')) return;
    try {
        const res = await fetch('/api/evaluation/versions/delete', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({service: currentService, version_id: versionId})
        });
        const data = await res.json();
        if (data.success) {
            showToast(data.message);
            loadVersionList();
        } else {
            alert(data.error || '삭제 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

function closeVersionModal(e) {
    if (e && e.target !== document.getElementById('evalVersionModal')) return;
    document.getElementById('evalVersionModal').classList.remove('open');
}

// ─── 토스트 메시지 ──────────────────────────────────────
function showToast(msg, isWarning) {
    const existing = document.querySelector('.eval-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'eval-toast' + (isWarning ? ' eval-toast-warn' : '');
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 10);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// ─── 항목 수정 모달 (관리자 전용) ─────────────────────────

function closeEvalEditModal(e) {
    if (e && e.target !== document.getElementById('evalEditModal')) return;
    document.getElementById('evalEditModal').classList.remove('open');
}

/** 메인 항목 수정 모달 열기 */
function openEditItemModal(itemId, catIdx) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item) return;

    const title = document.getElementById('evalEditModalTitle');
    title.innerHTML = '<i class="fas fa-edit"></i> 평가항목 수정';

    const body = document.getElementById('evalEditModalBody');
    body.innerHTML = `
        <div style="margin-bottom:0.8rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">항목명</label>
            <input type="text" id="editItemName" class="form-control" value="${_escHtml(item.name || '')}">
        </div>
        <div style="margin-bottom:0.8rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">평가 기준</label>
            <textarea id="editItemCheck" class="form-control" rows="2">${_escHtml(item.check || '')}</textarea>
        </div>
        <div style="margin-bottom:1rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">배점</label>
            <input type="number" id="editItemScore" class="form-control" value="${item.score || 0}" min="0" style="max-width:120px">
        </div>
        <div class="action-bar" style="padding:0">
            <button class="btn btn-secondary" onclick="closeEvalEditModal()">취소</button>
            <button class="btn btn-primary" onclick="submitEditItem('${itemId}',${catIdx})"><i class="fas fa-check"></i> 저장</button>
        </div>`;

    document.getElementById('evalEditModal').classList.add('open');
    setTimeout(() => document.getElementById('editItemName').focus(), 100);
}

/** 메인 항목 수정 제출 */
async function submitEditItem(itemId, catIdx) {
    const name = document.getElementById('editItemName')?.value?.trim() || '';
    const check = document.getElementById('editItemCheck')?.value?.trim() || '';
    const score = parseInt(document.getElementById('editItemScore')?.value) || 0;

    if (!name) { alert('항목명을 입력하세요.'); return; }

    try {
        const res = await fetch('/api/evaluation/checklist/item', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                service: currentService,
                category_idx: catIdx,
                item_id: itemId,
                name, check, score
            })
        });
        const data = await res.json();
        if (data.success) {
            closeEvalEditModal();
            await loadChecklist();
            renderChecklist();
            updateProgress();
            updateAllCategoryCounts();
            showToast('항목이 수정되었습니다.');
        } else {
            alert(data.error || '수정 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

/** 세부항목 수정 모달 열기 */
function openEditSubItemModal(itemId, catIdx, subIdx) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item || !item.subChecks) return;
    const sc = item.subChecks[subIdx];
    if (!sc) return;

    const title = document.getElementById('evalEditModalTitle');
    title.innerHTML = '<i class="fas fa-edit"></i> 세부항목 수정';

    const body = document.getElementById('evalEditModalBody');
    body.innerHTML = `
        <div style="margin-bottom:.5rem;font-size:.82rem;color:var(--gray-500)">
            상위 항목: <strong>${_escHtml(item.name)}</strong>
        </div>
        <div style="margin-bottom:0.8rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">세부항목 내용</label>
            <textarea id="editSubText" class="form-control" rows="3">${_escHtml(sc.text || '')}</textarea>
        </div>
        <div style="margin-bottom:1rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">배점</label>
            <input type="number" id="editSubScore" class="form-control" value="${sc.score || 0}" min="0" style="max-width:120px">
        </div>
        <div style="margin-bottom:1rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">배지</label>
            <div>${buildBadgeCheckboxHtml(sc.badge || '')}</div>
        </div>
        <div class="action-bar" style="padding:0">
            <button class="btn btn-secondary" onclick="closeEvalEditModal()">취소</button>
            <button class="btn btn-primary" onclick="submitEditSubItem('${itemId}',${catIdx},${subIdx})"><i class="fas fa-check"></i> 저장</button>
        </div>`;

    document.getElementById('evalEditModal').classList.add('open');
    setTimeout(() => document.getElementById('editSubText').focus(), 100);
}

/** 세부항목 수정 제출 */
async function submitEditSubItem(itemId, catIdx, subIdx) {
    const text = document.getElementById('editSubText')?.value?.trim() || '';
    const score = parseInt(document.getElementById('editSubScore')?.value) || 0;
    const badge = Array.from(document.querySelectorAll('.subBadgeCb:checked')).map(cb => cb.value);

    if (!text) { alert('세부항목 내용을 입력하세요.'); return; }

    try {
        const res = await fetch('/api/evaluation/checklist/subitem', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                service: currentService,
                category_idx: catIdx,
                item_id: itemId,
                sub_idx: subIdx,
                text, score, badge
            })
        });
        const data = await res.json();
        if (data.success) {
            closeEvalEditModal();
            await loadChecklist();
            renderChecklist();
            updateProgress();
            updateAllCategoryCounts();
            showToast('세부항목이 수정되었습니다.');
        } else {
            alert(data.error || '수정 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

/** 세부항목 추가 모달 열기 */
function openAddSubItemModal(itemId, catIdx) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item) return;

    const title = document.getElementById('evalEditModalTitle');
    title.innerHTML = '<i class="fas fa-plus-circle"></i> 세부항목 추가';

    const body = document.getElementById('evalEditModalBody');
    body.innerHTML = `
        <div style="margin-bottom:.5rem;font-size:.82rem;color:var(--gray-500)">
            상위 항목: <strong>${_escHtml(item.name)}</strong>
        </div>
        <div style="margin-bottom:0.8rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">세부항목 내용</label>
            <textarea id="addSubText" class="form-control" rows="3" placeholder="세부평가 항목 내용을 입력하세요..."></textarea>
        </div>
        <div style="margin-bottom:1rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">배점</label>
            <input type="number" id="addSubScore" class="form-control" value="0" min="0" style="max-width:120px">
        </div>
        <div style="margin-bottom:1rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">배지</label>
            <div>${buildBadgeCheckboxHtml('')}</div>
        </div>
        <div class="action-bar" style="padding:0">
            <button class="btn btn-secondary" onclick="closeEvalEditModal()">취소</button>
            <button class="btn btn-primary" onclick="submitAddSubItem('${itemId}',${catIdx})"><i class="fas fa-plus"></i> 추가</button>
        </div>`;

    document.getElementById('evalEditModal').classList.add('open');
    setTimeout(() => document.getElementById('addSubText').focus(), 100);
}

/** 세부항목 추가 제출 */
async function submitAddSubItem(itemId, catIdx) {
    const text = document.getElementById('addSubText')?.value?.trim() || '';
    const score = parseInt(document.getElementById('addSubScore')?.value) || 0;
    const badge = Array.from(document.querySelectorAll('.subBadgeCb:checked')).map(cb => cb.value);

    if (!text) { alert('세부항목 내용을 입력하세요.'); return; }

    try {
        const res = await fetch('/api/evaluation/checklist/subitem', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                service: currentService,
                category_idx: catIdx,
                item_id: itemId,
                text, score, badge
            })
        });
        const data = await res.json();
        if (data.success) {
            closeEvalEditModal();
            await loadChecklist();
            renderChecklist();
            updateProgress();
            updateAllCategoryCounts();
            updateBadgeCounts();
            showToast('세부항목이 추가되었습니다.');
        } else {
            alert(data.error || '추가 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

/** 메인 항목 추가 모달 열기 (카테고리 하단) */
function openAddItemModal(catIdx) {
    const catData = checklistData[currentService][catIdx];
    if (!catData) return;

    const title = document.getElementById('evalEditModalTitle');
    title.innerHTML = '<i class="fas fa-plus-circle"></i> 하단 항목 추가';

    const body = document.getElementById('evalEditModalBody');
    body.innerHTML = `
        <div style="margin-bottom:.5rem;font-size:.82rem;color:var(--gray-500)">
            카테고리: <strong>${_escHtml(catData.category)}</strong>
        </div>
        <div style="margin-bottom:0.8rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">항목명 <span style="color:var(--danger)">*</span></label>
            <input type="text" id="addItemName" class="form-control" placeholder="예: 재난상황대응">
        </div>
        <div style="margin-bottom:0.8rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">평가 기준</label>
            <textarea id="addItemCheck" class="form-control" rows="3" placeholder="평가 기준 내용을 입력하세요..."></textarea>
        </div>
        <div style="margin-bottom:1rem">
            <label style="font-weight:600;display:block;margin-bottom:.3rem">배점</label>
            <input type="number" id="addItemScore" class="form-control" value="0" min="0" style="max-width:120px">
        </div>
        <div class="action-bar" style="padding:0">
            <button class="btn btn-secondary" onclick="closeEvalEditModal()">취소</button>
            <button class="btn btn-primary" onclick="submitAddItem(${catIdx})"><i class="fas fa-plus"></i> 추가</button>
        </div>`;

    document.getElementById('evalEditModal').classList.add('open');
    setTimeout(() => document.getElementById('addItemName').focus(), 100);
}

/** 메인 항목 추가 제출 */
async function submitAddItem(catIdx) {
    const name = document.getElementById('addItemName')?.value?.trim() || '';
    const check = document.getElementById('addItemCheck')?.value?.trim() || '';
    const score = parseInt(document.getElementById('addItemScore')?.value) || 0;

    if (!name) { alert('항목명을 입력하세요.'); return; }

    try {
        const res = await fetch('/api/evaluation/checklist/item', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                service: currentService,
                category_idx: catIdx,
                name, check, score
            })
        });
        const data = await res.json();
        if (data.success) {
            closeEvalEditModal();
            await loadChecklist();
            renderChecklist();
            updateProgress();
            updateAllCategoryCounts();
            updateBadgeCounts();
            showToast('항목이 추가되었습니다.');
        } else {
            alert(data.error || '추가 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

// ─── 항목 삭제 (관리자 전용) ───────────────────────────────

/** 메인 항목 삭제 */
async function deleteEvalItem(itemId, catIdx) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item) return;
    if (!confirm(`'${item.name}' 항목과 모든 세부항목을 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`)) return;

    try {
        const res = await fetch('/api/evaluation/checklist/item', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                service: currentService,
                category_idx: catIdx,
                item_id: itemId
            })
        });
        const data = await res.json();
        if (data.success) {
            await loadChecklist();
            renderChecklist();
            updateProgress();
            updateAllCategoryCounts();
            showToast('항목이 삭제되었습니다.');
        } else {
            alert(data.error || '삭제 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

/** 세부항목 삭제 */
async function deleteEvalSubItem(itemId, catIdx, subIdx) {
    const catData = checklistData[currentService][catIdx];
    const item = catData.items.find(i => i.id === itemId);
    if (!item || !item.subChecks) return;
    const sc = item.subChecks[subIdx];
    if (!sc) return;
    if (!confirm(`'${sc.text?.substring(0,50)}...' 세부항목을 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`)) return;

    try {
        const res = await fetch('/api/evaluation/checklist/subitem', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                service: currentService,
                category_idx: catIdx,
                item_id: itemId,
                sub_idx: subIdx
            })
        });
        const data = await res.json();
        if (data.success) {
            await loadChecklist();
            renderChecklist();
            updateProgress();
            updateAllCategoryCounts();
            showToast('세부항목이 삭제되었습니다.');
        } else {
            alert(data.error || '삭제 실패');
        }
    } catch (e) {
        alert('오류: ' + e.message);
    }
}

/** HTML 이스케이프 헬퍼 */
function _escHtml(str) {
    return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
