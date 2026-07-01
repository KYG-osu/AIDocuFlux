/**
 * AIDocuFlux - React Flow 조직도 컴포넌트
 * CDN 기반: React 18 + ReactFlow 11 + dagre
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import ReactFlow, {
    Background,
    Controls,
    MiniMap,
    Panel,
    MarkerType,
    useNodesState,
    useEdgesState,
} from 'reactflow';
import dagre from 'dagre';

// ── 노드 ID로 텍스트 내 이름+담당자 치환 ──────────────
function replaceNodeInTextFull(text, nodeId, newLabel, newSubLabel) {
    const lines = text.split('\n');
    const targetIndex = parseInt(nodeId.slice(1));
    let lineIdx = 0;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.trim()) continue;
        let content = line.replace(/^[│├└─\s]+/, '').trim();
        if (!content) continue;
        let sidePrefix = '';
        if (content.startsWith('>>')) {
            sidePrefix = '>>';
            content = content.substring(2).trim();
        }

        if (lineIdx === targetIndex) {
            const prefix = line.match(/^([│├└─\s]*)/)[0];
            const newContent = newSubLabel
                ? `${sidePrefix}${newLabel} — ${newSubLabel}`
                : `${sidePrefix}${newLabel}`;
            lines[i] = prefix + newContent;
            return lines.join('\n');
        }
        lineIdx++;
    }
    return text;
}

// ── 유틸: 손상된 트리 텍스트를 올바른 형식으로 재생성 ──────
// (parseTreeToFlow와 동일한 스택 기반 파싱 → 트리 구조 → 올바른 문자로 재출력)
function regenerateTreeText(text) {
    const lines = text.split('\n').filter(l => l.trim());
    if (!lines.length) return text;

    // 1단계: parseTreeToFlow와 동일한 방식으로 트리 파싱 (문자 기반 depth 사용)
    const stack = [{ level: -1, id: 'root', children: [] }];
    lines.forEach(line => {
        let depth = 0;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '│' || ch === ' ') { depth += 0.5; continue; }
            if (ch === '├' || ch === '└') { depth += 0.5; break; }
            break;
        }
        depth = Math.round(depth);
        let content = line.replace(/^[│├└─\s]+/, '').trim();
        if (!content) return;
        let side = false;
        if (content.startsWith('>>')) { side = true; content = content.substring(2).trim(); }
        const dashIdx = content.indexOf('—');
        const label = dashIdx > -1 ? content.substring(0, dashIdx).trim() : content;
        const subLabel = dashIdx > -1 ? content.substring(dashIdx + 1).trim() : '';

        while (stack.length > 1 && stack[stack.length - 1].level >= depth) stack.pop();
        const node = { label, subLabel, side, children: [] };
        stack[stack.length - 1].children.push(node);
        stack.push({ level: depth, children: node.children, _node: node });
    });

    // 2단계: 트리를 평탄화하여 각 노드의 실제 depth, isLast 계산
    const flatNodes = [];
    function flatten(nodes, depth) {
        nodes.forEach((node, idx) => {
            const isLast = idx === nodes.length - 1;
            flatNodes.push({ node, depth, isLast, idx });
            if (node.children && node.children.length > 0) {
                flatten(node.children, depth + 1);
            }
        });
    }
    const rootChildren = stack[0].children;
    if (!rootChildren.length) return text;
    flatten(rootChildren, 0);

    // 3단계: 각 노드의 연속선 계산
    // 규칙: depth d의 연속선은 뒤에 depth == d인 노드가 depth < d인 노드보다 먼저 나오면 "│  ", 아니면 "   "
    const result = [];
    for (let i = 0; i < flatNodes.length; i++) {
        const { node, depth, isLast } = flatNodes[i];
        let prefix = '';
        if (depth > 0) {
            for (let d = 1; d <= depth - 1; d++) {
                let hasSibling = false;
                for (let j = i + 1; j < flatNodes.length; j++) {
                    if (flatNodes[j].depth < d) break;        // 더 얕은 레벨 → 연속선 끝
                    if (flatNodes[j].depth === d) { hasSibling = true; break; }  // 같은 레벨 형제 발견
                }
                prefix += hasSibling ? '│  ' : '   ';
            }
            prefix += isLast ? '└ ' : '├ ';
        }
        const sideMarker = node.side ? '>>' : '';
        const content = node.subLabel
            ? `${sideMarker}${node.label} — ${node.subLabel}`
            : `${sideMarker}${node.label}`;
        result.push(prefix + content);
    }

    return result.join('\n');
}

// ── 유틸: ASCII 트리 → React Flow 노드/엣지 변환 ─────────
function parseTreeToFlow(text) {
    const lines = text.split('\n').filter(l => l.trim());
    if (!lines.length) return { nodes: [], edges: [] };

    const stack = [{ level: -1, id: 'root', children: [] }];
    let nodeId = 0;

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
        if (text.startsWith('>>')) { side = true; text = text.substring(2).trim(); }

        const dashIdx = text.indexOf('—');
        const mainText = dashIdx > -1 ? text.substring(0, dashIdx).trim() : text;
        const subText = dashIdx > -1 ? text.substring(dashIdx + 1).trim() : '';

        const id = `n${nodeId++}`;
        const node = { id, text: mainText, subText, side, children: [] };

        while (stack.length > 1 && stack[stack.length - 1].level >= depth) stack.pop();
        stack[stack.length - 1].children.push(node);
        stack.push({ level: depth, id, children: node.children });
    });

    return treeToFlowNodes(stack[0].children);
}

function treeToFlowNodes(treeNodes) {
    const flowNodes = [];
    const flowEdges = [];
    const visited = new Set();

    function traverse(nodes, parentId = null) {
        nodes.forEach(node => {
            if (visited.has(node.id)) return;
            visited.add(node.id);

            flowNodes.push({
                id: node.id,
                data: {
                    label: node.text,
                    subLabel: node.subText,
                    side: node.side,
                    // 크기 (기본값) - A4 1장에 맞게 축소
                    nodeWidth: 100,
                    nodeHeight: node.subText ? 44 : 36,
                    // 색상 (기본값)
                    bgColor: node.side ? '#fffbeb' : '#ffffff',
                    borderColor: node.side ? '#d97706' : '#1e4d8c',
                    textColor: node.side ? '#92400e' : '#1e4d8c',
                },
                position: { x: 0, y: 0 },
                type: node.side ? 'sideNode' : 'default',
                style: {
                    width: 100,
                    height: node.subText ? 44 : 36,
                    background: 'transparent',
                    border: 'none',
                    padding: '0',
                },
            });

            if (parentId) {
                flowEdges.push({
                    id: `e${parentId}-${node.id}`,
                    source: parentId,
                    target: node.id,
                    type: 'default',
                    markerEnd: {
                        type: MarkerType.ArrowClosed,
                        width: 10,
                        height: 10,
                        color: node.side ? '#d97706' : '#1e4d8c',
                    },
                    style: node.side ? {
                        stroke: '#d97706',
                        strokeDasharray: '5 3',
                        strokeWidth: 1.2,
                    } : {
                        stroke: '#1e4d8c',
                        strokeWidth: 1.2,
                    },
                });
            }

            if (node.children.length > 0) traverse(node.children, node.id);
        });
    }

    traverse(treeNodes);

    // dagre 레이아웃 적용
    try {
        const g = new dagre.graphlib.Graph();
        g.setDefaultEdgeLabel(() => ({}));
        g.setGraph({ rankdir: 'TB', nodesep: 18, ranksep: 55, marginx: 10, marginy: 10 });

        flowNodes.forEach(n => {
            const w = n.data?.nodeWidth || 100;
            const h = n.data?.nodeHeight || 36;
            g.setNode(n.id, { width: w, height: h });
        });
        flowEdges.forEach(e => g.setEdge(e.source, e.target));
        dagre.layout(g);

        flowNodes.forEach(n => {
            const pos = g.node(n.id);
            const w = n.data?.nodeWidth || 100;
            const h = n.data?.nodeHeight || 36;
            n.position = { x: pos.x - w / 2, y: pos.y - h / 2 };
        });

        // 저장된 위치가 있으면 복원 (드래그 후 새로고침 대응)
        // 단, 노드 개수가 다르면 구조 변경으로 간주하고 건너뜀 (초기화는 하지 않음)
        try {
            const saved = localStorage.getItem('bp_flow_positions');
            if (saved) {
                const savedPos = JSON.parse(saved);
                const savedIds = Object.keys(savedPos);
                if (savedIds.length === flowNodes.length) {
                    flowNodes.forEach(n => {
                        if (savedPos[n.id]) {
                            n.position = { x: savedPos[n.id].x, y: savedPos[n.id].y };
                        }
                    });
                }
                // 구조 변경 시에도 localStorage를 삭제하지 않음 (초기 로드 시 덮어쓰기 방지)
            }
        } catch (e) { /* ignore */ }
    } catch (e) {
        console.warn('dagre layout failed, using default positions', e);
    }

    return { nodes: flowNodes, edges: flowEdges };
}

// ── 리사이즈 가능한 노드 래퍼 ──────────────────────────
function useResizableNode(data) {
    const [size, setSize] = useState({
        w: data.nodeWidth || (data.side ? 100 : 100),
        h: data.nodeHeight || (data.subLabel ? 44 : 36),
    });
    const resizingRef = useRef(false);
    const startRef = useRef({ x: 0, y: 0, w: 0, h: 0, nodeEl: null, wrapperEl: null });

    // data prop 변경 시 size 동기화
    useEffect(() => {
        const w = data.nodeWidth || (data.side ? 100 : 100);
        const h = data.nodeHeight || (data.subLabel ? 44 : 36);
        setSize({ w, h });
    }, [data.nodeWidth, data.nodeHeight]);

    // 상시 마우스 이벤트
    useEffect(() => {
        const onMove = (e) => {
            if (!resizingRef.current) return;
            const dx = e.clientX - startRef.current.x;
            const dy = e.clientY - startRef.current.y;
            const newW = Math.max(60, Math.round(startRef.current.w + dx));
            const newH = Math.max(24, Math.round(startRef.current.h + dy));
            setSize({ w: newW, h: newH });
            if (startRef.current.nodeEl) {
                startRef.current.nodeEl.style.width = newW + 'px';
                startRef.current.nodeEl.style.height = newH + 'px';
            }
            if (startRef.current.wrapperEl) {
                startRef.current.wrapperEl.style.width = newW + 'px';
                startRef.current.wrapperEl.style.height = newH + 'px';
            }
        };
        const onUp = () => {
            if (!resizingRef.current) return;
            resizingRef.current = false;
            const wid = startRef.current.wrapperEl?.getAttribute('data-id');
            const fw = startRef.current.wrapperEl ? parseInt(startRef.current.wrapperEl.style.width) || 100 : 100;
            const fh = startRef.current.wrapperEl ? parseInt(startRef.current.wrapperEl.style.height) || 36 : 36;
            if (wid && typeof window._bpHandleNodeResize === 'function') {
                window._bpHandleNodeResize(wid, fw, fh);
            }
            startRef.current.nodeEl = null;
            startRef.current.wrapperEl = null;
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    }, []);

    const onResizeStart = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        resizingRef.current = true;
        // 핸들 div의 부모 = 커스텀 노드 div
        const nodeEl = e.currentTarget.parentElement;
        const wrapperEl = nodeEl?.closest('.react-flow__node');
        startRef.current = {
            x: e.clientX, y: e.clientY,
            w: nodeEl ? parseInt(nodeEl.style.width) || size.w : size.w,
            h: nodeEl ? parseInt(nodeEl.style.height) || size.h : size.h,
            nodeEl, wrapperEl,
        };
    }, [size]);

    return { size, onResizeStart };
}

// ── 커스텀 사이드 노드 ──────────────────────────────────
function SideNode({ data }) {
    const { size, onResizeStart } = useResizableNode(data);
    const bg = data.bgColor || '#fffbeb';
    const bd = data.borderColor || '#d97706';
    const tc = data.textColor || '#92400e';
    const subColor = data.textColor ? shadeColor(data.textColor, 0.6) : '#a16207';

    return React.createElement('div', {
        style: {
            border: `2px dashed ${bd}`,
            background: bg,
            color: tc,
            borderRadius: '6px',
            padding: '4px 8px',
            fontSize: '10px',
            fontWeight: 600,
            textAlign: 'center',
            minWidth: '60px',
            minHeight: '24px',
            width: size.w + 'px',
            height: size.h + 'px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            boxSizing: 'border-box',
            cursor: 'pointer',
        }
    },
        React.createElement('div', null, data.label),
        data.subLabel ? React.createElement('div', {
            style: { fontSize: '9px', color: subColor, fontWeight: 400, marginTop: '1px' }
        }, data.subLabel) : null,
        // 리사이즈 핸들
        React.createElement('div', {
            onMouseDown: onResizeStart,
            style: {
                position: 'absolute', bottom: '1px', right: '1px',
                width: '14px', height: '14px',
                cursor: 'se-resize',
                display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end',
                opacity: 0.5,
            }
        },
            React.createElement('svg', { width: '10', height: '10', viewBox: '0 0 10 10' },
                React.createElement('path', { d: 'M0,10 L10,10 L10,0', fill: 'none', stroke: tc, strokeWidth: '1.5' }),
                React.createElement('path', { d: 'M4,10 L10,10 L10,4', fill: 'none', stroke: tc, strokeWidth: '1' }),
            )
        )
    );
}

// ── 커스텀 노드 (기본) ─────────────────────────────────
function CustomNode({ data }) {
    const { size, onResizeStart } = useResizableNode(data);
    const isRoot = !data.subLabel && data.label?.length > 0;
    const bg = data.bgColor || (isRoot ? '#1e4d8c' : '#ffffff');
    const bd = data.borderColor || '#1e4d8c';
    const tc = data.textColor || (isRoot ? '#ffffff' : '#1e4d8c');
    const subColor = isRoot ? 'rgba(255,255,255,0.7)' : '#6b7280';

    return React.createElement('div', {
        style: {
            border: `2px solid ${bd}`,
            background: bg,
            color: tc,
            borderRadius: '6px',
            padding: isRoot ? '6px 10px' : '4px 8px',
            fontSize: isRoot ? '11px' : '10px',
            fontWeight: isRoot ? 700 : 600,
            textAlign: 'center',
            minWidth: '60px',
            minHeight: '24px',
            width: size.w + 'px',
            height: size.h + 'px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            boxSizing: 'border-box',
            cursor: 'pointer',
        }
    },
        React.createElement('div', null, data.label),
        data.subLabel ? React.createElement('div', {
            style: { fontSize: '9px', color: subColor, fontWeight: 400, marginTop: '1px' }
        }, data.subLabel) : null,
        // 리사이즈 핸들
        React.createElement('div', {
            onMouseDown: onResizeStart,
            style: {
                position: 'absolute', bottom: '1px', right: '1px',
                width: '14px', height: '14px',
                cursor: 'se-resize',
                display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end',
                opacity: 0.5,
            }
        },
            React.createElement('svg', { width: '10', height: '10', viewBox: '0 0 10 10' },
                React.createElement('path', { d: 'M0,10 L10,10 L10,0', fill: 'none', stroke: tc, strokeWidth: '1.5' }),
                React.createElement('path', { d: 'M4,10 L10,10 L10,4', fill: 'none', stroke: tc, strokeWidth: '1' }),
            )
        )
    );
}

// ── 색상 유틸: 밝기 조정 ──────────────────────────────
function shadeColor(color, factor) {
    const hex = color.replace('#', '');
    const r = Math.round(parseInt(hex.substring(0, 2), 16) * factor);
    const g = Math.round(parseInt(hex.substring(2, 4), 16) * factor);
    const b = Math.round(parseInt(hex.substring(4, 6), 16) * factor);
    return `#${Math.min(255, r).toString(16).padStart(2, '0')}${Math.min(255, g).toString(16).padStart(2, '0')}${Math.min(255, b).toString(16).padStart(2, '0')}`;
}

const nodeTypes = { sideNode: SideNode, default: CustomNode };

// ── 메인 ReactFlow 조직도 컴포넌트 ──────────────────────
function OrgChartFlow({ initialText, onSync }) {
    const [text, setText] = useState(initialText || '');
    const [nodes, setNodes, onNodesChangeRaw] = useNodesState([]);
    const [edges, setEdges, onEdgesChange] = useEdgesState([]);
    const prevTextRef = useRef('');
    const [editingNode, setEditingNode] = useState(null); // { id, label, subLabel }
    const editFormRef = useRef(null);
    const rfInstanceRef = useRef(null);
    // 사용자 드래그 여부 추적 (텍스트 파싱으로 인한 위치 변경과 구분)
    const positionDragRef = useRef(false);
    const isParsingRef = useRef(false);

    // onNodesChange 래핑: 사용자 드래그 감지
    const onNodesChange = useCallback((changes) => {
        // position 타입 변경이면서 dragging 중이면 사용자 드래그
        const hasDrag = changes.some(c => c.type === 'position' && c.dragging);
        if (hasDrag) positionDragRef.current = true;
        onNodesChangeRaw(changes);
    }, [onNodesChangeRaw]);

    // 텍스트 → 노드/엣지 변환
    useEffect(() => {
        if (text === prevTextRef.current) return;
        prevTextRef.current = text;
        isParsingRef.current = true;
        const { nodes: newNodes, edges: newEdges } = parseTreeToFlow(text);
        setNodes(newNodes);
        setEdges(newEdges);
    }, [text]);

    // 노드/엣지 변경 후 fitView 호출 (화면 가득 채우기)
    useEffect(() => {
        if (nodes.length > 0 && rfInstanceRef.current) {
            const timer = setTimeout(() => {
                rfInstanceRef.current.fitView({ padding: 0.12, duration: 300 });
            }, 150);
            return () => clearTimeout(timer);
        }
    }, [nodes.length]);

    // 외부에서 텍스트 업데이트 받기 (트리 문자 자동 교정)
    useEffect(() => {
        if (initialText !== prevTextRef.current) {
            // 손상된 트리 문자를 올바른 형식으로 재생성
            const cleaned = regenerateTreeText(initialText);
            setText(cleaned);
            // 원본 textarea도 업데이트
            if (onSync && cleaned !== initialText) {
                onSync(cleaned);
            }
        }
    }, [initialText]);

    // 노드 위치 변경 시 미리보기 갱신 + 위치 저장
    useEffect(() => {
        if (!nodes.length) return;
        const posData = {};
        nodes.forEach(n => {
            const w = n.data?.nodeWidth || n.style?.width || 100;
            const h = n.data?.nodeHeight || n.style?.height || 36;
            posData[n.id] = { x: n.position.x, y: n.position.y, w: parseInt(w), h: parseInt(h) };
        });
        window._bpNodePositions = posData;
        // localStorage 저장: 텍스트 파싱 중이면 저장하지 않음 (초기 로드 시 덮어쓰기 방지)
        if (!isParsingRef.current) {
            try { localStorage.setItem('bp_flow_positions', JSON.stringify(posData)); } catch(e) {}
        }
        // 파싱 플래그 해제
        if (isParsingRef.current) {
            // 다음 렌더 사이클에서 해제 (setNodes가 비동기이므로)
            setTimeout(() => { isParsingRef.current = false; }, 100);
        }
        if (typeof bpRenderOrgChart === 'function') bpRenderOrgChart();
    }, [nodes]);

    const syncToParent = useCallback(() => {
        if (onSync) onSync(text);
    }, [text, onSync]);

    // ── 노드 리사이즈 완료 시 ReactFlow 노드 스타일 업데이트 ──
    const handleNodeResize = useCallback((nodeId, w, h) => {
        setNodes(nds => nds.map(n =>
            n.id === nodeId ? {
                ...n,
                data: { ...n.data, nodeWidth: w, nodeHeight: h },
                style: { ...n.style, width: w, height: h },
            } : n
        ));
    }, []);
    useEffect(() => {
        window._bpHandleNodeResize = handleNodeResize;
        return () => { delete window._bpHandleNodeResize; };
    }, [handleNodeResize]);

    // ── 선택된 노드 상태 ────────────────────────────
    const [selectedNodeId, setSelectedNodeId] = useState(null);

    // 노드 클릭 → 선택
    const onNodeClick = useCallback((event, node) => {
        event.stopPropagation();
        setSelectedNodeId(node.id);
    }, []);

    // 빈 공간 클릭 → 선택 해제
    const onPaneClick = useCallback(() => {
        setSelectedNodeId(null);
    }, []);

    // 노드 더블클릭 → 편집 모달 열기
    const onNodeDoubleClick = useCallback((event, node) => {
        event.stopPropagation();
        setEditingNode({
            id: node.id,
            label: node.data.label || '',
            subLabel: node.data.subLabel || '',
            bgColor: node.data.bgColor || '',
            borderColor: node.data.borderColor || '',
            textColor: node.data.textColor || '',
            nodeWidth: node.data.nodeWidth || 100,
            nodeHeight: node.data.nodeHeight || 36,
        });
        requestAnimationFrame(() => {
            const inp = document.querySelector('.bp-rf-edit-input');
            if (inp) inp.focus();
        });
    }, []);

    // 편집 저장
    const saveEdit = useCallback(() => {
        if (!editingNode) return;
        const newLabel = editingNode.label.trim();
        if (!newLabel) { setEditingNode(null); return; }
        // 텍스트 치환
        const updatedText = replaceNodeInTextFull(
            text,
            editingNode.id,
            newLabel,
            editingNode.subLabel.trim()
        );
        // 노드 색상/크기 직접 업데이트
        setNodes(nds => nds.map(n => {
            if (n.id !== editingNode.id) return n;
            return {
                ...n,
                data: {
                    ...n.data,
                    label: newLabel,
                    subLabel: editingNode.subLabel.trim(),
                    bgColor: editingNode.bgColor,
                    borderColor: editingNode.borderColor,
                    textColor: editingNode.textColor,
                    nodeWidth: editingNode.nodeWidth,
                    nodeHeight: editingNode.nodeHeight,
                },
                style: {
                    ...n.style,
                    width: editingNode.nodeWidth,
                    height: editingNode.nodeHeight,
                    background: 'transparent',
                    border: 'none',
                    padding: '0',
                },
            };
        }));
        setText(updatedText);
        if (onSync) onSync(updatedText);
        setEditingNode(null);
    }, [editingNode, text, onSync]);

    // 편집 취소
    const cancelEdit = useCallback(() => setEditingNode(null), []);

    // 키보드: Enter=저장, Escape=취소
    const onEditKeyDown = useCallback((e) => {
        if (e.key === 'Enter') saveEdit();
        if (e.key === 'Escape') cancelEdit();
    }, [saveEdit, cancelEdit]);

    // ── 노드 추가 ─────────────────────────────────
    const addChildNode = useCallback(() => {
        if (!selectedNodeId) return;
        const lines = text.split('\n');
        const targetIndex = parseInt(selectedNodeId.slice(1));
        // 선택된 노드의 라인 찾기
        let lineIdx = 0, targetLineNum = -1;
        for (let i = 0; i < lines.length; i++) {
            if (!lines[i].trim()) continue;
            if (lineIdx === targetIndex) { targetLineNum = i; break; }
            lineIdx++;
        }
        if (targetLineNum < 0) return;
        const targetLine = lines[targetLineNum];
        // 현재 들여쓰기 계산
        const depthMatch = targetLine.match(/^([│├└─\s]*)/);
        const prefix = depthMatch ? depthMatch[0] : '';
        const depth = prefix.length;
        // 새 하위 노드 생성 (들여쓰기 +1)
        const newPrefix = prefix.replace(/[├└]/g, '│').replace(/$/, '   ');
        // 다음 줄이 있는지 확인하여 적절한 위치에 삽입
        let insertAt = targetLineNum + 1;
        while (insertAt < lines.length) {
            const nextLine = lines[insertAt];
            if (!nextLine.trim()) { insertAt++; continue; }
            const nextMatch = nextLine.match(/^([│├└─\s]*)/);
            const nextDepth = nextMatch ? nextMatch[0].length : 0;
            if (nextDepth <= depth) break; // 같은 레벨 이상이면 여기에 삽입
            insertAt++;
        }
        lines.splice(insertAt, 0, `${newPrefix}├ 새부서`);
        // 트리 문자 재생성 및 sessionStorage 위치 초기화 (ID 재할당 방지)
        const newText = regenerateTreeText(lines.join('\n'));
        try { sessionStorage.removeItem('bp_flow_positions'); } catch(e) {}
        setText(newText);
        if (onSync) onSync(newText);
    }, [selectedNodeId, text, onSync]);

    // ── 노드 제거 ─────────────────────────────────
    const removeNode = useCallback(() => {
        if (!selectedNodeId) return;
        const targetIndex = parseInt(selectedNodeId.slice(1));
        const lines = text.split('\n');
        // 선택된 노드의 라인 찾기
        let lineIdx = 0, targetLineNum = -1;
        for (let i = 0; i < lines.length; i++) {
            if (!lines[i].trim()) continue;
            if (lineIdx === targetIndex) { targetLineNum = i; break; }
            lineIdx++;
        }
        if (targetLineNum < 0) return;
        const targetLine = lines[targetLineNum];
        const depthMatch = targetLine.match(/^([│├└─\s]*)/);
        const depth = depthMatch ? depthMatch[0].length : 0;
        // 해당 노드와 그 하위 노드들 제거
        let removeEnd = targetLineNum + 1;
        while (removeEnd < lines.length) {
            const nextLine = lines[removeEnd];
            if (!nextLine.trim()) { removeEnd++; continue; }
            const nextMatch = nextLine.match(/^([│├└─\s]*)/);
            const nextDepth = nextMatch ? nextMatch[0].length : 0;
            if (nextDepth <= depth) break;
            removeEnd++;
        }
        lines.splice(targetLineNum, removeEnd - targetLineNum);
        // 트리 문자 재생성 및 sessionStorage 위치 초기화 (ID 재할당 방지)
        const newText = regenerateTreeText(lines.join('\n'));
        try { sessionStorage.removeItem('bp_flow_positions'); } catch(e) {}
        setText(newText);
        setSelectedNodeId(null);
        if (onSync) onSync(newText);
    }, [selectedNodeId, text, onSync]);

    // ── 인쇄 레이아웃 그리드 상태 ──────────────────────
    const [showPrintGrid, setShowPrintGrid] = useState(false);
    const [viewportTransform, setViewportTransform] = useState('translate(0px,0px) scale(1)');
    const overlaySvgRef = useRef(null);

    // ── 뷰포트 변환 추적 (노드 이동/줌/팬 시 동기화) ──
    const containerRef = useRef(null);
    useEffect(() => {
        if (!containerRef.current) return;
        const updateTransform = () => {
            const vp = containerRef.current.querySelector('.react-flow__viewport');
            if (vp) {
                const t = vp.style.transform || 'translate(0px,0px) scale(1)';
                setViewportTransform(t);
            }
        };
        updateTransform();
        // MutationObserver로 뷰포트 style 변화 감지
        const vp = containerRef.current.querySelector('.react-flow__viewport');
        if (vp) {
            const observer = new MutationObserver(updateTransform);
            observer.observe(vp, { attributes: true, attributeFilter: ['style'] });
            // 노드 드래그 시에도 폴링 (MutationObserver가 즉시 반응하지 않을 수 있음)
            const timer = setInterval(updateTransform, 100);
            return () => { observer.disconnect(); clearInterval(timer); };
        }
    }, []);

    // ── A4 인쇄 그리드 계산 ───────────────────────────
    const printGridRects = React.useMemo(() => {
        if (!nodes.length) return [];
        const pageW = 794, pageH = 1123;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        nodes.forEach(n => {
            const w = n.data?.nodeWidth || 100;
            const h = n.data?.nodeHeight || 36;
            if (n.position.x < minX) minX = n.position.x;
            if (n.position.y < minY) minY = n.position.y;
            const r = n.position.x + w;
            const b = n.position.y + h;
            if (r > maxX) maxX = r;
            if (b > maxY) maxY = b;
        });
        // 여유 추가
        minX -= 50; minY -= 50; maxX += 50; maxY += 50;
        // 페이지 그리드 생성
        const rects = [];
        const startCol = Math.floor(minX / pageW);
        const endCol = Math.ceil(maxX / pageW);
        const startRow = Math.floor(minY / pageH);
        const endRow = Math.ceil(maxY / pageH);
        for (let row = startRow; row < endRow; row++) {
            for (let col = startCol; col < endCol; col++) {
                rects.push({
                    x: col * pageW,
                    y: row * pageH,
                    w: pageW,
                    h: pageH,
                    label: `${col - startCol + 1 + (row - startRow) * (endCol - startCol + 1)}`,
                });
            }
        }
        return rects;
    }, [nodes]);

    // ── 커스텀 엣지 패스 생성 (뷰포트 변환과 동기화) ──
    const edgePathsSvg = React.useMemo(() => {
        if (!nodes.length || !edges.length) return '';
        const nodeMap = {};
        nodes.forEach(n => { nodeMap[n.id] = n; });
        const paths = [];
        edges.forEach(e => {
            const from = nodeMap[e.source];
            const to = nodeMap[e.target];
            if (!from || !to) return;
            const isSide = to.data?.side;
            const color = isSide ? '#d97706' : '#1e4d8c';
            const dash = isSide ? 'stroke-dasharray:6,3;' : '';
            // 실제 노드 크기 사용
            const fw = from.data?.nodeWidth || 100;
            const fh = from.data?.nodeHeight || 36;
            const tw = to.data?.nodeWidth || 100;
            const th = to.data?.nodeHeight || 36;
            // 하단 중앙 → 상단 중앙
            const x1 = from.position.x + fw / 2;
            const y1 = from.position.y + fh;
            const x2 = to.position.x + tw / 2;
            const y2 = to.position.y;
            const midY = (y1 + y2) / 2;
            const arrowId = isSide ? 'url(#rf-arrow-side)' : 'url(#rf-arrow-main)';
            paths.push(`<path d="M${x1},${y1} L${x1},${midY} L${x2},${midY} L${x2},${y2}" fill="none" stroke="${color}" stroke-width="1.2" ${dash}marker-end="${arrowId}"/>`);
        });
        return paths.join('');
    }, [nodes, edges]);

    return React.createElement('div', { ref: containerRef, style: { width: '100%', height: '600px', position: 'relative' } },
        // ── ReactFlow (노드만, 엣지는 빈 배열) ──
        React.createElement(ReactFlow, {
            nodes,
            edges: [],
            onNodesChange,
            onNodeClick,
            onNodeDoubleClick,
            onPaneClick,
            nodeTypes,
            nodesDraggable: true,
            nodesConnectable: false,
            elementsSelectable: true,
            fitView: false,
            fitViewOptions: { padding: 0.12 },
            onInit: (instance) => { rfInstanceRef.current = instance; },
            proOptions: { hideAttribution: true },
        },
            React.createElement(Background, { color: '#e5e7eb', gap: 16 }),
            React.createElement(Controls, { showZoom: true, showFitView: true, showInteractive: false }),
            React.createElement(MiniMap, { nodeColor: '#1e4d8c', maskColor: 'rgba(0,0,0,0.08)', style: { border: '1px solid #e5e7eb' } }),
            React.createElement(Panel, { position: 'top-left' },
                React.createElement('div', {
                    style: {
                        background: '#fff', padding: '6px 12px', borderRadius: '6px',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.1)', fontSize: '12px', color: '#6b7280',
                        display: 'flex', alignItems: 'center', gap: '8px',
                    }
                },
                    React.createElement('span', null, '🖱 클릭: 선택 | 더블클릭: 편집 | 드래그: 이동'),
                    React.createElement('span', {
                        style: { width: '1px', height: '14px', background: '#d1d5db' }
                    }),
                    // 추가 버튼
                    React.createElement('button', {
                        onClick: addChildNode,
                        disabled: !selectedNodeId,
                        title: '선택한 노드 아래에 하위 부서 추가',
                        style: {
                            border: '1.5px solid #059669', background: selectedNodeId ? '#ecfdf5' : '#f9fafb',
                            color: selectedNodeId ? '#059669' : '#d1d5db', borderRadius: '4px',
                            padding: '2px 8px', cursor: selectedNodeId ? 'pointer' : 'default',
                            fontSize: '11px', fontWeight: 600,
                        },
                    }, '＋ 추가'),
                    // 제거 버튼
                    React.createElement('button', {
                        onClick: removeNode,
                        disabled: !selectedNodeId,
                        title: '선택한 노드와 하위 부서 모두 제거',
                        style: {
                            border: '1.5px solid #dc2626', background: selectedNodeId ? '#fef2f2' : '#f9fafb',
                            color: selectedNodeId ? '#dc2626' : '#d1d5db', borderRadius: '4px',
                            padding: '2px 8px', cursor: selectedNodeId ? 'pointer' : 'default',
                            fontSize: '11px', fontWeight: 600,
                        },
                    }, '－ 제거'),
                    React.createElement('span', {
                        style: { width: '1px', height: '14px', background: '#d1d5db' }
                    }),
                    React.createElement('button', {
                        onClick: () => setShowPrintGrid(!showPrintGrid),
                        style: {
                            border: showPrintGrid ? '1.5px solid #1e4d8c' : '1.5px solid #d1d5db',
                            background: showPrintGrid ? '#eef2ff' : '#fff',
                            color: showPrintGrid ? '#1e4d8c' : '#6b7280',
                            borderRadius: '4px', padding: '2px 8px', cursor: 'pointer',
                            fontSize: '11px', fontWeight: 600,
                        },
                        title: '인쇄 레이아웃 미리보기 (A4 점선)',
                    }, '📄 인쇄 레이아웃')
                )
            )
        ),
        // ── 커스텀 오버레이 SVG (엣지 + 인쇄 그리드) ──
        React.createElement('svg', {
            ref: overlaySvgRef,
            style: {
                position: 'absolute', top: 0, left: 0,
                width: '100%', height: '100%',
                pointerEvents: 'none', zIndex: 10,
                overflow: 'visible',
            }
        },
            // 마커 정의
            React.createElement('defs', null,
                React.createElement('marker', {
                    id: 'rf-arrow-main', markerWidth: '10', markerHeight: '10',
                    refX: '8', refY: '5', orient: 'auto',
                }, React.createElement('path', {
                    d: 'M0,0 L10,5 L0,10 Z',
                    fill: '#1e4d8c',
                })),
                React.createElement('marker', {
                    id: 'rf-arrow-side', markerWidth: '10', markerHeight: '10',
                    refX: '8', refY: '5', orient: 'auto',
                }, React.createElement('path', {
                    d: 'M0,0 L10,5 L0,10 Z',
                    fill: '#d97706',
                }))
            ),
            // 뷰포트 변환이 적용된 그룹
            React.createElement('g', {
                style: { transform: viewportTransform, transformOrigin: '0 0' },
                dangerouslySetInnerHTML: { __html: edgePathsSvg },
            }),
            // 인쇄 그리드
            showPrintGrid && printGridRects.length > 0 && React.createElement('g', {
                style: { transform: viewportTransform, transformOrigin: '0 0' },
            },
                printGridRects.map((r, i) => [
                    React.createElement('rect', {
                        key: `pr-${i}`,
                        x: r.x, y: r.y, width: r.w, height: r.h,
                        fill: 'rgba(30,77,140,0.03)',
                        stroke: '#1e4d8c',
                        strokeWidth: 1.5,
                        strokeDasharray: '8 4',
                    }),
                    React.createElement('text', {
                        key: `pt-${i}`,
                        x: r.x + r.w / 2,
                        y: r.y + r.h / 2,
                        textAnchor: 'middle',
                        dominantBaseline: 'middle',
                        fill: '#1e4d8c',
                        fontSize: '28',
                        fontWeight: '700',
                        opacity: '0.12',
                        style: { pointerEvents: 'none', userSelect: 'none' },
                    }, `A4 · ${r.label}`),
                ]).flat()
            )
        ),
        // ── 커스텀 편집 모달 ──
        editingNode ? React.createElement('div', {
            style: {
                position: 'absolute', top: '50%', left: '50%',
                transform: 'translate(-50%, -50%)', zIndex: 1000,
                background: '#fff', borderRadius: '12px', padding: '20px 24px',
                boxShadow: '0 8px 32px rgba(0,0,0,0.18)', minWidth: '320px', maxWidth: '380px',
                border: '1px solid #e5e7eb', maxHeight: '80vh', overflowY: 'auto',
            }
        },
            React.createElement('div', { style: { fontSize: '14px', fontWeight: 700, color: '#1e4d8c', marginBottom: '14px' } }, '✏️ 조직 편집'),
            // 조직명
            React.createElement('label', { style: labelStyle }, '조직명'),
            React.createElement('input', {
                className: 'bp-rf-edit-input', value: editingNode.label,
                onChange: (e) => setEditingNode({ ...editingNode, label: e.target.value }),
                onKeyDown: onEditKeyDown,
                style: inputStyle,
            }),
            // 담당자
            React.createElement('label', { style: labelStyle }, '담당자 / 비고'),
            React.createElement('input', {
                value: editingNode.subLabel,
                onChange: (e) => setEditingNode({ ...editingNode, subLabel: e.target.value }),
                onKeyDown: onEditKeyDown, placeholder: '예: 사회복지사, 사무원',
                style: { ...inputStyle, marginBottom: '14px' },
            }),
            // ── 색상 선택 ──
            React.createElement('label', { style: { ...labelStyle, marginTop: '4px' } }, '🎨 노드 색상'),
            React.createElement('div', { style: { display: 'flex', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' } },
                ['#1e4d8c','#0369a1','#0f766e','#7c3aed','#b45309','#dc2626','#475569','#059669','#d97706','#2563eb'].map(c =>
                    React.createElement('div', {
                        key: c, onClick: () => setEditingNode({ ...editingNode, bgColor: c, borderColor: c, textColor: '#fff' }),
                        style: {
                            width: '24px', height: '24px', borderRadius: '6px', background: c, cursor: 'pointer',
                            border: editingNode.bgColor === c ? '3px solid #1f2937' : '2px solid #e5e7eb',
                            boxSizing: 'border-box', transition: 'all .12s',
                        }
                    })
                ),
                React.createElement('div', {
                    onClick: () => setEditingNode({ ...editingNode, bgColor: '#ffffff', borderColor: '#1e4d8c', textColor: '#1e4d8c' }),
                    style: {
                        width: '24px', height: '24px', borderRadius: '6px', background: '#ffffff', cursor: 'pointer',
                        border: editingNode.bgColor === '#ffffff' ? '3px solid #1f2937' : '2px solid #d1d5db',
                        boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '10px', color: '#6b7280',
                    }
                }, '⬜')
            ),
            // 사용자 지정 색상
            React.createElement('div', { style: { display: 'flex', gap: '8px', marginBottom: '10px' } },
                React.createElement('label', { style: { fontSize: '11px', color: '#6b7280', display: 'flex', alignItems: 'center', gap: '3px' } },
                    '배경', React.createElement('input', {
                        type: 'color', value: editingNode.bgColor || '#ffffff',
                        onChange: (e) => setEditingNode({ ...editingNode, bgColor: e.target.value }),
                        style: { width: '22px', height: '22px', border: 'none', cursor: 'pointer', padding: 0 },
                    })
                ),
                React.createElement('label', { style: { fontSize: '11px', color: '#6b7280', display: 'flex', alignItems: 'center', gap: '3px' } },
                    '테두리', React.createElement('input', {
                        type: 'color', value: editingNode.borderColor || '#1e4d8c',
                        onChange: (e) => setEditingNode({ ...editingNode, borderColor: e.target.value }),
                        style: { width: '22px', height: '22px', border: 'none', cursor: 'pointer', padding: 0 },
                    })
                ),
                React.createElement('label', { style: { fontSize: '11px', color: '#6b7280', display: 'flex', alignItems: 'center', gap: '3px' } },
                    '글자', React.createElement('input', {
                        type: 'color', value: editingNode.textColor || '#1e4d8c',
                        onChange: (e) => setEditingNode({ ...editingNode, textColor: e.target.value }),
                        style: { width: '22px', height: '22px', border: 'none', cursor: 'pointer', padding: 0 },
                    })
                ),
            ),
            // ── 크기 조정 ──
            React.createElement('label', { style: labelStyle }, '📐 노드 크기'),
            React.createElement('div', { style: { display: 'flex', gap: '8px', marginBottom: '14px' } },
                React.createElement('label', { style: { flex: 1, fontSize: '11px', color: '#6b7280' } },
                    '너비(px)', React.createElement('input', {
                        type: 'number', value: editingNode.nodeWidth || 100,
                        onChange: (e) => setEditingNode({ ...editingNode, nodeWidth: Math.max(60, parseInt(e.target.value) || 60) }),
                        style: { ...inputStyle, width: '100%', marginBottom: 0, textAlign: 'center' },
                    })
                ),
                React.createElement('label', { style: { flex: 1, fontSize: '11px', color: '#6b7280' } },
                    '높이(px)', React.createElement('input', {
                        type: 'number', value: editingNode.nodeHeight || 36,
                        onChange: (e) => setEditingNode({ ...editingNode, nodeHeight: Math.max(30, parseInt(e.target.value) || 30) }),
                        style: { ...inputStyle, width: '100%', marginBottom: 0, textAlign: 'center' },
                    })
                ),
            ),
            // 버튼
            React.createElement('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } },
                React.createElement('button', {
                    onClick: cancelEdit,
                    style: { padding: '7px 16px', border: '1px solid #d1d5db', borderRadius: '6px', background: '#fff', cursor: 'pointer', fontSize: '13px', color: '#6b7280' }
                }, '취소'),
                React.createElement('button', {
                    onClick: saveEdit,
                    style: { padding: '7px 16px', border: 'none', borderRadius: '6px', background: '#1e4d8c', color: '#fff', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }
                }, '저장')
            )
        ) : null
    );
}

// 스타일 상수
const labelStyle = { display: 'block', fontSize: '12px', color: '#6b7280', marginBottom: '4px' };
const inputStyle = {
    width: '100%', padding: '8px 10px', border: '1.5px solid #d1d5db',
    borderRadius: '6px', fontSize: '14px', marginBottom: '10px',
    outline: 'none', boxSizing: 'border-box',
};

// ── 글로벌 마운트 함수 ──────────────────────────────────
window._bpReactRoot = null;
window._bpReactText = '';

window.bpMountReactFlow = function (containerId, textareaId) {
    const container = document.getElementById(containerId);
    const textarea = document.getElementById(textareaId);
    if (!container || !textarea) return;

    const handleSync = (newText) => {
        textarea.value = newText;
        window._bpReactText = newText;
        // 기존 bpRenderOrgChart 호출 (미리보기 업데이트)
        if (typeof bpRenderOrgChart === 'function') bpRenderOrgChart();
        if (typeof bpSyncTextFromVisual === 'function') {
            // 자동저장 트리거
            clearTimeout(window._bpAutoSaveTimer || 0);
            window._bpAutoSaveTimer = setTimeout(() => {
                if (typeof saveBizPlanDraft === 'function') saveBizPlanDraft(true);
            }, 2000);
        }
    };

    if (window._bpReactRoot) {
        window._bpReactRoot.unmount();
    }

    window._bpReactRoot = createRoot(container);
    window._bpReactText = textarea.value;
    window._bpReactRoot.render(
        React.createElement(OrgChartFlow, {
            initialText: textarea.value,
            onSync: handleSync,
        })
    );
};

window.bpUnmountReactFlow = function () {
    if (window._bpReactRoot) {
        window._bpReactRoot.unmount();
        window._bpReactRoot = null;
    }
};

window.bpUpdateReactFlowText = function (newText) {
    if (window._bpReactRoot) {
        window._bpReactText = newText;
        window._bpReactRoot.render(
            React.createElement(OrgChartFlow, {
                initialText: newText,
                onSync: (t) => {
                    const ta = document.getElementById('bpOrgChart');
                    if (ta) ta.value = t;
                    window._bpReactText = t;
                    if (typeof bpRenderOrgChart === 'function') bpRenderOrgChart();
                    // 자동저장 트리거
                    clearTimeout(window._bpAutoSaveTimer || 0);
                    window._bpAutoSaveTimer = setTimeout(() => {
                        if (typeof saveBizPlanDraft === 'function') saveBizPlanDraft(true);
                    }, 2000);
                }
            })
        );
    }
};
