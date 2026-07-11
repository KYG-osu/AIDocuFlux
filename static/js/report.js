/* ─────────────────────────────────────────
   AIDocuFlux  report.js
   결산·예산 보고서 작성 전용 스크립트
───────────────────────────────────────── */

'use strict';

// ── 전역 상태 ────────────────────────────────
let reportType = '';          // 'settlement' | 'budget' | 'special'
let meetingType = '';          // '이사회' | 'gianser'
const STORAGE_KEY = 'rpt_draft';   // localStorage 키

// ── 금액 유틸 ────────────────────────────────
function numFmt(n) {
    const v = parseInt(String(n).replace(/,/g, ''), 10);
    return isNaN(v) ? '0' : v.toLocaleString('ko-KR');
}
function numVal(s) {
    const v = parseInt(String(s).replace(/,/g, ''), 10);
    return isNaN(v) ? 0 : v;
}
function formatAmtInput(el) {
    const raw = el.value.replace(/[^0-9-]/g, '');
    el.value = raw === '' ? '' : parseInt(raw, 10).toLocaleString('ko-KR');
}
function clearZero(el) {
    if (el.value.trim() === '0') el.value = '';
}

// ── STEP 1: 유형 선택 ────────────────────────
function selectMeetingType(type) {
    meetingType = type;
    document.querySelectorAll('#rptMainTypeGrid .rpt-type-card').forEach(c => c.classList.remove('selected'));
    event.currentTarget.classList.add('selected');

    if (type === '이사회') {
        document.getElementById('rptMainTypeGrid').style.display = 'none';
        document.getElementById('rptBoardSubGrid').style.display = 'block';
    } else {
        // 각종 양식
        openGianser();
    }
}

function backToMainType() {
    document.getElementById('rptBoardSubGrid').style.display = 'none';
    document.getElementById('rptMainTypeGrid').style.display = '';
    document.querySelectorAll('#rptMainTypeGrid .rpt-type-card').forEach(c => c.classList.remove('selected'));
}

function selectReportType(type, fromGianser) {
    reportType = type;
    if (!fromGianser) {
        document.querySelectorAll('#rptBoardSubGrid .rpt-type-card').forEach(c => c.classList.remove('selected'));
        event.currentTarget.classList.add('selected');
    }

    const step1 = document.getElementById('rptStep1');
    const step2 = document.getElementById('rptStep2');
    const titleEl = document.getElementById('rptStep2Title');
    const yearVal = document.getElementById('rptYear')?.value;

    const titles = {
        settlement: '결산보고서 기본 정보',
        supplementary: '추경예산서 기본 정보',
        budget: '예산서 기본 정보',
        special: '특별회계 기본 정보'
    };
    if (titleEl) titleEl.textContent = titles[type] || '기본 정보 입력';

    const isSupp = (reportType === 'supplementary');

    // 세입/세출 표 헤더(열명) 설정
    if (isSupp) {
        const revAmt1 = document.getElementById('revH_amt1'); if (revAmt1) revAmt1.textContent = '본예산';
        const revAmt2 = document.getElementById('revH_amt2'); if (revAmt2) revAmt2.textContent = '추경증감';
        const revDiff = document.getElementById('revH_diff'); if (revDiff) revDiff.textContent = '추경후예산';

        const expAmt1 = document.getElementById('expH_amt1'); if (expAmt1) expAmt1.textContent = '본예산';
        const expAmt2 = document.getElementById('expH_amt2'); if (expAmt2) expAmt2.textContent = '추경증감';
        const expDiff = document.getElementById('expH_diff'); if (expDiff) expDiff.textContent = '추경후예산';
    } else {
        const revAmt1 = document.getElementById('revH_amt1'); if (revAmt1) revAmt1.textContent = '예산현액';
        const revAmt2 = document.getElementById('revH_amt2'); if (revAmt2) revAmt2.textContent = '결산액';
        const revDiff = document.getElementById('revH_diff'); if (revDiff) revDiff.textContent = '증감';

        const expAmt1 = document.getElementById('expH_amt1'); if (expAmt1) expAmt1.textContent = '예산현액';
        const expAmt2 = document.getElementById('expH_amt2'); if (expAmt2) expAmt2.textContent = '결산액';
        const expDiff = document.getElementById('expH_diff'); if (expDiff) expDiff.textContent = '불용액';
    }

    // 세출/세입 섹션 표시 설정
    const fmt = document.getElementById('rptFormat')?.value || 'full';
    const revSection = document.getElementById('revenueSection');
    const expSection = document.getElementById('expenditureSection');
    if (revSection) revSection.style.display = fmt === 'expenditure' ? 'none' : '';
    if (expSection) expSection.style.display = fmt === 'revenue' ? 'none' : '';
    const surplusWrap = document.getElementById('surplusWrap');
    if (surplusWrap) surplusWrap.style.display = (!isSupp && fmt === 'full') ? '' : 'none';

    document.getElementById('rptStep2').style.display = 'none';
    document.getElementById('rptStep3').style.display = 'block';
}

function backToRptStep2() {
    document.getElementById('rptStep3').style.display = 'none';
    document.getElementById('rptStep2').style.display = 'block';
}

// ── 기본 행 데이터 ───────────────────────────
function loadDefaultRows(type, year) {
    // ── 세입 기본 항목 ──
    const defaultRevenue = [
        { rowType: '관', gwan: '공단급여수입',   hang: '',           mok: '',                budget: '', actual: '', note: '' },
        { rowType: '항', gwan: '',               hang: '재가급여수입', mok: '',               budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '방문요양급여',    budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '방문목욕급여',    budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '주간보호급여',    budget: '', actual: '', note: '' },
        { rowType: '관', gwan: '이월금',          hang: '',           mok: '',                budget: '', actual: '', note: '' },
        { rowType: '항', gwan: '',               hang: '전년도이월금', mok: '',               budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '전년도이월금',    budget: '', actual: '', note: '' },
        { rowType: '관', gwan: '보조금수입',      hang: '',           mok: '',                budget: '', actual: '', note: '' },
        { rowType: '항', gwan: '',               hang: '보조금수입',  mok: '',               budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '지방비보조',      budget: '', actual: '', note: '' },
        { rowType: '관', gwan: '잡수입',          hang: '',           mok: '',                budget: '', actual: '', note: '' },
        { rowType: '항', gwan: '',               hang: '잡수입',      mok: '',               budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '이자수입',        budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '기타잡수입',      budget: '', actual: '', note: '' },
    ];

    // ── 세출 기본 항목 ──
    const defaultExpenditure = [
        { rowType: '관', gwan: '인건비',          hang: '',           mok: '',                budget: '', actual: '', note: '' },
        { rowType: '항', gwan: '',               hang: '인건비',      mok: '',               budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '급여',            budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '제수당',          budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '상여금',          budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '퇴직급여',        budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '사회보험부담금',  budget: '', actual: '', note: '' },
        { rowType: '관', gwan: '운영비',          hang: '',           mok: '',                budget: '', actual: '', note: '' },
        { rowType: '항', gwan: '',               hang: '사무비',      mok: '',               budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '사무용품비',      budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '인쇄비',          budget: '', actual: '', note: '' },
        { rowType: '항', gwan: '',               hang: '차량비',      mok: '',               budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '유류비',          budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '차량보험료',      budget: '', actual: '', note: '' },
        { rowType: '관', gwan: '재료비',          hang: '',           mok: '',                budget: '', actual: '', note: '' },
        { rowType: '항', gwan: '',               hang: '재료비',      mok: '',               budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '급식재료비',      budget: '', actual: '', note: '' },
        { rowType: '관', gwan: '수용비및수수료',  hang: '',           mok: '',                budget: '', actual: '', note: '' },
        { rowType: '항', gwan: '',               hang: '수용비및수수료', mok: '',            budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '임차료',          budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '공공요금',        budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '통신비',          budget: '', actual: '', note: '' },
        { rowType: '관', gwan: '잡지출',          hang: '',           mok: '',                budget: '', actual: '', note: '' },
        { rowType: '항', gwan: '',               hang: '잡지출',      mok: '',               budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '기타잡지출',      budget: '', actual: '', note: '' },
        { rowType: '관', gwan: '적립금',          hang: '',           mok: '',                budget: '', actual: '', note: '' },
        { rowType: '항', gwan: '',               hang: '적립금',      mok: '',               budget: '', actual: '', note: '' },
        { rowType: '목', gwan: '',               hang: '',           mok: '운영충당적립금',  budget: '', actual: '', note: '' },
    ];

    defaultRevenue.forEach(r => addRow('revenue', r));
    defaultExpenditure.forEach(r => addRow('expenditure', r));
}

// ── 행 추가 (공통) ────────────────────────────
function addRevenueRow() {
    addRow('revenue', { rowType: '목', gwan: '', hang: '', mok: '', budget: '', actual: '', note: '' });
}
function addExpenditureRow() {
    addRow('expenditure', { rowType: '목', gwan: '', hang: '', mok: '', budget: '', actual: '', note: '' });
}

let rowIdSeq = 0;
function addRow(section, data) {
    const tbody = document.getElementById(section + 'Tbody');
    const id = ++rowIdSeq;
    const tr = document.createElement('tr');
    tr.dataset.id = id;

    const rowTypeClass = {
        '관': 'row-gwan',
        '항': 'row-hang',
        '목': 'row-mok'
    }[data.rowType] || 'row-mok';
    tr.className = rowTypeClass;

    const isSupp = (reportType === 'supplementary');
    const prevCellHtml = isSupp
        ? `<td><input class="rpt-cell-input text-right supp-col" id="${section}_prev_${id}"
                   type="text" value="${data.prev||''}" placeholder="0"
                   oninput="formatAmtInput(this);recalcTotals('${section}')"
                   onfocus="clearZero(this)"></td>`
        : `<td class="supp-col" style="display:none"></td>`;

    tr.innerHTML = `
        <td>
            <select class="rpt-type-sel" onchange="onRowTypeChange(this, '${section}', ${id})">
                <option value="관" ${data.rowType==='관'?'selected':''}>관</option>
                <option value="항" ${data.rowType==='항'?'selected':''}>항</option>
                <option value="목" ${data.rowType==='목'?'selected':''}>목</option>
            </select>
        </td>
        <td><input class="rpt-cell-input" id="${section}_gwan_${id}" type="text" value="${data.gwan||''}" placeholder="관명" oninput="propagateGwan(this,'${section}',${id})"></td>
        <td><input class="rpt-cell-input" id="${section}_hang_${id}" type="text" value="${data.hang||''}" placeholder="항명" oninput="propagateHang(this,'${section}',${id})"></td>
        <td><input class="rpt-cell-input" id="${section}_mok_${id}"  type="text" value="${data.mok||''}"  placeholder="목명"></td>
        ${prevCellHtml}
        <td><input class="rpt-cell-input text-right" id="${section}_budget_${id}"
                   value="${data.budget||''}" placeholder="0"
                   oninput="formatAmtInput(this);recalcTotals('${section}')"
                   onfocus="clearZero(this)"></td>
        <td><input class="rpt-cell-input text-right" id="${section}_actual_${id}"
                   value="${data.actual||''}" placeholder="0"
                   oninput="formatAmtInput(this);recalcTotals('${section}')"
                   onfocus="clearZero(this)"></td>
        <td class="diff-cell" id="${section}_diff_${id}">0</td>
        <td><input class="rpt-cell-input" id="${section}_note_${id}" type="text" value="${data.note||''}" placeholder="비고"></td>
        <td><button class="btn-row-del" onclick="deleteRow('${section}',${id})"><i class="fas fa-times"></i></button></td>
    `;
    tbody.appendChild(tr);
    recalcTotals(section);

    // 구분별 스타일 즉시 반영
    applyRowStyle(tr, data.rowType);
}

function onRowTypeChange(sel, section, id) {
    const tr = sel.closest('tr');
    applyRowStyle(tr, sel.value);
}

function applyRowStyle(tr, rowType) {
    tr.className = { '관': 'row-gwan', '항': 'row-hang', '목': 'row-mok' }[rowType] || 'row-mok';
    // 관 선택 시 항·목 입력 비활성 처리
    const gId    = parseInt(tr.dataset.id);
    // (필요시 추가 로직)
}

function deleteRow(section, id) {
    const tbody = document.getElementById(section + 'Tbody');
    const tr = tbody.querySelector(`tr[data-id="${id}"]`);
    if (tr) { tbody.removeChild(tr); recalcTotals(section); }
}

// ── 합계 자동계산 ────────────────────────────
function recalcTotals(section) {
    const isSupp  = (reportType === 'supplementary');
    const tbody = document.getElementById(section + 'Tbody');
    const rows = tbody.querySelectorAll('tr');
    let totPrev = 0, totBudget = 0, totActual = 0;

    rows.forEach(tr => {
        const id = tr.dataset.id;
        const p = numVal(document.getElementById(section + '_prev_'   + id)?.value || 0);
        const b = numVal(document.getElementById(section + '_budget_' + id)?.value || 0);
        const a = numVal(document.getElementById(section + '_actual_' + id)?.value || 0);
        // 추경: 추경후예산 = 본예산 + 추경증감  /  결산: 증감 = 결산액 - 예산현액
        const diff = isSupp ? (b + a) : (a - b);
        const diffCell = document.getElementById(section + '_diff_' + id);
        if (diffCell) {
            diffCell.textContent = numFmt(diff);
            diffCell.className = 'diff-cell ' + (diff > 0 ? 'diff-positive' : diff < 0 ? 'diff-negative' : 'diff-zero');
        }
        // 목 행만 합산 (관·항은 소계이므로 제외)
        const rowType = tr.querySelector('select')?.value || '목';
        if (rowType === '목') {
            totPrev   += p;
            totBudget += b;
            totActual += a;
        }
    });

    const totalDiff = isSupp ? (totBudget + totActual) : (totActual - totBudget);
    if (section === 'revenue') {
        const prevEl = document.getElementById('revTotalPrev');
        if (prevEl) prevEl.textContent = numFmt(totPrev);
        document.getElementById('revTotalBudget').textContent = numFmt(totBudget);
        document.getElementById('revTotalActual').textContent = numFmt(totActual);
        document.getElementById('revTotalDiff').textContent   = numFmt(totalDiff);
        document.getElementById('surplusRevenue').value        = numFmt(totActual);
    } else {
        const prevEl = document.getElementById('expTotalPrev');
        if (prevEl) prevEl.textContent = numFmt(totPrev);
        document.getElementById('expTotalBudget').textContent = numFmt(totBudget);
        document.getElementById('expTotalActual').textContent = numFmt(totActual);
        document.getElementById('expTotalDiff').textContent   = numFmt(totalDiff);
        document.getElementById('surplusExpenditure').value   = numFmt(totActual);
    }
    if (!isSupp) updateSurplus();
    // 화면용 사업별 수입/지출 표 갱신
    try { updateSvcIncome(); } catch(e) {}
}

function updateSurplus() {
    const rev = numVal(document.getElementById('surplusRevenue')?.value || 0);
    const exp = numVal(document.getElementById('surplusExpenditure')?.value || 0);
    const carry = numVal(document.getElementById('surplusCarryover')?.value || 0);
    const surplus = rev - exp + carry;
    const el = document.getElementById('surplusResult');
    if (el) el.value = numFmt(surplus);
}

// 화면 전용: 사업별 수입/지출/수익 계산 및 표시
function updateSvcIncome() {
    // 서비스별로 행을 분류(classify)하여 수입·지출 합계를 계산합니다.
    function getRowText(section, id) {
        const gwan = (document.getElementById(section + '_gwan_' + id)?.value || '').toLowerCase();
        const hang = (document.getElementById(section + '_hang_' + id)?.value || '').toLowerCase();
        const mok = (document.getElementById(section + '_mok_' + id)?.value || '').toLowerCase();
        return (gwan + ' ' + hang + ' ' + mok).trim();
    }

    function classifyService(text) {
        if (!text) return null;
        if (text.indexOf('주간보호') !== -1) return 'day';
        if (text.indexOf('방문요양') !== -1) return 'mocare';
        if (text.indexOf('방문목욕') !== -1) return 'mobath';
        if (text.indexOf('목욕') !== -1) return 'mobath';
        if (text.indexOf('요양') !== -1) return 'mocare';
        if (text.indexOf('주간') !== -1) return 'day';
        return null;
    }

    const sums = { day: { inc: 0, exp: 0 }, mocare: { inc: 0, exp: 0 }, mobath: { inc: 0, exp: 0 } };

    // 세입(수입) 행 합산
    document.querySelectorAll('#revenueTbody tr').forEach(tr => {
        const id = tr.dataset.id;
        if (!id) return;
        const txt = getRowText('revenue', id);
        const svc = classifyService(txt);
        if (!svc) return;
        const val = numVal(document.getElementById('revenue_actual_' + id)?.value || 0);
        if (val) sums[svc].inc += val;
    });

    // 세출(지출) 행 합산
    document.querySelectorAll('#expenditureTbody tr').forEach(tr => {
        const id = tr.dataset.id;
        if (!id) return;
        const txt = getRowText('expenditure', id);
        const svc = classifyService(txt);
        if (!svc) return;
        const val = numVal(document.getElementById('expenditure_actual_' + id)?.value || 0);
        if (val) sums[svc].exp += val;
    });

    // 참고자료(fd) 폴백
    function fdRefBalNum(period, key) {
        const el = document.getElementById(`ref_${period}_${key}_bal`);
        if (!el) return 0;
        const v = (el.textContent || el.innerText || '').toString().replace(/[^0-9-]/g, '');
        return v === '' ? 0 : parseInt(v, 10) || 0;
    }
    function svcFdFallbackSum(svcKey) {
        const map = {
            day: ['day_copay', 'day_misc', 'day_lterm'],
            mocare: ['mocare_copay', 'mocare_misc', 'mocare_lterm'],
            mobath: ['mobath_copay', 'mobath_misc', 'mobath_lterm']
        };
        const keys = map[svcKey] || [];
        let s = 0;
        keys.forEach(k => s += fdRefBalNum('cur', k));
        return s;
    }

    // 결과 반영
    ['day', 'mocare', 'mobath'].forEach(svcKey => {
        let income = sums[svcKey].inc || 0;
        if (income === 0) income = svcFdFallbackSum(svcKey) || 0;
        const expense = sums[svcKey].exp || 0;

        const inEl = document.getElementById(`svc_${svcKey}_income`);
        const exEl = document.getElementById(`svc_${svcKey}_expense`);
        const prEl = document.getElementById(`svc_${svcKey}_profit`);
        if (inEl) inEl.textContent = income ? numFmt(income) : '-';
        if (exEl) exEl.textContent = expense ? numFmt(expense) : '-';
        if (prEl) prEl.textContent = (income || expense) ? numFmt(income - expense) : '-';
    });
}

// ── STEP 3 → STEP 4: 보고서 생성 ─────────────
function generateReport() {
    document.getElementById('rptStep3').style.display = 'none';
    document.getElementById('rptStep4').style.display = 'block';
    buildPreview();
    window.scrollTo(0, 0);
}

function backToRptStep3() {
    document.getElementById('rptStep4').style.display = 'none';
    document.getElementById('rptStep3').style.display = 'block';
}

// ── 미리보기 HTML 생성 ────────────────────────
function buildPreview() {
    const corp    = document.getElementById('rptCorpName').value;
    const fac     = document.getElementById('rptFacName').value;
    const year    = document.getElementById('rptYear').value;
    const title   = document.getElementById('rptTitle').value;
    const start   = document.getElementById('rptPeriodStart').value;
    const end     = document.getElementById('rptPeriodEnd').value;
    const boardNo = document.getElementById('rptBoardNo').value;
    const agendaNo= document.getElementById('rptAgendaNo').value;
    const suppNo  = document.getElementById('rptSuppNo')?.value || '';
    const author  = document.getElementById('rptAuthor').value;
    const fmt     = document.getElementById('rptFormat').value;
    const startPage = parseInt(document.getElementById('rptStartPage')?.value || '1', 10) || 1;
    let pageNum = startPage;

    let svc = document.getElementById('rptServiceType').value;
    if (svc === '직접입력') svc = document.getElementById('rptServiceCustom').value || '';

    const date    = document.getElementById('rptDate').value;

    const html = [];

    // ── 부의안건 첫 페이지 (결산보고서 & 추경예산서 & 예산서 & 특별회계) ──
    if (['settlement', 'supplementary', 'budget', 'special'].includes(reportType)) {
        const isSupp = (reportType === 'supplementary');
        let agendaBodyText;
        if (reportType === 'supplementary') {
            agendaBodyText = `${escHtml(fac)}<br>${escHtml(year)}년도 ${escHtml(suppNo)} 세입·세출 추경예산(안) 심의`;
        } else if (reportType === 'budget') {
            const nextYear = String(parseInt(year) + 1);
            agendaBodyText = `${escHtml(fac)}<br>${nextYear}년도 세입·세출 예산(안) 심의`;
        } else if (reportType === 'special') {
            agendaBodyText = `${escHtml(fac)}<br>${escHtml(year)}년도 특별회계 세입·세출 결산(안) 심의`;
        } else {
            agendaBodyText = `${escHtml(fac)}<br>${escHtml(year)}년도 세입·세출 결산(안) 심의`;
        }
        html.push(`<div class="rpt-preview-page-wrap">`);
        html.push(`
        <div class="rpt-agenda-page">
            <div class="agenda-title">부의안건</div>

            <div class="rpt-agenda-tables-wrap">
                <div class="rpt-agenda-main-wrap">
                    <table class="rpt-agenda-info-table">
                        <tbody>
                            <tr>
                                <td class="a-lbl">의안번호</td>
                                <td class="a-val">${escHtml(agendaNo) || '제&nbsp;&nbsp;&nbsp;&nbsp;호'}</td>
                            </tr>
                            <tr>
                                <td class="a-lbl">의&nbsp;&nbsp;&nbsp;&nbsp;결</td>
                                <td class="a-val">${escHtml(boardNo) || '제&nbsp;&nbsp;차'} 정기이사회</td>
                            </tr>
                            <tr>
                                <td class="a-lbl">년월일</td>
                                <td class="a-val">${escHtml(date)}</td>
                            </tr>
                        </tbody>
                    </table>
                    <div class="rpt-agenda-side">의결사항</div>
                </div>

                <table class="rpt-agenda-sub-table">
                    <tbody>
                        <tr>
                            <td class="a-lbl">안&nbsp;&nbsp;건&nbsp;&nbsp;명</td>
                            <td class="a-val">${agendaBodyText}</td>
                        </tr>
                    </tbody>
                </table>

                <table class="rpt-agenda-sub-table">
                    <tbody>
                        <tr>
                            <td class="a-lbl">제&nbsp;&nbsp;출&nbsp;&nbsp;자</td>
                            <td class="a-val">${escHtml(fac)} 원장</td>
                        </tr>
                        <tr>
                            <td class="a-lbl">제출&nbsp;연월일</td>
                            <td class="a-val">${escHtml(date)}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>`);
        // 부의안건 페이지 번호 (내부 하단)
        html.push(`<div class="rpt-page-num">${pageNum}</div>`);
        html.push(`</div>`);
        pageNum++;

        // ── 의안설명서 페이지 (결산 전용, 55페이지 형식) ──
        if (reportType === 'settlement') {
            const revAmt  = numVal(document.getElementById('surplusRevenue')?.value      || 0);
            const expAmt  = numVal(document.getElementById('surplusExpenditure')?.value  || 0);
            const carry   = numVal(document.getElementById('surplusCarryover')?.value    || 0);
            const surplusAmt = revAmt - expAmt + carry;
            html.push(buildSettlementMemoPage({
                fac, year, agendaNo, boardNo,
                revActual: revAmt, expActual: expAmt,
                surplus: surplusAmt,
                pageNum: pageNum
            }));
            pageNum++;
            // 56페이지: 첨부서류
            html.push(buildAttachmentPage({ fac, year, pageNum }));
            pageNum++;
            // 57페이지: 결산 총괄표
            html.push(buildSummaryTablePage({ fac, year, svc, pageNum }));
            pageNum++;
        }
    }

    html.push(`<div class="rpt-preview-page-wrap">`);
    html.push(`<div class="rpt-page">`);

    // 표지 제목
    const isSupp = (reportType === 'supplementary');
    html.push(`<div class="rpt-cover">`);
    if (boardNo || agendaNo) {
        html.push(`<div class="rpt-cover-meta">${boardNo} 정기이사회 ${agendaNo}</div>`);
    }
    html.push(`<div class="rpt-cover-title">${escHtml(title)}</div>`);
    const periodLabel = isSupp ? '예산 기간' : '결산 기간';
    html.push(`<div class="rpt-cover-period">${periodLabel}: ${escHtml(start)} ~ ${escHtml(end)}</div>`);
    html.push(`<div class="rpt-cover-org">`);
    html.push(`  <span><b>법인명:</b> ${escHtml(corp)}</span>`);
    html.push(`  <span><b>시설명:</b> ${escHtml(fac)}</span>`);
    html.push(`  <span><b>회계연도:</b> ${escHtml(year)}년</span>`);
    if (svc && svc !== '통합') html.push(`  <span><b>사업구분:</b> ${escHtml(svc)}</span>`);
    if (isSupp && suppNo) html.push(`  <span><b>추경 회수:</b> ${escHtml(suppNo)}</span>`);
    html.push(`</div>`);
    html.push(`</div>`); // rpt-cover

    // 세입 테이블
    if (fmt !== 'expenditure') {
        const revTitle = isSupp ? '세입 추경예산 현황' : '세입 결산 현황';
        const revDiff  = isSupp ? '추경후예산액' : '증감';
        html.push(`<div class="rpt-print-section-title">${revTitle}</div>`);
        html.push(buildPrintTable('revenue', revDiff));
    }

    // 세출 테이블
    if (fmt !== 'revenue') {
        const expTitle = isSupp ? '세출 추경예산 현황' : '세출 결산 현황';
        const expDiff  = isSupp ? '추경후예산액' : '불용액';
        html.push(`<div class="rpt-print-section-title">${expTitle}</div>`);
        html.push(buildPrintTable('expenditure', expDiff));
    }

    // 잉여금 요약 (전체 형식 & 결산보고서일 때)
    if (!isSupp && fmt === 'full') {
        const carry     = numVal(document.getElementById('surplusCarryover')?.value||0);
        const revAmt    = numVal(document.getElementById('surplusRevenue')?.value||0);
        const expAmt    = numVal(document.getElementById('surplusExpenditure')?.value||0);
        const surplus   = revAmt - expAmt + carry;
        html.push(`
        <div class="rpt-surplus-box">
            <div class="surplus-item">
                <span class="surplus-label">세입 결산액</span>
                <span class="surplus-value">${numFmt(revAmt)}원</span>
            </div>
            <div class="surplus-item sep">−</div>
            <div class="surplus-item">
                <span class="surplus-label">세출 결산액</span>
                <span class="surplus-value">${numFmt(expAmt)}원</span>
            </div>
            <div class="surplus-item sep">+</div>
            <div class="surplus-item">
                <span class="surplus-label">전년도 이월금</span>
                <span class="surplus-value">${numFmt(carry)}원</span>
            </div>
            <div class="surplus-item sep">=</div>
            <div class="surplus-item surplus-result">
                <span class="surplus-label">잉여금</span>
                <span class="surplus-value">${numFmt(surplus)}원</span>
            </div>
        </div>`);
    }

    // 서명란
    html.push(`
    <div class="rpt-sign-row">
        <div class="rpt-sign-box">
            <div class="rpt-sign-label">담당</div>
            <div class="rpt-sign-line"></div>
            <div class="rpt-sign-name">${escHtml(author)}</div>
        </div>
        <div class="rpt-sign-box">
            <div class="rpt-sign-label">팀장</div>
            <div class="rpt-sign-line"></div>
            <div class="rpt-sign-name"></div>
        </div>
        <div class="rpt-sign-box">
            <div class="rpt-sign-label">시설장</div>
            <div class="rpt-sign-line"></div>
            <div class="rpt-sign-name"></div>
        </div>
    </div>`);

    html.push(`</div>`); // rpt-page
    // 메인 페이지 번호 (내부 하단)
    html.push(`<div class="rpt-page-num">${pageNum}</div>`);
    html.push(`</div>`); // rpt-preview-page-wrap

    document.getElementById('reportPreview').innerHTML = html.join('\n');

    // 렌더링 완료 후 A4 자동 페이지 분리 (레이아웃 확정 후 실행)
    requestAnimationFrame(() => requestAnimationFrame(() => repaginatePreview()));
}

// ── 첨부서류 페이지 빌더 (56페이지) ────────────────
function buildAttachmentPage(params) {
    const { fac, year, pageNum } = params;
    const hasSpecial = (
        numVal(document.getElementById('spRevenue')?.value      || 0) > 0 ||
        numVal(document.getElementById('spExpenditure')?.value  || 0) > 0 ||
        numVal(document.getElementById('spCarryover')?.value    || 0) > 0
    );
    const spItem = hasSpecial
        ? `<li><span class="a-no">2.</span> <span>${escHtml(fac)} 특별회계 결산서</span></li>`
        : '';
    return `
<div class="rpt-preview-page-wrap">
<div class="rpt-attach-page">
    <div class="attach-main-title">첨부서류</div>
    <div style="width:100%;max-width:14cm">
        <div class="attach-sub-title">${escHtml(fac)} 세입&middot;세출 결산(안)</div>
        <ul class="attach-list" style="margin-top:1.5rem">
            <li><span class="a-no">1.</span> <span>${escHtml(fac)} ${escHtml(year)}년도 세입·세출 결산서</span></li>
            ${spItem}
        </ul>
    </div>
</div>
<div class="rpt-page-num">${pageNum}</div>
</div>`;
}

// ── 결산 총괄표 페이지 빌더 (57페이지) ────────────────
function buildSummaryTablePage(params) {
    const { fac, year, svc, pageNum } = params;

    function aggregateItems(section) {
        const tbody = document.getElementById(section + 'Tbody');
        if (!tbody) return [];
        const rows = tbody.querySelectorAll('tr');
        const items = [];
        let curGwan = '', curHang = '', curBudget = 0, curActual = 0, inHang = false;
        const flush = () => {
            if (inHang) items.push({ gwan: curGwan, hang: curHang, budget: curBudget, actual: curActual });
        };
        rows.forEach(tr => {
            const id      = tr.dataset.id;
            const rowType = tr.querySelector('select')?.value || '목';
            const gwan    = document.getElementById(section + '_gwan_' + id)?.value || '';
            const hang    = document.getElementById(section + '_hang_' + id)?.value || '';
            const budget  = numVal(document.getElementById(section + '_budget_' + id)?.value || 0);
            const actual  = numVal(document.getElementById(section + '_actual_' + id)?.value || 0);
            if (rowType === '관') {
                flush(); inHang = false;
                curGwan = gwan; curHang = ''; curBudget = 0; curActual = 0;
            } else if (rowType === '항') {
                flush();
                curHang = hang; curBudget = 0; curActual = 0; inHang = true;
            } else {
                curBudget += budget;
                curActual += actual;
            }
        });
        flush();
        return items;
    }

    function buildSectionRows(items) {
        if (items.length === 0) return '<tr><td colspan="6" class="text-center">데이터 없음</td></tr>';
        let totBudget = 0, totActual = 0, seq = 0, lastGwan = null;
        const rowsHtml = items.map(r => {
            seq++;
            totBudget += r.budget; totActual += r.actual;
            const diff     = r.budget - r.actual;
            const diffSign = diff < 0;
            const showGwan = (r.gwan !== lastGwan && r.gwan);
            lastGwan = r.gwan;
            const diffTxt = diff === 0 ? '0' : (diffSign ? '▲' : '') + numFmt(Math.abs(diff));
            return `<tr>
                <td class="td-no">${seq}</td>
                <td class="${showGwan ? 'td-gwan' : ''}">${showGwan ? escHtml(r.gwan) : ''}</td>
                <td class="td-hang">${escHtml(r.hang)}</td>
                <td class="td-amt">${r.budget > 0 ? numFmt(r.budget) : ''}</td>
                <td class="td-amt">${r.actual > 0 ? numFmt(r.actual) : ''}</td>
                <td class="${diffSign ? 'td-minus' : 'td-amt'}">${diffTxt}</td>
            </tr>`;
        }).join('');
        const totDiff    = totBudget - totActual;
        const totSign    = totDiff < 0;
        const totDiffTxt = totDiff === 0 ? '0' : (totSign ? '▲' : '') + numFmt(Math.abs(totDiff));
        return rowsHtml + `<tr class="sum-total">
            <td colspan="3" class="text-center">합 계</td>
            <td class="td-amt">${numFmt(totBudget)}</td>
            <td class="td-amt">${numFmt(totActual)}</td>
            <td class="${totSign ? 'td-minus' : 'td-amt'}">${totDiffTxt}</td>
        </tr>`;
    }

    const tableHead = `<thead><tr>
        <th style="width:2rem">순번</th>
        <th style="width:22%">관</th>
        <th>항</th>
        <th style="width:17%">예산액</th>
        <th style="width:17%">결산액</th>
        <th style="width:17%">증감액</th>
    </tr></thead>`;
    const svcLabel = (svc && svc !== '통합') ? svc : '주간보호, 방문요양, 방문목욕';

    return `
<div class="rpt-preview-page-wrap">
<div class="rpt-summary-page">
    <div class="sum-title">${escHtml(year)}년 결산 총괄표</div>
    <div class="sum-meta">
        <span>사업명 : ${escHtml(fac)} ${escHtml(svcLabel)}</span>
        <span>단위 : 원 &nbsp;&nbsp; 계정구분 : (관)</span>
    </div>
    <div class="sum-section-label">세입</div>
    <table class="rpt-sum-table">${tableHead}<tbody>${buildSectionRows(aggregateItems('revenue'))}</tbody></table>
    <div class="sum-section-label" style="margin-top:.8rem">세출</div>
    <table class="rpt-sum-table">${tableHead}<tbody>${buildSectionRows(aggregateItems('expenditure'))}</tbody></table>
</div>
<div class="rpt-page-num">${pageNum}</div>
</div>`;
}

// ── 관(官)별 결산액 합계 계산 헬퍼 ──────────────────
function getGwanTotals(section) {
    const tbody = document.getElementById(section + 'Tbody');
    if (!tbody) return [];
    const rows   = tbody.querySelectorAll('tr');
    const result = [];
    let curGwan  = '';
    let curTotal = 0;
    let hasGwan  = false;

    rows.forEach(tr => {
        const id      = tr.dataset.id;
        const rowType = tr.querySelector('select')?.value || '목';
        const gwan    = document.getElementById(section + '_gwan_' + id)?.value || '';
        const actual  = numVal(document.getElementById(section + '_actual_' + id)?.value || 0);

        if (rowType === '관') {
            if (hasGwan) result.push({ gwan: curGwan, total: curTotal });
            curGwan  = gwan;
            curTotal = 0;
            hasGwan  = true;
        } else if (rowType === '목') {
            curTotal += actual;
        }
    });
    if (hasGwan) result.push({ gwan: curGwan, total: curTotal });
    return result;
}

// ── 의안설명서 페이지 빌더 (55페이지) ────────────────
function buildSettlementMemoPage(params) {
    const { fac, year, agendaNo, boardNo, revActual, expActual, surplus, pageNum } = params;
    const spRev  = numVal(document.getElementById('spRevenue')?.value    || 0);
    const spExp  = numVal(document.getElementById('spExpenditure')?.value || 0);
    const spCary = numVal(document.getElementById('spCarryover')?.value  || 0);
    const hasSpecial = (spRev > 0 || spExp > 0 || spCary > 0);

    // 특별회계 의결주문 라인
    const spLine = hasSpecial
        ? `<div class="memo-item">☐ ${escHtml(fac)} 특별회계 세입 ${numFmt(spRev)}원, 세출 ${numFmt(spExp)}원, 이월금 ${numFmt(spCary)}원으로 특별회계를 승인하는 의결을 구합니다.</div>`
        : '';

    // 관별 요약 행 생성
    function buildRows(section) {
        const items = getGwanTotals(section);
        if (items.length === 0) return '';
        return items.map(it => {
            const amtStr = it.total > 0 ? numFmt(it.total) : '-';
            // 4~5글자 관명은 공백 패딩으로 PDF처럼 정렬
            const padded = it.gwan.length <= 4
                ? it.gwan.split('').join('\u2002') // en-space 간격
                : it.gwan;
            return `<div class="ms-item">
                <span class="ms-name">□ ${escHtml(padded)}</span>
                <span class="ms-amt">${amtStr}</span>
            </div>`;
        }).join('');
    }

    const revRows = buildRows('revenue');
    const expRows = buildRows('expenditure');
    const totalRev = numFmt(revActual);
    const totalExp = numFmt(expActual);

    return `
<div class="rpt-preview-page-wrap">
<div class="rpt-memo-page">
    <div class="memo-header">[${escHtml(agendaNo)} 의안 : ${escHtml(fac)} ${escHtml(year)}년 세입&middot;세출 결산(안)]</div>

    <div class="memo-section">
        <div class="memo-section-title">1. 의결주문</div>
        <div class="memo-item">☐ ${escHtml(fac)} ${escHtml(year)}년 세입 세출 결산은 세입 ${numFmt(revActual)}원 세출 ${numFmt(expActual)}원, 이월금 ${numFmt(surplus)}원으로 결산을 승인하는 의결을 구합니다.</div>
        ${spLine}
    </div>

    <div class="memo-section">
        <div class="memo-section-title">2. 제안이유</div>
        <div class="memo-item">☐ ${escHtml(year)}년도 시설회계 결산을 심의하여 시설회계 관리의 효율을 기하고 시설운영의 적합성을 확보하고자 함.</div>
    </div>

    <div class="memo-section">
        <div class="memo-section-title">3. 주요내용</div>
        <div class="rpt-memo-summary">
            <div class="ms-row">
                <div class="ms-cell">
                    <div class="ms-header">세 입</div>
                    ${revRows}
                    <div class="ms-total">
                        <span>□ 합 계</span>
                        <span>${totalRev}</span>
                    </div>
                </div>
                <div class="ms-cell right">
                    <div class="ms-header">세 출</div>
                    ${expRows}
                    <div class="ms-total">
                        <span>□ 합 계</span>
                        <span>${totalExp}</span>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <div class="memo-section">
        <div class="memo-section-title">4. 첨부서류</div>
        <div class="memo-item">☐ ${escHtml(fac)} ${escHtml(year)}년 세입&middot;세출 결산(안)</div>
    </div>

    <div class="memo-section">
        <div class="memo-section-title">5. 관련근거</div>
        <div class="memo-item">☐ 사회복지법인 및 시설 재무회계규칙 제19조</div>
        <div class="memo-item">☐ 정관 제12조</div>
    </div>
</div>
<div class="rpt-page-num">${pageNum}</div>
</div>`;
}

// ── 미리보기 자동 A4 페이지 분리 ─────────────────────────────
// 각 rpt-preview-page-wrap의 콘텐츠가 A4 높이를 초과하면 자동으로
// 다음 페이지로 분리하며, 테이블은 행(tr) 단위로 분리합니다.
function repaginatePreview() {
    const preview = document.getElementById('reportPreview');
    if (!preview) return;

    const CM    = 37.795;              // CSS 참조픽셀 1cm (96dpi 기준)
    const A4H   = Math.round(29.7 * CM); // A4 전체 높이 ≈ 1122px
    let changed = true;
    let safety  = 50;                  // 무한 루프 방지 (여유 증가)

    while (changed && safety-- > 0) {
        changed = false;
        const wraps = Array.from(preview.children)
            .filter(el => el.classList.contains('rpt-preview-page-wrap'));

        for (const wrap of wraps) {
            // 분리 가능한 콘텐츠 요소 탐색 (모든 페이지 유형 지원)
            const contentEl = wrap.querySelector(
                ':scope > .rpt-page, :scope > .rpt-summary-page, :scope > .rpt-memo-page');
            if (!contentEl) continue;

            // A4 기준 사용 가능한 콘텐츠 높이 계산
            const cs     = window.getComputedStyle(wrap);
            const wrapPadTop  = parseFloat(cs.paddingTop)    || 0;
            const wrapPadBot  = parseFloat(cs.paddingBottom) || 0;
            const pageNumH    = Math.round(0.8 * CM); // 페이지 번호 영역 (약 30px)
            const availH = A4H - wrapPadTop - wrapPadBot - pageNumH;

            // 약간의 여유(tolerance)를 두어 미세한 넘침은 무시
            const tolerance = Math.round(0.15 * CM); // 약 6px 여유
            if (contentEl.scrollHeight <= availH + tolerance) continue; // 넘침 없음

            // ── 넘침 감지 → 분리 처리 ──
            const pageNumEl = wrap.querySelector(':scope > .rpt-page-num');
            const pNum      = parseInt(pageNumEl?.textContent || '1');

            const page1Nodes = [];
            const page2Nodes = [];

            // 높이 측정용 숨김 div 생성 (contentEl과 동일 클래스/너비/스타일)
            const meas = contentEl.cloneNode(false);
            meas.style.position   = 'fixed';
            meas.style.top        = '-99999px';
            meas.style.left       = '0';
            meas.style.width      = contentEl.offsetWidth + 'px';
            meas.style.visibility = 'hidden';
            meas.style.overflow   = 'visible';
            meas.style.height     = 'auto';
            meas.style.minHeight  = '0';
            meas.style.padding    = cs.paddingTop + ' ' + cs.paddingRight + ' ' + cs.paddingBottom + ' ' + cs.paddingLeft;
            meas.style.boxSizing  = 'border-box';
            document.body.appendChild(meas);

            let overflowed = false;

            for (const child of Array.from(contentEl.children)) {
                if (overflowed) {
                    // 이미 넘친 이후의 요소들은 모두 다음 페이지로
                    page2Nodes.push(child.cloneNode(true));
                    continue;
                }

                const clone = child.cloneNode(true);
                meas.appendChild(clone);

                if (meas.scrollHeight > availH) {
                    // 이 요소 추가로 인해 페이지 경계를 넘김 → 처리
                    meas.removeChild(clone);

                    if (child.tagName === 'TABLE') {
                        // ── 테이블 분리: 행(tr) 단위로 나누고 헤더 반복 ──
                        const colgroup = child.querySelector('colgroup');
                        const thead    = child.querySelector('thead');
                        const rows     = Array.from(child.querySelectorAll('tbody > tr'));

                        if (rows.length === 0) {
                            // 빈 테이블이면 통째로 다음 페이지
                            page2Nodes.push(child.cloneNode(true));
                            overflowed = true;
                            continue;
                        }

                        // 1페이지용 임시 테이블 생성
                        const t1   = child.cloneNode(false);
                        if (colgroup) t1.appendChild(colgroup.cloneNode(true));
                        if (thead)    t1.appendChild(thead.cloneNode(true));
                        const tb1 = document.createElement('tbody');
                        t1.appendChild(tb1);
                        meas.appendChild(t1);

                        let splitAt = 0;
                        let headerTooBig = false;

                        // 헤더만으로도 이미 넘치는 경우 체크
                        if (meas.scrollHeight > availH) {
                            headerTooBig = true;
                        }

                        if (!headerTooBig) {
                            for (let r = 0; r < rows.length; r++) {
                                tb1.appendChild(rows[r].cloneNode(true));
                                if (meas.scrollHeight > availH) {
                                    // 이 행 추가로 넘침 → 이 행은 제외하고 다음 페이지로
                                    tb1.removeChild(tb1.lastChild);
                                    splitAt = r;
                                    break;
                                }
                                splitAt = r + 1;
                            }
                        }

                        // meas에서 t1 제거
                        meas.removeChild(t1);

                        if (headerTooBig || splitAt === 0) {
                            // 헤더가 너무 크거나 첫 행조차 못 넣으면 테이블 전체를 다음 페이지로
                            page2Nodes.push(child.cloneNode(true));
                        } else if (splitAt > 0 && splitAt < rows.length) {
                            // 행 분할 가능: 1페이지에 splitAt개 행, 2페이지에 나머지
                            const finalT1 = child.cloneNode(false);
                            if (colgroup) finalT1.appendChild(colgroup.cloneNode(true));
                            if (thead)    finalT1.appendChild(thead.cloneNode(true));
                            const finalTb1 = document.createElement('tbody');
                            rows.slice(0, splitAt).forEach(r => finalTb1.appendChild(r.cloneNode(true)));
                            finalT1.appendChild(finalTb1);
                            page1Nodes.push(finalT1);

                            // 2페이지: 나머지 행 + 헤더 반복
                            const t2  = child.cloneNode(false);
                            if (colgroup) t2.appendChild(colgroup.cloneNode(true));
                            if (thead)    t2.appendChild(thead.cloneNode(true));
                            const tb2 = document.createElement('tbody');
                            rows.slice(splitAt).forEach(r => tb2.appendChild(r.cloneNode(true)));
                            t2.appendChild(tb2);
                            page2Nodes.push(t2);
                        } else {
                            // splitAt === rows.length (모든 행이 1페이지에 들어감 - 측정 오차)
                            page1Nodes.push(child.cloneNode(true));
                            // overflowed를 true로 설정하지 않음 (더 넣을 수 있음)
                            meas.appendChild(child.cloneNode(true));
                            continue; // overflowed 설정 건너뜀
                        }
                    } else {
                        // ── 테이블이 아닌 요소 (섹션 제목, 박스, 문단 등) ──
                        // 페이지 경계에서 잘리지 않도록 통째로 다음 페이지로 이동
                        page2Nodes.push(child.cloneNode(true));
                    }
                    overflowed = true;
                } else {
                    page1Nodes.push(child.cloneNode(true));
                }
            }

            document.body.removeChild(meas);

            // 빈 분리 결과이면 건너뜀 (무한 루프 방지)
            if (page2Nodes.length === 0 || page1Nodes.length === 0) continue;

            // 현재 wrap의 contentEl을 page1 내용으로 갱신
            contentEl.innerHTML = '';
            page1Nodes.forEach(n => contentEl.appendChild(n));

            // 새 페이지 wrap 생성 (page2)
            const wrap2    = document.createElement('div');
            wrap2.className = 'rpt-preview-page-wrap';

            const cont2 = contentEl.cloneNode(false); // 클래스만 복사 (내용 없음)
            cont2.style.cssText = '';
            page2Nodes.forEach(n => cont2.appendChild(n));
            wrap2.appendChild(cont2);

            const numEl2       = document.createElement('div');
            numEl2.className   = 'rpt-page-num';
            numEl2.textContent = pNum + 1;
            wrap2.appendChild(numEl2);

            wrap.insertAdjacentElement('afterend', wrap2);

            // 이후 페이지 번호 +1 갱신
            let sib    = wrap2.nextElementSibling;
            let nextN  = pNum + 2;
            while (sib) {
                if (sib.classList.contains('rpt-preview-page-wrap')) {
                    const ne = sib.querySelector(':scope > .rpt-page-num');
                    if (ne) ne.textContent = nextN++;
                }
                sib = sib.nextElementSibling;
            }

            changed = true;
            break; // wraps 배열 무효화 → 루프 재시작
        }
    }
}

function buildPrintTable(section, diffLabel) {
    const isSupp   = (reportType === 'supplementary');
    const tbody    = document.getElementById(section + 'Tbody');
    const rows     = tbody.querySelectorAll('tr');
    const totBudget = numVal(document.getElementById(section === 'revenue' ? 'revTotalBudget' : 'expTotalBudget').textContent);
    const totActual = numVal(document.getElementById(section === 'revenue' ? 'revTotalActual' : 'expTotalActual').textContent);
    const totPrev   = isSupp ? numVal(document.getElementById(section === 'revenue' ? 'revTotalPrev' : 'expTotalPrev')?.textContent || 0) : 0;
    const totDiff   = isSupp ? (totBudget + totActual) : (totActual - totBudget);

    // colgroup: 추경일 때 전년도예산액 열 추가
    const prevColTag = isSupp ? `<col style="width:95px">` : '';
    const cols = `
        <colgroup>
            <col style="width:40px">
            <col style="width:95px">
            <col style="width:95px">
            <col style="width:95px">
            ${prevColTag}
            <col style="width:95px">
            <col style="width:95px">
            <col>
        </colgroup>`;

    const prevTh  = isSupp ? `<th>전년도예산액</th>` : '';
    const budgTh  = isSupp ? `<th>본예산액</th>` : `<th>예산현액</th>`;
    const actlTh  = isSupp ? `<th>추경증감</th>` : `<th>결산액</th>`;
    let html = `<table class="rpt-print-table">${cols}<thead><tr>
        <th>구분</th><th>관</th><th>항</th><th>목</th>
        ${prevTh}${budgTh}${actlTh}<th>${diffLabel}</th><th>비고</th>
    </tr></thead><tbody>`;

    // 합계 행 (상단)
    const prevTotTd = isSupp ? `<td class="text-right">${numFmt(totPrev)}</td>` : '';
    html += `<tr class="row-total">
        <td colspan="4" class="text-center">합 계</td>
        ${prevTotTd}
        <td class="text-right">${numFmt(totBudget)}</td>
        <td class="text-right">${numFmt(totActual)}</td>
        <td class="text-right">${numFmt(totDiff)}</td>
        <td></td>
    </tr>`;

    rows.forEach(tr => {
        const id      = tr.dataset.id;
        const rowType = tr.querySelector('select')?.value || '목';
        const gwan    = escHtml(document.getElementById(section+'_gwan_'+id)?.value||'');
        const hang    = escHtml(document.getElementById(section+'_hang_'+id)?.value||'');
        const mok     = escHtml(document.getElementById(section+'_mok_'+id)?.value||'');
        const prev    = numVal(document.getElementById(section+'_prev_'+id)?.value||0);
        const budget  = numVal(document.getElementById(section+'_budget_'+id)?.value||0);
        const actual  = numVal(document.getElementById(section+'_actual_'+id)?.value||0);
        const diff    = isSupp ? (budget + actual) : (actual - budget);
        const note    = escHtml(document.getElementById(section+'_note_'+id)?.value||'');
        const cls     = { '관':'row-gwan','항':'row-hang','목':'row-mok' }[rowType];

        // 금액은 목만 표시, 관·항은 공란 (소계가 필요하면 별도 계산)
        const showAmt    = rowType === '목';
        const prevRowTd  = isSupp ? `<td class="text-right">${showAmt ? numFmt(prev) : ''}</td>` : '';
        html += `<tr class="${cls}">
            <td class="text-center">${rowType}</td>
            <td>${gwan}</td>
            <td>${hang}</td>
            <td>${mok}</td>
            ${prevRowTd}
            <td class="text-right">${showAmt ? numFmt(budget) : ''}</td>
            <td class="text-right">${showAmt ? numFmt(actual) : ''}</td>
            <td class="text-right">${showAmt ? numFmt(diff) : ''}</td>
            <td>${note}</td>
        </tr>`;
    });

    html += `</tbody></table>`;
    return html;
}

// ── 인쇄 ──────────────────────────────────────
/**
 * 공통 인쇄 실행 유틸리티
 * - matchMedia('print') + afterprint 이중 감지로 신뢰성 향상
 * - fallback 타이머 5초 (느린 시스템 대응)
 */
function runBrowserPrint(cleanup, fallbackDelayMs = 5000) {
    let done = false;
    const finish = () => {
        if (done) return;
        done = true;
        mql.removeEventListener('change', onMediaChange);
        window.removeEventListener('afterprint', onAfterPrint);
        clearTimeout(fallbackTimer);
        if (typeof cleanup === 'function') cleanup();
    };
    const onAfterPrint = () => finish();
    const onMediaChange = (e) => { if (!e.matches) finish(); };

    const mql = window.matchMedia('print');
    mql.addEventListener('change', onMediaChange);
    
    const fallbackTimer = setTimeout(finish, fallbackDelayMs);
    window.addEventListener('afterprint', onAfterPrint, { once: true });
    try {
        window._printViaButton = true;
        window.print();
    } catch (e) {
        finish();
        throw e;
    }
}

// ══════════════════════════════════════════
// 인쇄 설정 관리 (localStorage)
// ══════════════════════════════════════════
const PRINT_SETTINGS_KEY = 'aidocuflux_print_settings';

function getPrintSettings() {
    try {
        const raw = localStorage.getItem(PRINT_SETTINGS_KEY);
        if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return {
        showPageNum: true,       // 페이지 번호 표시
        pageNumBottom: 5,        // 페이지 번호 하단 높이 (mm)
        pageSize: 'A4',          // A4 | Letter | Legal
        orientation: 'portrait', // portrait | landscape
        margin: { top: 10, right: 10, bottom: 10, left: 10 }, // mm 단위
        printBg: true            // 배경색 인쇄
    };
}

function savePrintSettings(settings) {
    try {
        localStorage.setItem(PRINT_SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) { /* ignore */ }
}

/** 인쇄 설정에서 @page CSS 문자열 생성 */
function buildPageCSS(settings) {
    const s = settings || getPrintSettings();
    const isEdge = /Edg\//.test(navigator.userAgent);
    const m = s.margin || { top: 10, right: 10, bottom: 10, left: 10 };
    const mStr = `${m.top || 10}mm ${m.right || 10}mm ${m.bottom || 10}mm ${m.left || 10}mm`;

    // Edge는 @page size: landscape 미지원 → 명시적 치수 사용
    if (s.orientation === 'landscape' && isEdge) {
        const sizeMap = { A4: '297mm 210mm', Letter: '279mm 216mm', Legal: '356mm 216mm' };
        const sizeVal = sizeMap[s.pageSize] || '297mm 210mm';
        return `@page { size: ${sizeVal}; margin: ${mStr}; }`;
    }
    let sizeVal = s.pageSize || 'A4';
    sizeVal += s.orientation === 'landscape' ? ' landscape' : ' portrait';
    return `@page { size: ${sizeVal}; margin: ${mStr}; }`;
}

/** 인쇄 설정을 body 클래스로 적용 */
function applyPrintBodyClasses(settings) {
    const s = settings || getPrintSettings();
    const body = document.body;
    if (!s.showPageNum) {
        body.classList.add('no-print-page-num');
    } else {
        body.classList.remove('no-print-page-num');
    }
    if (!s.printBg) {
        body.classList.add('no-print-bg');
    } else {
        body.classList.remove('no-print-bg');
    }
    // 페이지 번호 높이 동적 적용
    const bottom = s.pageNumBottom || 5;
    let styleEl = document.getElementById('dyn-page-num-style');
    if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'dyn-page-num-style';
        document.head.appendChild(styleEl);
    }
    styleEl.textContent = `
        .rpt-page-num, .bp-page-num { bottom: ${bottom}mm !important; }
        body.print-bp .bp-page-num { bottom: ${bottom}mm !important; }
        body.print-foundation .rpt-page-num { bottom: ${bottom}mm !important; }
        body.print-report .rpt-page-num, body.print-gianser .rpt-page-num { bottom: ${bottom}mm !important; }
    `;
}

function removePrintBodyClasses() {
    document.body.classList.remove('no-print-page-num', 'no-print-bg');
}

// 현재 인쇄 대기 중인 콜백 타입 저장
let _pendingPrintType = null;

/**
 * 인쇄 설정 패널 열기
 * @param {string} printType - 'report' | 'gianser' | 'foundation' | 'bizplan'
 */
function openPrintSettings(printType) {
    _pendingPrintType = printType;
    const s = getPrintSettings();
    document.getElementById('psPageNum').checked = s.showPageNum;
    document.getElementById('psPageSize').value = s.pageSize;
    document.getElementById('psOrientation').value = s.orientation;
    const m = s.margin || { top: 10, right: 10, bottom: 10, left: 10 };
    document.getElementById('psMarginTop').value = m.top || 10;
    document.getElementById('psMarginRight').value = m.right || 10;
    document.getElementById('psMarginBottom').value = m.bottom || 10;
    document.getElementById('psMarginLeft').value = m.left || 10;
    document.getElementById('psPageNumBottom').value = s.pageNumBottom || 5;
    document.getElementById('psPrintBg').checked = s.printBg;
    document.getElementById('printOverlay').classList.add('open');
    document.getElementById('printOptionsPanel').classList.add('open');
}

function closePrintSettings() {
    _pendingPrintType = null;
    document.getElementById('printOverlay').classList.remove('open');
    document.getElementById('printOptionsPanel').classList.remove('open');
}

/** 설정 적용 후 인쇄 실행 */
function executePrintWithSettings() {
    const settings = {
        showPageNum: document.getElementById('psPageNum').checked,
        pageNumBottom: parseInt(document.getElementById('psPageNumBottom').value) || 5,
        pageSize: document.getElementById('psPageSize').value,
        orientation: document.getElementById('psOrientation').value,
        margin: {
            top: parseInt(document.getElementById('psMarginTop').value) || 10,
            right: parseInt(document.getElementById('psMarginRight').value) || 10,
            bottom: parseInt(document.getElementById('psMarginBottom').value) || 10,
            left: parseInt(document.getElementById('psMarginLeft').value) || 10
        },
        printBg: document.getElementById('psPrintBg').checked
    };
    savePrintSettings(settings);
    closePrintSettings();

    // 설정 적용 후 PDF 인쇄 실행
    if (_pendingPrintType) {
        printToPdf(_pendingPrintType);
    }
}

/** 설정 패널 없이 바로 인쇄 (기존 인쇄 버튼): 저장된 설정 사용 */
function quickPrint(printType) {
    const settings = getPrintSettings();
    const pageCss = buildPageCSS(settings);
    applyPrintBodyClasses(settings);

    switch (printType) {
        case 'report':    _doPrintReport(pageCss, settings); break;
        case 'gianser':   _doPrintGianser(pageCss, settings); break;
        case 'foundation': _doPrintFoundation(pageCss, settings); break;
        case 'bizplan':   _doPrintBizPlan(pageCss, settings); break;
    }
}

// ── 실제 인쇄 실행 (내부 함수) ──

function _doPrintReport(pageCss, settings) {
    printSection('print-report', pageCss, 'rpt-page-style', {
        onAfter: () => removePrintBodyClasses()
    });
}

function _doPrintGianser(pageCss, settings) {
    printSection('print-gianser', pageCss, 'gianser-page-style', {
        onAfter: () => removePrintBodyClasses()
    });
}

function _doPrintBizPlan(pageCss, settings) {
    printSection('print-bp', pageCss, 'bp-page-style', {
        onAfter: () => removePrintBodyClasses()
    });
}

function _doPrintFoundation(pageCss, settings) {
    const previewEl = document.getElementById('foundationPreview');
    if (!previewEl || !previewEl.innerHTML.trim()) {
        alert('미리보기를 먼저 생성해주세요.');
        removePrintBodyClasses();
        return;
    }

    const isEdge = /Edg\//.test(navigator.userAgent);
    const finalCss = isEdge
        ? '@page { size: 297mm 210mm; margin: 10mm; }'
        : pageCss;

    const scaler = document.getElementById('fd-preview-scaler');
    const _savedContainer = {};
    const _savedScaler = {};
    const _props = ['width', 'height', 'transform', 'transformOrigin', 'overflow'];
    _props.forEach(p => { _savedContainer[p] = previewEl.style[p]; });
    if (scaler) {
        _props.forEach(p => { _savedScaler[p] = scaler.style[p]; });
    }

    printSection('print-foundation', finalCss, 'fd-landscape-page', {
        onBefore: () => {
            if (isEdge) document.body.classList.add('fd-edge-landscape');
            if (typeof prepareFdNotesPrintAsVisible === 'function') prepareFdNotesPrintAsVisible();
            _props.forEach(p => { previewEl.style[p] = ''; });
            if (scaler) { _props.forEach(p => { scaler.style[p] = ''; }); }
        },
        onAfter: () => {
            removePrintBodyClasses();
            document.body.classList.remove('fd-edge-landscape');
            _props.forEach(p => { previewEl.style[p] = _savedContainer[p]; });
            if (scaler) { _props.forEach(p => { scaler.style[p] = _savedScaler[p]; }); }
        }
    });
}

/**
 * 공통 인쇄 섹션 함수 - 4개 인쇄 함수의 중복 제거
 * @param {string} bodyClass - body에 추가할 CSS 클래스
 * @param {string} pageCss   - @page CSS 규칙
 * @param {string} styleId   - style 요소 ID
 * @param {object} [options] - { onBefore, onAfter } 콜백
 */
function printSection(bodyClass, pageCss, styleId, options = {}) {
    const { onBefore, onAfter } = options;
    if (typeof onBefore === 'function') {
        try { onBefore(); } catch (e) { console.warn('printSection onBefore error:', e); }
    }

    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = pageCss;
    document.head.appendChild(style);
    document.body.classList.add(bodyClass);

    runBrowserPrint(() => {
        document.body.classList.remove(bodyClass);
        document.getElementById(styleId)?.remove();
        if (typeof onAfter === 'function') onAfter();
    });
}

/** 인쇄 안내 토스트 메시지 (Edge 대응) */
function _showPrintToast(msg, type = 'info', duration = 4000) {
    const existing = document.querySelector('.toast-msg.print-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'toast-msg print-toast ' + type;
    toast.innerHTML = msg;
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

// ── Ctrl+P / 브라우저 메뉴 인쇄 대응 ───────────
// 버튼 인쇄가 아닌 경우 현재 활성 섹션을 감지하여 인쇄 클래스 자동 적용
window.addEventListener('beforeprint', () => {
    if (window._printViaButton) return;
    const body = document.body;
    if (body.classList.contains('print-report') || body.classList.contains('print-gianser') ||
        body.classList.contains('print-foundation') || body.classList.contains('print-bp')) return;

    // 현재 보이는 미리보기 섹션 감지
    const sections = [
        ['print-foundation', 'foundationPreviewSection'],
        ['print-bp',         'bizplanPreviewSection'],
        ['print-gianser',    'gianserPreviewSection'],
        ['print-report',     'rptStep4']
    ];
    for (const [cls, id] of sections) {
        const el = document.getElementById(id);
        if (el && el.style.display !== 'none' && el.offsetParent !== null) {
            body.classList.add(cls);
            window._ctrlPClass = cls;
            break;
        }
    }
});
window.addEventListener('afterprint', () => {
    if (window._printViaButton) {
        window._printViaButton = false;
        return;
    }
    if (window._ctrlPClass) {
        document.body.classList.remove(window._ctrlPClass);
        window._ctrlPClass = null;
    }
});

function printReport()   { quickPrint('report'); }
function printGianser()  { quickPrint('gianser'); }
function printBizPlan()  { quickPrint('bizplan'); }

// ── PDF 경유 인쇄 (서버사이드 WeasyPrint) ──────────────────
async function printToPdf(printType) {
    const settings = getPrintSettings();
    let html = '';

    // 인쇄 대상 HTML 수집
    switch (printType) {
        case 'bizplan': {
            const scaler = document.getElementById('bp-preview-scaler');
            if (!scaler) { alert('미리보기를 먼저 생성해주세요.'); return; }
            html = scaler.outerHTML;
            break;
        }
        case 'foundation': {
            const scaler = document.getElementById('fd-preview-scaler');
            if (!scaler) { alert('미리보기를 먼저 생성해주세요.'); return; }
            html = scaler.outerHTML;
            break;
        }
        case 'gianser': {
            const area = document.getElementById('gianserPreviewArea');
            if (!area) { alert('미리보기를 먼저 생성해주세요.'); return; }
            html = area.innerHTML;
            break;
        }
        case 'report': {
            const preview = document.getElementById('reportPreview');
            if (!preview) { alert('미리보기를 먼저 생성해주세요.'); return; }
            html = preview.innerHTML;
            break;
        }
        default:
            alert('지원하지 않는 인쇄 유형입니다.');
            return;
    }

    if (!html) { alert('인쇄할 내용이 없습니다.'); return; }

    // 로딩 표시
    _showPrintToast('<i class="fas fa-spinner fa-spin"></i> PDF 생성 중...', 'info', 0);

    try {
        const resp = await fetch('/api/pdf/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ html, settings })
        });

        if (!resp.ok) {
            const err = await resp.json().catch(() => ({ error: 'PDF 생성 실패' }));
            throw new Error(err.error || '서버 오류');
        }

        // PDF 다운로드
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `사업계획서_${new Date().toISOString().slice(0,10)}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);

        // 로딩 제거
        document.querySelector('.toast-msg.print-toast')?.remove();
        _showPrintToast('<i class="fas fa-check-circle"></i> PDF 다운로드 완료!', 'info', 3000);
    } catch (e) {
        document.querySelector('.toast-msg.print-toast')?.remove();
        _showPrintToast('<i class="fas fa-exclamation-circle"></i> ' + e.message, 'error', 4000);
    }
}

// ── 임시저장 ──────────────────────────────────
function saveDraft() {
    const revRows  = collectRows('revenue');
    const expRows  = collectRows('expenditure');
    const meta = {
        corpName: document.getElementById('rptCorpName').value,
        facName:  document.getElementById('rptFacName').value,
        year:     document.getElementById('rptYear').value,
        title:    document.getElementById('rptTitle').value,
        start:    document.getElementById('rptPeriodStart').value,
        end:      document.getElementById('rptPeriodEnd').value,
        boardNo:  document.getElementById('rptBoardNo').value,
        agendaNo: document.getElementById('rptAgendaNo').value,
        suppNo:   document.getElementById('rptSuppNo')?.value||'',
        svcType:  document.getElementById('rptServiceType').value,
        svcCustom: document.getElementById('rptServiceCustom')?.value||'',
        format:   document.getElementById('rptFormat').value,
        author:   document.getElementById('rptAuthor').value,
        date:     document.getElementById('rptDate').value,
        carryover:  document.getElementById('surplusCarryover')?.value||'0',
        spRevenue:  document.getElementById('spRevenue')?.value||'',
        spExpenditure: document.getElementById('spExpenditure')?.value||'',
        spCarryover: document.getElementById('spCarryover')?.value||'',
        reportType: reportType
    };

    const drafts = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    const now = new Date().toLocaleString('ko-KR');
    drafts.unshift({ savedAt: now, meta, revRows, expRows });
    if (drafts.length > 10) drafts.length = 10;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts));
    alert(`임시저장 완료\n저장 시각: ${now}`);
}

function collectRows(section) {
    const tbody = document.getElementById(section + 'Tbody');
    const rows  = tbody.querySelectorAll('tr');
    const result = [];
    rows.forEach(tr => {
        const id = tr.dataset.id;
        result.push({
            rowType: tr.querySelector('select')?.value||'목',
            gwan:    document.getElementById(section+'_gwan_'+id)?.value||'',
            hang:    document.getElementById(section+'_hang_'+id)?.value||'',
            mok:     document.getElementById(section+'_mok_'+id)?.value||'',
            budget:  document.getElementById(section+'_budget_'+id)?.value||'',
            actual:  document.getElementById(section+'_actual_'+id)?.value||'',
            prev:    document.getElementById(section+'_prev_'+id)?.value||'',
            note:    document.getElementById(section+'_note_'+id)?.value||''
        });
    });
    return result;
}

function loadSavedDraft() {
    const drafts = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    const body   = document.getElementById('draftListBody');

    if (drafts.length === 0) {
        body.innerHTML = '<p class="tmgr-empty">저장된 항목이 없습니다.</p>';
    } else {
        body.innerHTML = drafts.map((d, i) => `
            <div style="display:flex;align-items:center;gap:.8rem;padding:.6rem .4rem;border-bottom:1px solid #e2e8f0">
                <span style="flex:1;font-size:.85rem">
                    <b>${escHtml(d.meta.title||'제목없음')}</b><br>
                    <small style="color:#64748b">${escHtml(d.savedAt)}</small>
                </span>
                <button class="btn btn-sm btn-primary" onclick="applyDraft(${i})">불러오기</button>
                <button class="btn btn-sm btn-danger" onclick="deleteDraft(${i})">삭제</button>
            </div>`).join('');
    }

    document.getElementById('draftModal').style.display = 'flex';
}

function applyDraft(idx) {
    const drafts = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    const d = drafts[idx];
    if (!d) return;

    reportType = d.meta.reportType || 'settlement';

    document.getElementById('rptCorpName').value     = d.meta.corpName||'';
    document.getElementById('rptFacName').value      = d.meta.facName||'';
    document.getElementById('rptYear').value         = d.meta.year||'';
    document.getElementById('rptTitle').value        = d.meta.title||'';
    document.getElementById('rptPeriodStart').value  = d.meta.start||'';
    document.getElementById('rptPeriodEnd').value    = d.meta.end||'';
    document.getElementById('rptBoardNo').value      = d.meta.boardNo||'';
    document.getElementById('rptAgendaNo').value     = d.meta.agendaNo||'';
    if (document.getElementById('rptSuppNo')) {
        document.getElementById('rptSuppNo').value = d.meta.suppNo||'';
    }
    const suppWrap = document.getElementById('rptSuppNoWrap');
    if (suppWrap) suppWrap.style.display = (reportType === 'supplementary') ? 'block' : 'none';
    document.getElementById('rptServiceType').value  = d.meta.svcType||'통합';
    document.getElementById('rptFormat').value       = d.meta.format||'full';
    document.getElementById('rptAuthor').value       = d.meta.author||'';
    document.getElementById('rptDate').value         = d.meta.date||'';
    if (document.getElementById('surplusCarryover'))
        document.getElementById('surplusCarryover').value = d.meta.carryover||'0';
    // 특별회계 복원
    if (document.getElementById('spRevenue'))     document.getElementById('spRevenue').value     = d.meta.spRevenue||'';
    if (document.getElementById('spExpenditure')) document.getElementById('spExpenditure').value = d.meta.spExpenditure||'';
    if (document.getElementById('spCarryover'))   document.getElementById('spCarryover').value   = d.meta.spCarryover||'';
    const settlWrap2 = document.getElementById('settlementMetaWrap');
    if (settlWrap2) settlWrap2.style.display = (reportType === 'settlement') ? 'block' : 'none';

    onServiceTypeChange();

    // 테이블 재구성
    document.getElementById('revenueTbody').innerHTML = '';
    document.getElementById('expenditureTbody').innerHTML = '';
    (d.revRows||[]).forEach(r => addRow('revenue', r));
    (d.expRows||[]).forEach(r => addRow('expenditure', r));

    closeDraftModal();

    // 세입·세출 섹션 표시 조정
    const fmt       = d.meta.format||'full';
    const isSupp    = (reportType === 'supplementary');
    document.getElementById('revenueSection').style.display     = fmt==='expenditure'?'none':'';
    document.getElementById('expenditureSection').style.display = fmt==='revenue'?'none':'';
    document.getElementById('surplusWrap').style.display        = (!isSupp && fmt==='full')?'':'none';

    document.getElementById('rptStep1').style.display = 'none';
    document.getElementById('rptStep2').style.display = 'none';
    document.getElementById('rptStep3').style.display = 'block';

    alert('불러오기 완료!');
}

function deleteDraft(idx) {
    if (!confirm('이 임시저장을 삭제하시겠습니까?')) return;
    const drafts = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    drafts.splice(idx, 1);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts));
    loadSavedDraft(); // 목록 새로고침
}

function closeDraftModal(evt) {
    if (evt && evt.target !== document.getElementById('draftModal')) return;
    document.getElementById('draftModal').style.display = 'none';
}

// ── XSS 방지 ─────────────────────────────────
function escHtml(s) {
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ══════════════════════════════════════════════════════════
//   재단보고 (Foundation Report) - 3페이지
// ══════════════════════════════════════════════════════════

const FD_STORAGE_KEY = 'fd_draft';

const FD_REF_ACCS = ['mobath_copay','mobath_misc','mobath_lterm','mocare_copay','mocare_misc','mocare_lterm','subsidy','day_copay','day_misc','day_lterm','meal','donation'];

// ── 직원회의 참고자료 함수 ──────────────────────
function fdRefFmt(el) {
    const raw = el.value.replace(/[^0-9]/g, '');
    if (raw === '') return;
    el.value = parseInt(raw, 10).toLocaleString('ko-KR');
}
function fdRefNum(id) {
    const el = document.getElementById(id);
    if (!el) return 0;
    return parseInt(el.value.replace(/,/g, ''), 10) || 0;
}
function fdRefCalcBal(period, key) {
    const prev = fdRefNum(`ref_${period}_${key}_prev`);
    const inc  = fdRefNum(`ref_${period}_${key}_inc`);
    const dec  = fdRefNum(`ref_${period}_${key}_dec`);
    const el   = document.getElementById(`ref_${period}_${key}_bal`);
    if (el) el.textContent = (prev + inc - dec).toLocaleString('ko-KR');
}
function fdRefTotals(period) {
    let sp = 0, si = 0, sd = 0;
    FD_REF_ACCS.forEach(k => {
        sp += fdRefNum(`ref_${period}_${k}_prev`);
        si += fdRefNum(`ref_${period}_${k}_inc`);
        sd += fdRefNum(`ref_${period}_${k}_dec`);
    });
    const fmt = v => v ? v.toLocaleString('ko-KR') : '-';
    const e = id => document.getElementById(id);
    if (e(`ref_${period}_total_prev`)) e(`ref_${period}_total_prev`).textContent = fmt(sp);
    if (e(`ref_${period}_total_inc`))  e(`ref_${period}_total_inc`).textContent  = fmt(si);
    if (e(`ref_${period}_total_dec`))  e(`ref_${period}_total_dec`).textContent  = fmt(sd);
    if (e(`ref_${period}_total_bal`))  e(`ref_${period}_total_bal`).textContent  = fmt(sp + si - sd);
}
function syncRefToFin() {
    const inc = (p, k) => fdRefNum(`ref_${p}_${k}_inc`);
    const dec = (p, k) => fdRefNum(`ref_${p}_${k}_dec`);
    function setInput(id, val) {
        const el = document.getElementById(id);
        if (el) el.value = val ? val.toLocaleString('ko-KR') : '';
    }
    // 장기요양공단 (nursing)
    setInput('fd_nursing_rc', inc('cur','day_lterm')   + inc('cur','mocare_lterm')   + inc('cur','mobath_lterm'));
    setInput('fd_nursing_ec', dec('cur','day_lterm')   + dec('cur','mocare_lterm')   + dec('cur','mobath_lterm'));
    setInput('fd_nursing_rp', inc('prev','day_lterm')  + inc('prev','mocare_lterm')  + inc('prev','mobath_lterm'));
    setInput('fd_nursing_ep', dec('prev','day_lterm')  + dec('prev','mocare_lterm')  + dec('prev','mobath_lterm'));
    fdCalcRow('nursing');
    // 보조금(인건비) (subsidy)
    setInput('fd_subsidy_rc', inc('cur','subsidy'));   setInput('fd_subsidy_ec', dec('cur','subsidy'));
    setInput('fd_subsidy_rp', inc('prev','subsidy'));  setInput('fd_subsidy_ep', dec('prev','subsidy'));
    fdCalcRow('subsidy');
    // 본인부담금 (copay)
    setInput('fd_copay_rc', inc('cur','mobath_copay')  + inc('cur','mocare_copay')  + inc('cur','day_copay'));
    setInput('fd_copay_ec', dec('cur','mobath_copay')  + dec('cur','mocare_copay')  + dec('cur','day_copay'));
    setInput('fd_copay_rp', inc('prev','mobath_copay') + inc('prev','mocare_copay') + inc('prev','day_copay'));
    setInput('fd_copay_ep', dec('prev','mobath_copay') + dec('prev','mocare_copay') + dec('prev','day_copay'));
    fdCalcRow('copay');
    // 잡수입 (misc)
    setInput('fd_misc_rc', inc('cur','mobath_misc')  + inc('cur','mocare_misc')  + inc('cur','day_misc'));
    setInput('fd_misc_ec', dec('cur','mobath_misc')  + dec('cur','mocare_misc')  + dec('cur','day_misc'));
    setInput('fd_misc_rp', inc('prev','mobath_misc') + inc('prev','mocare_misc') + inc('prev','day_misc'));
    setInput('fd_misc_ep', dec('prev','mobath_misc') + dec('prev','mocare_misc') + dec('prev','day_misc'));
    fdCalcRow('misc');
    // 직원식비 (meal)
    setInput('fd_meal_rc', inc('cur','meal'));   setInput('fd_meal_ec', dec('cur','meal'));
    setInput('fd_meal_rp', inc('prev','meal'));  setInput('fd_meal_ep', dec('prev','meal'));
    fdCalcRow('meal');
    // 후원금 (donation)
    setInput('fd_donation_rc', inc('cur','donation'));   setInput('fd_donation_ec', dec('cur','donation'));
    setInput('fd_donation_rp', inc('prev','donation'));  setInput('fd_donation_ep', dec('prev','donation'));
    fdCalcRow('donation');
    fdRefTotals('cur');
    fdRefTotals('prev');
    fdCalcSubtotals();
    // 화면용 사업별 수입/지출 표 갱신
    try { updateSvcIncome(); } catch(e) {}
}

// ── 재단보고 저장하기 ──────────────────────────────
function saveFdDraft() {
    const actFields = ['a1','a2','a3','a4','a5'].map(r =>
        ['group','act','work','plan','note'].reduce((o,f) => {
            o[f] = document.getElementById(`fd_${r}_${f}`)?.value || '';
            return o;
        }, {})
    );
    const finFields = ['nursing','subsidy','copay','misc','meal','donation','unified','uself'].reduce((o,k) => {
        ['rp','rc','ep','ec','note'].forEach(f => {
            o[`${k}_${f}`] = document.getElementById(`fd_${k}_${f}`)?.value || '';
        });
        return o;
    }, {});
    const elderFields = ['jukan','visit','bath','unif'].reduce((o,k) => {
        o[`${k}_q`] = document.getElementById(`fd_elder_${k}_q`)?.value || '';
        o[`${k}_c`] = document.getElementById(`fd_elder_${k}_c`)?.value || '';
        return o;
    }, {});
    const refFields = {};
    ['cur','prev'].forEach(period => {
        FD_REF_ACCS.forEach(key => {
            ['prev','inc','dec'].forEach(f => {
                refFields[`${period}_${key}_${f}`] = document.getElementById(`ref_${period}_${key}_${f}`)?.value || '';
            });
        });
    });
    const payload = {
        year:  document.getElementById('fdYear')?.value || '',
        month: document.getElementById('fdMonth')?.value || '',
        actFields, finFields, elderFields, refFields
    };
    fetch('/api/fd-drafts', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload)
    }).then(r => r.json()).then(res => {
        alert(`저장 완료\n저장 시각: ${res.savedAt}`);
    }).catch(() => alert('저장 실패. 네트워크 오류'));
}

// ── 재단보고 불러오기 모달 ────────────────────────
function openFdDraftModal() {
    const list = document.getElementById('fdDraftList');
    list.innerHTML = '<p class="tmgr-empty">로딩 중…</p>';
    document.getElementById('fdDraftModal').style.display = 'flex';
    fetch('/api/fd-drafts').then(r => r.json()).then(drafts => {
        if (!drafts.length) {
            list.innerHTML = '<p class="tmgr-empty">저장된 항목이 없습니다.</p>';
        } else {
            list.innerHTML = drafts.map((d, i) => `
                <div class="tmgr-item">
                    <div class="tmgr-meta">
                        <span class="tmgr-date">${d.savedAt}</span>
                        <span class="tmgr-title">${d.data.year}년 ${d.data.month}월 재단보고</span>
                        <span class="tmgr-author" style="font-size:.78rem;color:#6b7280;margin-left:.4rem;">[${d.savedBy || '?'}]</span>
                    </div>
                    <div class="tmgr-btns">
                        <button class="btn btn-sm btn-primary" onclick="loadFdDraft(${i})">불러오기</button>
                        <button class="btn btn-sm btn-danger" onclick="deleteFdDraft(${i})">삭제</button>
                    </div>
                </div>`).join('');
        }
    }).catch(() => {
        list.innerHTML = '<p class="tmgr-empty">데이터 로드 실패. 네트워크 오류</p>';
    });
}
function closeFdDraftModal() {
    document.getElementById('fdDraftModal').style.display = 'none';
}
function loadFdDraft(idx) {
    fetch('/api/fd-drafts').then(r => r.json()).then(drafts => {
        const d = drafts[idx]?.data;
        if (!d) return;
        _applyFdDraft(d);
    });
}
function _applyFdDraft(d) {
    if (document.getElementById('fdYear')) document.getElementById('fdYear').value = d.year;
    if (document.getElementById('fdMonth')) document.getElementById('fdMonth').value = d.month;
    // 업무결과
    ['a1','a2','a3','a4','a5'].forEach((r, i) => {
        const row = d.actFields[i] || {};
        ['group','act','work','plan','note'].forEach(f => {
            const el = document.getElementById(`fd_${r}_${f}`);
            if (el) el.value = row[f] || '';
        });
    });
    // 자금현황
    ['nursing','subsidy','copay','misc','meal','donation','unified','uself'].forEach(k => {
        ['rp','rc','ep','ec','note'].forEach(f => {
            const el = document.getElementById(`fd_${k}_${f}`);
            if (el) el.value = d.finFields[`${k}_${f}`] || '';
        });
        if (k !== 'nursing' || true) fdCalcRow(k);
    });
    // 어르신 현황
    ['jukan','visit','bath','unif'].forEach(k => {
        const eq = document.getElementById(`fd_elder_${k}_q`);
        const ec = document.getElementById(`fd_elder_${k}_c`);
        if (eq) eq.value = d.elderFields[`${k}_q`] || '';
        if (ec) ec.value = d.elderFields[`${k}_c`] || '';
    });
    // 직원회의 참고자료
    if (d.refFields) {
        Object.keys(d.refFields).forEach(k => {
            const el = document.getElementById(`ref_${k}`);
            if (el) el.value = d.refFields[k];
        });
        FD_REF_ACCS.forEach(key => {
            fdRefCalcBal('cur', key);
            fdRefCalcBal('prev', key);
        });
        syncRefToFin();
    }
    updateFoundationLabels();
    closeFdDraftModal();
    alert('불러오기 완료');
}
function deleteFdDraftFromServer(idx) {
    if (!confirm('이 저장 항목을 삭제하시겠습니까?')) return;
    fetch(`/api/fd-drafts/${idx}`, {method: 'DELETE'})
        .then(() => openFdDraftModal());
}
function deleteFdDraft(idx) {
    deleteFdDraftFromServer(idx);
}

function fdFmt(el) {
    const raw = el.value.replace(/[^0-9-]/g, '');
    if (raw === '' || raw === '-') return;
    const n = parseInt(raw, 10);
    if (!isNaN(n)) el.value = n.toLocaleString('ko-KR');
}
function fdNum(s) {
    if (!s) return 0;
    const n = parseInt(String(s).replace(/,/g, ''), 10);
    return isNaN(n) ? 0 : n;
}
function fdClearZero(el) {
    if (el.value.trim() === '0') el.value = '';
}

function fdCalcRow(rowId) {
    const rp = fdNum(document.getElementById('fd_' + rowId + '_rp')?.value);
    const rc = fdNum(document.getElementById('fd_' + rowId + '_rc')?.value);
    const ep = fdNum(document.getElementById('fd_' + rowId + '_ep')?.value);
    const ec = fdNum(document.getElementById('fd_' + rowId + '_ec')?.value);
    const rd = rc - rp;
    const rr = rp > 0 ? Math.round(rc / rp * 100) : 0;
    const ed = ec - ep;
    const er = ep > 0 ? Math.round(ec / ep * 100) : 0;
    function setDiff(id, val, base) {
        const el = document.getElementById(id);
        if (!el) return;
        el.textContent = base ? numFmt(val) : '-';
        el.className = 'fd-calc-cell text-right ' + (val > 0 ? 'diff-positive' : val < 0 ? 'diff-negative' : '');
    }
    function setRate(id, rate, valid) {
        const el = document.getElementById(id);
        if (el) el.textContent = valid ? rate + '%' : '-';
    }
    setDiff('fd_' + rowId + '_rd', rd, rp || rc);
    setRate('fd_' + rowId + '_rr', rr, rp > 0 && rc > 0);
    setDiff('fd_' + rowId + '_ed', ed, ep || ec);
    setRate('fd_' + rowId + '_er', er, ep > 0 && ec > 0);
    fdCalcSubtotals();
}

function fdCalcSubtotals() {
    const g1 = ['nursing','subsidy','copay','misc','meal','donation'];
    const g2 = ['unified','uself'];
    function calc(rows, prefix) {
        let rp=0, rc=0, ep=0, ec=0;
        rows.forEach(r => {
            rp += fdNum(document.getElementById('fd_' + r + '_rp')?.value);
            rc += fdNum(document.getElementById('fd_' + r + '_rc')?.value);
            ep += fdNum(document.getElementById('fd_' + r + '_ep')?.value);
            ec += fdNum(document.getElementById('fd_' + r + '_ec')?.value);
        });
        function s(id, v) { const el=document.getElementById(id); if(el) el.textContent=v; }
        s(prefix+'_rp', rp||rc ? numFmt(rp) : '-');
        s(prefix+'_rc', rp||rc ? numFmt(rc) : '-');
        s(prefix+'_rd', rp||rc ? numFmt(rc-rp) : '-');
        s(prefix+'_rr', rp>0&&rc>0 ? Math.round(rc/rp*100)+'%' : '-');
        s(prefix+'_ep', ep||ec ? numFmt(ep) : '-');
        s(prefix+'_ec', ep||ec ? numFmt(ec) : '-');
        s(prefix+'_ed', ep||ec ? numFmt(ec-ep) : '-');
        s(prefix+'_er', ep>0&&ec>0 ? Math.round(ec/ep*100)+'%' : '-');
    }
    calc(g1, 'fd_sub1');
    calc(g2, 'fd_sub2');
}
 
// ── 사업별 수입/지출 자동 계산 (참고용 화면 전용 표) ─────────
function updateSvcIncome() {
    // 서비스 키워드 매핑
    const svcMap = {
        day:    ['주간보호', '주간보호급여'],
        mocare: ['방문요양', '방문요양급여'],
        mobath: ['방문목욕', '방문목욕급여']
    };

    function sumActualByKeywords(section, keys) {
        let tot = 0;
        const rows = document.querySelectorAll('#' + section + 'Tbody tr');
        rows.forEach(tr => {
            const id = tr.dataset.id;
            if (!id) return;
            const mok  = (document.getElementById(section + '_mok_' + id)?.value || '').toLowerCase();
            const hang = (document.getElementById(section + '_hang_' + id)?.value || '').toLowerCase();
            const gwan = (document.getElementById(section + '_gwan_' + id)?.value || '').toLowerCase();
            const found = keys.some(k => (k || '').toLowerCase() && (
                (mok && mok.indexOf(k.toLowerCase()) !== -1) ||
                (hang && hang.indexOf(k.toLowerCase()) !== -1) ||
                (gwan && gwan.indexOf(k.toLowerCase()) !== -1)
            ));
            if (found) tot += numVal(document.getElementById(section + '_actual_' + id)?.value || 0);
        });
        return tot;
    }

    function fdRefBalNum(period, key) {
        const el = document.getElementById(`ref_${period}_${key}_bal`);
        if (!el) return 0;
        const v = (el.textContent || el.innerText || '').toString().replace(/[^0-9-]/g, '');
        return v === '' ? 0 : parseInt(v, 10) || 0;
    }

    function svcFdFallbackSum(svcKey) {
        const map = { day: ['day_copay','day_misc','day_lterm'], mocare: ['mocare_copay','mocare_misc','mocare_lterm'], mobath: ['mobath_copay','mobath_misc','mobath_lterm'] };
        const keys = map[svcKey] || [];
        let s = 0;
        keys.forEach(k => s += fdRefBalNum('cur', k));
        return s;
    }

    Object.keys(svcMap).forEach(svcKey => {
        const keywords = svcMap[svcKey];
        const income = sumActualByKeywords('revenue', keywords);
        const expense = sumActualByKeywords('expenditure', keywords);

        // fallback: fd 참고자료에 값이 있으면 그 값을 사용 (수입 측면)
        const finalIncome = income === 0 ? svcFdFallbackSum(svcKey) : income;

        const inEl  = document.getElementById(`svc_${svcKey}_income`);
        const exEl  = document.getElementById(`svc_${svcKey}_expense`);
        const prEl  = document.getElementById(`svc_${svcKey}_profit`);
        if (inEl) inEl.textContent = finalIncome ? numFmt(finalIncome) : '-';
        if (exEl) exEl.textContent = expense ? numFmt(expense) : '-';
        if (prEl) prEl.textContent = (finalIncome || expense) ? numFmt(finalIncome - expense) : '-';
    });
    // '기타' 행은 화면 전용 표에서 제거되었으므로 추가 계산은 수행하지 않습니다.
}

// ── 모든 테이블 엑셀 붙여넣기 (범용) ──────────────
// 소계/합계 행을 건너뛰고, oninput 이벤트를 dispatch해 기존 계산 로직이 자동 실행됨
function fdTablePasteInit() {
    const section = document.getElementById('foundationSection');
    if (!section) return;

    section.addEventListener('paste', function(e) {
        const target = e.target;
        if (target.tagName !== 'INPUT') return;

        // 가장 가까운 테이블 tbody 탐색
        const tbody = target.closest('tbody');
        if (!tbody) return;

        e.preventDefault();
        const text = (e.clipboardData || window.clipboardData).getData('text');
        if (!text) return;

        // 클립보드 데이터 파싱 (탭=열 구분, 개행=행 구분)
        const pasteRows = text.split(/\r?\n/)
            .map(r => r.split('\t'))
            .filter((r, i, arr) => !(i === arr.length - 1 && r.length === 1 && r[0] === ''));
        if (!pasteRows.length) return;

        // 소계/합계 행 제외한 데이터 행 목록
        const dataRows = Array.from(
            tbody.querySelectorAll('tr:not(.fd-subtotal-row):not(.fd-ref-total-row)')
        );

        // 현재 포커스 셀의 행·열 위치 탐색
        let startRow = -1, startCol = -1;
        outer: for (let ri = 0; ri < dataRows.length; ri++) {
            const tds = Array.from(dataRows[ri].querySelectorAll('td'));
            for (let ci = 0; ci < tds.length; ci++) {
                if (tds[ci].contains(target)) {
                    startRow = ri;
                    startCol = ci;
                    break outer;
                }
            }
        }
        if (startRow === -1) return;

        pasteRows.forEach((cols, dri) => {
            const ri = startRow + dri;
            if (ri >= dataRows.length) return;
            const tds = Array.from(dataRows[ri].querySelectorAll('td'));

            cols.forEach((val, dci) => {
                const ci = startCol + dci;
                if (ci >= tds.length) return;
                const inp = tds[ci].querySelector('input');
                if (!inp || inp.readOnly || inp.disabled) return;

                // 숫자 포맷 적용 (쉼표, 부호 제거 후 정수 변환)
                const raw = val.replace(/[^0-9-]/g, '');
                if (raw === '' || raw === '-') {
                    inp.value = '';
                } else {
                    const n = parseInt(raw, 10);
                    inp.value = isNaN(n) ? '' : n.toLocaleString('ko-KR');
                }

                // 기존 oninput 핸들러 자동 실행 (fdFmt, fdCalcRow, fdRefFmt, fdRefCalcBal, syncRefToFin 등)
                inp.dispatchEvent(new Event('input', { bubbles: true }));
            });
        });
    });
}

function updateFoundationLabels() {
    const year  = parseInt(document.getElementById('fdYear')?.value  || new Date().getFullYear());
    const month = parseInt(document.getElementById('fdMonth')?.value || (new Date().getMonth()+1));
    const nextM = month === 12 ? 1 : month + 1;
    const prevY = year - 1;
    const el = (id) => document.getElementById(id);
    if (el('fdActYearCell'))   el('fdActYearCell').textContent   = year + '년';
    if (el('fdActResultHead')) el('fdActResultHead').textContent = month + '월 업무결과(실적)';
    if (el('fdActPlanHead'))   el('fdActPlanHead').textContent   = nextM + '월 업무계획';
    if (el('fdActLabelHint'))  el('fdActLabelHint').textContent  = '(' + month + '월 결과 및 ' + nextM + '월 계획)';
    ['fdYr1H1','fdYr1H2'].forEach(id => { if(el(id)) el(id).textContent = (prevY%100)+'년'; });
    ['fdYr2H1','fdYr2H2'].forEach(id => { if(el(id)) el(id).textContent = (year%100)+'년'; });
    // 참고자료 연도 라벨
    if (el('fdRefCurLabel'))  el('fdRefCurLabel').textContent  = year + '년';
    if (el('fdRefPrevLabel')) el('fdRefPrevLabel').textContent = prevY + '년';
}

function openFdMonthPanel(e) {
    if (USER_PERMISSIONS !== null &&
        !(USER_PERMISSIONS.report_types || []).includes('재단보고')) {
        alert('재단보고 작성 권한이 없습니다.');
        return;
    }
    const panel = document.getElementById('fdMonthPanel');
    const list  = document.getElementById('fdMonthPanelList');
    const card  = e.currentTarget;

    // 이미 열려 있으면 닫기
    if (panel.style.display === 'block') {
        closeFdMonthPanel();
        return;
    }

    // 다른 패널 닫기
    closeBpYearPanel();

    // 카드 선택 표시
    document.querySelectorAll('#rptMainTypeGrid .rpt-type-card').forEach(c => c.classList.remove('selected'));
    card.classList.add('selected');

    const cy = new Date().getFullYear();
    const cm = new Date().getMonth() + 1;

    // 월 버튼 생성 — 저장된 데이터가 있는 월은 아이콘 표시
    fetch('/api/fd-drafts')
        .then(r => r.ok ? r.json() : [])
        .then(drafts => {
            // 현재연도 기준 월별 최신 저장일 수집
            const savedMonths = {};
            drafts.forEach(d => {
                if (String(d.data?.year) === String(cy)) {
                    const m = parseInt(d.data?.month);
                    if (m && !savedMonths[m]) savedMonths[m] = d.savedAt;
                }
            });

            list.innerHTML = Array.from({length: 12}, (_, i) => i + 1).map(m => {
                const isCur  = (m === cm);
                const hasSave = savedMonths[m];
                const savedTip = hasSave ? ` title="마지막 저장: ${hasSave}"` : '';
                return `<button class="opt-btn${isCur ? ' opt-btn-current' : ''}" onclick="selectFdMonth(${cy},${m})"${savedTip}>
                    <span class="opt-btn-label">${m}월</span>
                    ${hasSave ? '<span class="opt-btn-badge" style="font-size:.65rem;color:#0f766e;display:block;margin-top:.15rem"><i class="fas fa-check-circle"></i> 저장됨</span>' : ''}
                </button>`;
            }).join('');

            panel.style.display = 'block';
        })
        .catch(() => {
            list.innerHTML = Array.from({length: 12}, (_, i) => i + 1).map(m =>
                `<button class="opt-btn${m === cm ? ' opt-btn-current' : ''}" onclick="selectFdMonth(${cy},${m})">
                    <span class="opt-btn-label">${m}월</span>
                </button>`).join('');
            panel.style.display = 'block';
        });
}

function closeFdMonthPanel() {
    const panel = document.getElementById('fdMonthPanel');
    if (panel) panel.style.display = 'none';
    document.querySelectorAll('#rptMainTypeGrid .rpt-type-card').forEach(c => c.classList.remove('selected'));
}

function selectFdMonth(year, month) {
    closeFdMonthPanel();
    openFoundationReport(year, month);
}

function openFoundationReport(year, month) {
    if (USER_PERMISSIONS !== null &&
        !(USER_PERMISSIONS.report_types || []).includes('재단보고')) {
        alert('재단보고 작성 권한이 없습니다.');
        return;
    }

    const fdYear  = year  || new Date().getFullYear();
    const fdMonth = month || (new Date().getMonth() + 1);

    // fdYear / fdMonth 입력에 값 설정
    const yearEl  = document.getElementById('fdYear');
    const monthEl = document.getElementById('fdMonth');
    if (yearEl)  yearEl.value  = fdYear;
    if (monthEl) monthEl.value = fdMonth;

    document.getElementById('rptStep1').style.display = 'none';
    document.getElementById('foundationSection').style.display = 'block';
    updateFoundationLabels();
    window.scrollTo(0, 0);

    // 해당 연도+월의 가장 최근 저장본 자동 복원
    fetch('/api/fd-drafts')
        .then(r => r.ok ? r.json() : [])
        .then(drafts => {
            const match = drafts.find(d =>
                String(d.data?.year) === String(fdYear) &&
                parseInt(d.data?.month) === parseInt(fdMonth)
            );
            if (match) {
                _applyFdDraft(match.data);
                // _applyFdDraft 내부에서 fdYear/fdMonth를 덮어쓰므로 재설정
                if (yearEl)  yearEl.value  = fdYear;
                if (monthEl) monthEl.value = fdMonth;
                updateFoundationLabels();
            }
        })
        .catch(() => {});
}
function backToRptStep1Foundation() {
    document.getElementById('foundationSection').style.display = 'none';
    document.getElementById('foundationPreviewSection').style.display = 'none';
    document.getElementById('rptStep1').style.display = 'block';
    closeFdMonthPanel();
    window.scrollTo(0, 0);
}
function backToFoundationForm() {
    document.getElementById('foundationPreviewSection').style.display = 'none';
    document.getElementById('foundationSection').style.display = 'block';
    window.scrollTo(0, 0);
}

function prepareFdNotesPrintAsVisible() {
    const scaler = document.getElementById('fd-preview-scaler');
    if (!scaler) return false;
    if (document.body.classList.contains('fd-notes-hidden')) return false;

    const prevPrintNotesClass = document.body.classList.contains('fd-print-notes');
    const notesForPrint = Array.isArray(window._fd_notes) ? window._fd_notes : loadFdNotes();
    const forcePrintNotes = !prevPrintNotesClass && Array.isArray(notesForPrint) && notesForPrint.length > 0;

    if (forcePrintNotes) {
        window._fd_notes = notesForPrint;
        document.body.classList.add('fd-print-notes');
    }
    if (prevPrintNotesClass || forcePrintNotes) {
        try { renderFdNotes(); } catch (e) { /* ignore */ }
    }
    return forcePrintNotes;
}

function restoreFdNotesPrintMode(forcePrintNotes) {
    if (!forcePrintNotes) return;
    document.body.classList.remove('fd-print-notes');
    const printBtn = document.getElementById('fdNotePrintBtn');
    if (printBtn) printBtn.classList.remove('active');
    try { renderFdNotes(); } catch (e) { /* ignore */ }
}

/** 인쇄 전 fd-print-notes 상태 저장 및 필요시 강제 활성화 */
function prepareFdNotesPrintAsVisible() {
    window._fdPrevPrintNotes = document.body.classList.contains('fd-print-notes');
    const notes = Array.isArray(window._fd_notes) ? window._fd_notes : loadFdNotes();
    const hasNotes = Array.isArray(notes) && notes.length > 0;

    // 메모가 있고 인쇄포함이 꺼져있으면 임시 활성화
    if (hasNotes && !window._fdPrevPrintNotes) {
        document.body.classList.add('fd-print-notes');
        window._fdForcePrintNotes = true;
        try { renderFdNotes(); } catch (e) { /* ignore */ }
    }
}

/** 인쇄 후 fd-print-notes 원래 상태로 복원 */
function restoreFdNotesPrintMode() {
    if (window._fdForcePrintNotes) {
        if (!window._fdPrevPrintNotes) {
            document.body.classList.remove('fd-print-notes');
            const printBtn = document.getElementById('fdNotePrintBtn');
            if (printBtn) printBtn.classList.remove('active');
        }
        window._fdForcePrintNotes = false;
        try { renderFdNotes(); } catch (e) { /* ignore */ }
    }
}

function printFoundation() { quickPrint('foundation'); }

function savePdfFoundation() {
    const year  = document.getElementById('fdYear')?.value  || '';
    const month = document.getElementById('fdMonth')?.value || '';
    document.title = year + '년 ' + month + '월 업무보고';

    const previewEl = document.getElementById('foundationPreview');
    if (!previewEl || !previewEl.innerHTML.trim()) {
        alert('미리보기를 먼저 생성해주세요.');
        return;
    }

    const isEdge = /Edg\//.test(navigator.userAgent);
    const pageSizeCSS = isEdge
        ? '@page { size: 297mm 210mm; margin: 10mm; }'
        : '@page { size: A4 landscape; margin: 10mm; }';

    const scaler = document.getElementById('fd-preview-scaler');
    const _savedContainer = {};
    const _savedScaler = {};
    const _props = ['width', 'height', 'transform', 'transformOrigin', 'overflow'];
    _props.forEach(p => { _savedContainer[p] = previewEl.style[p]; });
    if (scaler) {
        _props.forEach(p => { _savedScaler[p] = scaler.style[p]; });
    }

    printSection('print-foundation', pageSizeCSS, 'fd-landscape-page', {
        onBefore: () => {
            if (isEdge) document.body.classList.add('fd-edge-landscape');
            prepareFdNotesPrintAsVisible();
            _props.forEach(p => { previewEl.style[p] = ''; });
            if (scaler) {
                _props.forEach(p => { scaler.style[p] = ''; });
            }
        },
        onAfter: () => {
            document.body.classList.remove('fd-edge-landscape');
            document.title = 'AIDocuFlux - 보고서 작성';
            restoreFdNotesPrintMode();
            _props.forEach(p => { previewEl.style[p] = _savedContainer[p] || ''; });
            if (scaler) {
                _props.forEach(p => { scaler.style[p] = _savedScaler[p] || ''; });
            }
        }
    });
}
function previewFoundation() {
    document.getElementById('foundationSection').style.display = 'none';
    document.getElementById('foundationPreviewSection').style.display = 'block';
    document.getElementById('foundationPreview').innerHTML = buildFoundationPreview();
    window.scrollTo(0, 0);
    // A4 가로(29.7cm) 페이지를 콘테이너 너비에 맞게 축소
    requestAnimationFrame(() => {
        fitFoundationPreviewScale();
    });
    fdInitInspector();
    try { initFdNotes(); } catch(e) { /* ignore if notes not available */ }
    
    // Excel-like 테이블 편집 기능 초기화
    try { enableTableEditing(); } catch(e) { console.warn('Table editor not available:', e); }

    // 눈금자 및 인쇄 레이아웃 파란선 추가
    setTimeout(() => {
        addRulerAndPrintLayout(
            document.getElementById('foundationPreview'),
            '.fd-page-wrap'
        );
        // 눈금자 추가 후 scale 재조정
        fitFoundationPreviewScale();
    }, 200);

    // 저장된 리치편집 템플릿 불러오기
    setTimeout(() => {
        loadFoundationRichEditorOverride();
    }, 300);
}

/** A4 가로 미리보기를 컨테이너 너비에 맞게 축소 */
function fitFoundationPreviewScale() {
    const container = document.getElementById('foundationPreview');
    const scaler    = document.getElementById('fd-preview-scaler');
    if (!container || !scaler) return;
    
    const A4_W_PX = 29.7 * 37.7953; // 1cm = 37.7953px (CSS 96dpi) = 약 1122px
    const A4_H_PX = 21 * 37.7953;   // A4 가로 높이
    
    // 컨테이너의 실제 가용 너비 (padding 제외)
    const cs = getComputedStyle(container);
    const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const containerPadY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    
    // 실제 가용 너비 계산 (부모 체인 고려)
    let targetWidth = container.parentElement.clientWidth;
    const rulerWrap = container.closest('.preview-ruler-wrap');
    if (rulerWrap) {
        const rulerCs = getComputedStyle(rulerWrap);
        targetWidth = rulerWrap.clientWidth 
            - parseFloat(rulerCs.paddingLeft) - parseFloat(rulerCs.paddingRight)
            - 22; // 세로 눈금자 폭
    }
    
    const previewCont = container.closest('.preview-container');
    if (previewCont) {
        const pcCs = getComputedStyle(previewCont);
        targetWidth = Math.min(targetWidth, 
            previewCont.clientWidth - parseFloat(pcCs.paddingLeft) - parseFloat(pcCs.paddingRight));
    }
    
    if (targetWidth <= 200) {
        targetWidth = Math.min(window.innerWidth - 100, 1100);
    }
    
    // scaler에 scale 적용 (container가 아닌 scaler에!)
    const scale = Math.min((targetWidth - padX) / A4_W_PX, 1);
    scaler.style.transform = `scale(${scale})`;
    scaler.style.transformOrigin = 'top center';
    scaler.style.width = (A4_W_PX * scale) + 'px';
    
    const pageCount = scaler.querySelectorAll('.fd-page-wrap').length || 1;
    const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const gapPx = 2.8 * rootFontSize;
    const scalerH = pageCount * A4_H_PX + (pageCount - 1) * gapPx;
    scaler.style.height = (scalerH * scale) + 'px';
    
    // container는 auto-size (overflow: visible로 클리핑 방지)
    container.style.transform = '';
    container.style.transformOrigin = '';
    container.style.width = '';
    container.style.height = '';
    container.style.overflow = 'visible';
    
    // 눈금자 크기도 scaler 크기에 맞춰 동기화
    const visualW = A4_W_PX * scale + padX;
    const visualH = scalerH * scale + containerPadY;
    syncRulerSize(container, visualW, visualH);
    
    // Store for resize handler
    container._fdScale = scale;
    container._fdA4W = A4_W_PX;
    container._fdA4H = A4_H_PX;
    container._fdPageCount = pageCount;
    container._fdPadX = padX;
    container._fdPadY = containerPadY;
    container._fdGapPx = gapPx;
}

/** 눈금자 요소 크기를 preview 크기에 맞춤 */
function syncRulerSize(previewEl, previewW, previewH) {
    const wrapper = previewEl.closest('.preview-ruler-wrap');
    if (!wrapper) return;
    
    const rulerH = wrapper.querySelector('.preview-ruler-h');
    const rulerHLabels = wrapper.querySelector('.preview-ruler-h-labels');
    const rulerV = wrapper.querySelector('.preview-ruler-v');
    const rulerVLabels = wrapper.querySelector('.preview-ruler-v-labels');
    
    if (rulerH) rulerH.style.width = Math.round(previewW) + 'px';
    if (rulerHLabels) rulerHLabels.style.width = Math.round(previewW) + 'px';
    if (rulerV) rulerV.style.height = Math.round(previewH) + 'px';
    if (rulerVLabels) rulerVLabels.style.height = Math.round(previewH) + 'px';
    
    // 눈금자 레이블 재생성 (가로)
    if (rulerHLabels) {
        rulerHLabels.innerHTML = '';
        const CM = 37.795;
        const cmCountH = Math.floor(previewW / CM);
        for (let i = 1; i <= cmCountH; i++) {
            const label = document.createElement('div');
            label.className = 'preview-ruler-h-label';
            label.style.left = (i * CM) + 'px';
            label.textContent = i;
            rulerHLabels.appendChild(label);
        }
    }
    // 눈금자 레이블 재생성 (세로)
    if (rulerVLabels) {
        rulerVLabels.innerHTML = '';
        const CM = 37.795;
        const cmCountV = Math.floor(previewH / CM);
        for (let i = 1; i <= cmCountV; i++) {
            const label = document.createElement('div');
            label.className = 'preview-ruler-v-label';
            label.style.top = (i * CM - 7) + 'px';
            label.textContent = i;
            rulerVLabels.appendChild(label);
        }
    }
}

// ── Shift+클릭 요소 인스펙터 ─────────────────────────────
function fdInitInspector() {
    let tip = document.getElementById('fd-inspect-tip');
    if (!tip) {
        tip = document.createElement('div');
        tip.id = 'fd-inspect-tip';
        tip.style.cssText = [
            'position:fixed', 'background:#1e293b', 'color:#f1f5f9',
            'font:12px/1.5 monospace', 'padding:6px 10px', 'border-radius:6px',
            'pointer-events:none', 'display:none', 'z-index:9999',
            'white-space:nowrap', 'box-shadow:0 4px 14px rgba(0,0,0,.5)',
            'max-width:520px'
        ].join(';');
        document.body.appendChild(tip);
    }
    const preview = document.getElementById('foundationPreview');
    if (!preview) return;
    // 기존 핸들러 교체
    preview.removeEventListener('click', preview._fdInspect);
    preview._fdInspect = function(e) {
        if (!e.shiftKey) return;
        e.preventDefault(); e.stopPropagation();
        const el   = e.target;
        const rect = el.getBoundingClientRect();
        const cs   = window.getComputedStyle(el);
        const scaler = document.getElementById('fd-preview-scaler');
        let scale = 1;
        if (scaler) {
            const m = (scaler.style.transform || '').match(/scale\(([\d.]+)\)/);
            if (m) scale = parseFloat(m[1]);
        }
        const px2cm = px => (px / scale * 0.026458).toFixed(2);
        const fsPx  = parseFloat(cs.fontSize) || 0;
        const fsPt  = (fsPx / 1.33333).toFixed(1);
        const lhPx  = parseFloat(cs.lineHeight) || 0;
        const lhR   = fsPx ? (lhPx / fsPx).toFixed(2) : '-';
        const lsPx  = parseFloat(cs.letterSpacing) || 0;
        const lsEm  = fsPx ? (lsPx / fsPx).toFixed(3) : '0';
        tip.textContent =
            `너비: ${px2cm(rect.width)}cm | 높이: ${px2cm(rect.height)}cm` +
            ` | 폰트: ${fsPx.toFixed(0)}px / ${fsPt}pt` +
            ` | 줄간격: ${lhPx.toFixed(0)}px / ${lhR}` +
            ` | 자간: ${lsEm}em  [${el.tagName.toLowerCase()}${el.className ? '.'+el.className.split(' ')[0] : ''}]`;
        tip.style.display = 'block';
        tip.style.left = Math.min(e.clientX + 12, window.innerWidth - 540) + 'px';
        tip.style.top  = (e.clientY - 44) + 'px';
        clearTimeout(tip._t);
        tip._t = setTimeout(() => tip.style.display = 'none', 4000);
    };
    preview.addEventListener('click', preview._fdInspect);
}

// ══════════════════════════════════════════════════════════
//  재단보고: 화면 전용 말풍선 메모 기능 (간단한 버전)
// ══════════════════════════════════════════════════════════

function getFdNotesKey() {
    const y = document.getElementById('fdYear')?.value || '0';
    const m = document.getElementById('fdMonth')?.value || '0';
    return `fd_notes_${y}_${m}`;
}

function loadFdNotes() {
    try {
        const key = getFdNotesKey();
        const s = localStorage.getItem(key);
        return s ? JSON.parse(s) : [];
    } catch (e) { return []; }
}

function saveFdNotes(notes) {
    try {
        const key = getFdNotesKey();
        localStorage.setItem(key, JSON.stringify(notes || []));
    } catch (e) { /* ignore */ }
}

function getDomSelector(el, root) {
    if (!el || !root) return '';
    const parts = [];
    let cur = el;
    while (cur && cur !== root && cur.nodeType === 1) {
        const tag = cur.tagName.toLowerCase();
        const idx = Array.prototype.indexOf.call(cur.parentNode.children, cur) + 1;
        parts.unshift(`${tag}:nth-child(${idx})`);
        cur = cur.parentNode;
    }
    return parts.join('>');
}

function initFdNotes() {
    const preview = document.getElementById('foundationPreview');
    if (!preview) return;
    const scaler = document.getElementById('fd-preview-scaler');
    if (!scaler) return;

    let layer = document.getElementById('fdNotesLayer');
    if (!layer) {
        layer = document.createElement('div');
        layer.id = 'fdNotesLayer';
        layer.className = 'fd-notes-layer';
        scaler.appendChild(layer);
    }

    window._fd_notes = loadFdNotes();
    // notes visible by default unless explicitly toggled
    window._fd_notesVisible = window._fd_notesVisible !== undefined ? window._fd_notesVisible : true;
    renderFdNotes();

    // toggle btn state
    const btn = document.getElementById('fdNoteToggleBtn');
    if (btn) btn.classList.toggle('active', !!window._fd_noteMode);

    // init hide/print buttons
    const hideBtn = document.getElementById('fdNoteHideBtn');
    if (hideBtn) hideBtn.classList.toggle('active', !window._fd_notesVisible);
    const printBtn = document.getElementById('fdNotePrintBtn');
    if (printBtn) printBtn.classList.toggle('active', document.body.classList.contains('fd-print-notes'));

    // click handler for adding notes when note mode active (uses custom editor, not prompt)
    scaler.removeEventListener('click', scaler._fdNoteClick);
    scaler._fdNoteClick = function(e) {
        if (!window._fd_noteMode) return;
        e.preventDefault(); e.stopPropagation();
        const target = e.target;
        const anchor = target.closest('.fd-content-page') || target.closest('table') || target;
        showFdNoteEditorForAnchor(anchor, e.clientX, e.clientY);
    };
    scaler.addEventListener('click', scaler._fdNoteClick);
}

function showFdNoteEditorForAnchor(anchor, clientX, clientY) {
    const scaler = document.getElementById('fd-preview-scaler');
    const layer = document.getElementById('fdNotesLayer');
    if (!scaler || !layer) return;

    // remove any existing editor
    const prev = layer.querySelector('.fd-note-editor'); if (prev) prev.remove();

    const rScaler = scaler.getBoundingClientRect();
    const x = Math.max(8, Math.round(clientX - rScaler.left));
    const y = Math.max(8, Math.round(clientY - rScaler.top));

    const editor = document.createElement('div');
    editor.className = 'fd-note-editor';
    editor.style.left = x + 'px';
    editor.style.top  = y + 'px';
    editor.innerHTML = `
        <textarea class="fd-note-editor-ta" placeholder="메모 내용을 입력하세요"></textarea>
        <div class="fd-note-editor-actions">
            <button class="btn btn-primary" data-action="save">저장</button>
            <button class="btn btn-outline" data-action="cancel">취소</button>
        </div>`;

    layer.appendChild(editor);
    const ta = editor.querySelector('.fd-note-editor-ta');
    ta.focus();

    editor.addEventListener('click', e => e.stopPropagation());

    editor.querySelector('[data-action="save"]').addEventListener('click', () => {
        const text = ta.value || '';
        if (!text.trim()) { alert('메모 내용을 입력하세요.'); ta.focus(); return; }
        addFdNoteAtElement(anchor, text, x, y);
        editor.remove();
    });
    editor.querySelector('[data-action="cancel"]').addEventListener('click', () => editor.remove());

    ta.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === 's') && (e.ctrlKey || e.metaKey)) {
            e.preventDefault(); editor.querySelector('[data-action="save"]').click();
        } else if (e.key === 'Escape') {
            editor.remove();
        }
    });
}

function showFdNoteEditorForNote(note, noteEl) {
    const layer = document.getElementById('fdNotesLayer');
    if (!layer) return;
    // inline editor inside the note element
    const existing = noteEl.querySelector('.fd-note-inline-editor');
    if (existing) return;
    const body = noteEl.querySelector('.note-body');
    const taWrap = document.createElement('div');
    taWrap.className = 'fd-note-inline-editor';
    taWrap.innerHTML = `<textarea class="fd-note-editor-ta">${(note.text||'').replace(/</g,'&lt;')}</textarea>
        <div class="fd-note-editor-actions"><button class="btn btn-primary" data-action="save">저장</button>
        <button class="btn btn-outline" data-action="cancel">취소</button></div>`;
    noteEl.appendChild(taWrap);
    const ta = taWrap.querySelector('textarea'); ta.focus();
    taWrap.addEventListener('click', e => e.stopPropagation());
    taWrap.querySelector('[data-action="save"]').addEventListener('click', () => {
        note.text = ta.value || '';
        if (!note.text.trim()) {
            if (confirm('메모가 비어있습니다. 삭제하시겠습니까?')) { removeFdNote(note.id); }
            taWrap.remove();
            return;
        }
        saveFdNotes(window._fd_notes);
        renderFdNotes();
    });
    taWrap.querySelector('[data-action="cancel"]').addEventListener('click', () => taWrap.remove());
}

function toggleFdNotesVisibility() {
    window._fd_notesVisible = !(window._fd_notesVisible === undefined ? true : window._fd_notesVisible);
    document.body.classList.toggle('fd-notes-hidden', !window._fd_notesVisible);
    const btn = document.getElementById('fdNoteHideBtn'); if (btn) btn.classList.toggle('active', !window._fd_notesVisible);
}

function toggleFdNotesPrint() {
    document.body.classList.toggle('fd-print-notes');
    const btn = document.getElementById('fdNotePrintBtn'); if (btn) btn.classList.toggle('active', document.body.classList.contains('fd-print-notes'));
    try { renderFdNotes(); } catch(e) {}
}

function toggleFdNoteMode() {
    window._fd_noteMode = !window._fd_noteMode;
    const btn = document.getElementById('fdNoteToggleBtn');
    if (btn) btn.classList.toggle('active', !!window._fd_noteMode);
    const scaler = document.getElementById('fd-preview-scaler');
    if (scaler) scaler.classList.toggle('note-mode', !!window._fd_noteMode);
    if (window._fd_noteMode) alert('메모 모드가 활성화되었습니다. 원하는 위치를 클릭해 메모를 추가하세요.');
}

function addFdNoteAtElement(el, text, posX, posY, w, h) {
    const scaler = document.getElementById('fd-preview-scaler');
    if (!scaler || !el) return;
    const rScaler = scaler.getBoundingClientRect();
    const rEl = el.getBoundingClientRect();
    const x = typeof posX === 'number' ? posX : Math.max(8, Math.round(rEl.left - rScaler.left + 8));
    const y = typeof posY === 'number' ? posY : Math.max(8, Math.round(rEl.top  - rScaler.top  + 8));
    const selector = getDomSelector(el, scaler);
    const note = { id: 'n' + Date.now(), selector: selector, x: x, y: y, w: w || null, h: h || null, text: text };
    window._fd_notes = window._fd_notes || [];
    window._fd_notes.push(note);
    saveFdNotes(window._fd_notes);
    renderFdNotes();
}

function renderFdNotes() {
    const scaler = document.getElementById('fd-preview-scaler');
    if (!scaler) return;
    const notes = window._fd_notes || [];
    const printInclude = document.body.classList.contains('fd-print-notes');

    // cleanup existing per-page note layers
    scaler.querySelectorAll('.fd-notes-layer-page').forEach(el => el.remove());
    // ensure global layer for non-print mode
    let globalLayer = document.getElementById('fdNotesLayer');
    if (!printInclude) {
        if (!globalLayer) {
            globalLayer = document.createElement('div');
            globalLayer.id = 'fdNotesLayer';
            globalLayer.className = 'fd-notes-layer';
            scaler.appendChild(globalLayer);
        }
        globalLayer.innerHTML = '';
    } else {
        if (globalLayer) { globalLayer.remove(); globalLayer = null; }
    }

    // helper to create a note element
    const makeNoteEl = (n) => {
        const div = document.createElement('div');
        div.className = 'note-bubble';
        div.dataset.id = n.id;
        const body = document.createElement('div'); body.className = 'note-body';
        body.textContent = (n.text || '').length > 200 ? (n.text || '').slice(0,200) + '…' : (n.text || '');
        body.title = n.text || '';
        div.appendChild(body);
        const ctrls = document.createElement('div'); ctrls.className = 'note-controls';
        const editBtn = document.createElement('button'); editBtn.className = 'note-edit-btn'; editBtn.title = '편집'; editBtn.textContent = '✎';
        const delBtn  = document.createElement('button'); delBtn.className  = 'note-delete-btn'; delBtn.title  = '삭제'; delBtn.textContent  = '×';
        ctrls.appendChild(editBtn); ctrls.appendChild(delBtn); div.appendChild(ctrls);
        const handle = document.createElement('div'); handle.className = 'note-resize-handle'; div.appendChild(handle);

        editBtn.addEventListener('click', e => { e.stopPropagation(); showFdNoteEditorForNote(n, div); });
        delBtn.addEventListener('click', e => { e.stopPropagation(); if (confirm('메모를 삭제하시겠습니까?')) removeFdNote(n.id); });

        // drag and resize only for screen mode (not for print layers)
        div.addEventListener('mousedown', e => {
            if (printInclude) return;
            if (e.button !== 0) return;
            if (e.target === handle || e.target.closest('.note-resize-handle') || e.target.closest('.note-edit-btn') || e.target.closest('.note-delete-btn')) return;
            e.preventDefault(); e.stopPropagation();
            const startX = e.clientX, startY = e.clientY;
            const origLeft = parseInt(div.style.left, 10) || 0;
            const origTop  = parseInt(div.style.top, 10) || 0;
            div.classList.add('dragging');
            function onMove(ev) {
                const nx = Math.max(0, Math.round(origLeft + (ev.clientX - startX)));
                const ny = Math.max(0, Math.round(origTop  + (ev.clientY - startY)));
                div.style.left = nx + 'px'; div.style.top = ny + 'px';
            }
            function onUp(ev) {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
                div.classList.remove('dragging');
                n.x = parseInt(div.style.left, 10) || 0;
                n.y = parseInt(div.style.top, 10) || 0;
                saveFdNotes(window._fd_notes);
            }
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
        });

        handle.addEventListener('mousedown', e => {
            if (printInclude) return;
            e.preventDefault(); e.stopPropagation();
            const startX = e.clientX, startY = e.clientY;
            const origW = div.offsetWidth || 120, origH = div.offsetHeight || 60;
            div.classList.add('resizing');
            function onMove(ev) {
                const nw = Math.max(48, Math.round(origW + (ev.clientX - startX)));
                const nh = Math.max(28, Math.round(origH + (ev.clientY - startY)));
                div.style.width = nw + 'px'; div.style.height = nh + 'px';
            }
            function onUp(ev) {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
                div.classList.remove('resizing');
                n.w = parseInt(div.style.width, 10) || div.offsetWidth;
                n.h = parseInt(div.style.height, 10) || div.offsetHeight;
                saveFdNotes(window._fd_notes);
            }
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
        });

        return div;
    };

    if (printInclude) {
        // create per-page layers
        const pages = Array.from(scaler.querySelectorAll('.fd-page-wrap'));
        pages.forEach(p => {
            let pLayer = p.querySelector('.fd-notes-layer-page');
            if (!pLayer) {
                pLayer = document.createElement('div');
                pLayer.className = 'fd-notes-layer fd-notes-layer-page';
                pLayer.style.position = 'absolute';
                pLayer.style.inset = '0';
                p.appendChild(pLayer);
            }
            pLayer.innerHTML = '';
        });

        notes.forEach(n => {
            // determine page for this note
            let targetPage = null;
            try {
                if (n.selector) {
                    const anchor = scaler.querySelector(n.selector);
                    if (anchor) targetPage = anchor.closest('.fd-page-wrap');
                }
            } catch (e) { /* ignore */ }

            if (!targetPage) {
                // fallback: compute by y coordinate
                const pages = Array.from(scaler.querySelectorAll('.fd-page-wrap'));
                for (const p of pages) {
                    const top = p.offsetTop || 0;
                    const h = p.offsetHeight || (21 * 37.7953);
                    if (n.y >= top && n.y < top + h) { targetPage = p; break; }
                }
                if (!targetPage) targetPage = scaler.querySelector('.fd-page-wrap');
            }

            if (!targetPage) return;
            const layerPage = targetPage.querySelector('.fd-notes-layer-page');
            if (!layerPage) return;

            const noteEl = makeNoteEl(n);
            // position relative to page
            const relLeft = (n.x || 0) - (targetPage.offsetLeft || 0);
            const relTop  = (n.y || 0) - (targetPage.offsetTop  || 0);
            noteEl.style.left = Math.max(4, relLeft) + 'px';
            noteEl.style.top  = Math.max(4, relTop)  + 'px';
            if (n.w) noteEl.style.width = n.w + 'px';
            if (n.h) noteEl.style.height = n.h + 'px';
            layerPage.appendChild(noteEl);
        });
    } else {
        // screen mode: single overlay layer
        notes.forEach(n => {
            const leftTop = (() => {
                let left = n.x || 8, top = n.y || 8;
                try {
                    if (n.selector) {
                        const anchor = scaler.querySelector(n.selector);
                        if (anchor) {
                            const rScaler = scaler.getBoundingClientRect();
                            const rAnchor = anchor.getBoundingClientRect();
                            left = Math.round(rAnchor.left - rScaler.left + 8);
                            top  = Math.round(rAnchor.top  - rScaler.top  + 8);
                        }
                    }
                } catch (e) { /* ignore */ }
                return { left, top };
            })();
            const noteEl = makeNoteEl(n);
            noteEl.style.left = leftTop.left + 'px';
            noteEl.style.top  = leftTop.top  + 'px';
            if (n.w) noteEl.style.width = n.w + 'px';
            if (n.h) noteEl.style.height = n.h + 'px';
            globalLayer.appendChild(noteEl);
        });
    }

    // apply visibility class
    document.body.classList.toggle('fd-notes-hidden', !window._fd_notesVisible);
}

function removeFdNote(id) {
    window._fd_notes = (window._fd_notes || []).filter(n => n.id !== id);
    saveFdNotes(window._fd_notes);
    renderFdNotes();
}

function clearAllFdNotes() {
    if (!confirm('해당 연월의 모든 메모를 삭제하시겠습니까?')) return;
    window._fd_notes = [];
    saveFdNotes(window._fd_notes);
    renderFdNotes();
}

function buildFoundationPreview() {
    const year  = parseInt(document.getElementById('fdYear')?.value  || new Date().getFullYear());
    const month = parseInt(document.getElementById('fdMonth')?.value || (new Date().getMonth()+1));
    const nextM = month === 12 ? 1 : month + 1;
    const prevY = year - 1;

    // ──── 1페이지: 표지
    const p1 = `
<div class="fd-cover-page">
    <div class="fd-cover-title">${year}년 ${month}월 업무보고</div>
    <div class="fd-cover-contents">
        <div class="fd-cover-item">&#9655; ${month}월 업무성과 및 ${nextM}월 업무보고</div>
        <div class="fd-cover-item">&#9655; ${month}월 자금현황 보고(목련)</div>
    </div>
    <div class="fd-cover-approval">
        <table class="fd-approval-table">
            <colgroup>
                <col style="width:6.61cm">
                <col style="width:0.48cm">
                <col style="width:2.04cm">
                <col style="width:6.61cm">
            </colgroup>
            <tbody>
                <tr>
                    <td class="fd-app-label fd-app-kyungyu">경 &nbsp;유</td>
                    <td class="fd-app-gap" rowspan="2"></td>
                    <td class="fd-app-label fd-app-jae" rowspan="2">결<br>재</td>
                    <td class="fd-app-label fd-app-hoejang">회 &nbsp;장</td>
                </tr>
                <tr>
                    <td class="fd-app-gyungyu-box"></td>
                    <td class="fd-app-box"></td>
                </tr>
            </tbody>
        </table>
    </div>
    <div class="fd-cover-org">기관명 : 목련통합재가센터</div>
</div>`;

    // ──── 2페이지: 업무결과 및 활동계획
    function getAct(n, f) {
        const v = document.getElementById('fd_a' + n + '_' + f)?.value || '';
        return escHtml(v).replace(/\n/g, '<br>');
    }
    function actRow(n) {
        return `<tr>
            <td class="text-center fd-act-num">${n}</td>
            <td>${getAct(n,'group')}</td>
            <td>${getAct(n,'act')}</td>
            <td>${getAct(n,'work')}</td>
            <td>${getAct(n,'plan')}</td>
            <td>${getAct(n,'note')}</td>
        </tr>`;
    }
    const p2 = `
<div class="fd-content-page">
    <div class="fd-page-section-title">1) ${month}월 업무결과 및 ${nextM}월 활동계획(목련)</div>
    <table class="fd-act-print-table">
        <colgroup>
            <col style="width:2.8rem"><col style="width:13%"><col style="width:20%">
            <col style="width:25%"><col style="width:19%"><col>
        </colgroup>
        <thead>
            <tr>
                <th rowspan="3">${year}년</th>
                <th colspan="3">${month}월 업무결과(실적)</th>
                <th colspan="2">${nextM}월 업무계획</th>
            </tr>
            <tr><th colspan="2">방문 단체</th><th rowspan="2">업무내용</th><th rowspan="2">업무계획</th><th rowspan="2">특이사항</th></tr>
            <tr><th>단체명</th><th>활동내용</th></tr>
        </thead>
        <tbody>${[1,2,3,4,5].map(actRow).join('')}</tbody>
    </table>
</div>`;

    // ──── 3페이지: 자금현황보고
    const prevYrLbl = (prevY%100)+'년';
    const currYrLbl = (year%100)+'년';

    function getV(id) {
        const el = document.getElementById(id);
        if (!el) return '-';
        const v = (el.tagName==='INPUT'||el.tagName==='TEXTAREA') ? (el.value||'') : (el.textContent||'');
        return escHtml(v) || '-';
    }
    const finData  = [
        {id:'nursing',  label:'장기요양공단'},
        {id:'subsidy',  label:'보조금(인건비)'},
        {id:'copay',    label:'본인부담금'},
        {id:'misc',     label:'잡 수 입'},
        {id:'meal',     label:'직 원 식 비'},
        {id:'donation', label:'후 원 금'},
    ];
    const finData2 = [
        {id:'unified',  label:'통합돌봄'},
        {id:'uself',    label:'통합돌봄 자부담'},
    ];
    function finRow(row) {
        const r = row.id;
        return `<tr>
            <td class="fd-fin-label">${escHtml(row.label)}</td>
            <td class="text-right">${getV('fd_'+r+'_rp')}</td>
            <td class="text-right">${getV('fd_'+r+'_rc')}</td>
            <td class="text-right">${getV('fd_'+r+'_rd')}</td>
            <td class="text-center">${getV('fd_'+r+'_rr')}</td>
            <td class="text-right">${getV('fd_'+r+'_ep')}</td>
            <td class="text-right">${getV('fd_'+r+'_ec')}</td>
            <td class="text-right">${getV('fd_'+r+'_ed')}</td>
            <td class="text-center">${getV('fd_'+r+'_er')}</td>
        </tr>`;
    }
    function subRow(prefix, label) {
        return `<tr class="fd-fin-subtotal">
            <td class="text-center">${label}</td>
            <td class="text-right">${getV(prefix+'_rp')}</td>
            <td class="text-right">${getV(prefix+'_rc')}</td>
            <td class="text-right">${getV(prefix+'_rd')}</td>
            <td class="text-center">${getV(prefix+'_rr')}</td>
            <td class="text-right">${getV(prefix+'_ep')}</td>
            <td class="text-right">${getV(prefix+'_ec')}</td>
            <td class="text-right">${getV(prefix+'_ed')}</td>
            <td class="text-center">${getV(prefix+'_er')}</td>
        </tr>`;
    }
    const p3 = `
<div class="fd-content-page">
    <div class="fd-page-section-title">2) 목련통합재가센터 ${year}년 ${month}월 자금현황보고</div>
    <div class="fd-sub-label">1. 자금현황</div>
    <table class="fd-fin-print-table">
        <colgroup>
            <col style="width:10%"><col style="width:8.5%"><col style="width:8.5%">
            <col style="width:8%"><col style="width:5.5%">
            <col style="width:8.5%"><col style="width:8.5%">
            <col style="width:8%"><col style="width:5.5%">
        </colgroup>
        <thead>
            <tr>
                <th rowspan="2">계 &nbsp;정</th>
                <th colspan="4">수 &nbsp;입</th>
                <th colspan="4">지 &nbsp;출</th>
            </tr>
            <tr>
                <th>${prevYrLbl}</th><th>${currYrLbl}</th><th>증감액</th><th>증감율(%)</th>
                <th>${prevYrLbl}</th><th>${currYrLbl}</th><th>증감액</th><th>증감율(%)</th>
            </tr>
        </thead>
        <tbody>
            ${finData.map(finRow).join('')}
            ${subRow('fd_sub1','&lt; 소 계 &gt;')}
            ${finData2.map(finRow).join('')}
            ${subRow('fd_sub2','&lt; 소 계 &gt;')}
        </tbody>
    </table>
    <div class="fd-sub-label" style="margin-top:1rem">2. 어르신 현황</div>
    <table class="fd-elder-print-table">
        <thead><tr><th>구 분</th><th>정 원</th><th>현 원</th></tr></thead>
        <tbody>
            <tr><td>주간보호</td><td class="text-center">${getV('fd_elder_jukan_q')}</td><td class="text-center">${getV('fd_elder_jukan_c')}</td></tr>
            <tr><td>방문요양</td><td class="text-center">${getV('fd_elder_visit_q')}</td><td class="text-center">${getV('fd_elder_visit_c')}</td></tr>
            <tr><td>방문목욕</td><td class="text-center">${getV('fd_elder_bath_q')}</td><td class="text-center">${getV('fd_elder_bath_c')}</td></tr>
            <tr><td>통합돌봄</td><td class="text-center">${getV('fd_elder_unif_q')}</td><td class="text-center">${getV('fd_elder_unif_c')}</td></tr>
        </tbody>
    </table>
</div>`;

    const pages = [p1, p2, p3];
    const pageWraps = pages.map((p, i) =>
        `<div class="fd-page-wrap">${p}<div class="rpt-page-num">${i+1}</div></div>`
    ).join('\n');
    return `<div id="fd-preview-scaler">${pageWraps}</div>`;
}

// ── 초기화 ──────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    // 자금현황 테이블 엑셀 붙여넣기 초기화
    fdTablePasteInit();

    // 설정 정보 불러오기 (index.html과 동일한 settings.json)
    fetch('/api/settings')
        .then(r => r.json())
        .then(cfg => {
            if (cfg.corp_name) document.getElementById('rptCorpName').value = cfg.corp_name;
            if (cfg.fac_name)  document.getElementById('rptFacName').value  = cfg.fac_name;
            if (cfg.author)    document.getElementById('rptAuthor').value   = cfg.author;
        })
        .catch(() => {});

    // 초기: 서비스별 표 값 갱신
    try { updateSvcIncome(); } catch(e) {}

    // ── Shift + 마우스오버 → 칸 측정 툴팁 ──────────────
    const tooltip = document.createElement('div');
    tooltip.id = 'fontSizeTooltip';
    document.body.appendChild(tooltip);

    // 빨간 점선: 현재 칸 오버레이
    const measureOverlay = document.createElement('div');
    measureOverlay.id = 'measureOverlay';
    measureOverlay.style.cssText = 'position:fixed;pointer-events:none;border:2px dashed red;z-index:99999;display:none;box-sizing:border-box;';
    document.body.appendChild(measureOverlay);

    // 빨간 반투명: 칸 사이 간격 오버레이
    const gapOverlay = document.createElement('div');
    gapOverlay.id = 'gapOverlay';
    gapOverlay.style.cssText = 'position:fixed;pointer-events:none;background:rgba(255,0,0,0.18);border:1.5px dashed red;z-index:99998;display:none;box-sizing:border-box;';
    document.body.appendChild(gapOverlay);

    const hideAll = () => {
        tooltip.style.display = 'none';
        measureOverlay.style.display = 'none';
        gapOverlay.style.display = 'none';
    };

    document.addEventListener('mousemove', e => {
        if (!e.shiftKey) { hideAll(); return; }

        const preview = document.getElementById('reportPreview');
        if (!preview) return;

        const el = document.elementFromPoint(e.clientX, e.clientY);
        if (!el || !preview.contains(el)) { hideAll(); return; }

        const rect  = el.getBoundingClientRect();
        const px2cm = v => (v / 37.795).toFixed(2);
        const px2pt = v => (v * 72 / 96).toFixed(1);

        // 유효한 "콘텐츠" 요소인지 (TD/TH/TABLE/div.bordered 등)
        const CONTENT_TAGS = ['td', 'th', 'table'];
        const isContentEl = el => CONTENT_TAGS.includes(el.tagName.toLowerCase());

        // 방향별로 가장 가까운 콘텐츠 요소 탐색 (최대 maxDist px)
        const scanDir = (dx, dy, maxDist) => {
            for (let d = 3; d <= maxDist; d += 3) {
                const cand = document.elementFromPoint(e.clientX + dx * d, e.clientY + dy * d);
                if (cand && cand !== el && !el.contains(cand) && !cand.contains(el)
                        && preview.contains(cand) && isContentEl(cand)) {
                    return cand;
                }
            }
            return null;
        };

        // ── 마우스가 gap 영역에 있는 경우 (부모 container 위) ──────
        if (!isContentEl(el)) {
            const above = scanDir(0, -1, 600);
            const below = scanDir(0,  1, 600);
            const left  = scanDir(-1, 0, 600);
            const right = scanDir( 1, 0, 600);

            // 수직 gap
            if (above && below) {
                const ar = above.getBoundingClientRect();
                const br = below.getBoundingClientRect();
                const gH = br.top - ar.bottom;
                if (gH > 1 && e.clientY >= ar.bottom && e.clientY <= br.top) {
                    const gL = Math.min(ar.left, br.left);
                    const gW = Math.max(ar.right, br.right) - gL;
                    gapOverlay.style.cssText += ';display:block;';
                    gapOverlay.style.left   = gL + 'px';
                    gapOverlay.style.top    = ar.bottom + 'px';
                    gapOverlay.style.width  = gW + 'px';
                    gapOverlay.style.height = gH + 'px';
                    gapOverlay.style.display = 'block';
                    measureOverlay.style.display = 'none';
                    tooltip.textContent = `칸간격: ${px2cm(gH)}cm`;
                    tooltip.style.display = 'block';
                    tooltip.style.left = (e.clientX + 14) + 'px';
                    tooltip.style.top  = (e.clientY - 10) + 'px';
                    return;
                }
            }
            // 수평 gap
            if (left && right) {
                const lr = left.getBoundingClientRect();
                const rr = right.getBoundingClientRect();
                const gW = rr.left - lr.right;
                if (gW > 1 && e.clientX >= lr.right && e.clientX <= rr.left) {
                    const gT = Math.min(lr.top, rr.top);
                    const gH = Math.max(lr.bottom, rr.bottom) - gT;
                    gapOverlay.style.left   = lr.right + 'px';
                    gapOverlay.style.top    = gT + 'px';
                    gapOverlay.style.width  = gW + 'px';
                    gapOverlay.style.height = gH + 'px';
                    gapOverlay.style.display = 'block';
                    measureOverlay.style.display = 'none';
                    tooltip.textContent = `칸간격: ${px2cm(gW)}cm`;
                    tooltip.style.display = 'block';
                    tooltip.style.left = (e.clientX + 14) + 'px';
                    tooltip.style.top  = (e.clientY - 10) + 'px';
                    return;
                }
            }
            hideAll();
            return;
        }

        // ── 마우스가 콘텐츠 요소(TD/TABLE 등) 위에 있는 경우 ──────
        const THRESH = 8;
        const nearTop    = Math.abs(e.clientY - rect.top)    < THRESH;
        const nearBottom = Math.abs(e.clientY - rect.bottom) < THRESH;
        const nearLeft   = Math.abs(e.clientX - rect.left)   < THRESH;
        const nearRight  = Math.abs(e.clientX - rect.right)  < THRESH;
        const isBorder   = nearLeft || nearRight || nearTop || nearBottom;

        if (isBorder) {
            // 현재 칸 빨간 점선 오버레이
            measureOverlay.style.left   = rect.left   + 'px';
            measureOverlay.style.top    = rect.top    + 'px';
            measureOverlay.style.width  = rect.width  + 'px';
            measureOverlay.style.height = rect.height + 'px';
            measureOverlay.style.display = 'block';

            // 인접 요소 탐색 (최대 400px)
            let adjEl = null;
            for (let dist = 3; dist <= 400; dist += 3) {
                let cand = null;
                if      (nearLeft)   cand = document.elementFromPoint(rect.left   - dist, e.clientY);
                else if (nearRight)  cand = document.elementFromPoint(rect.right  + dist, e.clientY);
                else if (nearTop)    cand = document.elementFromPoint(e.clientX,  rect.top    - dist);
                else if (nearBottom) cand = document.elementFromPoint(e.clientX,  rect.bottom + dist);
                if (cand && cand !== el && !el.contains(cand) && !cand.contains(el)
                        && preview.contains(cand) && isContentEl(cand)) {
                    adjEl = cand; break;
                }
            }

            let gapCm = null;
            if (adjEl) {
                const ar = adjEl.getBoundingClientRect();
                let gL, gT, gW, gH;
                if (nearLeft)        { gL = ar.right;  gT = Math.min(rect.top, ar.top);  gW = rect.left  - ar.right;  gH = Math.max(rect.bottom, ar.bottom) - gT; }
                else if (nearRight)  { gL = rect.right; gT = Math.min(rect.top, ar.top); gW = ar.left    - rect.right; gH = Math.max(rect.bottom, ar.bottom) - gT; }
                else if (nearTop)    { gL = Math.min(rect.left, ar.left); gT = ar.bottom;  gW = Math.max(rect.right, ar.right) - gL; gH = rect.top    - ar.bottom; }
                else                 { gL = Math.min(rect.left, ar.left); gT = rect.bottom; gW = Math.max(rect.right, ar.right) - gL; gH = ar.top      - rect.bottom; }
                const gap = (nearTop || nearBottom) ? gH : gW;
                if (gap > 1) {
                    gapCm = px2cm(gap);
                    gapOverlay.style.left   = gL + 'px';
                    gapOverlay.style.top    = gT + 'px';
                    gapOverlay.style.width  = Math.max(gW, 4) + 'px';
                    gapOverlay.style.height = Math.max(gH, 4) + 'px';
                    gapOverlay.style.display = 'block';
                } else {
                    gapOverlay.style.display = 'none';
                }
            } else {
                gapOverlay.style.display = 'none';
            }

            const parts = [`가로: ${px2cm(rect.width)}cm`, `세로: ${px2cm(rect.height)}cm`];
            if (gapCm !== null) parts.push(`칸간격: ${gapCm}cm`);
            tooltip.textContent = parts.join('   |   ');
        } else {
            // 칸 내부 → 상세 정보
            measureOverlay.style.display = 'none';
            gapOverlay.style.display = 'none';
            const cs  = window.getComputedStyle(el);
            const fs  = parseFloat(cs.fontSize);
            const lh  = cs.lineHeight;
            const lhVal = lh === 'normal' ? '보통' : `${parseFloat(lh).toFixed(0)}px / ${(parseFloat(lh) / fs).toFixed(2)}`;
            const ls  = parseFloat(cs.letterSpacing);
            const lsVal = isNaN(ls) ? '0' : `${ls.toFixed(1)}px / ${px2pt(ls)}pt`;
            tooltip.textContent = [
                `너비: ${px2cm(rect.width)}cm`,
                `높이: ${px2cm(rect.height)}cm`,
                `폰트: ${fs.toFixed(0)}px / ${px2pt(fs)}pt`,
                `줄간격: ${lhVal}`,
                `자간: ${lsVal}`,
            ].join('   |   ');
        }

        tooltip.style.display = 'block';
        tooltip.style.left = (e.clientX + 14) + 'px';
        tooltip.style.top  = (e.clientY - 10) + 'px';
    });

    document.addEventListener('keyup', e => {
        if (e.key === 'Shift') hideAll();
    });
    document.addEventListener('mouseleave', hideAll);
});

// ══════════════════════════════════════════════════════════
//  각종 양식 기능
// ══════════════════════════════════════════════════════════

let gianserService = '주간보호';
let gianserPhotos  = [];   // [{dataUrl, name}]
let gianserMode    = 'text'; // 'text' | 'purchase'
let gianserCategory = '';   // 현재 선택된 카테고리 ('사유서' | '물품구매' | ...)
let purchaseRowId  = 0;    // 구매 내역 행 ID 카운터

// ── 목적별 템플릿 데이터 ──────────────────────────────────
const GIANSER_TEMPLATES = {
    '물품구매': [
        { label: '냉장고/냉동고',
          title: '노후 냉장고 교체 구매 품의',
          body:  '1. 구매 목적\n   - 노후 냉장고 교체 필요\n\n2. 구매 내역\n   - 품목: 냉장고\n   - 규격/모델: \n   - 수량: 1대\n   - 금액:          원 (부가세 포함)\n   - 구매처: \n\n3. 구매 사유\n   현재 사용 중인 냉장고가 노후화되어 이상이 발생하였기에, 원활한 운영을 위해 교체 구매를 요청드립니다.' },
        { label: '컴퓨터/프린터',
          title: '노후 컴퓨터 교체 구매 품의',
          body:  '1. 구매 목적\n   - 노후 컴퓨터·프린터 교체 필요\n\n2. 구매 내역\n   - 품목: \n   - 규격/모델: \n   - 수량: 1대\n   - 금액:          원 (부가세 포함)\n   - 구매처: \n\n3. 구매 사유\n   현재 사용 중인 장비가 노후화되어 업무 효율이 저하되어 교체 구매를 요청드립니다.' },
        { label: '세탁기/건조기',
          title: '세탁기 구매 품의',
          body:  '1. 구매 목적\n   - 이용자 서비스 제공을 위한 세탁기 구매\n\n2. 구매 내역\n   - 품목: \n   - 규격/모델: \n   - 수량: 1대\n   - 금액:          원 (부가세 포함)\n   - 구매처: \n\n3. 구매 사유\n   ' },
        { label: '사무용품/소모품',
          title: '사무용품 구매 품의',
          body:  '1. 구매 목적\n   - 업무 운영에 필요한 소모품 부족으로 구매 요청\n\n2. 구매 내역\n   - 품목: \n   - 수량: \n   - 금액:          원\n   - 구매처: \n\n3. 구매 사유\n   ' },
        { label: '의료·위생용품',
          title: '의료·위생용품 구매 품의',
          body:  '1. 구매 목적\n   - 이용자 케어 관련 용품 구매\n\n2. 구매 내역\n   - 품목: \n   - 수량: \n   - 금액:          원\n   - 구매처: \n\n3. 구매 사유\n   이용자 서비스 품질 향상 및 위생 관리를 위해 구매를 요청드립니다.' },
        { label: '기타 물품',
          title: '물품 구매 품의',
          body:  '1. 구매 목적\n   - \n\n2. 구매 내역\n   - 품목: \n   - 수량: \n   - 금액:          원\n   - 구매처: \n\n3. 구매 사유\n   ' },
    ],
    '시설보수': [
        { label: '도배·장판',
          title: '시설 도배·장판 공사 품의',
          body:  '1. 공사 목적\n   - 노후 도배·장판 교체\n\n2. 공사 내역\n   - 공사명: 도배·장판 교체\n   - 공사 위치: \n   - 공사 범위: \n   - 공사 금액:          원\n   - 업체명: \n\n3. 공사 사유\n   시설 내 도배·장판이 노후화되어 쾌적한 환경 조성을 위해 공사를 요청드립니다.' },
        { label: '전기/조명',
          title: '시설 전기·조명 공사 품의',
          body:  '1. 공사 목적\n   - 전기·조명 시설 교체 및 수리\n\n2. 공사 내역\n   - 공사명: \n   - 공사 위치: \n   - 공사 범위: \n   - 공사 금액:          원\n   - 업체명: \n\n3. 공사 사유\n   ' },
        { label: '화장실·배관',
          title: '화장실·배관 수리 품의',
          body:  '1. 공사 목적\n   - 화장실·배관 노후 시설 수리\n\n2. 공사 내역\n   - 공사명: \n   - 공사 위치: \n   - 공사 범위: \n   - 공사 금액:          원\n   - 업체명: \n\n3. 공사 사유\n   ' },
        { label: '에어컨·냉난방',
          title: '에어컨·냉난방 기기 수리/교체 품의',
          body:  '1. 공사 목적\n   - 냉난방 기기 수리·교체 필요\n\n2. 공사 내역\n   - 품목/공사명: \n   - 위치: \n   - 금액:          원\n   - 업체명: \n\n3. 공사 사유\n   ' },
        { label: '기타 보수',
          title: '시설 보수 공사 품의',
          body:  '1. 공사 목적\n   - \n\n2. 공사 내역\n   - 공사명: \n   - 공사 위치: \n   - 공사 금액:          원\n   - 업체명: \n\n3. 공사 사유\n   ' },
    ],
    '차량관련': [
        { label: '차량 수리',
          title: '차량 수리 품의',
          body:  '1. 수리 목적\n   - 차량 이상 발생에 따른 수리 필요\n\n2. 수리 내역\n   - 차량번호: \n   - 이상 증상: \n   - 수리 내용: \n   - 수리 금액:          원\n   - 수리 업체: \n\n3. 수리 사유\n   이용자 이송 업무에 투입되는 차량의 이상으로 안전 운행을 위해 수리를 요청드립니다.' },
        { label: '차량 보험',
          title: '차량 보험 갱신 품의',
          body:  '1. 보험 갱신 목적\n   - 차량 보험 만료에 따른 갱신\n\n2. 보험 내역\n   - 차량번호: \n   - 보험사: \n   - 보험 기간: \n   - 보험료:          원\n\n3. 사유\n   차량 보험 만료로 갱신을 요청드립니다.' },
        { label: '유류비 집행',
          title: '차량 유류비 집행 품의',
          body:  '1. 집행 목적\n   - 월간 차량 운행에 따른 유류비 집행\n\n2. 집행 내역\n   - 대상 차량: \n   - 집행 기간: \n   - 집행 금액:          원\n\n3. 사유\n   이용자 이송 및 업무 운행에 소요된 유류비 집행을 요청드립니다.' },
    ],
    '행사프로그램': [
        { label: '나들이·외출',
          title: '이용자 나들이 행사 품의',
          body:  '1. 행사 목적\n   - 이용자 정서 함양 및 사회참여 증진\n\n2. 행사 개요\n   - 행사명: \n   - 일시: \n   - 장소: \n   - 대상: 이용자    명, 직원    명\n   - 예산:          원\n\n3. 세부 내용\n   ' },
        { label: '생일·기념행사',
          title: '이용자 생일 잔치 행사 품의',
          body:  '1. 행사 목적\n   - 이용자 생일 축하 및 정서적 지원\n\n2. 행사 개요\n   - 일시: \n   - 대상: 당월 생일자    명\n   - 예산:          원\n\n3. 세부 내용\n   ' },
        { label: '프로그램 운영',
          title: '이용자 프로그램 운영 품의',
          body:  '1. 목적\n   - 이용자 인지·신체 기능 유지 및 삶의 질 향상\n\n2. 프로그램 개요\n   - 프로그램명: \n   - 일시: \n   - 강사/기관: \n   - 예산:          원\n\n3. 세부 내용\n   ' },
    ],
    '교육연수': [
        { label: '직원 교육',
          title: '직원 교육 참가 품의',
          body:  '1. 교육 목적\n   - 직원 역량 강화 및 전문성 향상\n\n2. 교육 개요\n   - 교육명: \n   - 일시: \n   - 장소: \n   - 참석 인원:    명\n   - 교육비:          원\n   - 주관 기관: \n\n3. 교육 내용\n   ' },
        { label: '외부 연수',
          title: '직원 외부 연수 참가 품의',
          body:  '1. 연수 목적\n   - 직원 업무 역량 강화\n\n2. 연수 개요\n   - 연수명: \n   - 일시: \n   - 장소: \n   - 참석 인원:    명\n   - 연수비:          원\n\n3. 연수 내용\n   ' },
    ],
    '사유서': [
        { label: '법인전출금 계정 착오 정정',
          title: '법인전출금 송금 계정 착오 정정 사유서',
          body:  '작성일: 2026년     월    일\n작성자:       (직책: 회계담당 / 시설장)\n\n1. 착오 발생 개요\n   - 송금 일시: 2026년     월    일\n   - 송금 금액:          원\n   - 법인전출금 관련 (        명목)\n   - 원래 송금 계정: 장기요양통장 (      은행       계좌)\n   - 정정 계정: 잡수입통장 (      은행       계좌)\n\n2. 착오 사유\n   장기요양통장에서 송금 처리 후, 법인전출금은 잡수입통장에서 처리해야 하는 규정(또는 내부 회계 기준)을 착오로 인지하지 못하여 잘못 송금하였습니다.\n\n3. 정정 처리 내용\n   - 장기요양통장 출금분: 마이너스 지출결의서(또는 여입 처리)로 계정 정정\n   - 잡수입통장: 정정 지출결의서로 처리\n   - W4C(또는 희망이음) 시스템상 계정 조정 완료\n   - 첨부: 통장 거래내역, 기존 결의서 사본, 정정 결의서\n\n4. 재발 방지 대책\n   회계 담당자 및 시설장 대상 회계 교육 실시 및 통장별 지출 기준 재확인 등 내부 점검 강화\n\n위와 같이 착오 정정을 위한 사유를 보고하며, 양해 부탁드립니다.\n\n       사회복지법인(시설)' },
        { label: '지출 착오 정정',
          title: '지출 계정 착오 정정 사유서',
          body:  '작성일: 2026년     월    일\n작성자:       (직책:        )\n\n1. 착오 발생 개요\n   - 집행 일시: \n   - 집행 금액:          원\n   - 원래 집행 계정: \n   - 정정 계정: \n\n2. 착오 사유\n   \n\n3. 정정 처리 내용\n   - \n   - \n\n4. 재발 방지 대책\n   \n\n위와 같이 착오 정정을 위한 사유를 보고하며, 양해 부탁드립니다.' },
        { label: '지각·조퇴 사유',
          title: '지각·조퇴 사유서',
          body:  '작성일: 2026년     월    일\n작성자:       (소속:        )\n\n1. 일시: \n2. 사유:\n\n\n위와 같은 사유로 지각(조퇴)하였음을 보고드립니다.' },
        { label: '직접 입력', title: '사유서', body: '' },
    ],
    '경위서': [
        { label: '이용자 사고 경위',
          title: '이용자 사고 경위서',
          body:  '작성일: 2026년     월    일\n작성자:       (직책:        )\n\n1. 사고 개요\n   - 발생 일시: 2026년     월    일     요일     :     경\n   - 발생 장소: \n   - 관련 이용자:       (성명,      세)\n   - 사고 유형: 낙상 / 골절 / 상해 / 기타(      )\n\n2. 사고 경위\n   \n\n3. 조치 사항\n   - 초기 대응: \n   - 병원 진료: \n   - 보호자 연락: \n   - 치료 경과: \n\n4. 재발 방지 대책\n   \n\n위와 같이 이용자 사고 발생 경위를 보고드립니다.' },
        { label: '직원 업무상 과실',
          title: '업무상 과실 경위서',
          body:  '작성일: 2026년     월    일\n작성자:       (소속:        , 직책:        )\n\n1. 과실 개요\n   - 발생 일시: 2026년     월    일\n   - 발생 장소: \n   - 관련 내용: \n\n2. 과실 경위\n   \n\n3. 현재 상황 및 피해\n   \n\n4. 재발 방지 대책\n   \n\n위와 같이 업무상 과실 경위를 보고드리며, 향후 동일한 사례가 발생하지 않도록 주의하겠습니다.' },
        { label: '직원 업무불이행·다툼',
          title: '직원 업무불이행·다툼 경위서',
          body:  '1. 경위 개요\n   - 발생 일시: 2026년     월    일\n   - 발생 장소: \n   - 관련 직원:       (소속:      , 직책:      )\n   - 유형: 업무불이행 / 직원 간 다툼 / 기타(      )\n\n2. 구체적 경위\n\n\n\n\n\n\n\n\n\n3. 요청 사항 및 향후 계획\n\n\n위와 같이 경위를 보고드립니다.' },
        { label: '시설물 파손·고장',
          title: '시설물 파손 경위서',
          body:  '작성일: 2026년     월    일\n작성자:       (직책:        )\n\n1. 파손 개요\n   - 발견 일시: 2026년     월    일\n   - 파손 장소: \n   - 파손 물품: \n   - 파손 상태: \n\n2. 파손 경위\n   \n\n3. 조치 사항\n   - \n\n4. 필요 사항\n   - 수리·교체 비용:          원\n   \n\n위와 같이 시설물 파손 경위를 보고드립니다.' },
        { label: '고충 발생 경위',
          title: '고충 발생 경위서',
          body:  '1. 고충 개요\n   - 접수 일시: 2026년     월    일\n   - 고충 제기자:       (이용자 / 보호자 / 직원 / 기타)\n   - 고충 접수 경로: 전화 / 방문 / 면담 / 서면 / 기타\n\n2. 고충 내용\n\n\n\n\n3. 조치 결과 및 향후 계획\n\n\n위와 같이 고충 발생 경위를 보고드립니다.' },
        { label: '직접 입력', title: '경위서', body: '' },
    ],
    '위임장': [
        { label: 'SK텔레콤 일반전화 해지',
          title: 'SK텔레콤 일반전화 해지 위임장',
          body:  '1. SK텔레콤 일반전화 해지건' },
        { label: '통신서비스 해지/변경',
          title: '통신서비스 해지·변경 위임장',
          body:  '1.                    해지·변경건' },
        { label: '금융/행정 업무',
          title: '위임장',
          body:  '1.' },
        { label: '직접 입력', title: '위임장', body: '' },
    ],
    '기타': [
        { label: '직접 입력', title: '', body: '' },
    ],
};

// ── 양식 열기 ──────────────────────────────
function openGianser() {
    document.getElementById('rptStep1').style.display = 'none';
    document.getElementById('gianserSection').style.display = 'block';
    document.getElementById('gianserSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── 사업 선택 ────────────────────────────────
function selectGianserSvc(btn) {
    gianserService = btn.dataset.gsvc;
    document.querySelectorAll('.gianser-svc-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
}

// ── 목적별 세부 패널 ──────────────────────────
function openPurposePanel(category) {
    gianserCategory = category;
    if (category === '기타') {
        document.getElementById('gianserPurposePanel').style.display = 'none';
        document.getElementById('gianserTitle').value = '';
        document.getElementById('gianserBody').value  = '';
        document.getElementById('gianserTitle').focus();
        setGianserMode('text');
        return;
    }

    // 카테고리별 폼 모드 전환
    if (category === '물품구매') setGianserMode('purchase');
    else if (category === '위임장') setGianserMode('wiimjang');
    else setGianserMode('text');

    const templates = GIANSER_TEMPLATES[category];
    if (!templates) return;
    const items = document.getElementById('gianserPurposeItems');
    items.innerHTML = templates.map(t =>
        `<button class="gianser-sub-item-btn" onclick="applyGianserTemplate('${category}','${t.label}')">${t.label}</button>`
    ).join('');
    document.getElementById('gianserPurposePanel').style.display = 'block';
}

// ── 폼 모드 전환 ───────────────────────────────
function setGianserMode(mode) {
    gianserMode = mode;
    document.getElementById('gianserBodyWrap').style.display    = mode === 'text'       ? '' : 'none';
    document.getElementById('purchaseFormWrap').style.display   = mode === 'purchase'   ? '' : 'none';
    document.getElementById('wiimjangFormWrap').style.display   = mode === 'wiimjang'   ? '' : 'none';
    // 위임장 모드일 땐 제목 행 숨김
    const titleRow = document.getElementById('gianserTitle');
    if (titleRow) titleRow.closest('.form-group').style.display = mode === 'wiimjang'   ? 'none' : '';
}

function toggleWijReasonEtc() {
    const v = document.getElementById('wijReason').value;
    document.getElementById('wijReasonEtcWrap').style.display = v === '기타' ? '' : 'none';
}

function toggleWijRelationEtc() {
    const v = document.getElementById('wijRelation').value;
    document.getElementById('wijRelationEtcWrap').style.display = v === '기타' ? '' : 'none';
}

function applyGianserTemplate(category, label) {
    const tpl = (GIANSER_TEMPLATES[category] || []).find(t => t.label === label);
    if (!tpl) return;
    document.getElementById('gianserTitle').value = tpl.title;

    if (category === '물품구매') {
        // 템플릿 body에서 "구매 사유" 부분 추출
        const reasonMatch = tpl.body.match(/(?:구매|공사)\s*사유\n([\s\S]*?)$/);
        const reason = reasonMatch ? reasonMatch[1].replace(/^\s+/gm, '').trim() : '';
        document.getElementById('purchaseReason').value = reason;
        // 구매 내역 초기화 (빈 행 1개)
        document.getElementById('purchaseItemsTbody').innerHTML = '';
        purchaseRowId = 0;
        addPurchaseRow();
    } else if (category === '위임장') {
        // 위임자(본인) 값은 유지, 위임 내용만 채움
        document.getElementById('wijContent').value    = tpl.body;
        document.getElementById('wijAgentName').value  = '';
        document.getElementById('wijAgentBirth').value = '';
        document.getElementById('wijRelation').value   = '기타';
        toggleWijRelationEtc();
        document.getElementById('wijRelationEtc').value = '';
        document.getElementById('wijAgentAddr').value  = '';
        document.getElementById('wijAgentPhone').value = '';
    } else {
        document.getElementById('gianserBody').value = tpl.body;
    }
    document.getElementById('gianserTitle').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ── 구매 내역 행 관리 ──────────────────────────
function addPurchaseRow() {
    purchaseRowId++;
    const id = purchaseRowId;
    const tbody = document.getElementById('purchaseItemsTbody');
    const tr = document.createElement('tr');
    tr.dataset.id = id;
    tr.innerHTML = `
        <td class="text-center pur-row-no">${tbody.children.length + 1}</td>
        <td><input type="text" class="pur-cell-input" id="purItem_${id}" placeholder="품목명 입력"></td>
        <td><input type="number" class="pur-cell-input text-right" id="purQty_${id}"
                value="1" min="1" oninput="calcPurchaseRow(${id})"></td>
        <td><input type="text" class="pur-cell-input text-right" id="purPrice_${id}"
                placeholder="0" oninput="formatPurAmt(this);calcPurchaseRow(${id})"
                onfocus="clearPurZero(this)"></td>
        <td class="pur-row-total" id="purTotal_${id}">-</td>
        <td><input type="text" class="pur-cell-input" id="purNote_${id}" placeholder=""></td>
        <td><button type="button" class="btn-row-del" onclick="removePurchaseRow(${id})">
            <i class="fas fa-times"></i></button></td>`;
    tbody.appendChild(tr);
    updatePurchaseRowNums();
    calcPurchaseTotals();
}

function removePurchaseRow(id) {
    const tbody = document.getElementById('purchaseItemsTbody');
    const tr = tbody.querySelector(`tr[data-id="${id}"]`);
    if (tr) tbody.removeChild(tr);
    updatePurchaseRowNums();
    calcPurchaseTotals();
}

function updatePurchaseRowNums() {
    const rows = document.getElementById('purchaseItemsTbody')?.querySelectorAll('tr') || [];
    rows.forEach((tr, i) => {
        const no = tr.querySelector('.pur-row-no');
        if (no) no.textContent = i + 1;
    });
}

function formatPurAmt(el) {
    const raw = el.value.replace(/[^0-9]/g, '');
    if (raw === '') return;
    el.value = parseInt(raw, 10).toLocaleString('ko-KR');
}

function clearPurZero(el) {
    if (el.value.trim() === '0') el.value = '';
}

function purNum(s) {
    if (!s) return 0;
    return parseInt(String(s).replace(/,/g, ''), 10) || 0;
}

function calcPurchaseRow(id) {
    const qty   = parseInt(document.getElementById('purQty_'   + id)?.value || 0);
    const price = purNum(document.getElementById('purPrice_' + id)?.value);
    const total = qty * price;
    const el    = document.getElementById('purTotal_' + id);
    if (el) el.textContent = total > 0 ? total.toLocaleString('ko-KR') : '-';
    calcPurchaseTotals();
}

function calcPurchaseTotals() {
    const tbody = document.getElementById('purchaseItemsTbody');
    if (!tbody) return;
    let grand = 0;
    tbody.querySelectorAll('tr').forEach(tr => {
        const id    = tr.dataset.id;
        const qty   = parseInt(document.getElementById('purQty_'   + id)?.value || 0);
        const price = purNum(document.getElementById('purPrice_' + id)?.value);
        grand += qty * price;
    });
    const el = document.getElementById('purchaseTotalAmount');
    if (el) el.textContent = grand > 0 ? grand.toLocaleString('ko-KR') + '원' : '0원';
}

// ── 구매 내역 미리보기 HTML 구성 ───────────────
function buildPurchaseBodyHtml() {
    const reason = document.getElementById('purchaseReason')?.value || '';
    const tbody  = document.getElementById('purchaseItemsTbody');
    const rows   = tbody ? tbody.querySelectorAll('tr') : [];

    const items = [];
    rows.forEach(tr => {
        const id    = tr.dataset.id;
        const item  = document.getElementById('purItem_'  + id)?.value || '';
        const qty   = parseInt(document.getElementById('purQty_'   + id)?.value || 1);
        const price = purNum(document.getElementById('purPrice_' + id)?.value);
        const note  = document.getElementById('purNote_'  + id)?.value || '';
        if (item) items.push({ item, qty, price, note, total: qty * price });
    });
    const grandTotal = items.reduce((s, r) => s + r.total, 0);

    const reasonHtml = `
<div class="pur-preview-section">
    <div class="pur-preview-label">1. 구매 사유</div>
    <div class="pur-preview-reason">${escHtml(reason.trim()).replace(/\n/g, '<br>') || '&nbsp;'}</div>
</div>`;

    const tableRows = items.length > 0
        ? items.map((r, i) => `
<tr>
    <td class="text-center">${i + 1}</td>
    <td>${escHtml(r.item)}</td>
    <td class="text-center">${r.qty}</td>
    <td class="text-right">${r.price > 0 ? r.price.toLocaleString('ko-KR') : '-'}</td>
    <td class="text-right pur-amt-cell">${r.total > 0 ? r.total.toLocaleString('ko-KR') : '-'}</td>
    <td>${escHtml(r.note)}</td>
</tr>`).join('')
        : '<tr><td colspan="6" class="text-center" style="color:#94a3b8">내역 없음</td></tr>';

    const detailHtml = `
<div class="pur-preview-section" style="margin-top:0">
    <div class="pur-preview-label">2. 구매 내역</div>
    <table class="pur-preview-table">
        <thead>
            <tr>
                <th style="width:2rem">No.</th>
                <th>품목명</th>
                <th style="width:3rem">수량</th>
                <th style="width:5.5rem">단가 (원)</th>
                <th style="width:5.5rem">금액 (원)</th>
                <th style="width:5rem">비고</th>
            </tr>
        </thead>
        <tbody>${tableRows}</tbody>
        <tfoot>
            <tr>
                <td colspan="4" class="text-right pur-total-lbl-p">합&nbsp;&nbsp;계</td>
                <td class="text-right pur-total-val-p">${grandTotal > 0 ? grandTotal.toLocaleString('ko-KR') : '0'}</td>
                <td></td>
            </tr>
        </tfoot>
    </table>
</div>`;

    return reasonHtml + detailHtml;
}

// ── 첨부사진 핸들링 ──────────────────────────
function handleGianserPhotos(input) {
    Array.from(input.files).forEach(file => {
        const reader = new FileReader();
        reader.onload = e => {
            gianserPhotos.push({ dataUrl: e.target.result, name: file.name });
            renderGianserPhotoThumbs();
        };
        reader.readAsDataURL(file);
    });
    input.value = '';
}

function renderGianserPhotoThumbs() {
    document.getElementById('gianserPhotoPreview').innerHTML =
        gianserPhotos.map((p, i) => `
            <div class="gianser-photo-thumb">
                <img src="${p.dataUrl}" alt="${escHtml(p.name)}">
                <button class="del-photo" onclick="removeGianserPhoto(${i})">×</button>
            </div>`).join('');
}

function removeGianserPhoto(idx) {
    gianserPhotos.splice(idx, 1);
    renderGianserPhotoThumbs();
}

// ── 미리보기 생성 ─────────────────────────────
function previewGianser() {
    const svc     = gianserService;
    const pos     = document.getElementById('gianserPosition').value || '';
    const name    = document.getElementById('gianserName').value     || '';
    const date    = document.getElementById('gianserDate').value     || '';
    const title   = document.getElementById('gianserTitle').value    || '';
    const isVisit = (svc === '방문요양' || svc === '방문목욕');

    const esc = s => String(s)
        .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
        .replace(/\n/g,'<br>');

    // 물품구매 모드 vs 일반 텍스트 모드
    let bodyHtml;
    if (gianserMode === 'purchase') {
        bodyHtml = buildPurchaseBodyHtml();
    } else {
        bodyHtml = esc(document.getElementById('gianserBody').value || '');
    }

    // 결재 테이블 컬럼
    const cols = isVisit ? ['담당','원장'] : ['담당','국장','원장'];
    const thCols  = cols.map(c => `<th style="width:54px">${c}</th>`).join('');
    const tdCells = cols.map(() => `<td class="gianser-approval-sign"></td>`).join('');

    // 첨부사진 행
    const photoRow = gianserPhotos.length > 0 ? `
        <tr>
            <td class="gianser-lbl">첨 부 사 진</td>
            <td colspan="4" class="gianser-photo-cell">
                <div class="gianser-print-photos">
                    ${gianserPhotos.map(p => `<img src="${p.dataUrl}">`).join('')}
                </div>
            </td>
        </tr>` : '';

    const isSayuSeo   = gianserCategory === '사유서';
    const isWiimjang  = gianserCategory === '위임장';

    // ── 문서 제목 매핑 ──────────────────────────
    const DOC_TITLES = {
        '물품구매': '기 안 서',
        '시설보수': '기 안 서',
        '차량관련': '기 안 서',
        '행사프로그램': '기 안 서',
        '교육연수': '기 안 서',
        '사유서': '사 유 서',
        '경위서': '경 위 서',
        '위임장': '위 임 장',
        '기타': '기 안 서',
    };
    const docTitle = DOC_TITLES[gianserCategory] || '기 안 서';
    const docLabel = gianserCategory || '기안서';

    // ── 위임장 전용 렌더링 ────────────────────────
    if (isWiimjang) {
        const e = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        const donorName  = e(document.getElementById('wijDonorName').value);
        const donorBirth = e(document.getElementById('wijDonorBirth').value);
        const donorAddr  = e(document.getElementById('wijDonorAddr').value);
        const donorPhone = e(document.getElementById('wijDonorPhone').value);
        const reasonSel  = document.getElementById('wijReason').value;
        const reasonEtc  = e(document.getElementById('wijReasonEtc').value);
        const reason1    = reasonSel === '거동불편' ? '<span class="wij-check-on">①</span> 거동불편&nbsp;&nbsp;<span class="wij-check-off">②</span> 기타(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)'
                         : '<span class="wij-check-off">①</span> 거동불편&nbsp;&nbsp;<span class="wij-check-on">②</span> 기타( ' + reasonEtc + ' )';
        const contentRaw = document.getElementById('wijContent').value || '';
        const contentHtml= contentRaw.split('\n').map(l => '<div class="wij-content-line">' + e(l) + '</div>').join('');
        const agentName  = e(document.getElementById('wijAgentName').value);
        const agentBirth = e(document.getElementById('wijAgentBirth').value);
        const relSel     = document.getElementById('wijRelation').value;
        const relEtc     = e(document.getElementById('wijRelationEtc').value);
        const rel1 = relSel==='친족' ? '<span class="wij-check-on">①</span> 친족&nbsp;&nbsp;<span class="wij-check-off">②</span> 이웃&nbsp;&nbsp;<span class="wij-check-off">③</span>기타(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)'
                   : relSel==='이웃' ? '<span class="wij-check-off">①</span> 친족&nbsp;&nbsp;<span class="wij-check-on">②</span> 이웃&nbsp;&nbsp;<span class="wij-check-off">③</span>기타(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)'
                   : '<span class="wij-check-off">①</span> 친족&nbsp;&nbsp;<span class="wij-check-off">②</span> 이웃&nbsp;&nbsp;<span class="wij-check-on">③</span>기타( ' + relEtc + ' )';
        const agentAddr  = e(document.getElementById('wijAgentAddr').value);
        const agentPhone = e(document.getElementById('wijAgentPhone').value);
        const wijDate    = e(date);

        const html = `
    <div class="gianser-doc wij-doc">
        <div class="wij-byeolji">[별지 제34호 서식] &lt;개정 2020.12.29.&gt;</div>
        <table class="wij-main-table">
            <tbody>
                <tr>
                    <td colspan="4" class="wij-title-cell">위&nbsp;&nbsp;임&nbsp;&nbsp;장</td>
                </tr>
                <tr class="wij-group-row">
                    <td class="wij-group-lbl" rowspan="4">위임자<br>(본인)</td>
                    <td class="wij-lbl">성 명</td>
                    <td class="wij-val">${donorName}</td>
                    <td class="wij-val">생년월일&nbsp;&nbsp;${donorBirth}</td>
                </tr>
                <tr>
                    <td class="wij-lbl">주 소</td>
                    <td class="wij-val" colspan="2">${donorAddr}</td>
                </tr>
                <tr>
                    <td class="wij-lbl">전화번호</td>
                    <td class="wij-val" colspan="2">${donorPhone}</td>
                </tr>
                <tr>
                    <td class="wij-lbl">위임사유</td>
                    <td class="wij-val" colspan="2">${reason1}</td>
                </tr>
                <tr>
                    <td colspan="4" class="wij-content-cell">
                        <div class="wij-content-intro">위 위임자(본인)은 아래의 대리인에게</div>
                        ${contentHtml}
                        <div class="wij-content-tail">을 위임합니다.</div>
                    </td>
                </tr>
                <tr class="wij-group-row">
                    <td class="wij-group-lbl" rowspan="4">대 리 인</td>
                    <td class="wij-lbl">성 명</td>
                    <td class="wij-val">${agentName}</td>
                    <td class="wij-val">생년월일&nbsp;&nbsp;${agentBirth}</td>
                </tr>
                <tr>
                    <td class="wij-lbl">수급자와 관계</td>
                    <td class="wij-val" colspan="2">${rel1}</td>
                </tr>
                <tr>
                    <td class="wij-lbl">주 소</td>
                    <td class="wij-val" colspan="2">${agentAddr}</td>
                </tr>
                <tr>
                    <td class="wij-lbl">전화번호</td>
                    <td class="wij-val" colspan="2">${agentPhone}&nbsp;&nbsp;(휴대전화)</td>
                </tr>
                <tr>
                    <td colspan="4" class="wij-sign-cell">
                        <div class="wij-sign-date">${wijDate}</div>
                        <div class="wij-sign-name">본인 : ${donorName}&nbsp;&nbsp;(서명 또는 인)</div>
                    </td>
                </tr>
                <tr>
                    <td colspan="4" class="wij-note-cell">
                        <div>※ 첨부자료 : 본인 신분증 사본 1부,</div>
                        <div>※ 대리인(피위임자)의 신분증 확인</div>
                    </td>
                </tr>
            </tbody>
        </table>
    </div>`;

        document.getElementById('gianserPreviewArea').innerHTML = html;
        document.getElementById('gianserSection').style.display = 'none';
        document.getElementById('gianserPreviewSection').style.display = 'block';
        document.getElementById('gianserPreviewSection').scrollIntoView({ behavior: 'smooth' });
        return;
    }

    const html = `
    <div class="gianser-doc">
        <h1 class="gianser-doc-title">${docTitle}</h1>
        <div class="gianser-doc-top">
            <div class="gianser-doc-subtitle">아래와 같이 ${docLabel}를 제출합니다.</div>
            <table class="gianser-approval-table">
                <thead><tr><th style="width:22px;background:#e0e0e0"></th>${thCols}</tr></thead>
                <tbody><tr><td class="gianser-approval-lbl">결제</td>${tdCells}</tr></tbody>
            </table>
        </div>
        <table class="gianser-info-table">
            <tbody>
                <tr>
                    <td class="gianser-lbl">작 성 자</td>
                    <td class="gianser-sub-lbl">직책</td>
                    <td class="gianser-sub-val">${esc(pos)}</td>
                    <td class="gianser-sub-lbl">성명</td>
                    <td class="gianser-sub-val">${esc(name)}</td>
                </tr>
                <tr>
                    <td class="gianser-lbl">작 성 일 자</td>
                    <td colspan="4">${esc(date)}</td>
                </tr>
                <tr>
                    <td class="gianser-lbl">제&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;목</td>
                    <td colspan="4">${esc(title)}</td>
                </tr>
                <tr>
                    <td class="gianser-lbl">상 세 내 용</td>
                    <td colspan="4" class="gianser-body-cell${gianserMode === 'purchase' ? ' gianser-body-purchase' : ''}">${bodyHtml}</td>
                </tr>
                ${photoRow}
            </tbody>
        </table>
        <div class="gianser-doc-footer">
            <img src="/static/img/logo.svg" class="gianser-footer-logo" alt="☃️">
            <span class="gianser-footer-name">목련통합재가센터</span>
        </div>
    </div>`;

    document.getElementById('gianserPreviewArea').innerHTML = html;
    document.getElementById('gianserSection').style.display = 'none';
    document.getElementById('gianserPreviewSection').style.display = 'block';
    document.getElementById('gianserPreviewSection').scrollIntoView({ behavior: 'smooth' });
}

function backToGianserForm() {
    document.getElementById('gianserPreviewSection').style.display = 'none';
    document.getElementById('gianserSection').style.display = 'block';
}

// ══════════════════════════════════════════════════════════
//  양식 저장 / 버전 이력 관리
// ══════════════════════════════════════════════════════════

let _ghCurrentDocId  = null;  // 현재 편집 중인 문서 doc_id
let _ghCurrentDocVer = null;  // 현재 불러온 버전 번호

/** 현재 양식 폼 데이터를 객체로 수집 */
function _collectGianserForm() {
    const svc = gianserService;
    const form = {
        service:  svc,
        position: document.getElementById('gianserPosition')?.value || '',
        name:     document.getElementById('gianserName')?.value     || '',
        date:     document.getElementById('gianserDate')?.value     || '',
        title:    document.getElementById('gianserTitle')?.value    || '',
        mode:     gianserMode,
        category: gianserCategory,
    };
    if (gianserMode === 'purchase') {
        form.purchaseReason = document.getElementById('purchaseReason')?.value || '';
        const rows = [];
        document.getElementById('purchaseItemsTbody')?.querySelectorAll('tr').forEach(tr => {
            const id = tr.dataset.id;
            rows.push({
                item:  document.getElementById('purItem_'  + id)?.value || '',
                qty:   parseInt(document.getElementById('purQty_'   + id)?.value || 1),
                price: purNum(document.getElementById('purPrice_' + id)?.value),
                note:  document.getElementById('purNote_'  + id)?.value || '',
            });
        });
        form.purchaseItems = rows;
    } else {
        form.body = document.getElementById('gianserBody')?.value || '';
    }
    // 첨부사진은 용량이 크므로 dataUrl 포함 저장
    form.photos = gianserPhotos.map(p => ({ name: p.name, dataUrl: p.dataUrl }));
    return form;
}

/** 수집한 폼 데이터를 양식 폼에 복원 */
function _restoreGianserForm(form) {
    if (!form) return;
    // 사업 선택
    gianserService = form.service || '주간보호';
    document.querySelectorAll('.gianser-svc-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.gsvc === gianserService);
    });
    document.getElementById('gianserPosition').value = form.position || '';
    document.getElementById('gianserName').value     = form.name     || '';
    document.getElementById('gianserDate').value     = form.date     || '';
    document.getElementById('gianserTitle').value    = form.title    || '';

    const mode = form.mode || 'text';
    gianserCategory = form.category || '';
    setGianserMode(mode);
    if (mode === 'purchase') {
        document.getElementById('purchaseReason').value = form.purchaseReason || '';
        document.getElementById('purchaseItemsTbody').innerHTML = '';
        purchaseRowId = 0;
        (form.purchaseItems || []).forEach(item => {
            addPurchaseRow();
            const id = purchaseRowId;
            document.getElementById('purItem_'  + id).value = item.item  || '';
            document.getElementById('purQty_'   + id).value = item.qty   || 1;
            const priceEl = document.getElementById('purPrice_' + id);
            if (priceEl) {
                priceEl.value = item.price > 0 ? item.price.toLocaleString('ko-KR') : '';
            }
            document.getElementById('purNote_'  + id).value = item.note  || '';
            calcPurchaseRow(id);
        });
        calcPurchaseTotals();
    } else {
        document.getElementById('gianserBody').value = form.body || '';
    }
    gianserPhotos = (form.photos || []).map(p => ({ name: p.name, dataUrl: p.dataUrl }));
    renderGianserPhotoThumbs();
}

/** 저장 버튼 클릭 */
async function saveGianserDraft() {
    const btn = document.getElementById('btnSaveGianser');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> 저장 중…'; }

    const form = _collectGianserForm();
    const payload = { form };
    if (_ghCurrentDocId) payload.doc_id = _ghCurrentDocId;

    try {
        const res = await fetch('/api/gianser-drafts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error('서버 오류');
        const data = await res.json();
        _ghCurrentDocId  = data.doc_id;
        _ghCurrentDocVer = data.ver;
        _ghShowToast(`✅ Ver.${data.ver} 저장 완료 (${data.savedAt})`);
        if (btn) btn.innerHTML = `<i class="fas fa-save"></i> 저장됨 (Ver.${data.ver})`;
    } catch (e) {
        _ghShowToast('❌ 저장 실패: ' + e.message, true);
        if (btn) btn.innerHTML = '<i class="fas fa-save"></i> 저장하기';
    } finally {
        if (btn) btn.disabled = false;
    }
}

/** 저장 이력 모달 열기 */
async function openGianserHistory() {
    document.getElementById('gianserHistoryModal').style.display = 'flex';
    document.getElementById('ghDocList').style.display = 'block';
    document.getElementById('ghVersionPanel').style.display = 'none';
    await _ghLoadDocList();
}

function closeGianserHistoryDirect() {
    document.getElementById('gianserHistoryModal').style.display = 'none';
}

function closeGianserHistory(e) {
    if (e.target === document.getElementById('gianserHistoryModal')) {
        closeGianserHistoryDirect();
    }
}

/** 문서 목록 로드 */
async function _ghLoadDocList() {
    const container = document.getElementById('ghDocList');
    container.innerHTML = '<div class="gh-loading"><i class="fas fa-spinner fa-spin"></i> 불러오는 중…</div>';
    try {
        const res = await fetch('/api/gianser-drafts');
        const docs = await res.json();
        if (!docs.length) {
            container.innerHTML = '<div class="gh-empty">저장된 양식이 없습니다.</div>';
            return;
        }
        container.innerHTML = docs.map(d => `
            <div class="gh-doc-item ${_ghCurrentDocId === d.id ? 'gh-current' : ''}" data-id="${d.id}">
                <div class="gh-doc-info" onclick="ghOpenVersions('${d.id}', ${JSON.stringify(d.title).replace(/"/g, '&quot;')})">
                    <div class="gh-doc-title">${escHtml(d.title)}</div>
                    <div class="gh-doc-meta">
                        최초 저장: ${d.createdAt}
                        &nbsp;|&nbsp; 마지막 수정: ${d.updatedAt}
                        &nbsp;|&nbsp; 버전: <strong>${d.versions.length}</strong>개
                        &nbsp;|&nbsp; 저장자: <strong>${escHtml(d.versions[d.versions.length-1].savedBy || '-')}</strong>
                    </div>
                </div>
                <div class="gh-doc-actions">
                    <button class="btn btn-sm btn-primary" onclick="ghLoadLatest('${d.id}')">
                        <i class="fas fa-folder-open"></i> 불러오기
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="ghDeleteDoc('${d.id}')">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>`).join('');
    } catch (e) {
        container.innerHTML = `<div class="gh-empty">오류: ${e.message}</div>`;
    }
}

/** 특정 문서의 버전 목록 표시 */
async function ghOpenVersions(docId, title) {
    const panel = document.getElementById('ghVersionPanel');
    const list  = document.getElementById('ghVersionList');
    document.getElementById('ghVersionDocTitle').textContent = title;
    list.innerHTML = '<li class="gh-loading"><i class="fas fa-spinner fa-spin"></i></li>';
    document.getElementById('ghDocList').style.display = 'none';
    panel.style.display = 'block';

    try {
        const res = await fetch(`/api/gianser-drafts/${docId}`);
        const doc = await res.json();
        list.innerHTML = doc.versions.slice().reverse().map(v => `
            <li class="gh-ver-item">
                <div class="gh-ver-info">
                    <span class="gh-ver-badge">Ver.${v.ver}</span>
                    <span class="gh-ver-date">${v.savedAt}</span>
                    <span class="gh-ver-by">저장: ${escHtml(v.savedBy)}</span>
                </div>
                <div class="gh-ver-actions">
                    <button class="btn btn-sm btn-primary" onclick="ghLoadVersion('${docId}', ${v.ver})">
                        <i class="fas fa-upload"></i> 불러오기
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="ghDeleteVersion('${docId}', ${v.ver})">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </li>`).join('');
    } catch (e) {
        list.innerHTML = `<li class="gh-empty">오류: ${e.message}</li>`;
    }
}

function ghBackToDocList() {
    document.getElementById('ghVersionPanel').style.display = 'none';
    document.getElementById('ghDocList').style.display = 'block';
}

/** 최신 버전 불러오기 */
async function ghLoadLatest(docId) {
    try {
        const res = await fetch(`/api/gianser-drafts/${docId}`);
        const doc = await res.json();
        if (!doc.versions || !doc.versions.length) return;
        const latest = doc.versions[doc.versions.length - 1];
        _ghApplyVersion(docId, latest);
    } catch (e) {
        alert('불러오기 실패: ' + e.message);
    }
}

/** 특정 버전 불러오기 */
async function ghLoadVersion(docId, ver) {
    try {
        const res = await fetch(`/api/gianser-drafts/${docId}/versions/${ver}`);
        const v = await res.json();
        _ghApplyVersion(docId, v);
    } catch (e) {
        alert('불러오기 실패: ' + e.message);
    }
}

function _ghApplyVersion(docId, v) {
    _restoreGianserForm(v.form);
    _ghCurrentDocId  = docId;
    _ghCurrentDocVer = v.ver;
    closeGianserHistoryDirect();
    // 미리보기 섹션 숨기고 폼으로 이동
    document.getElementById('gianserPreviewSection').style.display = 'none';
    document.getElementById('gianserSection').style.display = 'block';
    document.getElementById('gianserSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const btn = document.getElementById('btnSaveGianser');
    if (btn) btn.innerHTML = `<i class="fas fa-save"></i> 저장하기 (Ver.${v.ver} 불러옴)`;
    _ghShowToast(`📂 Ver.${v.ver} 불러오기 완료`);
}

/** 문서 전체 삭제 */
async function ghDeleteDoc(docId) {
    if (!confirm('이 양식(전체 이력 포함)를 삭제하시겠습니까?')) return;
    await fetch(`/api/gianser-drafts/${docId}`, { method: 'DELETE' });
    if (_ghCurrentDocId === docId) { _ghCurrentDocId = null; _ghCurrentDocVer = null; }
    await _ghLoadDocList();
}

/** 특정 버전 삭제 */
async function ghDeleteVersion(docId, ver) {
    if (!confirm(`Ver.${ver}을 삭제하시겠습니까?`)) return;
    await fetch(`/api/gianser-drafts/${docId}/versions/${ver}`, { method: 'DELETE' });
    await ghOpenVersions(docId, document.getElementById('ghVersionDocTitle').textContent);
}

/** 토스트 메시지 */
function _ghShowToast(msg, isError = false) {
    const el = document.getElementById('ghSaveToast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'gh-save-toast' + (isError ? ' gh-toast-error' : '');
    el.style.display = 'block';
    clearTimeout(el._timer);
    el._timer = setTimeout(() => { el.style.display = 'none'; }, 3000);
}

/* ═══════════════════════════════════════════════════════
   사업계획서 모듈 (2025 PDF 기준 전면 업그레이드)
   ─────────────────────────────────────────────────────── */

// ── 기관 연혁 기본 데이터
const BP_DEFAULT_TEAMWORK = [
    ['운영지원팀', '인사·급여·회계·구매·노무·시설·기획·문서 및 행정관리·위생(세탁·청소)·감사 및 개인정보보호·대외협력 및 지원·장기요양급여비용청구·차량운행 관리'],
    ['복지팀', '수급자 서비스 기획·사회복지 프로그램 개발 및 운영·수급자 모집/상담/사례관리·자원봉사자/후원자 모집 및 실습생 관리·홈페이지 운영 및 홍보'],
    ['요양팀', '요양서비스 제공 계획·신체활동 지원 및 심신기능 유지·향상·장기요양급여 제공 및 기록관리'],
    ['간호팀', '간호 계획 및 관리·건강관리/투약/욕창관리·장기요양급여 관리 및 실습생 관리'],
    ['영양팀', '식단 계획 및 영양관리·조리·배식 관리·식품위생 및 안전관리·수급자 개인별 식이 관리·식자재 구매 및 재고관리'],
    ['시설지원팀', '시설물 유지·보수 및 안전점검·소방·전기·가스 등 설비 관리·청소 및 환경미화 관리·차량운행 및 배차 관리·비품 구매 및 자산 관리'],
];

const BP_DEFAULT_HISTORY = [
    { year: '2017년', desc: '노인장기요양보험 장기요양기관 지정(정원35명)\n거제대학교 산학협력가족기관 교류협약서 체결' },
    { year: '2018년', desc: '사회복지자원봉사 관리센터 지정, 운영위원회 발족, 사회복무기관 지정' },
    { year: '2019년', desc: '요양보호사교육원 실습연계 계약, 정원(50명) 증원' },
    { year: '2020년', desc: '주간보호센터를 통합재가센터로 변경' },
    { year: '2021년', desc: '시설명 목련통합재가센터로 변경' },
    { year: '2022년', desc: '재활장비 설치' },
    { year: '2024년', desc: '방문목욕차량 구매, 방문목욕사업 실시' },
];

// ── 연간 업무일정 기본 데이터 (2025 PDF 기준)
const BP_DEFAULT_SCHEDULE = [
    { name: '직원회의',                 months: [1,2,3,4,5,6,7,8,9,10,11,12], note: '매월' },
    { name: '가족과의 소통',             months: [1,2,3,4,5,6,7,8,9,10,11,12], note: '매월' },
    { name: '급여제공계획수립',           months: [],                            note: '신규(급여개시일)' },
    { name: '급여제공결과평가',           months: [],                            note: '신규(6개월 경과 후)' },
    { name: '복지포상',                  months: [1,4,7,10],                    note: '분기' },
    { name: '직원교육(소화·경보설비)',    months: [2,8],                         note: '반기' },
    { name: '직원교육(노인인권·인권침해)', months: [],                            note: '연1회' },
    { name: '직원교육(운영규정·급여제공지침)', months: [],                        note: '연1회' },
    { name: '건강검진',                  months: [],                             note: '연1회' },
    { name: '보호자 회의',               months: [3,9],                          note: '반기' },
    { name: '재난상황 훈련',             months: [3,9],                          note: '반기' },
    { name: '프로그램 의견수렴',         months: [3,9],                          note: '반기' },
    { name: '감염관리 전문소독',         months: [1,4,7,10],                     note: '분기' },
    { name: '시설점검',                  months: [1,2,3,4,5,6,7,8,9,10,11,12],  note: '매월' },
    { name: '수급자 상담관리',           months: [2,5,8,11],                     note: '분기' },
    { name: '사례회의',                  months: [2,5,8,11],                     note: '분기' },
    { name: '약품점검',                  months: [2,5,8,11],                     note: '분기' },
    { name: '자원봉사관리',             months: [1,2,3,4,5,6,7,8,9,10,11,12],   note: '주' },
    { name: '식품위생 소독',             months: [1,2,3,4,5,6,7,8,9,10,11,12],  note: '주' },
];

// ── 일일 업무일정 기본 데이터
const BP_DEFAULT_DAILY_SCHEDULE = [
    { time: '08:00-09:30', content: '오전 이동서비스', note: '일정확인' },
    { time: '09:30-10:00', content: '출석확인, 간식제공', note: '미이용확인' },
    { time: '10:00-10:30', content: '기본 건강체크', note: '' },
    { time: '10:30-12:00', content: '오전 프로그램 제공', note: '신체활동, 인지활동형' },
    { time: '12:00-13:00', content: '점심식사 및 개인위생', note: '' },
    { time: '13:00-14:00', content: '개인활동', note: '음악, 영화감상' },
    { time: '14:00-15:30', content: '오후 프로그램 제공', note: '' },
    { time: '15:30-16:00', content: '간식제공', note: '' },
    { time: '16:00-16:30', content: '1차 이동서비스', note: '' },
    { time: '16:30-17:00', content: '자유시간', note: '' },
];

// ── 직원복지사업 기본 데이터
const BP_DEFAULT_WELFARE = [
    { name: '사회보험 가입 및 퇴직금 적립', content: '직원 입사 시 5대보험 가입 및 퇴직금 적립', period: '발생시', target: '전직원' },
    { name: '평가 가산금 처우개선 활용',    content: '',                                      period: '발생시', target: '전직원' },
    { name: '고충처리',                    content: '',                                      period: '수시',   target: '전직원' },
    { name: '명절 선물(설, 추석)',          content: '',                                      period: '연2회',  target: '전직원' },
    { name: '직원 상해보험 가입',           content: '',                                      period: '연1회',  target: '전직원' },
    { name: '우수사원 상패 및 포상금',      content: '',                                      period: '연1회',  target: '해당직원' },
    { name: '상여금(설, 추석)',             content: '',                                      period: '연2회',  target: '전직원' },
    { name: '휴가비',                      content: '',                                      period: '연1회',  target: '전직원' },
    { name: '직원 생일 축하금',            content: '',                                      period: '월1회',  target: '전직원' },
];

// ── 기관운영 사업계획
const BP_DEFAULT_ORG_PLAN = [
    { type: '입소사업', name: '노인복지법 및 장기요양보험법에 근거한 입소조치', content: '입소 전후: 입소자 및 보호자 정보 확인\n입소시: 입소시 제출서류 확인, 욕구사정 및 급여제공계획 수립, 지자체 및 공단에 입소보고\n입소 후: 시설 라운딩 및 안내, 직원 인사 등', period: '수시' },
];

// ── 전문성 향상 교육사업
const BP_DEFAULT_EDU_PLAN = [
    { type: '전문성제고교육', name: '신규직원교육',        content: '신규 직원을 대상으로 운영규정, 급여제공지침, 담당업무내용 교육', period: '입사 후 14일 이내' },
    { type: '전문성제고교육', name: '급여제공지침교육',     content: '전 직원을 대상으로 급여제공지침 9개 항목 교육', period: '연 1회' },
    { type: '전문성제고교육', name: '노인인권보호지침교육', content: '전직원을 대상으로 노인인권 및 학대예방교육 실시', period: '연 1회' },
    { type: '전문성제고교육', name: '역량강화 교육',        content: '시설장 및 직원을 대상으로 장기요양급여 제공기준 및 급여비용산정방법에 해당하는 교육 실시', period: '연1회' },
    { type: '전문성제고교육', name: '보수교육',             content: '전문직종(사회복지사, 간호조무사) 보수교육 실시', period: '연1회' },
    { type: '법정의무교육',   name: '노인인권교육',         content: '전직원을 대상으로 4시간 이상의 교육 실시', period: '연1회' },
    { type: '법정의무교육',   name: '노인학대 신고의무자교육', content: '전직원을 대상으로 1시간 이상 교육', period: '연1회' },
    { type: '법정의무교육',   name: '직장 내 성희롱 예방교육', content: '전직원을 대상으로 1시간 이상 교육', period: '연1회' },
    { type: '법정의무교육',   name: '직장 내 장애인 인식개선교육', content: '전직원을 대상으로 1시간 이상 교육', period: '연1회' },
    { type: '법정의무교육',   name: '직장 내 괴롭힘 예방교육', content: '전직원을 대상으로 교육 실시', period: '연1회' },
    { type: '안전교육',       name: '재난상황 대응훈련',    content: '전직원과 어르신을 대상으로 소방서와 합동으로 재난상황 대응훈련 실시', period: '반기1회' },
    { type: '안전교육',       name: '소화 및 경보설비 사용방법 교육', content: '전직원 재난상황 소화설비 및 경보설비 위치파악, 소화설비 작동방법 교육', period: '반기1회' },
];

// ── 환경 및 안전관리사업
const BP_DEFAULT_ENV_PLAN = [
    { type: '시설안전관리', name: '소화설비관리',  content: '소화설비 및 경보설비 점검(소화기, 스프링클러, 자동화재탐지설비)\n소방시설 작동기능점검(전문업체)', period: '월 1회' },
    { type: '시설안전관리', name: '화재안전관리',  content: '화재 위험요인제거(가스·라이터 등 가연·인화·발화·폭발성 물질)', period: '수시' },
    { type: '시설안전관리', name: '승강기안전관리', content: '승강기안전점검 노후 부품 교체 및 유지보수', period: '월 1회' },
    { type: '시설안전관리', name: '각종 보험가입', content: '배상책임보험, 화재보험, 가스보험, 자동차보험 등', period: '연 1회' },
    { type: '시설안전관리', name: '방역관리',      content: '전문업체를 통한 방역 관리', period: '분기1회' },
    { type: '시설안전관리', name: '실내환경개선',  content: '시설 도배, 바닥, 적정 온습도 유지, 낙상예방 안전장치(안전손잡이, 미끄럼방지 처리, 문턱제거)', period: '수시' },
    { type: '시설안전관리', name: '노후장비 교체', content: '생활실 TV, 의자, 컴퓨터 등 노후 비품 교체', period: '수시' },
    { type: '시설안전관리', name: '운영위원회',    content: '운영위원회 개최를 통해 수급자 또는 보호자의 요구사항과 불만사항을 청취하고 적절한 조치', period: '분기1회' },
];

// ── 의료재활사업
const BP_DEFAULT_MED_PLAN = [
    { type: '건강관리사업', name: '건강상태파악',       content: '활력증후측정(주5회), 혈당체크(주1회), 체중체크(월2회), 배변체크(매일), 건강평가(월1회)', period: '정기' },
    { type: '건강관리사업', name: '건강검진',           content: '전체 입소자 건강검진(결핵검진포함)\n전직원 건강검진', period: '연 1회' },
    { type: '건강관리사업', name: '투약간호 및 약품관리', content: '처방에 따라(방법, 용량, 시간 등) 투약\n의약품의 유효기한 및 보관 상태 점검\n약품 취급방법에 따라 약품보관 및 약품 보관함 잠금', period: '매일' },
    { type: '응급상황대응 및 감염관리', name: '응급상황 대응', content: '응급벨 설치 및 관리, 작동여부 수시점검\n응급상황 대응교육(낙상, 지릭, 경련, 화상, 심정지 등)', period: '수시' },
    { type: '응급상황대응 및 감염관리', name: '예방접종', content: '전직원 및 전체 입소자를 대상으로 독감 등 감염병 예방을 위한 접종 실시', period: '연 1회' },
    { type: '응급상황대응 및 감염관리', name: '간호비품 관리', content: '간호비품의 소독여부와 보관 및 상태관리 확인\n의약품의 유효기한 및 보관 상태 점검', period: '수시' },
    { type: '재활사업',   name: '근골격계 예방 및 관리', content: '전직원 및 어르신 아침체조를 통한 근골격계 예방 및 관리', period: '매일' },
    { type: '재활사업',   name: '장비 보강 및 소모품 구입', content: '전기핫팩, 손목보호대, 허리보호대, 보행보조재활전문장비', period: '수시' },
];

// ── 급식위생사업
const BP_DEFAULT_FOOD_PLAN = [
    { type: '영양급식사업', name: '급식관리',     content: '보건소에서 제공하는 식단표 참고하여 1일 3회의 식사 및 2회 간식 식단표 작성\n입소자 건강상태에 따른 식사준비(일반식, 죽식 등)', period: '주5회' },
    { type: '영양급식사업', name: '간식관리',     content: '어르신들의 기호와 영양을 고려하여 부족한 영양소 섭취와 다양한 먹거리로 인한 즐거움을 드림(떡, 카스텔라, 단호박, 식혜, 팥죽, 고구마, 찐감자 등)', period: '일 2회' },
    { type: '영양급식사업', name: '영양케어 관리', content: '어르신케어의 투명화를 위한 블로그를 통한 정보전달과 섭취량조사로 개인별 맞춤 영양서비스 제공', period: '수시' },
    { type: '영양급식사업', name: '보존식 관리',  content: '매회 1인분 분량을 전용용기에 담아 섭씨 영하 18도이하에서 144시간 보존 후 폐기', period: '매일' },
    { type: '위생관리사업', name: '위생관리',     content: '조리실 위생점검(매일), 조리실 청소 및 집기류 소독(매일), 조리실 직원 위생교육(월1회)', period: '매일' },
    { type: '위생관리사업', name: '정수기관리',   content: '외부업체를 통한 식수 수질 검사', period: '월 1회' },
];

// ── 프로그램 사업
const BP_DEFAULT_PROG_PLAN = [
    { type: '정서지원', name: '예배',       content: '목표: 심리적 안정과 종교 활동 욕구 해소\n기대효과: 기본적인 여가 활동 효과와 심신의 안정', period: '월 4회' },
    { type: '정서지원', name: '산책',       content: '목표: 야외활동을 통한 정서 환기\n기대효과: 지루함 해소, 스트레스 및 우울감 감소', period: '일 2회' },
    { type: '정서지원', name: '웃음치료',   content: '목표: 웃음을 통한 정서적 안정과 건강증진\n기대효과: 우울감, 불안감, 스트레스 등 심리적 증상 완화', period: '월 1회' },
    { type: '정서지원', name: '노래자랑',   content: '목표: 자기 표현력의 향상 및 기억력의 증진\n기대효과: 과거회상으로 정서적 안정과 우울감 감소', period: '월 2회' },
    { type: '청결위생', name: '이미용봉사', content: '목표: 청결과 위생관리를 돕고, 자존감 향상\n기대효과: 청결과 위생관리 개선으로 건강한 생활 유지', period: '월 2회' },
    { type: '인지활동형', name: '규칙게임', content: '목표: 인지기능 향상 및 치매예방', period: '월 4회' },
    { type: '인지활동형', name: '수공예 활동', content: '목표: 작품을 만들며 성취감을 느끼고 소근육 유지와 뇌 자극\n기대효과: 다양한 재료와 도구를 사용하여 집중력, 기억력 문제해결력 등의 인지기능 자극', period: '월 4회' },
    { type: '인지활동형', name: '회상활동', content: '목표: 과거 회상을 통한 잔존기능의 유지, 인지기능 향상\n기대효과: 과거 경험과 추억을 회상하며 기억력과 인지기능 향상', period: '월 4회' },
    { type: '사회적응', name: '시장나들이', content: '목표: 고독감과 소외감 해소 및 삶의 질 향상', period: '연 2회' },
    { type: '기능회복', name: '안위 프로그램', content: '목표: 신체적, 정신적 기능 유지 및 향상\n기대효과: 온열팩, 안마기 등을 이용해 혈액순환, 근육이완 정서적 안정감 증진', period: '월 8회' },
    { type: '요리',   name: '요리 프로그램', content: '목표: 일상생활회복 및 사회성욕구 충족\n기대효과: 요리 활동을 통한 손의 민첩성 및 치매예방', period: '월 1회' },
    { type: '외부강사', name: '생활체조외부강사', content: '목표: 신체적 건강, 인지기능향상 및 치매예방\n기대효과: 근력, 유연성, 균형감 향상과 우울감, 불안감 감소, 인지기능 개선', period: '월 4회' },
    { type: '외부강사', name: '미술전문강사',     content: '목표: 정서적 안정감 향상\n기대효과: 우울감 표출과 정서적 안정감 강화, 상호작용을 통한 사회성 및 치매예방', period: '월 4회' },
    { type: '가족프로그램', name: '생신잔치',    content: '목표: 정서적인 안정과 쾌유함을 얻게 함\n기대효과: 시간 및 계절의 인지력이 저하됨을 해소함', period: '월 1회' },
    { type: '가족프로그램', name: '보호자 간담회', content: '목표: 보호자들과 정기적인 만남을 통한 상호이해\n기대효과: 격리감을 감소시키고 사회화를 증가', period: '연 2회' },
    { type: '가족프로그램', name: '야외나들이',  content: '목표: 심리적 안정감 및 활력증진, 우울감 및 스트레스 감소\n기대효과: 제한된 공간에서의 우울함 및 무기력함 극복', period: '연 2회' },
];

// ── 프로그램 예산
const BP_DEFAULT_PROG_BUDGET = [
    { col1: '인지활동',   col2: '외부강사료*(주3회)\n50,000*3*4.3*12', col4: '' },
    { col1: '신체활동',   col2: '외부강사료*(주3회)\n50,000*3*4.3*12', col4: '' },
    { col1: '가족지지',   col2: '생신잔치 준비\n100,000*12',      col4: '' },
    { col1: '가족내방참여', col2: '공연소품 및 보호자 다과 준비 및 선물\n750,000*2', col4: '' },
    { col1: '사회적응',   col2: '외부나들이\n500,000*2',       col4: '' },
    { col1: '프로그램교재', col2: '프로그램 교재 및 교구 구입\n100,000*12', col4: '' },
];

// ── 교육 예산
const BP_DEFAULT_EDU_BUDGET = [
    { col1: '역량교육', col2: '상반기', col3: 'ICT 활용 전산 교육', col4: '40,000' },
    { col1: '역량교육', col2: '상시',   col3: '기타 역량 교육',     col4: '무료' },
];

// ── 복지(포상) 예산
const BP_DEFAULT_WEL_BUDGET = [
    { col1: '직원포상',       col2: '반기',    col3: '우수직원 상장 및 상품',               col4: '' },
    { col1: '생일축하금',     col2: '생일날',  col3: '5만원 상담의 생일축하 간식\n5만원 생일축하 상품권', col4: '1,120,000' },
    { col1: '독감예방주사접종', col2: '10~11월', col3: '독감예방주사접종비용',              col4: '140,000' },
    { col1: '단합회',         col2: '연중',    col3: '단체회식',                            col4: '1,750,000' },
    { col1: '근무복',         col2: '5~10월', col3: '요양보호사 근무복, 사무실직원 조끼, 간호사 근무복 등', col4: '' },
];

// ── 환경사업 예산
const BP_DEFAULT_ENV_BUDGET = [
    { col1: '환경개선', col2: '상반기', col3: '프로그램실 장판 교체',                                          col4: '2,000,000' },
    { col1: '환경개선', col2: '하반기', col3: '낡고 지저분한 기관의 벽지를 깨끗하고 정서적 안정적인 색으로 도배', col4: '1,000,000' },
    { col1: '전문소독', col2: '상반기', col3: '전문소독업체 계약을 통해 전문소독 실시',                          col4: '600,000' },
];

// ── 총 사업예산 (고정 테이블)
const BP_DEFAULT_TOTAL_BUDGET = [
    { label: '총계',    v2: '2,204,670', v3: '2,207,670', diff: '3,000' },
    { label: '주간보호', v2: '1,214,170', v3: '1,217,170', diff: '3,000' },
    { label: '방문요양', v2: '859,730',   v3: '859,730',   diff: '-' },
    { label: '방문목욕', v2: '130,770',   v3: '130,770',   diff: '-' },
];

// ── 기관현황 (가로형)
const BP_DEFAULT_FAC_STATUS = [
    { label: '이용자 10명 이상', c1: '○', c2: '○', c3: '○', c4: '', c5: '', c6: '' },
];

function bpFacStatusRowHTML(label, c1, c2, c3, c4, c5, c6) {
    return `<tr>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(label)}"></td>
        <td><input type="text" class="form-control form-control-sm" style="text-align:center" value="${_bpEsc(c1)}"></td>
        <td><input type="text" class="form-control form-control-sm" style="text-align:center" value="${_bpEsc(c2)}"></td>
        <td><input type="text" class="form-control form-control-sm" style="text-align:center" value="${_bpEsc(c3)}"></td>
        <td><input type="text" class="form-control form-control-sm" style="text-align:center" value="${_bpEsc(c4)}"></td>
        <td><input type="text" class="form-control form-control-sm" style="text-align:center" value="${_bpEsc(c5)}"></td>
        <td><input type="text" class="form-control form-control-sm" style="text-align:center" value="${_bpEsc(c6)}"></td>
        <td><button type="button" class="bp-del-row-btn" onclick="this.closest('tr').remove()" title="삭제"><i class="fas fa-times"></i></button></td>
    </tr>`;
}

function bpAddFacStatusRow() {
    document.getElementById('bpFacStatusTbody')?.insertAdjacentHTML('beforeend', bpFacStatusRowHTML('', '', '', '', '', '', ''));
}

function bpInitFacStatus() {
    const tbody = document.getElementById('bpFacStatusTbody');
    if (!tbody || tbody.children.length > 0) return;
    BP_DEFAULT_FAC_STATUS.forEach(r => tbody.insertAdjacentHTML('beforeend', bpFacStatusRowHTML(r.label, r.c1, r.c2, r.c3, r.c4, r.c5, r.c6)));
}

// ── 시설규모 및 설비현황
const BP_DEFAULT_FAC_SCALE = [
    { section: '전체', m2: '', pyung: '', equip: '' },
    { section: '지하', m2: '', pyung: '', equip: '' },
    { section: '1층', m2: '', pyung: '', equip: '' },
    { section: '2층', m2: '', pyung: '', equip: '' },
];

function bpFacScaleRowHTML(section, m2, pyung, equip) {
    return `<tr>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(section)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(m2)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(pyung)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(equip)}"></td>
        <td><button type="button" class="bp-del-row-btn" onclick="this.closest('tr').remove()" title="삭제"><i class="fas fa-times"></i></button></td>
    </tr>`;
}

function bpAddFacScaleRow() {
    document.getElementById('bpFacScaleTbody')?.insertAdjacentHTML('beforeend', bpFacScaleRowHTML('', '', '', ''));
}

function bpInitFacScale() {
    const tbody = document.getElementById('bpFacScaleTbody');
    if (!tbody || tbody.children.length > 0) return;
    BP_DEFAULT_FAC_SCALE.forEach(r => tbody.insertAdjacentHTML('beforeend', bpFacScaleRowHTML(r.section, r.m2, r.pyung, r.equip)));
}

// ── ESC 유틸
const _bpEsc = s => (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

// ── 조직도 트리 파서 & 렌더러 ─────────────────────────
function bpParseOrgChart(text) {
    const lines = text.split('\n').filter(l => l.trim());
    if (!lines.length) return [];
    const stack = [{ level: -1, children: [] }];
    let nodeIdx = 0;
    lines.forEach(line => {
        let depth = 0;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '│' || ch === ' ') { depth += 0.5; continue; }
            if (ch === '├' || ch === '└') { depth += 0.5; break; }
            break;
        }
        depth = Math.round(depth);
        let text = line.replace(/^[│├└─\s]+/, '').trim();
        if (!text) return;
        let side = false;
        if (text.startsWith('>>')) {
            side = true;
            text = text.substring(2).trim();
        }
        const node = { text, children: [], side, _idx: nodeIdx++ };
        while (stack.length > 1 && stack[stack.length-1].level >= depth) {
            stack.pop();
        }
        const parent = stack[stack.length-1];
        parent.children.push(node);
        stack.push({ level: depth, children: node.children });
    });
    return stack[0].children;
}

function bpBuildOrgChartHTML(nodes, isPrint) {
    if (!nodes || !nodes.length) return '<div style="color:#9ca3af;font-size:.8rem;padding:1rem">조직도 데이터가 없습니다.</div>';
    const cls = isPrint ? 'bp-oc-print' : '';
    const positions = window._bpNodePositions || {};
    const hasPositions = Object.keys(positions).length > 0;
    
    // 모든 노드를 flat 배열로 수집 (React Flow ID와 매칭)
    const flatNodes = [];
    function collectFlat(n, parentId) {
        const id = 'n' + n._idx;
        flatNodes.push({ id, node: n, parentId });
        if (n.children) n.children.forEach(c => collectFlat(c, id));
    }
    nodes.forEach(n => collectFlat(n, null));
    
    // React Flow 위치가 있으면 절대 위치 기반 렌더링
    if (hasPositions) {
        // 경계 상자 계산 (노드별 실제 크기 사용)
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        flatNodes.forEach(({ id, node }) => {
            const pos = positions[id];
            if (pos) {
                const nw = pos.w || 100;
                const nh = pos.h || 36;
                minX = Math.min(minX, pos.x);
                minY = Math.min(minY, pos.y);
                maxX = Math.max(maxX, pos.x + nw);
                maxY = Math.max(maxY, pos.y + nh);
            }
        });
        const offsetX = minX !== Infinity ? -minX + 20 : 0;
        const offsetY = minY !== Infinity ? -minY + 10 : 0;
        const totalW = maxX - minX + 40;
        const totalH = maxY - minY + 20;
        
        // 노드별 subText 여부 추적 (엣지 계산용)
        const nodeSubMap = {};
        const nodeHTMLs = flatNodes.map(({ id, node }) => {
            const pos = positions[id] || { x: 0, y: 0 };
            const nw = pos.w || 100;
            const nh = pos.h || 36;
            const dashIdx = node.text.indexOf('—');
            const mainText = dashIdx > -1 ? node.text.substring(0, dashIdx).trim() : node.text;
            const subText = dashIdx > -1 ? node.text.substring(dashIdx + 1).trim() : '';
            const hasSub = !!subText;
            const subH = hasSub ? 14 : 0;
            const boxH = nh + subH;
            nodeSubMap[id] = boxH;
            const isRoot = node._idx === 0;
            const sideCls = node.side ? ' bp-oc-side' : '';
            // ReactFlow와 일치하는 인라인 스타일 (max-width 포함하여 CSS 제한 무시)
            const boxStyle = isRoot
                ? `background:#1e4d8c;color:#fff;border:2px solid #1e4d8c;border-radius:6px;padding:6px 10px;font-size:11px;font-weight:700;text-align:center;width:${nw}px;max-width:${nw}px;min-height:${nh}px;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;`
                : node.side
                    ? `background:#fffbeb;color:#92400e;border:2px dashed #d97706;border-radius:6px;padding:4px 8px;font-size:10px;font-weight:600;text-align:center;width:${nw}px;max-width:${nw}px;min-height:${nh}px;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;`
                    : `background:#fff;color:#1e4d8c;border:2px solid #1e4d8c;border-radius:6px;padding:${subText ? '4px 8px' : '6px 10px'};font-size:${subText ? '10px' : '11px'};font-weight:${subText ? '600' : '700'};text-align:center;width:${nw}px;max-width:${nw}px;min-height:${nh}px;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;`;
            const subStyle = `font-size:9px;color:#6b7280;font-weight:400;margin-top:1px;`;
            
            return `<div class="bp-oc-node${sideCls}" style="position:absolute;left:${pos.x + offsetX}px;top:${pos.y + offsetY}px;">
                <div class="bp-oc-node-box${isRoot ? ' bp-oc-root' : ''}" style="${boxStyle}">${_bpEsc(mainText)}${subText ? `<div class="bp-oc-node-sub" style="${subStyle}">${_bpEsc(subText)}</div>` : ''}</div>
            </div>`;
        });
        
        // 엣지(연결선) 그리기 - 노드별 실제 크기 사용 (subText 포함)
        const edgeSVGs = [];
        flatNodes.forEach(({ id, parentId }) => {
            if (!parentId) return;
            const from = positions[parentId];
            const to = positions[id];
            if (!from || !to) return;
            const isSide = flatNodes.find(f => f.id === id)?.node?.side;
            const stroke = isSide ? '#d97706' : '#1e4d8c';
            const dash = isSide ? 'stroke-dasharray:5,3;' : '';
            const fw = from.w || 100, fh = nodeSubMap[parentId] || (from.h || 36);
            const tw = to.w || 100, th = to.h || 36;
            const x1 = from.x + offsetX + fw / 2;
            const y1 = from.y + offsetY + fh;
            const x2 = to.x + offsetX + tw / 2;
            const y2 = to.y + offsetY;
            const midY = (y1 + y2) / 2;
            edgeSVGs.push(`<path d="M${x1},${y1} L${x1},${midY} L${x2},${midY} L${x2},${y2}" fill="none" stroke="${stroke}" stroke-width="1.2" ${dash} marker-end="url(#arrow-${isSide ? 'side' : 'main'})"/>`);
        });
        
        const svgDefs = `
            <defs>
                <marker id="arrow-main" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                    <path d="M0,0 L8,4 L0,8 Z" fill="#1e4d8c"/>
                </marker>
                <marker id="arrow-side" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                    <path d="M0,0 L8,4 L0,8 Z" fill="#d97706"/>
                </marker>
            </defs>`;
        
        return `<div class="bp-oc-tree ${cls}" style="position:relative;width:${totalW}px;height:${totalH}px;">
            <svg style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:visible;">${svgDefs}${edgeSVGs.join('')}</svg>
            ${nodeHTMLs.join('')}
        </div>`;
    }
    
    // 위치 정보 없으면 기존 flexbox 방식
    function renderNode(n) {
        const dashIdx = n.text.indexOf('—');
        const mainText = dashIdx > -1 ? n.text.substring(0, dashIdx).trim() : n.text;
        const subText  = dashIdx > -1 ? n.text.substring(dashIdx + 1).trim() : '';
        const hasChildren = n.children && n.children.length > 0;
        const isRoot = !isPrint && n._idx === 0;
        const sideCls = n.side ? ' bp-oc-side' : '';
        return `<div class="bp-oc-node${sideCls}">
            <div class="bp-oc-node-box${isRoot ? ' bp-oc-root' : ''}">${_bpEsc(mainText)}${subText ? `<div class="bp-oc-node-sub">${_bpEsc(subText)}</div>` : ''}</div>
            ${hasChildren ? `<div class="bp-oc-children">${n.children.map(renderNode).join('')}</div>` : ''}
        </div>`;
    }
    const isSingle = nodes.length === 1;
    return `<div class="bp-oc-tree ${cls}">
        <div class="bp-oc-level">
            ${isSingle ? renderNode(nodes[0]) : nodes.map(renderNode).join('')}
        </div>
    </div>`;
}

function bpRenderOrgChart() {
    const ta = document.getElementById('bpOrgChart');
    const preview = document.getElementById('bpOrgChartPreview');
    if (!ta || !preview) return;
    const nodes = bpParseOrgChart(ta.value);
    preview.innerHTML = bpBuildOrgChartHTML(nodes, false);
    // 컨테이너에 맞게 자동 축소
    requestAnimationFrame(() => {
        const tree = preview.querySelector('.bp-oc-tree');
        if (tree && preview.clientWidth > 0) {
            const scale = Math.min(1, preview.clientWidth / (tree.scrollWidth + 4));
            if (scale < 1) {
                tree.style.transform = `scale(${scale})`;
                tree.style.width = (tree.scrollWidth * scale) + 'px';
            } else {
                tree.style.transform = '';
                tree.style.width = '';
            }
        }
    });
}

// ── 조직도 초기화 (React Flow 전용) ────────────────────
function bpInitOrgChart() {
    const reactEl = document.getElementById('bpOrgChartReact');
    const textarea = document.getElementById('bpOrgChart');
    if (!reactEl || !textarea) return;
    setTimeout(() => {
        if (typeof bpMountReactFlow === 'function') {
            bpMountReactFlow('bpOrgChartReact', 'bpOrgChart');
        }
    }, 200);
    bpRenderOrgChart();
}

// 트리 객체 → 텍스트 변환
function bpNodesToText(nodes, depth = 0, ancestorsLast = []) {
    let result = '';
    nodes.forEach((node, idx) => {
        const isLast = idx === nodes.length - 1;
        // 접두사 생성
        let prefix = '';
        if (depth > 0) {
            for (let i = 0; i < depth - 1; i++) {
                prefix += ancestorsLast[i] ? '   ' : '│  ';
            }
            prefix += isLast ? '└ ' : '├ ';
        }
        const sideMarker = node.side ? '>>' : '';
        const line = prefix + sideMarker + node.text;
        result += (result ? '\n' : '') + line;
        if (node.children && node.children.length > 0) {
            const childResult = bpNodesToText(node.children, depth + 1, [...ancestorsLast, isLast]);
            if (childResult) result += '\n' + childResult;
        }
    });
    return result;
}

// 텍스트 동기화 (+ 자동저장)
let _bpAutoSaveTimer = null;
function bpSyncTextFromVisual() {
    const ta = document.getElementById('bpOrgChart');
    const visual = document.getElementById('bpOrgChartVisual');
    if (!ta || !visual) return;
    const nodes = bpCollectVisualNodes(visual);
    ta.value = bpNodesToText(nodes);
    bpRenderOrgChart();
    // 2초 후 자동저장 (디바운스)
    clearTimeout(_bpAutoSaveTimer);
    _bpAutoSaveTimer = setTimeout(() => {
        if (typeof saveBizPlanDraft === 'function') {
            saveBizPlanDraft(true); // silent 모드로 저장
        }
    }, 2000);
}

// 시각적 트리에서 노드 데이터 수집
function bpCollectVisualNodes(container) {
    const topUl = container.querySelector(':scope > .bp-voc-tree');
    if (!topUl) return [];
    return bpCollectFromUl(topUl);
}
function bpCollectFromUl(ul) {
    const nodes = [];
    ul.querySelectorAll(':scope > .bp-voc-node-li').forEach(li => {
        const mainInput = li.querySelector(':scope > .bp-voc-node-wrap .bp-voc-main-input');
        const subInput = li.querySelector(':scope > .bp-voc-node-wrap .bp-voc-sub-input');
        const childUl = li.querySelector(':scope > .bp-voc-tree');
        const mainText = mainInput ? mainInput.value.trim() : '';
        const subText = subInput ? subInput.value.trim() : '';
        const fullText = subText ? mainText + ' — ' + subText : mainText;
        if (!fullText) return;
        const isSide = li.classList.contains('bp-voc-side');
        const node = { text: fullText, children: childUl ? bpCollectFromUl(childUl) : [], side: isSide };
        nodes.push(node);
    });
    return nodes;
}

// ── 사이드 노드 토글 ──────────────────────────────────
function bpToggleSideNode(btn) {
    const li = btn.closest('.bp-voc-node-li');
    if (!li) return;
    li.classList.toggle('bp-voc-side');
    const wrap = li.querySelector(':scope > .bp-voc-node-wrap');
    if (wrap) wrap.classList.toggle('bp-voc-side-wrap');
    btn.classList.toggle('active');
    bpSyncTextFromVisual();
    bpRenderVisualTree();
}

// 시각적 트리 렌더링
function bpRenderVisualTree() {
    const visual = document.getElementById('bpOrgChartVisual');
    const ta = document.getElementById('bpOrgChart');
    if (!visual || !ta) return;
    
    const nodes = bpParseOrgChart(ta.value);
    visual.innerHTML = bpBuildVisualTree(nodes);
    
    // 입력 이벤트 바인딩
    visual.querySelectorAll('.bp-voc-main-input, .bp-voc-sub-input').forEach(inp => {
        inp.addEventListener('input', () => bpSyncTextFromVisual());
        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); inp.blur(); }
            if (e.key === 'Tab') {
                e.preventDefault();
                const allInputs = [...visual.querySelectorAll('.bp-voc-main-input, .bp-voc-sub-input')];
                const idx = allInputs.indexOf(inp);
                const next = allInputs[(idx + 1) % allInputs.length];
                if (next) next.focus();
            }
        });
    });
    
    // 드래그 앤 드롭 + 자동 레이아웃 초기화
    bpInitDragAndDrop(visual);
    requestAnimationFrame(() => bpAutoFitOrgChart(visual));
}

function bpBuildVisualTree(nodes) {
    if (!nodes || !nodes.length) {
        return `<div class="bp-voc-empty" onclick="bpAddRootOrgNode()">
            <i class="fas fa-plus-circle"></i> 클릭하여 최상위 조직 추가
        </div>`;
    }
    return `<ul class="bp-voc-tree">${nodes.map(n => bpBuildVisualNode(n)).join('')}</ul>`;
}

function bpBuildVisualNode(node) {
    const dashIdx = node.text.indexOf('—');
    const mainText = dashIdx > -1 ? node.text.substring(0, dashIdx).trim() : node.text;
    const subText = dashIdx > -1 ? node.text.substring(dashIdx + 1).trim() : '';
    const hasChildren = node.children && node.children.length > 0;
    const isSide = node.side === true;
    
    return `<li class="bp-voc-node-li${isSide ? ' bp-voc-side' : ''}" draggable="true">
        <div class="bp-voc-node-wrap${isSide ? ' bp-voc-side-wrap' : ''}">
            <span class="bp-voc-drag-handle" title="드래그하여 순서 변경"><i class="fas fa-grip-vertical"></i></span>
            <div class="bp-voc-node-card">
                <input class="bp-voc-main-input" value="${_bpEsc(mainText)}" placeholder="조직명" title="조직명 (Enter로 확정)">
                <input class="bp-voc-sub-input" value="${_bpEsc(subText)}" placeholder="담당자/비고 (선택)" title="담당자 또는 비고 (선택사항)">
            </div>
            <div class="bp-voc-actions">
                <button class="bp-voc-btn bp-voc-btn-side ${isSide ? 'active' : ''}" title="우측 사이드 위치 토글" onclick="bpToggleSideNode(this)"><i class="fas fa-thumbtack"></i></button>
                <button class="bp-voc-btn bp-voc-btn-add" title="하위조직 추가" onclick="bpAddChildNode(this)"><i class="fas fa-plus"></i></button>
                <button class="bp-voc-btn bp-voc-btn-sib" title="동일계층 추가" onclick="bpAddSiblingNode(this)"><i class="fas fa-level-down-alt fa-rotate-270"></i></button>
                <button class="bp-voc-btn bp-voc-btn-del" title="삭제" onclick="bpDeleteNode(this)"><i class="fas fa-times"></i></button>
            </div>
        </div>
        ${hasChildren ? `<ul class="bp-voc-tree">${node.children.map(c => bpBuildVisualNode(c)).join('')}</ul>` : ''}
    </li>`;
}

// 노드 추가/삭제
function bpAddChildNode(btn) {
    const li = btn.closest('.bp-voc-node-li');
    let childUl = li.querySelector(':scope > .bp-voc-tree');
    if (!childUl) {
        childUl = document.createElement('ul');
        childUl.className = 'bp-voc-tree';
        li.appendChild(childUl);
    }
    childUl.insertAdjacentHTML('beforeend', bpBuildVisualNode({ text: '', children: [] }));
    bpRebindVisualInputs();
    const newLi = childUl.lastElementChild;
    const inp = newLi ? newLi.querySelector('.bp-voc-main-input') : null;
    if (inp) inp.focus();
}

function bpAddSiblingNode(btn) {
    const li = btn.closest('.bp-voc-node-li');
    li.insertAdjacentHTML('afterend', bpBuildVisualNode({ text: '', children: [] }));
    bpRebindVisualInputs();
    const newLi = li.nextElementSibling;
    const inp = newLi ? newLi.querySelector('.bp-voc-main-input') : null;
    if (inp) inp.focus();
}

function bpAddRootOrgNode() {
    const visual = document.getElementById('bpOrgChartVisual');
    if (!visual) return;
    const ta = document.getElementById('bpOrgChart');
    const nodes = bpParseOrgChart(ta.value);
    nodes.push({ text: '', children: [] });
    ta.value = bpNodesToText(nodes);
    bpRenderVisualTree();
    const inp = visual.querySelector('.bp-voc-main-input');
    if (inp) inp.focus();
}

function bpDeleteNode(btn) {
    const li = btn.closest('.bp-voc-node-li');
    const parentUl = li.parentNode;
    li.remove();
    // 빈 ul 정리
    if (parentUl && parentUl.classList.contains('bp-voc-tree') && parentUl.children.length === 0) {
        const parentLi = parentUl.parentNode;
        if (parentLi && parentLi.classList.contains('bp-voc-node-li')) {
            parentUl.remove();
        }
    }
    bpSyncTextFromVisual();
    bpRenderVisualTree();
}

// ── 드래그 앤 드롭 (형제 노드 순서 변경) ──────────────
let _bpDragSrcLi = null;
let _bpDragSrcUl = null;

function bpInitDragAndDrop(container) {
    const allLis = container.querySelectorAll('.bp-voc-node-li');
    allLis.forEach(li => {
        li.addEventListener('dragstart', bpOnDragStart);
        li.addEventListener('dragover', bpOnDragOver);
        li.addEventListener('dragleave', bpOnDragLeave);
        li.addEventListener('drop', bpOnDrop);
        li.addEventListener('dragend', bpOnDragEnd);
    });
}

function bpOnDragStart(e) {
    _bpDragSrcLi = e.currentTarget;
    _bpDragSrcUl = _bpDragSrcLi.parentNode;
    e.currentTarget.classList.add('bp-voc-dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', '');
    // 드래그 이미지 투명화
    const dragImg = e.currentTarget.cloneNode(true);
    dragImg.style.position = 'absolute';
    dragImg.style.top = '-9999px';
    dragImg.style.opacity = '0.5';
    document.body.appendChild(dragImg);
    e.dataTransfer.setDragImage(dragImg, 40, 20);
    setTimeout(() => document.body.removeChild(dragImg), 0);
}

function bpOnDragOver(e) {
    e.preventDefault();
    const targetLi = e.currentTarget;
    // 같은 부모 UL 내에서만 드롭 허용
    if (!_bpDragSrcLi || targetLi === _bpDragSrcLi) return;
    if (targetLi.parentNode !== _bpDragSrcUl) return;
    e.dataTransfer.dropEffect = 'move';
    targetLi.classList.add('bp-voc-dragover');
}

function bpOnDragLeave(e) {
    e.currentTarget.classList.remove('bp-voc-dragover');
}

function bpOnDrop(e) {
    e.preventDefault();
    e.currentTarget.classList.remove('bp-voc-dragover');
    const targetLi = e.currentTarget;
    if (!_bpDragSrcLi || targetLi === _bpDragSrcLi) return;
    if (targetLi.parentNode !== _bpDragSrcUl) return;
    
    // DOM에서 순서 변경: 드래그한 노드를 타겟 노드 앞으로 이동
    const refNode = targetLi.nextSibling === _bpDragSrcLi ? targetLi : targetLi;
    _bpDragSrcUl.insertBefore(_bpDragSrcLi, targetLi);
    
    bpSyncTextFromVisual();
    bpRenderVisualTree();
}

function bpOnDragEnd(e) {
    e.currentTarget.classList.remove('bp-voc-dragging');
    // 모든 dragover 클래스 제거
    if (_bpDragSrcUl) {
        _bpDragSrcUl.querySelectorAll('.bp-voc-dragover').forEach(li => li.classList.remove('bp-voc-dragover'));
    }
    _bpDragSrcLi = null;
    _bpDragSrcUl = null;
}

// ── 자동 레이아웃 조정 (오버플로 방지) ─────────────────
function bpAutoFitOrgChart(container) {
    if (!container) return;
    const containerWidth = container.clientWidth - 16;
    if (containerWidth <= 0) return;
    
    // 모든 자식 트리의 transform 초기화
    const allChildTrees = container.querySelectorAll('.bp-voc-node-li > .bp-voc-tree');
    allChildTrees.forEach(t => {
        t.style.transform = '';
        t.style.transformOrigin = '';
        t.style.width = '';
        t.style.marginBottom = '';
        t.style.gap = '';
    });
    
    // 각 하위 트리(가로 행)별로 오버플로 검사
    allChildTrees.forEach(treeUl => {
        const lis = treeUl.querySelectorAll(':scope > .bp-voc-node-li');
        if (!lis.length) return;
        
        let totalWidth = 0;
        lis.forEach(li => {
            const wrap = li.querySelector(':scope > .bp-voc-node-wrap');
            if (wrap) totalWidth += wrap.offsetWidth;
        });
        totalWidth += (lis.length - 1) * 8; // gap
        
        if (totalWidth > containerWidth && totalWidth > 0) {
            const scale = Math.max(0.75, containerWidth / totalWidth);
            treeUl.style.transform = `scale(${scale})`;
            treeUl.style.transformOrigin = 'top left';
            treeUl.style.width = (totalWidth * scale) + 'px';
            treeUl.style.marginBottom = `-${Math.round(treeUl.scrollHeight * (1 - scale))}px`;
        }
    });
}

function bpRebindVisualInputs() {
    const visual = document.getElementById('bpOrgChartVisual');
    if (!visual) return;
    visual.querySelectorAll('.bp-voc-main-input, .bp-voc-sub-input').forEach(inp => {
        inp.removeEventListener('input', bpSyncTextFromVisual);
        inp.addEventListener('input', () => bpSyncTextFromVisual());
        inp.removeEventListener('keydown', bpVocKeyHandler);
        inp.addEventListener('keydown', bpVocKeyHandler);
    });
}

function bpVocKeyHandler(e) {
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    if (e.key === 'Tab') {
        e.preventDefault();
        const visual = document.getElementById('bpOrgChartVisual');
        const allInputs = [...visual.querySelectorAll('.bp-voc-main-input, .bp-voc-sub-input')];
        const idx = allInputs.indexOf(e.target);
        const next = allInputs[(idx + 1) % allInputs.length];
        if (next) next.focus();
    }
}

function bpOnTextOrgInput() {
    bpRenderOrgChart();
}

function bpResetOrgChart() {
    if (!confirm('조직도를 기본값으로 초기화하시겠습니까?')) return;
    const defaultText = `법인이사회
├ 원장
│  ├ >>운영위원회
│  ├ >>인사위원회
│  ├ 주간보호서비스
│  │  ├ 복지행정팀 — 사회복지사, 사무원
│  │  ├ 요양생활팀 — 요양보호사
│  │  ├ 의료재활팀 — 간호조무사
│  │  ├ 영양관리팀 — 영양사, 조리원
│  │  └ 시설지원팀 — 보조원
│  ├ 방문요양서비스
│  │  └ 재가지원팀 — 사회복지사, 요양보호사
│  └ 방문목욕서비스
│     └ 방문목욕팀 — 요양보호사`;
    const ta = document.getElementById('bpOrgChart');
    if (ta) ta.value = defaultText;
    bpRenderOrgChart();
    if (typeof bpUpdateReactFlowText === 'function') {
        bpUpdateReactFlowText(defaultText);
    }
}

// 페이지 로드 시 초기 렌더링
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (document.getElementById('bpOrgChart')) {
            bpRenderOrgChart();
            bpInitOrgChart();
        }
    }, 300);
});

// ── 공통 진입점
let _bpLastEditor = (typeof BP_EDIT_USER !== 'undefined') ? BP_EDIT_USER : '-';
let _bpLastSavedAt = '';

function _bpSetAllEditMeta(editor, savedAt) {
    _bpLastEditor = editor || _bpLastEditor;
    _bpLastSavedAt = savedAt || _bpLastSavedAt;
    const section = document.getElementById('bizplanSection');
    if (!section) return;
    section.querySelectorAll('.bp-edit-meta').forEach(meta => {
        meta.textContent = `마지막 수정: ${_bpLastEditor} | ${_bpLastSavedAt}`;
    });
}

function _bpUpdateEditMeta(e) {
    const sub = e.target.closest('.bp-subsection');
    if (!sub) return;
    const h4 = sub.querySelector('h4.bp-sub-title');
    if (!h4) return;
    let meta = h4.querySelector('.bp-edit-meta');
    if (!meta) {
        meta = document.createElement('span');
        meta.className = 'bp-edit-meta bp-no-print';
        h4.appendChild(meta);
    }
    const now = new Date();
    const dt = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')} ${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
    _bpLastEditor = (typeof BP_EDIT_USER !== 'undefined') ? BP_EDIT_USER : '-';
    _bpLastSavedAt = dt;
    meta.textContent = `마지막 수정: ${_bpLastEditor} | ${dt}`;
}

function bpInitEditTracking() {
    const section = document.getElementById('bizplanSection');
    if (section._bpEditTrackingBound) return;
    section._bpEditTrackingBound = true;
    section.addEventListener('input', _bpUpdateEditMeta);
    section.addEventListener('change', _bpUpdateEditMeta);
}

function bpInitCollapse() {
    const section = document.getElementById('bizplanSection');
    const cards = section.querySelectorAll('.form-group-card');
    // 각 카드에 고유 식별자 부여 (없는 경우만)
    cards.forEach((card, i) => {
        if (!card.dataset.bpSection) {
            card.dataset.bpSection = 'bp-card-' + i;
        }
    });
    // localStorage에 저장된 접힘 상태 복원
    let savedState = {};
    try {
        savedState = JSON.parse(localStorage.getItem('bp_collapse_state') || '{}');
    } catch(e) {}
    cards.forEach(card => {
        const key = card.dataset.bpSection;
        if (savedState[key] === true) {
            card.classList.add('bp-collapsed');
        } else if (savedState[key] === false) {
            card.classList.remove('bp-collapsed');
        }
    });
    section.querySelectorAll('.form-group-card > h3').forEach(h3 => {
        if (h3.querySelector('.bp-collapse-icon')) return; // 중복 방지
        const icon = document.createElement('i');
        icon.className = 'fas fa-chevron-down bp-collapse-icon';
        h3.appendChild(icon);
        h3.addEventListener('click', () => {
            const card = h3.closest('.form-group-card');
            card.classList.toggle('bp-collapsed');
            // 상태 저장
            const key = card.dataset.bpSection;
            let state = {};
            try { state = JSON.parse(localStorage.getItem('bp_collapse_state') || '{}'); } catch(e) {}
            state[key] = card.classList.contains('bp-collapsed');
            localStorage.setItem('bp_collapse_state', JSON.stringify(state));
        });
    });
}

function openBizPlanYearPanel(e) {
    if (USER_PERMISSIONS !== null &&
        !(USER_PERMISSIONS.report_types || []).includes('사업계획서')) {
        alert('사업계획서 작성 권한이 없습니다.');
        return;
    }
    const panel = document.getElementById('bpYearPanel');
    const list  = document.getElementById('bpYearPanelList');
    const card  = document.currentTarget || e.currentTarget;

    // 이미 열려 있으면 닫기
    if (panel.style.display === 'block') {
        closeBpYearPanel();
        return;
    }

    // 카드 선택 표시
    document.querySelectorAll('#rptMainTypeGrid .rpt-type-card').forEach(c => c.classList.remove('selected'));
    card.classList.add('selected');

    // 연도 버튼 생성 (현재연도-3 ~ 현재연도+1, 총 5개)
    const cy = new Date().getFullYear();
    list.innerHTML = [cy - 3, cy - 2, cy - 1, cy, cy + 1].map(yr => `
        <button class="opt-btn" onclick="selectBpYear(${yr})">
            <span class="opt-btn-label">${yr}년</span>
        </button>`).join('');

    panel.style.display = 'block';
}

function closeBpYearPanel() {
    document.getElementById('bpYearPanel').style.display = 'none';
    const fdp = document.getElementById('fdMonthPanel');
    if (fdp) fdp.style.display = 'none';
    document.querySelectorAll('#rptMainTypeGrid .rpt-type-card').forEach(c => c.classList.remove('selected'));
}

function selectBpYear(yr) {
    closeBpYearPanel();
    openBizPlanReport(yr);
}

function openBizPlanReport(selectedYear) {
    if (USER_PERMISSIONS !== null &&
        !(USER_PERMISSIONS.report_types || []).includes('사업계획서')) {
        alert('사업계획서 작성 권한이 없습니다.');
        return;
    }
    document.getElementById('rptStep1').style.display = 'none';
    document.getElementById('bizplanSection').style.display = 'block';
    bpInitAll();
    bpUpdateHeads();
    if (selectedYear) {
        const yearInput = document.getElementById('bpYear');
        if (yearInput) { yearInput.value = selectedYear; bpUpdateHeads(); }
    }
    bpInitCollapse();
    bpInitEditTracking();
    window.scrollTo(0, 0);
    // 최근 저장본 자동 복원
    fetch('/api/bizplan-drafts')
        .then(r => r.ok ? r.json() : [])
        .then(docs => {
            if (!docs || !docs.length) return;
            const doc = docs[0];
            if (!doc.versions || !doc.versions.length) return;
            const latest = doc.versions[doc.versions.length - 1];
            if (!latest.form) return;
            _restoreBizPlanForm(latest.form);
            _bpCurrentDocId   = doc.id;
            _bpCurrentDocVer  = latest.ver;
            _bpCurrentDocYear = latest.form.bpYear || null;
            // 마지막 수정자 정보 반영 (문서를 저장한 사람)
            _bpSetAllEditMeta(latest.savedBy || '-', latest.savedAt || '');
        })
        .catch(() => {});
}

function bpInitTeamWork() {
    const tbody = document.getElementById('bpTeamWorkTbody');
    if (!tbody || tbody.children.length > 0) return;
    BP_DEFAULT_TEAMWORK.forEach(t => tbody.insertAdjacentHTML('beforeend', bpTeamWorkRowHTML(t[0], t[1])));
}
function bpTeamWorkRowHTML(team, work) {
    return `<tr>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(team)}"></td>
        <td><textarea class="form-control form-control-sm" rows="2">${_bpEsc(work)}</textarea></td>
    </tr>`;
}

function bpInitAll() {
    bpInitHistory();
    bpInitSchedule();
    bpInitDailySchedule();
    bpInitWelfare();
    bpInitTeamWork();
    bpInitFacStatus();
    bpInitFacScale();
    bpInitPlanTable('bpOrgPlanTbody',  BP_DEFAULT_ORG_PLAN);
    bpInitPlanTable('bpEduPlanTbody',  BP_DEFAULT_EDU_PLAN);
    bpInitPlanTable('bpEnvPlanTbody',  BP_DEFAULT_ENV_PLAN);
    bpInitPlanTable('bpMedPlanTbody',  BP_DEFAULT_MED_PLAN);
    bpInitPlanTable('bpFoodPlanTbody', BP_DEFAULT_FOOD_PLAN);
    bpInitPlanTable('bpProgPlanTbody', BP_DEFAULT_PROG_PLAN);
    bpInitBudgetTable('bpProgBudgetTbody', BP_DEFAULT_PROG_BUDGET);
    bpInitBudgetTable('bpEduBudgetTbody',  BP_DEFAULT_EDU_BUDGET);
    bpInitBudgetTable('bpWelBudgetTbody',  BP_DEFAULT_WEL_BUDGET);
    bpInitBudgetTable('bpEnvBudgetTbody',  BP_DEFAULT_ENV_BUDGET);
    bpInitTotalBudget();
}

function backToRptStep1BizPlan() {
    document.getElementById('bizplanSection').style.display = 'none';
    document.getElementById('bizplanPreviewSection').style.display = 'none';
    document.getElementById('rptStep1').style.display = 'block';
    window.scrollTo(0, 0);
}

function backToBizPlanForm() {
    document.getElementById('bizplanPreviewSection').style.display = 'none';
    document.getElementById('bizplanSection').style.display = 'block';
    window.scrollTo(0, 0);
}

function bpUpdateHeads() {
    const y = parseInt(document.getElementById('bpYear')?.value || new Date().getFullYear());
    const el = document.getElementById('bpEvalTitle');
    if (el) el.textContent = `${y - 1}년도 사업평가`;
}

// ── 기관 연혁
function bpInitHistory() {
    const tbody = document.getElementById('bpHistoryTbody');
    if (!tbody || tbody.children.length > 0) return;
    BP_DEFAULT_HISTORY.forEach(h => tbody.insertAdjacentHTML('beforeend', bpHistoryRowHTML(h.year, h.desc)));
}
function bpHistoryRowHTML(year, desc) {
    return `<tr>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(year)}"></td>
        <td><textarea class="form-control form-control-sm" rows="2">${_bpEsc(desc)}</textarea></td>
        <td><button type="button" class="bp-del-btn" onclick="this.closest('tr').remove()"><i class="fas fa-times"></i></button></td>
    </tr>`;
}
function addBpHistoryRow() {
    document.getElementById('bpHistoryTbody').insertAdjacentHTML('beforeend', bpHistoryRowHTML('', ''));
}

// ── 연간 업무일정
function bpInitSchedule() {
    const tbody = document.getElementById('bpScheduleTbody');
    if (!tbody || tbody.children.length > 0) return;
    BP_DEFAULT_SCHEDULE.forEach(s => tbody.insertAdjacentHTML('beforeend', bpScheduleRowHTML(s.name, s.months, s.note)));
}
function bpScheduleRowHTML(name, months, note) {
    let cells = '';
    for (let m = 1; m <= 12; m++) {
        const checked = (months || []).includes(m) ? ' checked' : '';
        cells += `<td class="bp-sch-cell"><input type="checkbox" class="bp-sch-chk"${checked}></td>`;
    }
    return `<tr>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(name)}" style="min-width:8rem"></td>
        ${cells}
        <td><input type="text" class="form-control form-control-sm bp-note-input" value="${_bpEsc(note)}"></td>
        <td><button type="button" class="bp-del-btn" onclick="this.closest('tr').remove()"><i class="fas fa-times"></i></button></td>
    </tr>`;
}
function addBpScheduleRow() {
    document.getElementById('bpScheduleTbody').insertAdjacentHTML('beforeend', bpScheduleRowHTML('', [], ''));
}

// ── 일일 업무일정
function bpInitDailySchedule() {
    const tbody = document.getElementById('bpDailyScheduleTbody');
    if (!tbody || tbody.children.length > 0) return;
    BP_DEFAULT_DAILY_SCHEDULE.forEach(s => tbody.insertAdjacentHTML('beforeend', bpDailyScheduleRowHTML(s.time, s.content, s.note)));
}
function bpDailyScheduleRowHTML(time, content, note) {
    return `<tr>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(time)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(content)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(note)}"></td>
        <td><button type="button" class="bp-del-btn" onclick="this.closest('tr').remove()"><i class="fas fa-times"></i></button></td>
    </tr>`;
}
function addBpDailyScheduleRow() {
    document.getElementById('bpDailyScheduleTbody').insertAdjacentHTML('beforeend', bpDailyScheduleRowHTML('', '', ''));
}

// ── 직원복지사업 (5. 사업평가)
function bpInitWelfare() {
    const tbody = document.getElementById('bpWelfareTbody');
    if (!tbody || tbody.children.length > 0) return;
    BP_DEFAULT_WELFARE.forEach(w => tbody.insertAdjacentHTML('beforeend', bpWelfareRowHTML(w.name, w.content, w.period, w.target)));
}
function bpWelfareRowHTML(name, content, period, target) {
    return `<tr>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(name)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(content)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(period)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(target)}"></td>
        <td><button type="button" class="bp-del-btn" onclick="this.closest('tr').remove()"><i class="fas fa-times"></i></button></td>
    </tr>`;
}
function addBpWelfareRow() {
    document.getElementById('bpWelfareTbody').insertAdjacentHTML('beforeend', bpWelfareRowHTML('', '', '', ''));
}

// ── 사업계획 공통 테이블 (4열: 사업종류, 세부사업명, 세부사업내용, 주기)
function bpInitPlanTable(tbodyId, data) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody || tbody.children.length > 0) return;
    data.forEach(r => tbody.insertAdjacentHTML('beforeend', bpPlanRowHTML(r.type, r.name, r.content, r.period)));
}
function bpPlanRowHTML(type, name, content, period) {
    return `<tr>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(type)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(name)}"></td>
        <td><textarea class="form-control form-control-sm" rows="2">${_bpEsc(content)}</textarea></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(period)}"></td>
        <td><button type="button" class="bp-del-btn" onclick="this.closest('tr').remove()"><i class="fas fa-times"></i></button></td>
    </tr>`;
}
function addBpPlanRow(tbodyId) {
    document.getElementById(tbodyId)?.insertAdjacentHTML('beforeend', bpPlanRowHTML('', '', '', ''));
}

// ── 예산 공통 테이블 (4열 가변)
function bpInitBudgetTable(tbodyId, data) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody || tbody.children.length > 0) return;
    data.forEach(r => {
        if (tbodyId === 'bpProgBudgetTbody') {
            tbody.insertAdjacentHTML('beforeend', bpProgBudgetRowHTML(r.col1, r.col2, r.col4));
        } else {
            tbody.insertAdjacentHTML('beforeend', bpBudgetRowHTML(r.col1, r.col2, r.col3, r.col4));
        }
    });
}
function bpInitTotalBudget() {
    const tbody = document.getElementById('bpTotalBudgetTbody');
    if (!tbody || tbody.children.length > 0) return;
    BP_DEFAULT_TOTAL_BUDGET.forEach(r => {
        tbody.insertAdjacentHTML('beforeend', bpTotalBudgetRowHTML(r.label, r.v2, r.v3, r.diff));
    });
}
function bpBudgetRowHTML(c1, c2, c3, c4) {
    return `<tr>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(c1)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(c2)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(c3)}"></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(c4)}"></td>
        <td><button type="button" class="bp-del-btn" onclick="this.closest('tr').remove()"><i class="fas fa-times"></i></button></td>
    </tr>`;
}
// ── 프로그램 예산 전용 3열 행 (구분, 산출내역, 예산)
function bpProgBudgetRowHTML(c1, c2, c4) {
    return `<tr>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(c1)}"></td>
        <td><textarea class="form-control form-control-sm bp-budget-textarea" rows="2">${_bpEsc(c2)}</textarea></td>
        <td><input type="text" class="form-control form-control-sm" value="${_bpEsc(c4)}"></td>
        <td><button type="button" class="bp-del-btn" onclick="this.closest('tr').remove()"><i class="fas fa-times"></i></button></td>
    </tr>`;
}
// ── 총 사업예산 행 (고정 레이블 + 금액 입력)
function bpTotalBudgetRowHTML(label, v2, v3, diff) {
    return `<tr>
        <td style="font-weight:600;background:#f1f5f9;padding:.4rem .5rem">${_bpEsc(label)}</td>
        <td><input type="text" class="form-control form-control-sm bp-amount" value="${_bpEsc(v2)}"></td>
        <td><input type="text" class="form-control form-control-sm bp-amount" value="${_bpEsc(v3)}"></td>
        <td><input type="text" class="form-control form-control-sm bp-amount" value="${_bpEsc(diff)}"></td>
    </tr>`;
}
function addBpProgBudgetRow() {
    document.getElementById('bpProgBudgetTbody')?.insertAdjacentHTML('beforeend', bpProgBudgetRowHTML('', '', ''));
}
function addBpBudgetRow(tbodyId) {
    if (tbodyId === 'bpProgBudgetTbody') {
        addBpProgBudgetRow();
        return;
    }
    document.getElementById(tbodyId)?.insertAdjacentHTML('beforeend', bpBudgetRowHTML('', '', '', ''));
}

// ── 미리보기 진입
function previewBizPlan() {
    document.getElementById('bizplanSection').style.display = 'none';
    document.getElementById('bizplanPreviewSection').style.display = 'block';
    document.getElementById('bizplanPreview').innerHTML = buildBizPlanPreview();
    window.scrollTo(0, 0);

    requestAnimationFrame(() => {
        applyBpPreviewScale(false);
    });
}

function applyBpPreviewScale(layoutMode) {
    const scaler    = document.getElementById('bp-preview-scaler');
    const container = document.getElementById('bizplanPreview');
    if (!scaler || !container) return;

    const A4_W_PX = 21   * 37.7953;  // ~794px
    const A4_H_PX = 29.7 * 37.7953;  // ~1123px

    if (layoutMode) {
        // 페이지 레이아웃 보기: 실제 A4 크기로 표시, 페이지 사이에 간격
        scaler.style.transform       = 'none';
        scaler.style.transformOrigin = '';
        scaler.style.width           = A4_W_PX + 'px';
        scaler.style.height          = 'auto';
        container.style.background   = '#fff';
        container.style.padding      = '1.5rem 1.5rem 4rem 1.5rem';
        container.style.overflowX    = 'auto';
        scaler.querySelectorAll('.bp-page').forEach(p => {
            p.style.boxShadow = '0 2px 12px rgba(0,0,0,.12)';
            p.style.marginBottom = '1.2rem';
        });
        scaler.querySelectorAll('.bp-page:last-child').forEach(p => {
            p.style.marginBottom = '0';
        });
    } else {
        // 맞춤 보기: 화면에 맞게 축소
        const availW  = container.clientWidth - 48;
        const scale   = Math.min(1, availW / A4_W_PX);
        scaler.style.transform       = `scale(${scale})`;
        scaler.style.transformOrigin = 'top center';
        scaler.style.width           = (A4_W_PX) + 'px';
        // 가변 높이: 실제 페이지 높이 합산
        const pages = scaler.querySelectorAll('.bp-page');
        let totalHeightPx = 0;
        pages.forEach((p, i) => {
            totalHeightPx += p.scrollHeight;
        });
        const gapTotal = 44.8 * (pages.length - 1);
        scaler.style.height          = (totalHeightPx + gapTotal) + 'px';
        container.style.background   = '#fff';
        container.style.padding      = '2.5rem 1.5rem 5rem 1.5rem';
        container.style.overflowX    = 'auto';
        scaler.querySelectorAll('.bp-page').forEach(p => {
            p.style.boxShadow = '0 4px 20px rgba(0,0,0,.18)';
            p.style.marginBottom = '';
        });
        container.style.minHeight = (totalHeightPx * scale + gapTotal * scale + 200) + 'px';
    }

    // 조직도 자동 축소: 페이지 너비를 벗어나면 scale down
    scaler.querySelectorAll('.bp-oc-print').forEach(tree => {
        const wrapper = tree.parentElement;
        if (!wrapper) return;
        const maxW = wrapper.clientWidth - 8;
        if (tree.scrollWidth > maxW) {
            const ocScale = maxW / tree.scrollWidth;
            tree.style.transform = `scale(${ocScale})`;
            tree.style.transformOrigin = 'top center';
            tree.style.width = (tree.scrollWidth * ocScale) + 'px';
            tree.style.height = (tree.scrollHeight * ocScale) + 'px';
        }
    });
}

// ── 항목별 분리 헬퍼: 구분자(■, ▶, ◆ 등) 기준으로 각 항목을 개별 div로 감싸 페이지 넘김 시 통째로 유지
function _wrapKeepItems(text, marker) {
    if (!text || !text.trim()) return '';
    const escapedMarker = marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escapedMarker})`));
    if (parts.length <= 2) {
        // 구분자가 없으면 통째로 하나의 블록
        return `<div class="bp-item-block" style="white-space:pre-line;margin:.1rem 0">${text}</div>`;
    }
    let html = '';
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (!part || !part.trim()) continue;
        if (part === marker) {
            // 다음 부분과 합쳐서 하나의 항목 블록 생성
            i++;
            if (i < parts.length && parts[i] && parts[i].trim()) {
                html += `<div class="bp-item-block" style="white-space:pre-line;margin:.1rem 0">${marker}${parts[i]}</div>`;
            }
        } else {
            // 마커 앞에 오는 텍스트 (첫 번째 마커 이전)
            html += `<div class="bp-item-block" style="white-space:pre-line;margin:.1rem 0">${part}</div>`;
        }
    }
    return html;
}

// ── 미리보기 HTML 생성
function buildBizPlanPreview() {
    // 폼 값 읽기
    const year      = parseInt(document.getElementById('bpYear')?.value      || new Date().getFullYear());
    const corpName  = document.getElementById('bpCorpName')?.value  || '';
    const facName   = document.getElementById('bpFacName')?.value   || '';
    const corpRep   = document.getElementById('bpCorpRep')?.value   || '';
    const director  = document.getElementById('bpDirector')?.value  || '';
    const writeDate = document.getElementById('bpWriteDate')?.value || '';
    const facNo     = (document.getElementById('bpFacNo')?.value     || '').replace(/-/g, '');
    const svcTypes  = document.getElementById('bpServiceTypes')?.value || '';
    const tel       = document.getElementById('bpTel')?.value       || '';
    const fax       = document.getElementById('bpFax')?.value       || '';
    const address   = document.getElementById('bpAddress')?.value   || '';
    const capacity  = document.getElementById('bpCapacity')?.value  || '50';
    const desigDate = document.getElementById('bpDesignationDate')?.value || '';
    const staff     = [0,1,2,3,4,5,6].map(i => parseInt(document.getElementById('bpStaff'+i)?.value||0));
    const staffTotal = staff.reduce((a,b)=>a+b,0);
    const staffLabels = ['시설장','사회복지사','요양보호사','간호(조무)사·물리치료사','영양사·조리원','보조원','사무원'];
    const projDesc  = document.getElementById('bpProjDesc')?.value  || '';
    const target1   = document.getElementById('bpTarget1')?.value   || '';
    const goalDesc  = document.getElementById('bpGoalDesc')?.value  || '';
    const contentDesc = document.getElementById('bpContentDesc')?.value || '';
    const bizItems   = document.getElementById('bpBizItems')?.value   || '';
    const mealFee   = document.getElementById('bpMealFee')?.value   || '2,500';
    const snackFee  = document.getElementById('bpSnackFee')?.value  || '1,500';
    const evalDesc  = document.getElementById('bpEvalDesc')?.value  || '';
    const budgetNote = document.getElementById('bpBudgetNote')?.value || '';
    const signName  = document.getElementById('bpSignName')?.value  || director;
    const orgChart  = document.getElementById('bpOrgChart')?.value  || '';

    const nl2br = s => (s||'').replace(/\n/g, '<br>');
    const esc   = s => (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

    // 스타일 공통 변수
    const PS  = `font-family:'Noto Sans KR',-apple-system,sans-serif;font-size:9.5pt;color:#111;line-height:1.6;box-sizing:border-box;`;
    const PW  = `width:21cm;min-height:29.7cm;padding:0 1.8cm 0 1.8cm;background:#fff;position:relative;`;
    const pn   = (n, t) => `<div class="bp-page-num">- ${n} / ${t} -</div>`;
    const TOTAL_PAGES = 10;
    // 평가 지표 배지
    const EV  = (tag) => '';
    // 미해당 표시
    const NA  = `<span style="display:inline-block;background:#fff3cd;color:#856404;border:1px solid #ffc107;border-radius:3px;padding:0 .3rem;font-size:6.5pt;font-weight:600;margin-left:.4rem;vertical-align:middle">미해당</span>`;
    const TH  = `background:#1e4d8c;color:#fff;padding:.35rem .5rem;border:1px solid #1e4d8c;font-weight:600;text-align:center;font-size:9pt;`;
    const TD  = `padding:.3rem .5rem;border:1px solid #c8d0da;vertical-align:top;font-size:8.8pt;`;
    const H2  = `font-size:13pt;font-weight:700;color:#1e4d8c;border-bottom:2.5px solid #1e4d8c;padding-bottom:.3rem;margin:1rem 0 .5rem;`;
    const H3  = `font-size:10pt;font-weight:700;color:#1e4d8c;margin:.7rem 0 .3rem;padding-left:.4rem;border-left:3px solid #1e4d8c;`;
    const TBL = `width:100%;border-collapse:collapse;font-size:8.8pt;margin:.3rem 0;`;

    // 연혁 읽기
    let histRows = '';
    document.getElementById('bpHistoryTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input,textarea');
        histRows += `<tr><td style="${TD};text-align:center;width:18%">${esc(ins[0]?.value||'')}</td><td style="${TD}">${nl2br(esc(ins[1]?.value||''))}</td></tr>`;
    });

    // 일정 읽기
    let schRows = '';
    document.getElementById('bpScheduleTbody')?.querySelectorAll('tr').forEach(tr => {
        const nameI = tr.querySelector('input[type="text"]');
        const noteI = tr.querySelector('.bp-note-input');
        const chks  = tr.querySelectorAll('.bp-sch-chk');
        const hasCheck = Array.from(chks).some(c => c.checked);
        let mCells  = '';
        chks.forEach(c => { mCells += `<td style="${TD};text-align:center;padding:.2rem">${c.checked?'●':''}</td>`; });
        if (hasCheck) {
            schRows += `<tr><td style="${TD};padding:.3rem .4rem">${esc(nameI?.value||'')}</td>${mCells}<td style="${TD};text-align:center">${esc(noteI?.value||'')}</td></tr>`;
        } else {
            schRows += `<tr><td style="${TD};padding:.3rem .4rem">${esc(nameI?.value||'')}</td><td colspan="13" style="${TD};text-align:center;color:#555">${esc(noteI?.value||'')}</td></tr>`;
        }
    });

    // 일일 업무일정 읽기
    let dailySchRows = '';
    document.getElementById('bpDailyScheduleTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input[type="text"]');
        dailySchRows += `<tr><td style="${TD};text-align:center;width:18%">${esc(ins[0]?.value||'')}</td><td style="${TD}">${esc(ins[1]?.value||'')}</td><td style="${TD};text-align:center;width:18%">${esc(ins[2]?.value||'')}</td></tr>`;
    });

    // 직원복지 읽기
    let welRows = '';
    document.getElementById('bpWelfareTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input[type="text"]');
        welRows += `<tr><td style="${TD}">${esc(ins[0]?.value||'')}</td><td style="${TD}">${esc(ins[1]?.value||'')}</td><td style="${TD};text-align:center">${esc(ins[2]?.value||'')}</td><td style="${TD};text-align:center">${esc(ins[3]?.value||'')}</td></tr>`;
    });

    // 기관현황 읽기 (가로형)
    let facStatusRows = '';
    document.getElementById('bpFacStatusTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input[type="text"]');
        facStatusRows += `<tr>
            <td style="${TD};font-weight:600">${esc(ins[0]?.value||'')}</td>
            <td style="${TD};text-align:center">${esc(ins[1]?.value||'')}</td>
            <td style="${TD};text-align:center">${esc(ins[2]?.value||'')}</td>
            <td style="${TD};text-align:center">${esc(ins[3]?.value||'')}</td>
            <td style="${TD};text-align:center">${esc(ins[4]?.value||'')}</td>
            <td style="${TD};text-align:center">${esc(ins[5]?.value||'')}</td>
            <td style="${TD};text-align:center">${esc(ins[6]?.value||'')}</td>
        </tr>`;
    });

    // 시설규모 및 설비현황 읽기
    let facScaleRows = '';
    document.getElementById('bpFacScaleTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input[type="text"]');
        facScaleRows += `<tr><td style="${TD};font-weight:600">${esc(ins[0]?.value||'')}</td><td style="${TD};text-align:right">${esc(ins[1]?.value||'')}</td><td style="${TD};text-align:right">${esc(ins[2]?.value||'')}</td><td style="${TD}">${esc(ins[3]?.value||'')}</td></tr>`;
    });

    // 사업계획 공통 읽기 함수
    function readPlanRows(tbodyId) {
        let rows = '';
        document.getElementById(tbodyId)?.querySelectorAll('tr').forEach(tr => {
            const ins = tr.querySelectorAll('input[type="text"],textarea');
            rows += `<tr><td style="${TD};text-align:center">${esc(ins[0]?.value||'')}</td><td style="${TD}">${esc(ins[1]?.value||'')}</td><td style="${TD}">${nl2br(esc(ins[2]?.value||''))}</td><td style="${TD};text-align:center">${esc(ins[3]?.value||'')}</td></tr>`;
        });
        return rows;
    }

    // 예산 공통 읽기 함수
    function readBudgetRows(tbodyId) {
        let rows = '';
        document.getElementById(tbodyId)?.querySelectorAll('tr').forEach(tr => {
            const ins = tr.querySelectorAll('input[type="text"]');
            if (tbodyId === 'bpProgBudgetTbody') {
                const ta = tr.querySelector('textarea');
                rows += `<tr><td style="${TD};text-align:center">${esc(ins[0]?.value||'')}</td><td style="${TD}">${nl2br(esc(ta?.value||''))}</td><td style="${TD};text-align:right">${esc(ins[1]?.value||'')}</td></tr>`;
            } else {
                rows += `<tr><td style="${TD};text-align:center">${esc(ins[0]?.value||'')}</td><td style="${TD};text-align:center">${esc(ins[1]?.value||'')}</td><td style="${TD}">${nl2br(esc(ins[2]?.value||''))}</td><td style="${TD};text-align:right">${esc(ins[3]?.value||'')}</td></tr>`;
            }
        });
        return rows;
    }

    const orgRows  = readPlanRows('bpOrgPlanTbody');
    const eduRows  = readPlanRows('bpEduPlanTbody');
    const envRows  = readPlanRows('bpEnvPlanTbody');
    const medRows  = readPlanRows('bpMedPlanTbody');
    const foodRows = readPlanRows('bpFoodPlanTbody');
    const progRows = readPlanRows('bpProgPlanTbody');
    const progBudRows = readBudgetRows('bpProgBudgetTbody');
    const eduBudRows  = readBudgetRows('bpEduBudgetTbody');
    const welBudRows  = readBudgetRows('bpWelBudgetTbody');
    const envBudRows  = readBudgetRows('bpEnvBudgetTbody');

    // 총 사업예산 행 읽기
    let totalBudRows = '';
    document.getElementById('bpTotalBudgetTbody')?.querySelectorAll('tr').forEach(tr => {
        const labelEl = tr.querySelector('td');
        const ins = tr.querySelectorAll('input[type="text"]');
        totalBudRows += `<tr><td style="${TD};text-align:center;font-weight:600;background:#f1f5f9">${esc(labelEl?.textContent||'')}</td><td style="${TD};text-align:right">${esc(ins[0]?.value||'')}</td><td style="${TD};text-align:right">${esc(ins[1]?.value||'')}</td><td style="${TD};text-align:right">${esc(ins[2]?.value||'')}</td></tr>`;
    });

    // 인력 행 HTML
    let staffThs = staffLabels.map(l=>`<th style="${TH}">${l}</th>`).join('') + `<th style="${TH}">계</th>`;
    let staffTds = staff.map(v=>`<td style="${TD};text-align:center">${v}</td>`).join('') + `<td style="${TD};text-align:center;font-weight:700">${staffTotal}</td>`;
    const mH = [1,2,3,4,5,6,7,8,9,10,11,12].map(m=>`<th style="${TH};padding:.25rem .2rem;width:4%">${m}</th>`).join('');
    const planTH = `<tr><th style="${TH};width:14%">사업종류</th><th style="${TH};width:20%">세부사업명</th><th style="${TH}">세부사업내용</th><th style="${TH};width:10%">주기</th></tr>`;
    const budTH4 = (h1,h2,h3,h4) => `<tr><th style="${TH};width:16%">${h1}</th><th style="${TH};width:14%">${h2}</th><th style="${TH}">${h3}</th><th style="${TH};width:14%">예산(원)</th></tr>`;
    const budTH3 = (h1,h2,h3) => `<tr><th style="${TH};width:16%">${h1}</th><th style="${TH}">${h2}</th><th style="${TH};width:14%">예산(원)</th></tr>`;

    // ── PAGE 1: 표지
    const p1 = `<div class="bp-page" style="${PS}${PW}">
        <!-- 용지여백(위15 아래15 좌20 우20mm)에 맞춘 가장자리 선 -->
        <div style="margin:10mm 9mm;border:2px solid #222;height:calc(29.7cm - 45mm);box-sizing:border-box;display:flex;flex-direction:column;align-items:center;padding:1.4cm 1.2cm">
            <!-- 상단 1/3: 제목 + 년도 (가운데 정렬) -->
            <div style="flex:1;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.8rem">
                <div style="border-top:5px solid #111;border-bottom:5px solid #111;padding:.9rem 0 1.4rem;width:100%;text-align:center">
                    <div style="font-size:38pt;font-weight:900;letter-spacing:8px;color:#111;text-shadow:2px 2px 4px rgba(0,0,0,0.25)">사업계획서</div>
                </div>
                <div style="font-size:22pt;font-weight:600;color:#333">${year}년</div>
                <div style="font-size:9pt;color:#888;margin-top:.2rem">(장기요양기관 평가 2 사업계획)</div>
            </div>
            <!-- 중간 1/3: 로고 -->
            <div style="flex:1;display:flex;align-items:center;justify-content:center">
                <img src="/static/img/logo.svg" alt="목련통합재가센터 로고"
                     style="width:170px;height:170px;object-fit:contain">
            </div>
            <!-- 하단 1/3: 기관명 -->
            <div style="flex:1;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center">
                <div style="font-size:16pt;color:#555;font-weight:400;letter-spacing:2px;margin-bottom:.6rem">${esc(corpName)}</div>
                <div style="font-size:30pt;font-weight:900;color:#111;letter-spacing:3px">${esc(facName)}</div>
            </div>
        </div>
    </div>`;

    // ── PAGE 2: 목차 + 1.사업개요(기관정보)
    const p2 = `<div class="bp-page" style="${PS}${PW}">
        <div style="text-align:center;font-size:20pt;font-weight:900;color:#1e4d8c;border-bottom:2px solid #1e4d8c;padding-bottom:.5rem;margin-bottom:1.2rem">목 차</div>
        <p style="font-size:7.5pt;color:#888;margin-bottom:.8rem;text-align:center">※ 본 사업계획서는 2026년 장기요양기관 재가급여(주야간보호) 평가매뉴얼 평가지표 2번(사업계획)에 준하여 작성됨</p>
        <table style="${TBL}margin-bottom:1.4rem">
            <tbody>
                <tr style="background:#f0f4ff"><td style="${TD};font-weight:700;width:14%">1. 기관개요</td><td style="${TD};width:72%">기관정보 · 시설현황 · 인력현황 · 조직 및 업무분장 · 기관연혁</td></tr>
                <tr><td style="${TD};font-weight:700">2. 사업개요</td><td style="${TD}">사업대상 · 사업목표</td></tr>
                <tr style="background:#f0f4ff"><td style="${TD};font-weight:700">3. 사업내용</td><td style="${TD}">급여제공 · 사업항목별 내용 · 비급여 수가 · 일일 업무일정 · 연간 업무일정</td></tr>
                <tr><td style="${TD};font-weight:700">4. 사업계획</td><td style="${TD}">기관운영(행사운영·시설관리) · 서비스제공(의료재활·급식위생·프로그램) · 직원관리(교육·복지)</td></tr>
                <tr style="background:#f0f4ff"><td style="${TD};font-weight:700">5. 사업예산</td><td style="${TD}">시설관리예산 · 프로그램예산 · 교육예산 · 복지예산 · 총사업예산</td></tr>
            </tbody>
        </table>

        <div style="${H2}">1. 기관개요 ${EV('[평가 2-1] 기관운영')}</div>
        <p style="font-size:9pt;margin:.3rem 0 .5rem">◯ 사업개요<br>${nl2br(esc(projDesc))}</p>

        <p style="font-size:9pt;font-weight:700;margin:.4rem 0 .2rem">◯ 기관정보</p>
        <table style="${TBL}">
            <tbody>
                <tr><th style="${TH};width:16%;background:#2a5caa">법인명</th><td style="${TD}">${esc(corpName)}</td><th style="${TH};background:#2a5caa">법인대표</th><td style="${TD}">${esc(corpRep)}</td></tr>
                <tr><th style="${TH};background:#2a5caa">시설명</th><td style="${TD}">${esc(facName)}</td><th style="${TH};background:#2a5caa">시설대표</th><td style="${TD}">${esc(director)}</td></tr>
                <tr><th style="${TH};background:#2a5caa">기관번호</th><td style="${TD}">${esc(facNo)}</td><th style="${TH};background:#2a5caa">급여종류</th><td style="${TD}">${esc(svcTypes)}</td></tr>
                <tr><th style="${TH};background:#2a5caa">전화</th><td style="${TD}">${esc(tel)}</td><th style="${TH};background:#2a5caa">FAX</th><td style="${TD}">${esc(fax)}</td></tr>
                <tr><th style="${TH};background:#2a5caa">기관주소</th><td style="${TD}">${esc(address)}</td><th style="${TH};background:#2a5caa">입소정원</th><td style="${TD};text-align:left">${esc(capacity)}</td></tr>
            </tbody>
        </table>

        <p style="font-size:9pt;font-weight:700;margin:.5rem 0 .2rem">◯ 기관현황</p>
        <table style="${TBL}">
            <thead><tr>
                <th style="${TH};width:22%">구분</th>
                <th style="${TH}">생활실</th><th style="${TH}">사무실</th><th style="${TH}">프로그램실</th>
                <th style="${TH}">식당·조리실</th><th style="${TH}">화장실</th><th style="${TH}">목욕실·세탁장</th>
            </tr></thead>
            <tbody>${facStatusRows}</tbody>
        </table>

        <p style="font-size:9pt;font-weight:700;margin:.5rem 0 .2rem">◯ 시설규모 및 설비현황</p>
        <table style="${TBL}">
            <thead><tr><th style="${TH};width:16%">구분</th><th style="${TH};width:16%">면적(m²)</th><th style="${TH};width:16%">면적(평)</th><th style="${TH}">설비현황</th></tr></thead>
            <tbody>${facScaleRows}</tbody>
        </table>

        <p style="font-size:9pt;font-weight:700;margin:.6rem 0 .2rem">◯ 인력현황 (법적 인력배치 기준 준수)</p>
        <table style="${TBL}">
            <thead><tr>${staffThs}</tr></thead>
            <tbody><tr>${staffTds}</tr></tbody>
        </table>
        ${pn(1, TOTAL_PAGES)}
    </div>`;

    // 팀별 업무분장 읽기
    let teamWorkRows = '';
    document.getElementById('bpTeamWorkTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input,textarea');
        teamWorkRows += `<tr><td style="${TD};font-weight:600;text-align:center">${esc(ins[0]?.value||'')}</td><td style="${TD}">${nl2br(esc(ins[1]?.value||''))}</td></tr>`;
    });

    // ── PAGE 2b: 조직도 + 팀별 업무분장 + 기관 연혁
    const p2b = `<div class="bp-page" style="${PS}${PW}">
        ${orgChart ? `<p style="font-size:9pt;font-weight:700;margin:.2rem 0 .2rem">◯ 조직도</p>
        <div style="padding:.3rem 0">${bpBuildOrgChartHTML(bpParseOrgChart(orgChart), true)}</div>` : ''}

        ${teamWorkRows ? `<p style="font-size:9pt;font-weight:700;margin:.6rem 0 .2rem">◯ 팀별 업무분장</p>
        <table style="${TBL}">
            <thead><tr><th style="${TH};width:16%\">팀 그룹</th><th style="${TH}">업무 내용</th></tr></thead>
            <tbody>${teamWorkRows}</tbody>
        </table>` : ''}

        <p style="font-size:9pt;font-weight:700;margin:.6rem 0 .2rem">◯ 기관 연혁</p>
        <table style="${TBL}">
            <thead><tr><th style="${TH};width:18%">연도</th><th style="${TH}">내역</th></tr></thead>
            <tbody>${histRows}</tbody>
        </table>
        ${pn(2, TOTAL_PAGES)}
    </div>`;

    // ── PAGE 3: 2.사업목표 + 3.사업대상
    const p3 = `<div class="bp-page" style="${PS}${PW}">
        <div style="${H2}">2. 사업개요 ${EV('[평가 2-1] 기관운영')}</div>
        <p style="font-size:9pt;font-weight:700;margin:.3rem 0 .2rem">◯ 사업대상</p>
        <p style="font-size:9pt;margin:.3rem 0;white-space:pre-line">${nl2br(esc(target1))}</p>

        <p style="font-size:9pt;font-weight:700;margin:.6rem 0 .2rem">◯ 사업목표</p>
        <p style="font-size:9pt;margin:.3rem 0;white-space:pre-line">${nl2br(esc(goalDesc))}</p>

        <div style="${H2}">3. 사업내용 ${EV('[평가 2-2] 서비스제공')}</div>
        <p style="font-size:9pt;font-weight:700;margin:.3rem 0 .2rem">◯ 급여제공</p>
        <div class="bp-item-wrap" style="font-size:9pt;border:1px solid #c8d0da;border-radius:4px;padding:.5rem .7rem;margin:.3rem 0">${_wrapKeepItems(nl2br(esc(contentDesc)),'■')}</div>
        <p style="font-size:9pt;font-weight:700;margin:.8rem 0 .2rem">◯ 사업항목별 내용</p>
        <div class="bp-item-wrap" style="font-size:9pt;border:1px solid #c8d0da;border-radius:4px;padding:.5rem .7rem;margin:.3rem 0">${_wrapKeepItems(nl2br(esc(bizItems)),'■')}</div>
        ${pn(3, TOTAL_PAGES)}
    </div>`;

    // ── PAGE 4: 수입사업 + 비급여 수가 + 일일업무일정
    const p4 = `<div class="bp-page" style="${PS}${PW}">
        <div style="${H2}">3. 사업내용</div>
        <p style="font-size:9pt;font-weight:700;margin:.3rem 0 .2rem">◯ 수입사업</p>
        <table style="${TBL}">
            <thead><tr><th style="${TH};width:22%">항목</th><th style="${TH}">서비스 내용</th></tr></thead>
            <tbody>
                <tr><td style="${TD};text-align:center">요양급여수입</td><td style="${TD}">수급자에게 급여를 제공한 경우 장기요양급여비용 청구를 통해 공단으로부터 받는 장기요양급여비용</td></tr>
                <tr><td style="${TD};text-align:center">가산금 수입</td><td style="${TD}">인력추가배치, 간호사배치, 맞춤형 프로그램</td></tr>
                <tr><td style="${TD};text-align:center">본인부담금</td><td style="${TD}">장기요양급여 중 본인에게 수납한 비용</td></tr>
                <tr><td style="${TD};text-align:center">비급여 항목</td><td style="${TD}">식사재료비, 간식비, 이미용비</td></tr>
                <tr><td style="${TD};text-align:center">보조금</td><td style="${TD}">국가나 시·군·구로부터 받는 보조금</td></tr>
                <tr><td style="${TD};text-align:center">후원금</td><td style="${TD}">민간단체 및 개인으로부터 받는 후원금</td></tr>
            </tbody>
        </table>

        <p style="font-size:9pt;font-weight:700;margin:.5rem 0 .2rem">◯ 비급여 수가</p>
        <table style="${TBL};width:50%">
            <thead><tr><th style="${TH}">항목</th><th style="${TH}">금액(원)</th><th style="${TH}">비고</th></tr></thead>
            <tbody>
                <tr><td style="${TD};text-align:center">식사재료비</td><td style="${TD};text-align:right">${esc(mealFee)}</td><td style="${TD};text-align:center">1식 기준</td></tr>
                <tr><td style="${TD};text-align:center">간식비</td><td style="${TD};text-align:right">${esc(snackFee)}</td><td style="${TD};text-align:center">1식 기준</td></tr>
            </tbody>
        </table>

        <p style="font-size:9pt;font-weight:700;margin:.8rem 0 .4rem">◯ 일일 업무일정</p>
        <table style="${TBL};font-size:8pt">
            <thead><tr><th style="${TH};width:18%">시간</th><th style="${TH}">내용</th><th style="${TH};width:14%">비고</th></tr></thead>
            <tbody>${dailySchRows}</tbody>
        </table>
        ${pn(4, TOTAL_PAGES)}
    </div>`;

    // ── PAGE 5: 연간업무일정
    const p4b = `<div class="bp-page" style="${PS}${PW}">
        <div style="${H2}">3. 사업내용</div>
        <p style="font-size:9pt;font-weight:700;margin:.8rem 0 .4rem">◯ 연간 업무일정</p>
        <table style="${TBL};font-size:8pt">
            <thead><tr><th style="${TH};width:22%">업무</th>${mH}<th style="${TH};width:8%">비고</th></tr></thead>
            <tbody>${schRows}</tbody>
        </table>
        ${pn(5, TOTAL_PAGES)}
    </div>`;

    // ── PAGE 6: 5.사업계획 - 5-1.기관운영 + 5-2.서비스제공(의료재활)
    const p5 = `<div class="bp-page" style="${PS}${PW}">
        <div style="${H2}">4. 사업계획</div>

        <p style="font-size:10pt;font-weight:700;color:#1e4d8c;margin:.8rem 0 .2rem">4-1. 기관운영</p>
        <p style="font-size:8pt;color:#666;margin:0 0 .4rem">시설 및 설비 관리, 기관 내 행사운영 등</p>
        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.3rem 0 .2rem">◯ 기관 내 행사운영 사업 ${EV('[평가 2-1]')}</p>
        <table style="${TBL}"><thead>${planTH}</thead><tbody>${orgRows}</tbody></table></div>

        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.6rem 0 .2rem">◯ 시설 및 설비관리사업</p>
        <table style="${TBL}"><thead>${planTH}</thead><tbody>${envRows}</tbody></table></div>

        <p style="font-size:10pt;font-weight:700;color:#1e4d8c;margin:.8rem 0 .2rem">4-2. 서비스제공</p>
        <p style="font-size:8pt;color:#666;margin:0 0 .4rem">수급자(보호자)에게 제공하는 서비스 내용, 프로그램 등</p>
        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.3rem 0 .2rem">◯ 의료재활사업</p>
        <table style="${TBL}"><thead>${planTH}</thead><tbody>${medRows}</tbody></table></div>
        ${pn(6, TOTAL_PAGES)}
    </div>`;

    // ── PAGE 7: 5.사업계획 - 급식위생 + 프로그램
    const p6 = `<div class="bp-page" style="${PS}${PW}">
        <div style="${H2}">4. 사업계획</div>

        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.3rem 0 .2rem">◯ 급식위생사업</p>
        <table style="${TBL}"><thead>${planTH}</thead><tbody>${foodRows}</tbody></table></div>

        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.6rem 0 .2rem">◯ 프로그램 사업</p>
        <p style="font-size:8pt;color:#444;margin-bottom:.3rem">- 정기적으로 수급자의 심신 상태를 고려하여 적절한 인지기능 프로그램 및 신체활동프로그램을 제공한다.<br>- 가족교육 등 가족지지 및 참여프로그램을 제공하고, 반기 1회 가족 내방 프로그램을 운영한다.<br>- 5등급·인지지원등급 수급자 대상 인지활동형 프로그램을 제공한다.</p>
        <table style="${TBL};font-size:8.5pt">
            <thead><tr><th style="${TH};width:12%">프로그램<br>종류</th><th style="${TH};width:18%">세부프로그램명</th><th style="${TH}">세부프로그램내용</th><th style="${TH};width:10%">주기</th></tr></thead>
            <tbody>${progRows}</tbody>
        </table></div>
        ${pn(7, TOTAL_PAGES)}
    </div>`;

    // ── PAGE 8: 5.사업계획 - 5-3.직원관리
    const p6b = `<div class="bp-page" style="${PS}${PW}">
        <div style="${H2}">4. 사업계획</div>

        <p style="font-size:10pt;font-weight:700;color:#1e4d8c;margin:.8rem 0 .2rem">4-3. 직원관리</p>
        <p style="font-size:8pt;color:#666;margin:0 0 .4rem">보수&amp;복지제도, 직원교육 사업 등</p>
        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.3rem 0 .2rem">◯ 직원교육 사업</p>
        <table style="${TBL}"><thead>${planTH}</thead><tbody>${eduRows}</tbody></table></div>

        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.6rem 0 .2rem">◯ 보수&amp;복지제도 사업</p>
        <table style="${TBL}">
            <thead><tr><th style="${TH};width:22%">세부사업명</th><th style="${TH}">세부사업내용</th><th style="${TH};width:12%">주기</th><th style="${TH};width:12%">대상</th></tr></thead>
            <tbody>${welRows}</tbody>
        </table></div>
        ${pn(8, TOTAL_PAGES)}
    </div>`;

    // ── PAGE 9: 6.사업예산 (시설및설비관리 + 프로그램 + 직원교육)
    const p7 = `<div class="bp-page" style="${PS}${PW}">
        <div style="${H2}">5. 사업예산</div>

        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.3rem 0 .2rem">◯ 시설및설비관리 예산</p>
        <table style="${TBL}">${budTH4('구분','시기','산출내역','')}<tbody>${envBudRows}</tbody></table></div>

        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.5rem 0 .2rem">◯ 프로그램 예산</p>
        <table style="${TBL}">${budTH3('구분','산출내역','')}<tbody>${progBudRows}</tbody></table></div>

        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.5rem 0 .2rem">◯ 직원교육 예산</p>
        <table style="${TBL}">${budTH4('구분','시기','산출내역','')}<tbody>${eduBudRows}</tbody></table></div>
        ${pn(9, TOTAL_PAGES)}
    </div>`;

    // ── PAGE 10: 6.사업예산 (보수&복지제도 + 총사업예산 + 총예산메모 + 서명)
    const p8 = `<div class="bp-page" style="${PS}${PW}">
        <div style="${H2}">5. 사업예산</div>

        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.3rem 0 .2rem">◯ 보수&amp;복지제도 예산</p>
        <table style="${TBL}">${budTH4('구분','시기','산출내역','')}<tbody>${welBudRows}</tbody></table></div>

        <div class="bp-keep-section"><p style="font-size:9pt;font-weight:700;margin:.5rem 0 .2rem">◯ 총 사업예산 <span style="font-size:7.5pt;font-weight:400;color:#64748b;margin-left:.4rem">(단위 : 원)</span></p>
        <table style="${TBL}">
            <thead><tr><th style="${TH};width:20%">회계별</th><th style="${TH};width:24%">수입</th><th style="${TH};width:24%">지출</th><th style="${TH};width:24%">비고</th></tr></thead>
            <tbody>${totalBudRows}</tbody>
        </table></div>
        

        <div style="font-size:9pt;border:1px solid #c8d0da;border-radius:4px;padding:.5rem .7rem;margin:.6rem 0">
            <strong>총 사업예산 메모:</strong> ${nl2br(esc(budgetNote))}
        </div>

        <div style="margin-top:2rem;font-size:10pt">
            <p style="margin:.3rem 0">작성일: ${esc(writeDate)}</p>
            <p style="margin:.5rem 0;display:flex;align-items:center;gap:.5rem">${esc(facName)} 시설장 &nbsp;<strong>${esc(signName)}</strong> &nbsp;<img src="/static/img/jikIn.png" alt="직인" style="width:60px;height:60px;object-fit:contain;vertical-align:middle;opacity:.85"></p>
        </div>

        ${pn(10, TOTAL_PAGES)}
    </div>`;

    return `<div id="bp-preview-scaler" style="display:flex;flex-direction:column;gap:2.8rem;align-items:center">
        ${p1}${p2}${p2b}${p3}${p4}${p4b}${p5}${p6}${p6b}${p7}${p8}
    </div>`;
}

// ── 인쇄
function printBizPlan() { quickPrint('bizplan'); }

function savePdfBizPlan() {
    printBizPlan();
}

/* ══════════════════════════════════════════════════════════
   사업계획서 저장 / 불러오기
   ══════════════════════════════════════════════════════════ */

/** 폼 전체 데이터를 객체로 수집 */
function _collectBizPlanForm() {
    const fv = id => document.getElementById(id)?.value || '';

    // 단일 입력 필드
    const fields = {};
    [
        'bpYear','bpCorpName','bpFacName','bpCorpRep','bpDirector','bpWriteDate',
        'bpFacNo','bpServiceTypes','bpTel','bpFax','bpAddress',
        'bpCapacity','bpDesignationDate',
        'bpStaff0','bpStaff1','bpStaff2','bpStaff3','bpStaff4','bpStaff5','bpStaff6',
        'bpProjDesc','bpTarget1',
        'bpGoalDesc','bpContentDesc','bpBizItems','bpMealFee','bpSnackFee',
        'bpEvalDesc','bpBudgetNote','bpSignName','bpOrgChart'
    ].forEach(id => { fields[id] = fv(id); });

    // 기관 연혁
    const history = [];
    document.getElementById('bpHistoryTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input,textarea');
        history.push({ year: ins[0]?.value||'', desc: ins[1]?.value||'' });
    });

    // 연간 업무일정
    const schedule = [];
    document.getElementById('bpScheduleTbody')?.querySelectorAll('tr').forEach(tr => {
        const nameI = tr.querySelector('input[type="text"]');
        const noteI = tr.querySelector('.bp-note-input');
        const months = [];
        tr.querySelectorAll('.bp-sch-chk').forEach((c,i) => { if (c.checked) months.push(i+1); });
        schedule.push({ name: nameI?.value||'', months, note: noteI?.value||'' });
    });

    // 일일 업무일정
    const dailySchedule = [];
    document.getElementById('bpDailyScheduleTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input[type="text"]');
        dailySchedule.push({ time: ins[0]?.value||'', content: ins[1]?.value||'', note: ins[2]?.value||'' });
    });

    // 복지 테이블
    const welfare = [];
    document.getElementById('bpWelfareTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input[type="text"]');
        welfare.push([ins[0]?.value||'', ins[1]?.value||'', ins[2]?.value||'', ins[3]?.value||'']);
    });

    // 사업계획 테이블들 (4열)
    function readPlanTbody(id) {
        const rows = [];
        document.getElementById(id)?.querySelectorAll('tr').forEach(tr => {
            const ins = tr.querySelectorAll('input[type="text"],textarea');
            rows.push([ins[0]?.value||'', ins[1]?.value||'', ins[2]?.value||'', ins[3]?.value||'']);
        });
        return rows;
    }
    // 예산 테이블들 (4열, prog는 3열)
    function readBudgetTbody(id) {
        const rows = [];
        document.getElementById(id)?.querySelectorAll('tr').forEach(tr => {
            const ins = tr.querySelectorAll('input[type="text"]');
            if (id === 'bpProgBudgetTbody') {
                const ta = tr.querySelector('textarea');
                rows.push([ins[0]?.value||'', ta?.value||'', ins[1]?.value||'']);
            } else {
                rows.push([ins[0]?.value||'', ins[1]?.value||'', ins[2]?.value||'', ins[3]?.value||'']);
            }
        });
        return rows;
    }
    // 총 사업예산 테이블
    function readTotalBudgetTbody() {
        const rows = [];
        document.getElementById('bpTotalBudgetTbody')?.querySelectorAll('tr').forEach(tr => {
            const labelEl = tr.querySelector('td');
            const ins = tr.querySelectorAll('input[type="text"]');
            rows.push([labelEl?.textContent||'', ins[0]?.value||'', ins[1]?.value||'', ins[2]?.value||'']);
        });
        return rows;
    }

    // 기관현황 (가로형)
    const facStatus = [];
    document.getElementById('bpFacStatusTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input[type="text"]');
        facStatus.push({ label: ins[0]?.value||'', c1: ins[1]?.value||'', c2: ins[2]?.value||'', c3: ins[3]?.value||'', c4: ins[4]?.value||'', c5: ins[5]?.value||'', c6: ins[6]?.value||'' });
    });

    // 시설규모 및 설비현황
    const facScale = [];
    document.getElementById('bpFacScaleTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input[type="text"]');
        facScale.push({ section: ins[0]?.value||'', m2: ins[1]?.value||'', pyung: ins[2]?.value||'', equip: ins[3]?.value||'' });
    });

    // 팀별 업무분장
    const teamWork = [];
    document.getElementById('bpTeamWorkTbody')?.querySelectorAll('tr').forEach(tr => {
        const ins = tr.querySelectorAll('input,textarea');
        teamWork.push([ins[0]?.value||'', ins[1]?.value||'']);
    });

    return {
        ...fields,
        history, schedule, dailySchedule, welfare, teamWork, facStatus, facScale,
        orgPlan:   readPlanTbody('bpOrgPlanTbody'),
        eduPlan:   readPlanTbody('bpEduPlanTbody'),
        envPlan:   readPlanTbody('bpEnvPlanTbody'),
        medPlan:   readPlanTbody('bpMedPlanTbody'),
        foodPlan:  readPlanTbody('bpFoodPlanTbody'),
        progPlan:  readPlanTbody('bpProgPlanTbody'),
        progBudget: readBudgetTbody('bpProgBudgetTbody'),
        eduBudget:  readBudgetTbody('bpEduBudgetTbody'),
        welBudget:  readBudgetTbody('bpWelBudgetTbody'),
        envBudget:  readBudgetTbody('bpEnvBudgetTbody'),
        totalBudget: readTotalBudgetTbody(),
        bpNodePositions: window._bpNodePositions || {},
    };
}

/** 수집된 데이터를 폼에 복원 */
function _restoreBizPlanForm(d) {
    if (!d) return;
    const sv = (id, v) => { const el = document.getElementById(id); if (el) el.value = v||''; };

    [
        'bpYear','bpCorpName','bpFacName','bpCorpRep','bpDirector','bpWriteDate',
        'bpFacNo','bpServiceTypes','bpTel','bpFax','bpAddress',
        'bpCapacity','bpDesignationDate',
        'bpStaff0','bpStaff1','bpStaff2','bpStaff3','bpStaff4','bpStaff5','bpStaff6',
        'bpProjDesc','bpTarget1',
        'bpGoalDesc','bpContentDesc','bpMealFee','bpSnackFee',
        'bpEvalDesc','bpBudgetNote','bpSignName'
    ].forEach(id => sv(id, d[id]));

    // 사업항목별 내용 (저장된 값이 있을 때만 덮어쓰기)
    if (d.bpBizItems) {
        const el = document.getElementById('bpBizItems');
        if (el) el.value = d.bpBizItems;
    }

    // 조직도 (저장된 값이 있을 때만 덮어쓰기)
    if (d.bpOrgChart) {
        const ocEl = document.getElementById('bpOrgChart');
        if (ocEl) ocEl.value = d.bpOrgChart;
    }
    // 저장된 노드 위치 복원 → localStorage에 미리 넣어 parseTreeToFlow가 찾을 수 있게 함
    if (d.bpNodePositions && Object.keys(d.bpNodePositions).length > 0) {
        window._bpNodePositions = d.bpNodePositions;
        try { localStorage.setItem('bp_flow_positions', JSON.stringify(d.bpNodePositions)); } catch(e) {}
    }
    // React Flow 업데이트
    setTimeout(() => {
        if (typeof bpUpdateReactFlowText === 'function') {
            bpUpdateReactFlowText(document.getElementById('bpOrgChart')?.value || '');
        }
        bpRenderOrgChart();
    }, 200);

    // 기관 연혁
    const histTbody = document.getElementById('bpHistoryTbody');
    if (histTbody && d.history) {
        histTbody.innerHTML = '';
        d.history.forEach(r => histTbody.insertAdjacentHTML('beforeend', bpHistoryRowHTML(r.year, r.desc)));
    }
    // 연간 업무일정
    const schTbody = document.getElementById('bpScheduleTbody');
    if (schTbody && d.schedule) {
        schTbody.innerHTML = '';
        d.schedule.forEach(r => schTbody.insertAdjacentHTML('beforeend', bpScheduleRowHTML(r.name, r.months, r.note)));
    }
    // 일일 업무일정
    const dailyTbody = document.getElementById('bpDailyScheduleTbody');
    if (dailyTbody && d.dailySchedule) {
        dailyTbody.innerHTML = '';
        d.dailySchedule.forEach(r => dailyTbody.insertAdjacentHTML('beforeend', bpDailyScheduleRowHTML(r.time, r.content, r.note)));
    }
    // 복지 테이블
    const welTbody = document.getElementById('bpWelfareTbody');
    if (welTbody && d.welfare) {
        welTbody.innerHTML = '';
        d.welfare.forEach(r => welTbody.insertAdjacentHTML('beforeend', bpWelfareRowHTML(r[0],r[1],r[2],r[3])));
    }
    // 팀별 업무분장
    const twTbody = document.getElementById('bpTeamWorkTbody');
    if (twTbody && d.teamWork) {
        twTbody.innerHTML = '';
        d.teamWork.forEach(r => twTbody.insertAdjacentHTML('beforeend', bpTeamWorkRowHTML(r[0], r[1])));
    }
    // 사업계획 테이블
    function restorePlan(tbodyId, rows) {
        const tb = document.getElementById(tbodyId);
        if (!tb || !rows) return;
        tb.innerHTML = '';
        rows.forEach(r => tb.insertAdjacentHTML('beforeend', bpPlanRowHTML(r[0],r[1],r[2],r[3])));
    }
    function restoreBudget(tbodyId, rows) {
        const tb = document.getElementById(tbodyId);
        if (!tb || !rows) return;
        tb.innerHTML = '';
        rows.forEach(r => {
            if (tbodyId === 'bpProgBudgetTbody') {
                tb.insertAdjacentHTML('beforeend', bpProgBudgetRowHTML(r[0], r[1], r[2]));
            } else {
                tb.insertAdjacentHTML('beforeend', bpBudgetRowHTML(r[0], r[1], r[2], r[3]));
            }
        });
    }
    function restoreTotalBudget(rows) {
        const tb = document.getElementById('bpTotalBudgetTbody');
        if (!tb || !rows) return;
        tb.innerHTML = '';
        rows.forEach(r => tb.insertAdjacentHTML('beforeend', bpTotalBudgetRowHTML(r[0], r[1], r[2], r[3])));
    }
    restorePlan('bpOrgPlanTbody',   d.orgPlan);
    restorePlan('bpEduPlanTbody',   d.eduPlan);
    restorePlan('bpEnvPlanTbody',   d.envPlan);
    restorePlan('bpMedPlanTbody',   d.medPlan);
    restorePlan('bpFoodPlanTbody',  d.foodPlan);
    restorePlan('bpProgPlanTbody',  d.progPlan);
    restoreBudget('bpProgBudgetTbody', d.progBudget);
    restoreBudget('bpEduBudgetTbody',  d.eduBudget);
    restoreBudget('bpWelBudgetTbody',  d.welBudget);
    restoreBudget('bpEnvBudgetTbody',  d.envBudget);
    restoreTotalBudget(d.totalBudget);

    // 기관현황 (가로형)
    const fsTbody = document.getElementById('bpFacStatusTbody');
    if (fsTbody && d.facStatus) {
        fsTbody.innerHTML = '';
        d.facStatus.forEach(r => fsTbody.insertAdjacentHTML('beforeend', bpFacStatusRowHTML(r.label, r.c1, r.c2, r.c3, r.c4, r.c5, r.c6)));
    }
    // 시설규모 및 설비현황
    const fscTbody = document.getElementById('bpFacScaleTbody');
    if (fscTbody && d.facScale) {
        fscTbody.innerHTML = '';
        d.facScale.forEach(r => fscTbody.insertAdjacentHTML('beforeend', bpFacScaleRowHTML(r.section, r.m2, r.pyung, r.equip)));
    }

    bpUpdateHeads();
    setTimeout(() => bpRenderOrgChart(), 100);
}

/* ═══════════════════════════════════════════════════════
   사업계획서 버전 관리
   ─────────────────────────────────────────────────────── */
let _bpCurrentDocId   = null;   // 현재 열린 문서 ID
let _bpCurrentDocVer  = null;   // 현재 버전 번호
let _bpCurrentDocYear = null;   // 현재 문서의 연도 (연도 변경 시 새 문서 생성)

/** 저장하기 (버전 관리). silent=true 이면 토스트/버튼 변경 생략 */
async function saveBizPlanDraft(silent) {
    const btn = document.getElementById('btnSaveBizPlan');
    if (!silent && btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> 저장 중…'; }
    try {
        const form = _collectBizPlanForm();
        const thisYear = form.bpYear || '';
        // 연도가 바뀌면 새 문서로 시작
        if (_bpCurrentDocId && _bpCurrentDocYear && thisYear && thisYear !== _bpCurrentDocYear) {
            _bpCurrentDocId  = null;
            _bpCurrentDocVer = null;
            if (!silent) _bpShowToast(`📅 ${thisYear}년 — 새 버전 이력으로 저장합니다.`);
        }
        const payload = { form };
        if (_bpCurrentDocId) payload.doc_id = _bpCurrentDocId;

        const res = await fetch('/api/bizplan-drafts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!res.ok) {
            const errText = await res.text().catch(() => res.status);
            throw new Error(`서버 오류 (${res.status}): ${errText}`);
        }
        const data = await res.json();
        _bpCurrentDocId   = data.doc_id;
        _bpCurrentDocVer  = data.ver;
        _bpCurrentDocYear = form.bpYear || '';
        // 저장 완료 후 마지막 수정자 메타 갱신
        _bpSetAllEditMeta(data.savedBy || BP_EDIT_USER, data.savedAt || '');
        if (!silent) {
            _bpShowToast(`✅ Ver.${data.ver} 저장 완료 (${data.savedAt})`);  
            if (btn) btn.innerHTML = `<i class="fas fa-save"></i> 저장됨 (Ver.${data.ver})`;
            setTimeout(() => {
                if (btn) btn.innerHTML = `<i class="fas fa-save"></i> 저장하기`;
            }, 3000);
        }
    } catch (e) {
        if (!silent) {
            _bpShowToast('❌ 저장 실패: ' + e.message, true);
            if (btn) btn.innerHTML = '<i class="fas fa-save"></i> 저장하기';
        } else {
            console.error('자동저장 실패:', e.message);
        }
    } finally {
        if (!silent && btn) btn.disabled = false;
    }
}

/** 이력 모달 열기 */
async function openBizPlanHistory() {
    document.getElementById('bizplanHistoryModal').style.display = 'flex';
    document.getElementById('bphDocList').style.display = 'block';
    document.getElementById('bphVersionPanel').style.display = 'none';
    await _bphLoadDocList();
}

function closeBizPlanHistoryDirect() {
    document.getElementById('bizplanHistoryModal').style.display = 'none';
}
function closeBizPlanHistory(e) {
    if (e.target === document.getElementById('bizplanHistoryModal')) closeBizPlanHistoryDirect();
}

/** 문서 목록 로드 (연도별 탭 – 버전 단위로 최근 5개 표시) */
let _bphActiveYear = null;

async function _bphLoadDocList() {
    const container = document.getElementById('bphDocList');
    container.innerHTML = '<div class="gh-loading"><i class="fas fa-spinner fa-spin"></i> 불러오는 중…</div>';
    try {
        const res = await fetch('/api/bizplan-drafts');
        const docs = await res.json();
        if (!docs.length) {
            container.innerHTML = '<div class="gh-empty">저장된 사업계획서가 없습니다.</div>';
            return;
        }

        // 모든 버전을 평탄화하여 연도별 그룹화
        const yearMap = {};
        docs.forEach(d => {
            const yr = (d.versions && d.versions[0] && d.versions[0].form && d.versions[0].form.bpYear)
                ? d.versions[0].form.bpYear
                : (String(d.title).match(/(\d{4})/) || ['',''])[1] || '기타';
            if (!yearMap[yr]) yearMap[yr] = [];
            (d.versions || []).forEach(v => {
                yearMap[yr].push({ docId: d.id, title: d.title, ver: v.ver, savedAt: v.savedAt, savedBy: v.savedBy });
            });
        });

        // 최신 연도 순 정렬, 최대 4년
        const years = Object.keys(yearMap).sort((a, b) => b - a).slice(0, 4);

        if (!_bphActiveYear || !years.includes(_bphActiveYear)) {
            _bphActiveYear = years[0];
        }

        // 탭 렌더링
        const tabs = years.map(yr => `
            <button class="bph-year-tab ${yr === _bphActiveYear ? 'active' : ''}" onclick="_bphSelectYear('${yr}')">${yr}년</button>
        `).join('');

        // 선택 연도의 버전 목록: 최신순 정렬 후 최대 5개
        const activeVersions = (yearMap[_bphActiveYear] || [])
            .sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''))
            .slice(0, 5);

        const items = activeVersions.map(v => `
            <div class="gh-doc-item ${_bpCurrentDocId === v.docId && _bpCurrentDocVer === v.ver ? 'gh-current' : ''}">
                <div class="gh-doc-info">
                    <div class="gh-doc-title">${escHtml(v.title)} <span style="font-size:.78rem;font-weight:400;color:#64748b">Ver.${v.ver}</span></div>
                    <div class="gh-doc-meta">저장일시: ${v.savedAt} &nbsp;|&nbsp; 저장자: <strong>${escHtml(v.savedBy || '-')}</strong></div>
                </div>
                <div class="gh-doc-actions">
                    <button class="btn btn-sm btn-primary" onclick="bphLoadVersion('${v.docId}', ${v.ver})">
                        <i class="fas fa-folder-open"></i> 불러오기
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="bphDeleteVersion('${v.docId}', ${v.ver})">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>`).join('');

        container.innerHTML = `
            <div class="bph-year-tabs">${tabs}</div>
            <div class="bph-year-docs">${items || '<div class="gh-empty">저장된 이력이 없습니다.</div>'}</div>
        `;
    } catch (e) {
        container.innerHTML = `<div class="gh-empty">오류: ${e.message}</div>`;
    }
}

function _bphSelectYear(yr) {
    _bphActiveYear = yr;
    _bphLoadDocList();
}

/** 특정 문서의 버전 목록 표시 */
async function bphOpenVersions(docId, title) {
    const panel = document.getElementById('bphVersionPanel');
    const list  = document.getElementById('bphVersionList');
    document.getElementById('bphVersionDocTitle').textContent = title;
    list.innerHTML = '<li class="gh-loading"><i class="fas fa-spinner fa-spin"></i></li>';
    document.getElementById('bphDocList').style.display = 'none';
    panel.style.display = 'block';
    try {
        const res = await fetch(`/api/bizplan-drafts/${docId}`);
        const doc = await res.json();
        list.innerHTML = doc.versions.slice().reverse().map(v => `
            <li class="gh-ver-item">
                <div class="gh-ver-info">
                    <span class="gh-ver-badge">Ver.${v.ver}</span>
                    <span class="gh-ver-date">${v.savedAt}</span>
                    <span class="gh-ver-by">저장: ${escHtml(v.savedBy)}</span>
                </div>
                <div class="gh-ver-actions">
                    <button class="btn btn-sm btn-primary" onclick="bphLoadVersion('${docId}', ${v.ver})">
                        <i class="fas fa-upload"></i> 불러오기
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="bphDeleteVersion('${docId}', ${v.ver})">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </li>`).join('');
    } catch (e) {
        list.innerHTML = `<li class="gh-empty">오류: ${e.message}</li>`;
    }
}

function bphBackToDocList() {
    document.getElementById('bphVersionPanel').style.display = 'none';
    document.getElementById('bphDocList').style.display = 'block';
}

/** 최신 버전 불러오기 */
async function bphLoadLatest(docId) {
    try {
        const res = await fetch(`/api/bizplan-drafts/${docId}`);
        const doc = await res.json();
        if (!doc.versions || !doc.versions.length) return;
        const latest = doc.versions[doc.versions.length - 1];
        _bphApplyVersion(docId, latest);
    } catch (e) {
        alert('불러오기 실패: ' + e.message);
    }
}

/** 특정 버전 불러오기 */
async function bphLoadVersion(docId, ver) {
    try {
        const res = await fetch(`/api/bizplan-drafts/${docId}/versions/${ver}`);
        const v = await res.json();
        _bphApplyVersion(docId, v);
    } catch (e) {
        alert('불러오기 실패: ' + e.message);
    }
}

function _bphApplyVersion(docId, v) {
    _restoreBizPlanForm(v.form);
    _bpCurrentDocId   = docId;
    _bpCurrentDocVer  = v.ver;
    _bpCurrentDocYear = v.form?.bpYear || null;
    // 불러온 버전의 마지막 수정자 정보 반영
    _bpSetAllEditMeta(v.savedBy || '-', v.savedAt || '');
    closeBizPlanHistoryDirect();
    const btn = document.getElementById('btnSaveBizPlan');
    if (btn) btn.innerHTML = `<i class="fas fa-save"></i> 저장하기 (Ver.${v.ver} 불러옴)`;
    _bpShowToast(`📂 Ver.${v.ver} 불러오기 완료`);
}

/** 문서 전체 삭제 */
async function bphDeleteDoc(docId) {
    if (!confirm('이 사업계획서(전체 이력 포함)를 삭제하시겠습니까?')) return;
    await fetch(`/api/bizplan-drafts/${docId}`, { method: 'DELETE' });
    if (_bpCurrentDocId === docId) { _bpCurrentDocId = null; _bpCurrentDocVer = null; }
    await _bphLoadDocList();
}

/** 특정 버전 삭제 */
async function bphDeleteVersion(docId, ver) {
    if (!confirm(`Ver.${ver}을 삭제하시겠습니까?`)) return;
    await fetch(`/api/bizplan-drafts/${docId}/versions/${ver}`, { method: 'DELETE' });
    await bphOpenVersions(docId, document.getElementById('bphVersionDocTitle').textContent);
}

/** 토스트 메시지 */
function _bpShowToast(msg, isError = false) {
    const el = document.getElementById('bpSaveToast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'gh-save-toast' + (isError ? ' gh-toast-error' : '');
    el.style.display = 'block';
    clearTimeout(el._timer);
    el._timer = setTimeout(() => { el.style.display = 'none'; }, 3500);
}

// 하위 호환: 구 버전 함수명 유지
function openBizPlanDraftModal() { openBizPlanHistory(); }
function closeBizPlanDraftModal() { closeBizPlanHistoryDirect(); }

// ── PDF 저장 (보고서) ─────────────────────────
function savePdfReport() {
    const title = document.getElementById('rptTitle')?.value || '보고서';
    document.title = title;
    printSection('print-report',
        '@page { size: A4 portrait; margin: 8mm 10mm 8mm 10mm; }',
        'rpt-page-style', {
            onAfter: () => { document.title = 'AIDocuFlux - 보고서 작성'; }
        });
}

// ── PDF 저장 (양식) ─────────────────────────
function savePdfGianser() {
    const title = document.getElementById('gianserTitle')?.value || '문서';
    document.title = title;
    printSection('print-gianser',
        '@page { size: A4 portrait; margin: 8mm 10mm 8mm 10mm; }',
        'gianser-page-style', {
            onAfter: () => { document.title = 'AIDocuFlux - 보고서 작성'; }
        });
}

// ── 인쇄 미리보기 눈금자 & 레이아웃 ──────────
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
    const syncSize = () => {
        rulerH.style.width = (previewEl.offsetWidth || previewEl.scrollWidth || 800) + 'px';
        rulerHLabels.style.width = rulerH.style.width;
        rulerV.style.height = (previewEl.scrollHeight || previewEl.offsetHeight || 1200) + 'px';
        rulerVLabels.style.height = rulerV.style.height;
    };
    setTimeout(syncSize, 300);
    setTimeout(syncSize, 1000);
}

