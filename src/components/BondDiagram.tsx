// 数字探险岛 · 练功房数分合（number bond）分解图渲染
// 只做展示：输入 deriveBondDiagram / deriveDrillDiagram 推导出的单张连通树，
// 渲染三层节点圆＋分叉/汇合线＋线上标注。data 为 null 或 tree 缺失时什么都不渲染。
// 算式由节点圆＋线上运算符表达，不再另写算式行、①②③ 徽章、卡片标题与“答案是 X”。
// 图示文字是讲解的重复呈现，不另加语音：App 的反馈朗读只读显式传入的
// [表扬语, explain] / [答错前缀, explain] 字符串，不读 DOM；这里再加 aria-hidden
// 兜底，避免任何按 DOM 读屏的路径把图示数字重复读出来。
// mode="split"（小组卡示范）：只画第 ① 步拆法树（B→C、D），不画汇合、不标答案，
// 首页不再提前泄漏第 1 题的完整推导与答案。
// 颜色语义：被拆的数/汇合结果是实心圆，部分圆是白底色边圆；题干另一数（A）
// 用虚线边框区别于拆出的部分圆；答案节点在圆旁标 ★、圆下标“★ 答案”。
import type { BondDiagramData, BondTree, BondTreeNodeId } from './bondDiagram'

interface Pt {
  x: number
  y: number
}

const R_WHOLE = 26
const R_PART = 24

type Layout = { viewBox: string; pos: Partial<Record<BondTreeNodeId, Pt>>; joinSide: 'left' | 'right' }

/** 汇合在哪一侧：右部分圆与 A 汇合（第 5 组减、L4）时整图左右镜像。 */
function treeJoinSide(tree: BondTree): 'left' | 'right' {
  return tree.edges.some((e) => e.from === 'D' && e.to === 'T') ? 'right' : 'left'
}

/** 各形状的节点坐标（viewBox 宽 360）。 */
function layoutTree(tree: BondTree): Layout {
  const joinSide = treeJoinSide(tree)
  if (tree.shape === 'split') {
    return {
      viewBox: '0 0 360 196',
      joinSide,
      pos: { B: { x: 180, y: 40 }, C: { x: 96, y: 140 }, D: { x: 264, y: 140 } },
    }
  }
  if (tree.shape === 'diamond') {
    return {
      viewBox: '0 0 360 296',
      joinSide,
      pos: { B: { x: 180, y: 40 }, C: { x: 96, y: 140 }, D: { x: 264, y: 140 }, T: { x: 180, y: 240 } },
    }
  }
  if (tree.shape === 'join') {
    return {
      viewBox: '0 0 360 296',
      joinSide,
      pos: {
        B: { x: 180, y: 40 },
        A: { x: 56, y: 140 },
        C: { x: 158, y: 140 },
        D: { x: 304, y: 140 },
        T: { x: 107, y: 240 },
      },
    }
  }
  // full：左汇合 / 右汇合互为镜像
  if (joinSide === 'left') {
    return {
      viewBox: '0 0 360 396',
      joinSide,
      pos: {
        B: { x: 180, y: 40 },
        A: { x: 56, y: 140 },
        C: { x: 158, y: 140 },
        D: { x: 304, y: 140 },
        T: { x: 107, y: 240 },
        S: { x: 205, y: 340 },
      },
    }
  }
  return {
    viewBox: '0 0 360 396',
    joinSide,
    pos: {
      B: { x: 180, y: 40 },
      C: { x: 56, y: 140 },
      D: { x: 202, y: 140 },
      A: { x: 304, y: 140 },
      T: { x: 253, y: 240 },
      S: { x: 155, y: 340 },
    },
  }
}

/** 拆法树布局（示范模式）：与 split 形同坐标。 */
function splitLayout(): Layout {
  return {
    viewBox: '0 0 360 196',
    joinSide: 'left',
    pos: { B: { x: 180, y: 40 }, C: { x: 96, y: 140 }, D: { x: 264, y: 140 } },
  }
}

function radiusOf(id: BondTreeNodeId): number {
  return id === 'B' || id === 'T' || id === 'S' ? R_WHOLE : R_PART
}

/** 两圆心之间的连线：两端各缩进圆半径＋3px，不压圆；同时返回中点（放线上标注）。 */
function edgeGeom(p1: Pt, r1: number, p2: Pt, r2: number) {
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const len = Math.hypot(dx, dy)
  const ux = dx / len
  const uy = dy / len
  const x1 = p1.x + ux * (r1 + 3)
  const y1 = p1.y + uy * (r1 + 3)
  const x2 = p2.x - ux * (r2 + 3)
  const y2 = p2.y - uy * (r2 + 3)
  return { x1, y1, x2, y2, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 }
}

function BondTreeSvg({ tree, color, mode }: { tree: BondTree; color: string; mode: 'full' | 'split' }) {
  const layout = mode === 'split' ? splitLayout() : layoutTree(tree)
  const { pos } = layout
  const nodes = mode === 'split' ? tree.nodes.filter((n) => n.id === 'B' || n.id === 'C' || n.id === 'D') : tree.nodes
  const edges = mode === 'split' ? tree.edges.filter((e) => e.label === '拆成') : tree.edges
  return (
    <svg className="bond-tree-svg" viewBox={layout.viewBox} aria-hidden="true" data-shape={tree.shape} data-mode={mode}>
      {edges.map((e, i) => {
        const p1 = pos[e.from]
        const p2 = pos[e.to]
        if (!p1 || !p2) return null
        const g = edgeGeom(p1, radiusOf(e.from), p2, radiusOf(e.to))
        const isSplit = e.label === '拆成'
        return (
          <g key={`${e.from}-${e.to}-${i}`}>
            <line
              x1={g.x1}
              y1={g.y1}
              x2={g.x2}
              y2={g.y2}
              stroke={color}
              strokeWidth="4"
              strokeLinecap="round"
              data-edge={`${e.from}-${e.to}`}
            />
            <text
              x={g.mx}
              y={g.my}
              className={isSplit ? 'bond-tree-split' : 'bond-tree-op'}
              fill={isSplit ? '#495057' : color}
              data-edge-label={`${e.from}-${e.to}`}
            >
              {e.label}
            </text>
          </g>
        )
      })}
      {nodes.map((n) => {
        const p = pos[n.id]
        if (!p) return null
        const r = radiusOf(n.id)
        const filled = n.role === 'split' || n.role === 'join' || n.role === 'result'
        const isAnswer = mode === 'full' && n.answer
        return (
          <g key={n.id}>
            <circle
              cx={p.x}
              cy={p.y}
              r={r}
              fill={filled ? color : '#ffffff'}
              stroke={filled ? 'none' : color}
              strokeWidth={filled ? 0 : 4}
              strokeDasharray={n.role === 'other' ? '5 4' : undefined}
              data-node={n.id}
              data-value={n.value}
              data-answer={isAnswer ? 'true' : undefined}
            />
            <text
              x={p.x}
              y={p.y}
              className={filled ? 'bond-tree-num bond-tree-whole' : 'bond-tree-num bond-tree-part'}
              fill={filled ? '#ffffff' : color}
            >
              {n.value}
            </text>
            {isAnswer && (
              <>
                <circle cx={p.x + r + 4} cy={p.y} r="11" fill="#ffd43b" data-answer-star={n.id} />
                <text x={p.x + r + 4} y={p.y} className="bond-tree-star">
                  ★
                </text>
                <text x={p.x} y={p.y + r + 20} className="bond-tree-answer" fill={color}>
                  ★ 答案
                </text>
              </>
            )}
            {!isAnswer && n.note && (
              <text x={p.x} y={p.y + r + 20} className="bond-tree-note">
                {n.note}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

export function BondDiagram({
  data,
  color,
  label,
  mode = 'full',
}: {
  data: BondDiagramData | null
  color: string
  label?: string
  mode?: 'full' | 'split'
}) {
  if (!data || !data.tree) return null
  return (
    <div className="bond-diagram" aria-hidden="true" data-testid="bond-diagram" data-question={data.questionId}>
      {label && <div className="bond-label">{label}</div>}
      <BondTreeSvg tree={data.tree} color={color} mode={mode} />
    </div>
  )
}
