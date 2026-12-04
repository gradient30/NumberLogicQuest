// 数字探险岛 · 练功房数分合（number bond）分解图渲染
// 只做展示：输入 deriveBondDiagram 推导出的 3 步数据，渲染分合树（整体大圆在上、
// 两条连线、两部分圆在下）与步骤卡片 ①②③。data 为 null 时什么都不渲染。
// 图示文字是讲解的重复呈现，不另加语音：App 的反馈朗读只读显式传入的
// [表扬语, explain] / [答错前缀, explain] 字符串，不读 DOM；这里再加 aria-hidden
// 兜底，避免任何按 DOM 读屏的路径把图示数字重复读出来。
import type { BondDiagramData, BondStep, BondTree } from './bondDiagram'

const STEP_NUM = ['①', '②', '③']

function BondTreeSvg({ tree, color }: { tree: BondTree; color: string }) {
  return (
    <svg className="bond-tree" viewBox="0 0 220 132" aria-hidden="true">
      <line x1="110" y1="54" x2="58" y2="78" stroke={color} strokeWidth="4" strokeLinecap="round" />
      <line x1="110" y1="54" x2="162" y2="78" stroke={color} strokeWidth="4" strokeLinecap="round" />
      <circle cx="110" cy="30" r="26" fill={color} />
      <text x="110" y="31" className="bond-tree-num bond-tree-whole">
        {tree.whole}
      </text>
      <circle cx="58" cy="104" r="24" fill="#ffffff" stroke={color} strokeWidth="4" />
      <text x="58" y="105" className="bond-tree-num bond-tree-part" fill={color}>
        {tree.left}
      </text>
      <circle cx="162" cy="104" r="24" fill="#ffffff" stroke={color} strokeWidth="4" />
      <text x="162" y="105" className="bond-tree-num bond-tree-part" fill={color}>
        {tree.right}
      </text>
    </svg>
  )
}

function BondStepCard({ step, color }: { step: BondStep; color: string }) {
  return (
    <div className="bond-step">
      <div className="bond-step-head">
        <span className="bond-step-num" style={{ background: color }}>
          {STEP_NUM[step.no - 1]}
        </span>
        <span className="bond-step-title">{step.title}</span>
      </div>
      {step.tree && <BondTreeSvg tree={step.tree} color={color} />}
      {step.equation && (
        <div className="bond-eq">
          <span>{step.equation.a}</span>
          <span className="bond-op">{step.equation.op === '+' ? '+' : '−'}</span>
          <span>{step.equation.b}</span>
          <span className="bond-op">=</span>
          <span className="bond-res" style={{ color }}>
            {step.equation.result}
          </span>
        </div>
      )}
      {step.resultText && (
        <div className="bond-result" style={{ color }}>
          {step.resultText}
        </div>
      )}
    </div>
  )
}

export function BondDiagram({
  data,
  color,
  label,
}: {
  data: BondDiagramData | null
  color: string
  label?: string
}) {
  if (!data) return null
  return (
    <div className="bond-diagram" aria-hidden="true" data-testid="bond-diagram" data-question={data.questionId}>
      {label && <div className="bond-label">{label}</div>}
      <div className="bond-steps">
        {data.steps.map((step) => (
          <BondStepCard key={step.no} step={step} color={color} />
        ))}
      </div>
    </div>
  )
}
