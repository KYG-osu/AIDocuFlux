/**
 * ══════════════════════════════════════════════════════════
 *  Excel-like Table Editor
 *  Vanilla JS 구현 - 가벼운 스프레드시트 편집 기능
 * ══════════════════════════════════════════════════════════
 */

class TableEditor {
    constructor(table) {
        this.table = table;
        this.selectedCell = null;
        this.selectedRange = { start: null, end: null };
        this.clipboard = [];
        this.isEditing = false;
        this.isSelecting = false;
        this.editingCell = null;
        
        this.init();
    }

    init() {
        // 테이블의 모든 셀을 contenteditable하게 설정하지 않음
        // 대신 클릭 시에만 편집 모드로 전환
        this.setupEventListeners();
        this.markCellsEditable();
    }

    markCellsEditable() {
        const rows = this.table.querySelectorAll('tbody tr');
        rows.forEach((row, rowIdx) => {
            const cells = row.querySelectorAll('td');
            cells.forEach((cell, colIdx) => {
                if (!cell.classList.contains('fd-fin-label') && 
                    !cell.classList.contains('text-center') || 
                    cell.classList.contains('text-right')) {
                    // 수정 가능한 셀에 data 속성 추가
                    cell.dataset.row = rowIdx;
                    cell.dataset.col = colIdx;
                    cell.dataset.editable = 'true';
                }
            });
        });
    }

    setupEventListeners() {
        // 셀 클릭: 선택 또는 편집
        this.table.addEventListener('click', (e) => {
            const cell = e.target.closest('td');
            if (cell && cell.closest('tbody')) {
                if (e.detail === 2) {
                    // 더블클릭: 편집 모드
                    this.editCell(cell);
                } else {
                    // 싱글클릭: 선택
                    if (e.shiftKey) {
                        this.selectRange(this.selectedCell, cell);
                    } else if (e.ctrlKey || e.metaKey) {
                        this.toggleCellSelection(cell);
                    } else {
                        this.selectCell(cell);
                    }
                }
            }
        });

        // 방향키: 셀 이동
        this.table.addEventListener('keydown', (e) => {
            if (this.isEditing) return;

            const { row, col } = this.getCellPosition(this.selectedCell);
            if (row === null) return;

            let newRow = row, newCol = col;

            switch (e.key) {
                case 'ArrowUp':
                    newRow = Math.max(0, row - 1);
                    e.preventDefault();
                    break;
                case 'ArrowDown':
                    newRow = Math.min(this.getRowCount() - 1, row + 1);
                    e.preventDefault();
                    break;
                case 'ArrowLeft':
                    newCol = Math.max(0, col - 1);
                    e.preventDefault();
                    break;
                case 'ArrowRight':
                    newCol = Math.min(this.getColCount() - 1, col + 1);
                    e.preventDefault();
                    break;
                case 'Enter':
                    this.editCell(this.selectedCell);
                    e.preventDefault();
                    return;
                case 'Delete':
                case 'Backspace':
                    if (this.selectedCell) {
                        this.selectedCell.textContent = '';
                        this.triggerChange();
                    }
                    e.preventDefault();
                    return;
                default:
                    return;
            }

            const newCell = this.getCellAt(newRow, newCol);
            if (newCell) this.selectCell(newCell);
        });

        // Ctrl+C: 복사
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
                const table = e.target.closest('.fd-fin-print-table, .fd-act-print-table, .fd-elder-print-table');
                if (table && table.contains(this.selectedCell)) {
                    this.copyCells();
                }
            }
        });

        // Ctrl+V: 붙여넣기
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
                const table = e.target.closest('.fd-fin-print-table, .fd-act-print-table, .fd-elder-print-table');
                if (table && table.contains(this.selectedCell)) {
                    this.pasteCells();
                    e.preventDefault();
                }
            }
        });

        // 셀 드래그 선택
        this.table.addEventListener('mousedown', (e) => {
            const cell = e.target.closest('td');
            if (cell && cell.closest('tbody')) {
                this.isSelecting = true;
                this.selectCell(cell);
            }
        });

        this.table.addEventListener('mouseover', (e) => {
            if (!this.isSelecting) return;
            const cell = e.target.closest('td');
            if (cell && cell.closest('tbody')) {
                this.selectRange(this.selectedCell, cell);
            }
        });

        document.addEventListener('mouseup', () => {
            this.isSelecting = false;
        });
    }

    selectCell(cell) {
        if (this.selectedCell) {
            this.selectedCell.classList.remove('cell-selected');
        }
        this.selectedCell = cell;
        cell.classList.add('cell-selected');
        this.selectedRange = { start: cell, end: cell };
        this.clearRangeSelection();
    }

    toggleCellSelection(cell) {
        cell.classList.toggle('cell-selected');
    }

    selectRange(startCell, endCell) {
        if (!startCell) return;

        const { row: r1, col: c1 } = this.getCellPosition(startCell);
        const { row: r2, col: c2 } = this.getCellPosition(endCell);

        if (r1 === null || r2 === null) return;

        const minRow = Math.min(r1, r2);
        const maxRow = Math.max(r1, r2);
        const minCol = Math.min(c1, c2);
        const maxCol = Math.max(c1, c2);

        this.clearRangeSelection();

        const rows = this.table.querySelectorAll('tbody tr');
        for (let r = minRow; r <= maxRow; r++) {
            const cells = rows[r].querySelectorAll('td');
            for (let c = minCol; c <= maxCol; c++) {
                if (cells[c]) {
                    cells[c].classList.add('cell-range-selected');
                }
            }
        }

        this.selectedRange = { start: startCell, end: endCell };
    }

    clearRangeSelection() {
        this.table.querySelectorAll('.cell-range-selected').forEach(cell => {
            cell.classList.remove('cell-range-selected');
        });
    }

    editCell(cell) {
        if (!cell || this.isEditing) return;

        this.isEditing = true;
        this.editingCell = cell;
        const originalContent = cell.textContent;

        const input = document.createElement('input');
        input.type = 'text';
        input.value = originalContent;
        input.className = 'cell-editor-input';

        cell.innerHTML = '';
        cell.appendChild(input);
        input.focus();
        input.select();

        const saveEdit = () => {
            if (!cell.contains(input)) return; // 이미 저장됨

            const newValue = input.value;
            input.remove();
            cell.textContent = newValue;
            this.isEditing = false;
            this.editingCell = null;

            // 수식 계산
            if (newValue.startsWith('=')) {
                this.calculateFormula(cell, newValue);
            }

            this.triggerChange();
        };

        input.addEventListener('blur', saveEdit);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                saveEdit();
                const { row, col } = this.getCellPosition(cell);
                const nextCell = this.getCellAt(row + 1, col);
                if (nextCell) this.selectCell(nextCell);
            } else if (e.key === 'Escape') {
                input.remove();
                cell.textContent = originalContent;
                this.isEditing = false;
                this.editingCell = null;
            } else if (e.key === 'Tab') {
                e.preventDefault();
                saveEdit();
                const { row, col } = this.getCellPosition(cell);
                const nextCell = this.getCellAt(row, col + 1);
                if (nextCell) {
                    this.selectCell(nextCell);
                    this.editCell(nextCell);
                }
            }
        });
    }

    copyCells() {
        const rows = this.table.querySelectorAll('tbody tr');
        const { row: r1, col: c1 } = this.getCellPosition(this.selectedRange.start);
        const { row: r2, col: c2 } = this.getCellPosition(this.selectedRange.end);

        if (r1 === null) return;

        const minRow = Math.min(r1, r2);
        const maxRow = Math.max(r1, r2);
        const minCol = Math.min(c1, c2);
        const maxCol = Math.max(c1, c2);

        this.clipboard = [];

        for (let r = minRow; r <= maxRow; r++) {
            const rowData = [];
            const cells = rows[r].querySelectorAll('td');
            for (let c = minCol; c <= maxCol; c++) {
                if (cells[c]) {
                    rowData.push(cells[c].textContent.trim());
                }
            }
            this.clipboard.push(rowData);
        }

        console.log('복사됨:', this.clipboard);
    }

    pasteCells() {
        if (this.clipboard.length === 0) return;

        const { row, col } = this.getCellPosition(this.selectedCell);
        if (row === null) return;

        const rows = this.table.querySelectorAll('tbody tr');

        this.clipboard.forEach((rowData, dRow) => {
            const targetRow = row + dRow;
            if (targetRow >= rows.length) return;

            const cells = rows[targetRow].querySelectorAll('td');
            rowData.forEach((value, dCol) => {
                const targetCol = col + dCol;
                if (targetCol < cells.length) {
                    cells[targetCol].textContent = value;
                }
            });
        });

        this.triggerChange();
    }

    calculateFormula(cell, formula) {
        // 간단한 SUM, AVERAGE 지원
        try {
            if (formula.startsWith('=SUM(')) {
                const range = formula.match(/=SUM\(([^)]+)\)/);
                if (range) {
                    const sum = this.getFormulaSum(range[1]);
                    cell.textContent = sum;
                }
            } else if (formula.startsWith('=AVERAGE(')) {
                const range = formula.match(/=AVERAGE\(([^)]+)\)/);
                if (range) {
                    const avg = this.getFormulaAverage(range[1]);
                    cell.textContent = avg.toFixed(2);
                }
            }
        } catch (e) {
            console.error('Formula error:', e);
        }
    }

    getFormulaSum(rangeStr) {
        // 예: "A1:A10" 형식 파싱 및 합산
        // 현재는 간단히 구현, 필요시 확장
        return 0;
    }

    getFormulaAverage(rangeStr) {
        return 0;
    }

    getCellPosition(cell) {
        if (!cell) return { row: null, col: null };
        return {
            row: parseInt(cell.dataset.row),
            col: parseInt(cell.dataset.col)
        };
    }

    getCellAt(row, col) {
        const rows = this.table.querySelectorAll('tbody tr');
        if (row < 0 || row >= rows.length) return null;
        const cells = rows[row].querySelectorAll('td');
        if (col < 0 || col >= cells.length) return null;
        return cells[col];
    }

    getRowCount() {
        return this.table.querySelectorAll('tbody tr').length;
    }

    getColCount() {
        const firstRow = this.table.querySelector('tbody tr');
        return firstRow ? firstRow.querySelectorAll('td').length : 0;
    }

    triggerChange() {
        // 미리보기 자동 업데이트 이벤트
        const event = new CustomEvent('tableChanged', { detail: { table: this.table } });
        this.table.dispatchEvent(event);
    }

    addRow() {
        const tbody = this.table.querySelector('tbody');
        if (!tbody) return;

        const lastRow = tbody.querySelector('tr:last-child');
        const colCount = lastRow ? lastRow.querySelectorAll('td').length : 0;

        const newRow = document.createElement('tr');
        for (let i = 0; i < colCount; i++) {
            const cell = document.createElement('td');
            cell.textContent = '';
            cell.dataset.row = this.getRowCount();
            cell.dataset.col = i;
            cell.dataset.editable = 'true';
            newRow.appendChild(cell);
        }

        tbody.appendChild(newRow);
        this.markCellsEditable();
        this.triggerChange();
    }

    deleteRow(rowIdx) {
        const rows = this.table.querySelectorAll('tbody tr');
        if (rows[rowIdx]) {
            rows[rowIdx].remove();
            // 행 인덱스 재정렬
            rows.forEach((row, idx) => {
                row.querySelectorAll('td').forEach((cell, colIdx) => {
                    cell.dataset.row = idx;
                });
            });
            this.triggerChange();
        }
    }

    adjustColumnWidth(colIdx, newWidth) {
        const colgroup = this.table.querySelector('colgroup');
        if (!colgroup) return;

        const cols = colgroup.querySelectorAll('col');
        if (cols[colIdx]) {
            cols[colIdx].style.width = newWidth + 'px';
        }
    }
}

// 초기화 함수
function enableTableEditing() {
    const tables = document.querySelectorAll('.fd-fin-print-table, .fd-act-print-table, .fd-elder-print-table');
    
    tables.forEach(table => {
        if (!table._editor) {
            table._editor = new TableEditor(table);
            
            // 테이블 변경 시 미리보기 업데이트
            table.addEventListener('tableChanged', () => {
                // 여기서 필요한 경우 미리보기 재렌더링 로직 추가
                console.log('테이블이 변경되었습니다.');
            });
        }
    });
}

// 편집 모드 토글 함수
function toggleTableEditMode() {
    const foundationPreview = document.getElementById('foundationPreview');
    if (!foundationPreview) return;

    foundationPreview.classList.toggle('table-edit-mode');
    enableTableEditing();
    alert('테이블 편집 모드가 활성화되었습니다.\n셀을 더블클릭하여 편집하세요.');
}

// 행 추가 함수
function addTableRow(tableIndex) {
    const tables = document.querySelectorAll('.fd-fin-print-table, .fd-act-print-table, .fd-elder-print-table');
    if (tables[tableIndex] && tables[tableIndex]._editor) {
        tables[tableIndex]._editor.addRow();
    }
}

// 행 삭제 함수
function deleteTableRow(tableIndex, rowIndex) {
    const tables = document.querySelectorAll('.fd-fin-print-table, .fd-act-print-table, .fd-elder-print-table');
    if (tables[tableIndex] && tables[tableIndex]._editor) {
        tables[tableIndex]._editor.deleteRow(rowIndex);
    }
}
