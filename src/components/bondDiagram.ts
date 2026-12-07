// 数字探险岛 · 练功房数分合（number bond）分解图推导
// 新加坡数学 CPA 数分合树形图：整体在上、分叉成两个部分（拆解），或两部分汇合成整体（合并）。
// 每道题的图示是 3 步链：① 拆 → ② 凑十/破十 → ③ 合；图示数据按组别方法从题目确定性推导，
// 不手工写 60 张图。推导结果逐题与该题 explain 文本核对：数字、拆法、顺序有一处对不上
// 就返回 null，调用处不渲染、不报错、不画错图。
//
// 本文件是纯 TS（无 JSX、无 React 依赖），只用可擦除语法（接口/类型注解），
// 可被 Node 检查脚本（scripts/check-bond-diagrams.mjs）直接 import/复用。
// 推导失败一律返回 null，不抛错；tryDeriveBondDiagram 额外返回失败原因，供检查脚本列出。
import type { Question } from '../data/types'

/** 第 ① 步的拆法小树（旧三步卡片里的分合树；新渲染只用 tree，不再画它） */
export interface BondSplitTree {
  whole: number
  left: number
  right: number
}

export interface BondEquation {
  a: number
  op: '+' | '-'
  b: number
  result: number
}

export interface BondStep {
  no: 1 | 2 | 3
  /** split=拆成一棵分合树；equation=一步算式；result=答案收尾 */
  kind: 'split' | 'equation' | 'result'
  /** 步骤卡片标题，如“拆 9”“凑成 10”“合起来”“答案” */
  title: string
  tree?: BondSplitTree
  equation?: BondEquation
  /** 答案收尾文案，如“答案是 9”“4 和 6 正好凑成 10” */
  resultText?: string
}

export interface BondDiagramData {
  questionId: string
  group: number
  steps: [BondStep, BondStep, BondStep]
  /** 单张连通树（方案 B）：由已验算数字派生，不引入新数字 */
  tree: BondTree
}

// ---------- 数分合树（单张连通树） ----------
// 一张 SVG、三层节点：顶行被拆的数 B（实心圆）→ 分叉线（注“拆成”）→ 两个
// 部分圆 C、D → 其中一部分与题干另一数 A 汇合（线上标 +/−）→ 结果圆 T → 再与
// 另一部分汇合 → 最终结果圆 S。算式由节点圆＋线上运算符表达，不再另写算式行。
// 形状：
// - full：B,C,D,A,T,S 六节点（凑十/破十/两位数进位退位/为破十拆/L4/L10）；
// - join：B,C,D,A,T 五节点，无末步汇合（第 2 组为凑十拆，答案在右部分圆）；
// - diamond：B,C,D,T 四节点，顶底同数（第 1 组补数对，1＋9＝10 的菱形）；
// - split：仅 B,C,D 拆法树（第 2 组 plain 拆数、L2A/L3S/L7；答案在拆出的
//   部分里、或在顶圆、或不在树上——L7 混合拆的答案不是树上节点）。
// 任一算术对不上就返回错误，推导整体返回 null（调用处不渲染、不画错图）。
export type BondTreeNodeId = 'B' | 'C' | 'D' | 'A' | 'T' | 'S'
export type BondTreeNodeRole = 'split' | 'part' | 'other' | 'join' | 'result'
export type BondTreeNote = '凑成 10' | '凑成整十' | '破十' | '合起来'
export interface BondTreeNode {
  id: BondTreeNodeId
  value: number
  role: BondTreeNodeRole
  /** 该节点就是本题答案（可多个：第 1 组辨析题的两个部分圆） */
  answer?: boolean
  /** 节点旁小注：T 旁“凑成 10 / 凑成整十 / 破十”、末步非答案的 S 旁“合起来” */
  note?: BondTreeNote
}
export interface BondTreeEdge {
  from: BondTreeNodeId
  to: BondTreeNodeId
  label: '拆成' | '+' | '−'
}
export type BondTreeShape = 'full' | 'join' | 'diamond' | 'split'
export interface BondTree {
  shape: BondTreeShape
  nodes: BondTreeNode[]
  edges: BondTreeEdge[]
}

interface BondTreeSpec {
  shape: BondTreeShape
  b: number
  left: number
  right: number
  other?: number
  op?: '+' | '-'
  join?: number
  result?: number
  /** 与 other 汇合的是哪侧部分圆（full 形）；join 形固定为左侧 */
  joinSide?: 'left' | 'right'
  /** 汇合算式的运算顺序：默认 part-first（部分圆 ± other，如 1＋9、10－7）；
   *  L10 为 other-first（题干另一数 ± 部分圆，如 68－20） */
  joinOrder?: 'part-first' | 'other-first'
  /** 末步汇合的运算符：默认 '+'（T＋另一部分＝S）；L10减为 '−'（mid－个位＝S） */
  finalOp?: '+' | '-'
  joinNote?: BondTreeNote
  resultNote?: BondTreeNote
  /** 答案节点 id（可多个，如辨析题 ['C','D']；答案不在树上时为空，如 L7 混合拆） */
  answerIds?: BondTreeNodeId[]
  /** 答案数值（单数题 1 个；数对题 2 个；答案不在树上时不传） */
  answerValues?: number[]
}

/** 由已验算数字组装一棵树，并逐项复核算术与答案；对不上返回 { error }。 */
function buildBondTree(spec: BondTreeSpec): BondTree | { error: string } {
  const { shape, b, left, right } = spec
  const nums = [b, left, right, spec.other, spec.join, spec.result].filter((n) => n !== undefined)
  if (nums.some((n) => !Number.isInteger(n))) return { error: `树节点须为整数：${JSON.stringify(spec)}` }
  if (left + right !== b) return { error: `拆法不对：${left} 加 ${right} 不等于 ${b}` }
  const answerIds = spec.answerIds ?? []
  const answerValues = spec.answerValues ?? []
  const nodes: BondTreeNode[] = [
    { id: 'B', value: b, role: 'split', answer: answerIds.includes('B') || undefined },
    { id: 'C', value: left, role: 'part', answer: answerIds.includes('C') || undefined },
    { id: 'D', value: right, role: 'part', answer: answerIds.includes('D') || undefined },
  ]
  const edges: BondTreeEdge[] = [
    { from: 'B', to: 'C', label: '拆成' },
    { from: 'B', to: 'D', label: '拆成' },
  ]
  if (shape === 'diamond') {
    if (spec.join === undefined) return { error: '菱形须有汇合结果 T' }
    if (spec.join !== b) return { error: `菱形底圆应为 ${b}，实际 ${spec.join}` }
    nodes.push({ id: 'T', value: spec.join, role: 'join', note: spec.joinNote, answer: answerIds.includes('T') || undefined })
    edges.push({ from: 'C', to: 'T', label: '+' }, { from: 'D', to: 'T', label: '+' })
  } else if (shape === 'join' || shape === 'full') {
    if (spec.other === undefined || spec.op === undefined || spec.join === undefined) {
      return { error: `${shape} 形须有 other/op/join` }
    }
    const joinSide = spec.joinSide ?? 'left'
    const jVal = joinSide === 'left' ? left : right
    const rVal = joinSide === 'left' ? right : left
    const jId: BondTreeNodeId = joinSide === 'left' ? 'C' : 'D'
    const rId: BondTreeNodeId = joinSide === 'left' ? 'D' : 'C'
    const joinOrder = spec.joinOrder ?? 'part-first'
    const first = joinOrder === 'part-first' ? jVal : spec.other
    const second = joinOrder === 'part-first' ? spec.other : jVal
    const got = spec.op === '+' ? first + second : first - second
    if (got !== spec.join) return { error: `${first} ${spec.op} ${second} 等于 ${got}，不是 ${spec.join}` }
    const opLabel = (spec.op === '-' ? '−' : '+') as BondTreeEdge['label']
    nodes.push(
      { id: 'A', value: spec.other, role: 'other' },
      { id: 'T', value: spec.join, role: 'join', note: spec.joinNote, answer: answerIds.includes('T') || undefined },
    )
    edges.push({ from: 'A', to: 'T', label: opLabel }, { from: jId, to: 'T', label: opLabel })
    if (shape === 'full') {
      if (spec.result === undefined) return { error: 'full 形须有末步结果 S' }
      const finalOp = spec.finalOp ?? '+'
      const finalGot = finalOp === '+' ? spec.join + rVal : spec.join - rVal
      if (finalGot !== spec.result) return { error: `${spec.join} ${finalOp} ${rVal} 等于 ${finalGot}，不是 ${spec.result}` }
      const finalLabel = (finalOp === '-' ? '−' : '+') as BondTreeEdge['label']
      nodes.push({ id: 'S', value: spec.result, role: 'result', note: spec.resultNote, answer: answerIds.includes('S') || undefined })
      edges.push({ from: 'T', to: 'S', label: finalLabel }, { from: rId, to: 'S', label: finalLabel })
    }
  }
  // 答案核对：每个答案节点的值须是本题答案值；每个答案值须恰好对应一个答案节点。
  // 答案不在树上（answerIds 为空，如 L7 混合拆）时不核对。
  if (answerIds.length > 0) {
    const flagged = nodes.filter((n) => n.answer)
    for (const n of flagged) {
      if (!answerValues.includes(n.value)) return { error: `答案节点 ${n.id}=${n.value} 不在答案值 ${JSON.stringify(answerValues)} 里` }
    }
    for (const v of answerValues) {
      if (!flagged.some((n) => n.value === v)) return { error: `答案值 ${v} 在树上没有对应的答案节点` }
    }
  }
  // 单张连通：从 B 出发沿边（无向）可达全部节点。A 是题干另一数、只有出边，
  // 不能按“入边数”判连通，须用无向可达判。
  {
    const adj = new Map<BondTreeNodeId, BondTreeNodeId[]>()
    for (const e of edges) {
      adj.set(e.from, [...(adj.get(e.from) ?? []), e.to])
      adj.set(e.to, [...(adj.get(e.to) ?? []), e.from])
    }
    const seen = new Set<BondTreeNodeId>(['B'])
    const stack: BondTreeNodeId[] = ['B']
    while (stack.length > 0) {
      const cur = stack.pop()!
      for (const n of adj.get(cur) ?? []) {
        if (!seen.has(n)) {
          seen.add(n)
          stack.push(n)
        }
      }
    }
    if (seen.size !== nodes.length) return { error: `树不连通：可达 ${[...seen]}，节点 ${nodes.map((n) => n.id)}` }
  }
  return { shape, nodes, edges }
}

export type BondDeriveResult = { data: BondDiagramData } | { error: string }

// ---------- 小工具 ----------

/** 从 id（如 PR-Q25）取题号；非法返回 null */
function questionNumber(q: Question): number | null {
  const m = /^PR-Q(\d+)$/.exec(q.id)
  if (!m) return null
  const n = Number(m[1])
  return Number.isInteger(n) && n >= 1 && n <= 60 ? n : null
}

/** 正确选项的纯数字文本；数对题返回 null */
function answerNumber(q: Question): number | null {
  const t = q.options[q.answer]
  if (t === undefined || !/^\d+$/.test(t)) return null
  return Number(t)
}

/** story 里的全部数字，按出现顺序 */
function storyNumbers(q: Question): number[] {
  return (q.story.match(/\d+/g) ?? []).map(Number)
}

/** visual 为 numbers 时的两张数字卡片 */
function visualNumbers(q: Question): [number, number] | null {
  if (q.visual.type !== 'numbers' || q.visual.items.length !== 2) return null
  const [a, b] = q.visual.items
  if (!/^\d+$/.test(a) || !/^\d+$/.test(b)) return null
  return [Number(a), Number(b)]
}

function sameNums(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}

// ---------- 各组推导（每组一个函数，explain 全文锚定匹配 + 独立验算） ----------

/** 第 1 组 Q01–Q09：因为 10 减 n 等于 m，所以 n 和 m 凑成 10。 */
function deriveGroup1Single(q: Question, group: number): BondDeriveResult {
  const m = /^因为 10 减 (\d+) 等于 (\d+)，所以 (\d+) 和 (\d+) 凑成 10。$/.exec(q.explain)
  if (!m) return { error: `explain 与“10 减 n 等于 m，所以 n 和 m 凑成 10”模板不符：${q.explain}` }
  const [, n, ans, n2, ans2] = m.map(Number)
  if (10 - n !== ans) return { error: `10 减 ${n} 不等于 ${ans}` }
  if (n2 !== n || ans2 !== ans) return { error: `“所以”后的数对（${n2} 和 ${ans2}）与等式（${n} 和 ${ans}）不一致` }
  const aNum = answerNumber(q)
  if (aNum === null || aNum !== ans) return { error: `正确答案应为 ${ans}，实际选项为 ${q.options[q.answer]}` }
  const vis = visualNumbers(q)
  if (!vis || !sameNums(vis, [n, 10])) return { error: `数字卡片应为 [${n}, 10]，实际 ${JSON.stringify(q.visual)}` }
  if (!sameNums(storyNumbers(q), [n, 10])) return { error: `story 数字应为 [${n}, 10]，实际 ${JSON.stringify(storyNumbers(q))}` }
  // 菱形：10 拆成 n 和 ans，再合回 10；答案是右下部分圆 ans，底圆 10 不是答案。
  const tree1 = buildBondTree({ shape: 'diamond', b: 10, left: n, right: ans, join: 10, joinNote: '凑成 10', answerIds: ['D'], answerValues: [ans] })
  if ('error' in tree1) return { error: tree1.error }
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: '拆 10', tree: { whole: 10, left: n, right: ans } },
        { no: 2, kind: 'equation', title: '凑成 10', equation: { a: n, op: '+', b: ans, result: 10 } },
        { no: 3, kind: 'result', title: '答案', resultText: `答案是 ${ans}` },
      ],
      tree: tree1,
    },
  }
}

/** 第 1 组 Q10–Q12 辨析题：因为 a 加 b 等于 10，所以 a 和 b 正好凑成 10。 */
function deriveGroup1Pair(q: Question, group: number): BondDeriveResult {
  const m = /^因为 (\d+) 加 (\d+) 等于 10，所以 (\d+) 和 (\d+) 正好凑成 10。$/.exec(q.explain)
  if (!m) return { error: `explain 与“a 加 b 等于 10，所以 a 和 b 正好凑成 10”模板不符：${q.explain}` }
  const [, a, b, a2, b2] = m.map(Number)
  if (a + b !== 10) return { error: `${a} 加 ${b} 不等于 10` }
  if (a2 !== a || b2 !== b) return { error: `“所以”后的数对（${a2} 和 ${b2}）与等式（${a} 和 ${b}）不一致` }
  if (q.options[q.answer] !== `${a} 和 ${b}`) {
    return { error: `正确数对应为“${a} 和 ${b}”，实际选项为 ${q.options[q.answer]}` }
  }
  if (!sameNums(storyNumbers(q), [10])) return { error: `story 数字应为 [10]，实际 ${JSON.stringify(storyNumbers(q))}` }
  // 菱形：10 拆成 a 和 b，再合回 10；答案是“数对”本身，两个部分圆各标 ★。
  const tree1p = buildBondTree({ shape: 'diamond', b: 10, left: a, right: b, join: 10, joinNote: '凑成 10', answerIds: ['C', 'D'], answerValues: [a, b] })
  if ('error' in tree1p) return { error: tree1p.error }
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: '拆 10', tree: { whole: 10, left: a, right: b } },
        { no: 2, kind: 'equation', title: '凑成 10', equation: { a, op: '+', b, result: 10 } },
        { no: 3, kind: 'result', title: '答案', resultText: `${a} 和 ${b} 正好凑成 10` },
      ],
      tree: tree1p,
    },
  }
}

/** 第 2 组 Q13–Q20：因为 w 减 k 等于 a，所以 w 可以拆成 k 和 a。 */
function deriveGroup2Plain(q: Question, group: number): BondDeriveResult {
  const m = /^因为 (\d+) 减 (\d+) 等于 (\d+)，所以 (\d+) 可以拆成 (\d+) 和 (\d+)。$/.exec(q.explain)
  if (!m) return { error: `explain 与“w 减 k 等于 a，所以 w 可以拆成 k 和 a”模板不符：${q.explain}` }
  const [, w, k, a, w2, k2, a2] = m.map(Number)
  if (w - k !== a) return { error: `${w} 减 ${k} 不等于 ${a}` }
  if (w2 !== w || k2 !== k || a2 !== a) return { error: `“所以”后的拆法（${w2} 拆成 ${k2} 和 ${a2}）与等式（${w} 减 ${k} 等于 ${a}）不一致` }
  const aNum = answerNumber(q)
  if (aNum === null || aNum !== a) return { error: `正确答案应为 ${a}，实际选项为 ${q.options[q.answer]}` }
  const vis = visualNumbers(q)
  if (!vis || !sameNums(vis, [w, k])) return { error: `数字卡片应为 [${w}, ${k}]，实际 ${JSON.stringify(q.visual)}` }
  if (!sameNums(storyNumbers(q), [w, k])) return { error: `story 数字应为 [${w}, ${k}]，实际 ${JSON.stringify(storyNumbers(q))}` }
  // 仅拆法树：w 拆成 k 和 a，减法就是拆法倒读；答案是右下部分圆 a。
  const tree2 = buildBondTree({ shape: 'split', b: w, left: k, right: a, answerIds: ['D'], answerValues: [a] })
  if ('error' in tree2) return { error: tree2.error }
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${w}`, tree: { whole: w, left: k, right: a } },
        { no: 2, kind: 'equation', title: '算一算', equation: { a: w, op: '-', b: k, result: a } },
        { no: 3, kind: 'result', title: '答案', resultText: `答案是 ${a}` },
      ],
      tree: tree2,
    },
  }
}

/** 第 2 组 Q21/Q22 为凑十拆：因为 w 减 c 等于 a，所以 w 可以拆成 c 和 a，c 和 o 凑成 10。 */
function deriveGroup2MakeTen(q: Question, group: number): BondDeriveResult {
  const m = /^因为 (\d+) 减 (\d+) 等于 (\d+)，所以 (\d+) 可以拆成 (\d+) 和 (\d+)，(\d+) 和 (\d+) 凑成 10。$/.exec(q.explain)
  if (!m) return { error: `explain 与“为凑十拆数”模板不符：${q.explain}` }
  const [, w, c, a, w2, c2, a2, c3, o] = m.map(Number)
  if (w - c !== a) return { error: `${w} 减 ${c} 不等于 ${a}` }
  if (w2 !== w || c2 !== c || a2 !== a || c3 !== c) {
    return { error: `拆法数字与等式不一致：${w2} 拆成 ${c2} 和 ${a2}，${c3} 和 ${o} 凑成 10` }
  }
  if (c + o !== 10) return { error: `${c} 和 ${o} 凑不成 10` }
  const aNum = answerNumber(q)
  if (aNum === null || aNum !== a) return { error: `正确答案应为 ${a}，实际选项为 ${q.options[q.answer]}` }
  const vis = visualNumbers(q)
  if (!vis || !sameNums(vis, [w, c])) return { error: `数字卡片应为 [${w}, ${c}]，实际 ${JSON.stringify(q.visual)}` }
  // story 是“算 o 加 w。”，如“阿宝算 8 加 6。”
  if (!sameNums(storyNumbers(q), [o, w])) return { error: `story 数字应为 [${o}, ${w}]，实际 ${JSON.stringify(storyNumbers(q))}` }
  // 拆＋一次汇合（无末步）：w 拆成 c 和 a，c 与题干另一数 o 凑成 10；答案是右下部分圆 a。
  const tree2m = buildBondTree({ shape: 'join', b: w, left: c, right: a, other: o, op: '+', join: 10, joinNote: '凑成 10', answerIds: ['D'], answerValues: [a] })
  if ('error' in tree2m) return { error: tree2m.error }
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${w}`, tree: { whole: w, left: c, right: a } },
        { no: 2, kind: 'equation', title: '凑成 10', equation: { a: c, op: '+', b: o, result: 10 } },
        { no: 3, kind: 'result', title: '答案', resultText: `答案是 ${a}` },
      ],
      tree: tree2m,
    },
  }
}

/** 第 2 组 Q23/Q24 为破十拆：因为 w 减 10 等于 d，所以 w 可以拆成 10 和 d；10 减 b 等于 e，e 加 d 等于 r。 */
function deriveGroup2BreakTen(q: Question, group: number): BondDeriveResult {
  const m =
    /^因为 (\d+) 减 10 等于 (\d+)，所以 (\d+) 可以拆成 10 和 (\d+)；10 减 (\d+) 等于 (\d+)，(\d+) 加 (\d+) 等于 (\d+)。$/.exec(
      q.explain,
    )
  if (!m) return { error: `explain 与“为破十拆数”模板不符：${q.explain}` }
  const [, w, d, w2, d2, b, e, e2, d3, r] = m.map(Number)
  if (w - 10 !== d) return { error: `${w} 减 10 不等于 ${d}` }
  if (w2 !== w || d2 !== d || d3 !== d || e2 !== e) {
    return { error: `拆法/算式数字不一致：${w2} 拆成 10 和 ${d2}；10 减 ${b} 等于 ${e}，${e2} 加 ${d3} 等于 ${r}` }
  }
  if (10 - b !== e) return { error: `10 减 ${b} 不等于 ${e}` }
  if (e + d !== r) return { error: `${e} 加 ${d} 不等于 ${r}` }
  // 本题问的是拆出的数 d（“13 可以拆成 10 和几？”），不是末步得数 r；
  // r 是 explain 末步“e 加 d 等于 r”的完整得数，只作步骤呈现。
  const aNum = answerNumber(q)
  if (aNum === null || aNum !== d) return { error: `正确答案应为拆出的 ${d}，实际选项为 ${q.options[q.answer]}` }
  const vis = visualNumbers(q)
  if (!vis || !sameNums(vis, [w, 10])) return { error: `数字卡片应为 [${w}, 10]，实际 ${JSON.stringify(q.visual)}` }
  // story 是“算 w 减 b。”，如“乐乐算 13 减 7。”
  if (!sameNums(storyNumbers(q), [w, b])) return { error: `story 数字应为 [${w}, ${b}]，实际 ${JSON.stringify(storyNumbers(q))}` }
  // 陷阱：答案是拆出的 d（右下部分圆），不是破十得数 e（T），更不是末步 r（S）；
  // Q24 的 d=5、e=2、r=7 各不相同，★ 只能标在 D 上；S 只注“合起来”。
  const tree2b = buildBondTree({ shape: 'full', b: w, left: 10, right: d, other: b, op: '-', join: e, result: r, joinSide: 'left', joinNote: '破十', resultNote: '合起来', answerIds: ['D'], answerValues: [d] })
  if ('error' in tree2b) return { error: tree2b.error }
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${w}`, tree: { whole: w, left: 10, right: d } },
        { no: 2, kind: 'equation', title: '破十', equation: { a: 10, op: '-', b, result: e } },
        { no: 3, kind: 'equation', title: '合起来', equation: { a: e, op: '+', b: d, result: r } },
      ],
      tree: tree2b,
    },
  }
}

/** 第 3 组凑十：因为把 b 拆成 c 和 d，a 加 c 等于 10，10 加 d 等于 s，所以 a 加 b 等于 s。 */
function deriveGroup3(q: Question, group: number): BondDeriveResult {
  const m =
    /^因为把 (\d+) 拆成 (\d+) 和 (\d+)，(\d+) 加 (\d+) 等于 10，10 加 (\d+) 等于 (\d+)，所以 (\d+) 加 (\d+) 等于 (\d+)。$/.exec(
      q.explain,
    )
  if (!m) return { error: `explain 与凑十模板不符：${q.explain}` }
  const [, b, c, d, a, c2, d2, s, a2, b2, s2] = m.map(Number)
  if (c + d !== b) return { error: `${c} 加 ${d} 不等于 ${b}（拆法不对）` }
  if (c2 !== c) return { error: `第二步“${a} 加 ${c2}”与拆出的 ${c} 不一致` }
  if (a + c !== 10) return { error: `${a} 加 ${c} 不等于 10` }
  if (d2 !== d) return { error: `第三步“10 加 ${d2}”与拆出的 ${d} 不一致` }
  if (10 + d !== s) return { error: `10 加 ${d} 不等于 ${s}` }
  if (a2 !== a || b2 !== b || s2 !== s) return { error: `“所以”后的算式（${a2} 加 ${b2} 等于 ${s2}）与前面步骤不一致` }
  if (a + b !== s) return { error: `${a} 加 ${b} 不等于 ${s}` }
  const aNum = answerNumber(q)
  if (aNum === null || aNum !== s) return { error: `正确答案应为 ${s}，实际选项为 ${q.options[q.answer]}` }
  const vis = visualNumbers(q)
  if (!vis || !sameNums(vis, [a, b])) return { error: `数字卡片应为 [${a}, ${b}]，实际 ${JSON.stringify(q.visual)}` }
  if (!sameNums(storyNumbers(q), [a, b])) return { error: `story 数字应为 [${a}, ${b}]，实际 ${JSON.stringify(storyNumbers(q))}` }
  const tree3 = buildBondTree({ shape: 'full', b, left: c, right: d, other: a, op: '+', join: 10, result: s, joinSide: 'left', joinNote: '凑成 10', answerIds: ['S'], answerValues: [s] })
  if ('error' in tree3) return { error: tree3.error }
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${b}`, tree: { whole: b, left: c, right: d } },
        { no: 2, kind: 'equation', title: '凑成 10', equation: { a, op: '+', b: c, result: 10 } },
        { no: 3, kind: 'equation', title: '合起来', equation: { a: 10, op: '+', b: d, result: s } },
      ],
      tree: tree3,
    },
  }
}

/** 第 4 组破十：因为把 a 拆成 10 和 d，10 减 b 等于 e，e 加 d 等于 r，所以 a 减 b 等于 r。 */
function deriveGroup4(q: Question, group: number): BondDeriveResult {
  const m =
    /^因为把 (\d+) 拆成 10 和 (\d+)，10 减 (\d+) 等于 (\d+)，(\d+) 加 (\d+) 等于 (\d+)，所以 (\d+) 减 (\d+) 等于 (\d+)。$/.exec(
      q.explain,
    )
  if (!m) return { error: `explain 与破十模板不符：${q.explain}` }
  const [, a, d, b, e, e2, d2, r, a2, b2, r2] = m.map(Number)
  if (10 + d !== a) return { error: `10 加 ${d} 不等于 ${a}（拆法不对）` }
  if (10 - b !== e) return { error: `10 减 ${b} 不等于 ${e}` }
  if (e2 !== e || d2 !== d) return { error: `第三步“${e2} 加 ${d2}”与前面步骤（${e} 加 ${d}）不一致` }
  if (e + d !== r) return { error: `${e} 加 ${d} 不等于 ${r}` }
  if (a2 !== a || b2 !== b || r2 !== r) return { error: `“所以”后的算式（${a2} 减 ${b2} 等于 ${r2}）与前面步骤不一致` }
  if (a - b !== r) return { error: `${a} 减 ${b} 不等于 ${r}` }
  const aNum = answerNumber(q)
  if (aNum === null || aNum !== r) return { error: `正确答案应为 ${r}，实际选项为 ${q.options[q.answer]}` }
  const vis = visualNumbers(q)
  if (!vis || !sameNums(vis, [a, b])) return { error: `数字卡片应为 [${a}, ${b}]，实际 ${JSON.stringify(q.visual)}` }
  if (!sameNums(storyNumbers(q), [a, b])) return { error: `story 数字应为 [${a}, ${b}]，实际 ${JSON.stringify(storyNumbers(q))}` }
  const tree4 = buildBondTree({ shape: 'full', b: a, left: 10, right: d, other: b, op: '-', join: e, result: r, joinSide: 'left', joinNote: '破十', answerIds: ['S'], answerValues: [r] })
  if ('error' in tree4) return { error: tree4.error }
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${a}`, tree: { whole: a, left: 10, right: d } },
        { no: 2, kind: 'equation', title: '破十', equation: { a: 10, op: '-', b, result: e } },
        { no: 3, kind: 'equation', title: '合起来', equation: { a: e, op: '+', b: d, result: r } },
      ],
      tree: tree4,
    },
  }
}

/** 第 5 组前 6 题（两位数加一位数进位）：把 b 拆成 c 和 d，a 加 c 等于整十 t，t 加 d 等于 s。 */
function deriveGroup5Add(q: Question, group: number): BondDeriveResult {
  const m =
    /^因为把 (\d+) 拆成 (\d+) 和 (\d+)，(\d+) 加 (\d+) 等于 (\d+)，(\d+) 加 (\d+) 等于 (\d+)，所以 (\d+) 加 (\d+) 等于 (\d+)。$/.exec(
      q.explain,
    )
  if (!m) return { error: `explain 与两位数凑十模板不符：${q.explain}` }
  const [, b, c, d, a, c2, t, t2, d2, s, a2, b2, s2] = m.map(Number)
  if (c + d !== b) return { error: `${c} 加 ${d} 不等于 ${b}（拆法不对）` }
  if (c2 !== c) return { error: `第二步“${a} 加 ${c2}”与拆出的 ${c} 不一致` }
  if (a + c !== t) return { error: `${a} 加 ${c} 不等于 ${t}` }
  if (t % 10 !== 0 || t <= a) return { error: `凑出的 ${t} 不是大于 ${a} 的整十数` }
  if (t2 !== t || d2 !== d) return { error: `第三步“${t2} 加 ${d2}”与前面步骤（${t} 加 ${d}）不一致` }
  if (t + d !== s) return { error: `${t} 加 ${d} 不等于 ${s}` }
  if (a2 !== a || b2 !== b || s2 !== s) return { error: `“所以”后的算式（${a2} 加 ${b2} 等于 ${s2}）与前面步骤不一致` }
  if (a + b !== s) return { error: `${a} 加 ${b} 不等于 ${s}` }
  const aNum = answerNumber(q)
  if (aNum === null || aNum !== s) return { error: `正确答案应为 ${s}，实际选项为 ${q.options[q.answer]}` }
  const vis = visualNumbers(q)
  if (!vis || !sameNums(vis, [a, b])) return { error: `数字卡片应为 [${a}, ${b}]，实际 ${JSON.stringify(q.visual)}` }
  if (!sameNums(storyNumbers(q), [a, b])) return { error: `story 数字应为 [${a}, ${b}]，实际 ${JSON.stringify(storyNumbers(q))}` }
  const tree5a = buildBondTree({ shape: 'full', b, left: c, right: d, other: a, op: '+', join: t, result: s, joinSide: 'left', joinNote: '凑成整十', answerIds: ['S'], answerValues: [s] })
  if ('error' in tree5a) return { error: tree5a.error }
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${b}`, tree: { whole: b, left: c, right: d } },
        { no: 2, kind: 'equation', title: '凑成整十', equation: { a, op: '+', b: c, result: t } },
        { no: 3, kind: 'equation', title: '合起来', equation: { a: t, op: '+', b: d, result: s } },
      ],
      tree: tree5a,
    },
  }
}

/** 第 5 组后 6 题（两位数减一位数退位）：把 a 拆成整十 t 和十几 m，m 减 b 等于 e，t 加 e 等于 r。 */
function deriveGroup5Sub(q: Question, group: number): BondDeriveResult {
  const m =
    /^因为把 (\d+) 拆成 (\d+) 和 (\d+)，(\d+) 减 (\d+) 等于 (\d+)，(\d+) 加 (\d+) 等于 (\d+)，所以 (\d+) 减 (\d+) 等于 (\d+)。$/.exec(
      q.explain,
    )
  if (!m) return { error: `explain 与两位数破十模板不符：${q.explain}` }
  const [, a, t, mm, m2, b, e, t2, e2, r, a2, b2, r2] = m.map(Number)
  if (t + mm !== a) return { error: `${t} 加 ${mm} 不等于 ${a}（拆法不对）` }
  if (t % 10 !== 0) return { error: `拆出的 ${t} 不是整十数` }
  if (mm < 10 || mm > 19) return { error: `拆出的 ${mm} 不是十几` }
  if (m2 !== mm) return { error: `第二步“${m2} 减 ${b}”与拆出的 ${mm} 不一致` }
  if (mm - b !== e) return { error: `${mm} 减 ${b} 不等于 ${e}` }
  if (t2 !== t || e2 !== e) return { error: `第三步“${t2} 加 ${e2}”与前面步骤（${t} 加 ${e}）不一致` }
  if (t + e !== r) return { error: `${t} 加 ${e} 不等于 ${r}` }
  if (a2 !== a || b2 !== b || r2 !== r) return { error: `“所以”后的算式（${a2} 减 ${b2} 等于 ${r2}）与前面步骤不一致` }
  if (a - b !== r) return { error: `${a} 减 ${b} 不等于 ${r}` }
  const aNum = answerNumber(q)
  if (aNum === null || aNum !== r) return { error: `正确答案应为 ${r}，实际选项为 ${q.options[q.answer]}` }
  const vis = visualNumbers(q)
  if (!vis || !sameNums(vis, [a, b])) return { error: `数字卡片应为 [${a}, ${b}]，实际 ${JSON.stringify(q.visual)}` }
  if (!sameNums(storyNumbers(q), [a, b])) return { error: `story 数字应为 [${a}, ${b}]，实际 ${JSON.stringify(storyNumbers(q))}` }
  // 右侧汇合：拆出的十几（右部分圆）先与 b 汇合破十，整十（左部分圆）最后再合。
  const tree5s = buildBondTree({ shape: 'full', b: a, left: t, right: mm, other: b, op: '-', join: e, result: r, joinSide: 'right', joinNote: '破十', answerIds: ['S'], answerValues: [r] })
  if ('error' in tree5s) return { error: tree5s.error }
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${a}`, tree: { whole: a, left: t, right: mm } },
        { no: 2, kind: 'equation', title: '破十', equation: { a: mm, op: '-', b, result: e } },
        { no: 3, kind: 'equation', title: '合起来', equation: { a: t, op: '+', b: e, result: r } },
      ],
      tree: tree5s,
    },
  }
}

// ---------- 入口 ----------

/**
 * 推导一道练功房题的 3 步分解图。失败返回 { error }（原因供检查脚本列出），
 * 成功返回 { data }。group 与题号范围不一致、模板不匹配、任一步算术对不上、
 * 或与 explain/story/数字卡片/正确答案有一处数字不一致，都算失败。
 */
export function tryDeriveBondDiagram(q: Question, group: number): BondDeriveResult {
  if (!Number.isInteger(group) || group < 1 || group > 5) {
    return { error: `组别应为 1–5，实际 ${group}` }
  }
  const n = questionNumber(q)
  if (n === null) return { error: `id 不是 PR-Q01–PR-Q60：${q.id}` }
  const expectGroup = Math.ceil(n / 12)
  if (expectGroup !== group) return { error: `${q.id} 属于第 ${expectGroup} 组，不是第 ${group} 组` }
  const pos = ((n - 1) % 12) + 1
  if (group === 1) return pos <= 9 ? deriveGroup1Single(q, group) : deriveGroup1Pair(q, group)
  if (group === 2) {
    if (pos <= 8) return deriveGroup2Plain(q, group)
    if (pos <= 10) return deriveGroup2MakeTen(q, group)
    return deriveGroup2BreakTen(q, group)
  }
  if (group === 3) return deriveGroup3(q, group)
  if (group === 4) return deriveGroup4(q, group)
  return pos <= 6 ? deriveGroup5Add(q, group) : deriveGroup5Sub(q, group)
}

/** 推导成功返回图示数据，失败返回 null（调用处不渲染、不报错）。 */
export function deriveBondDiagram(q: Question, group: number): BondDiagramData | null {
  const r = tryDeriveBondDiagram(q, group)
  return 'data' in r ? r.data : null
}

// ---------- 阶梯补题（LD01–LD62）的分解图 ----------
// 与练功房同一规则：3 步链 拆 → 算 → 合，数字全部从 explain 的核心等式与
// 答案验算得出，任一步对不上就返回 null（调用处只显示讲解，不画错图）。
// 核心等式取 explain 里最后一个“A 加/减 B 等于 C”；story 里的数字须按顺序
// 包含 A、B（故事数字多于两数时按子序列校验）；数字卡片 visual 为 numbers
// 时须正好是 [A, B]；正确答案须为纯数字且等于 C。

export type DrillLevelId = 'L2A' | 'L3S' | 'L4A' | 'L4S' | 'L7A' | 'L7S' | 'L10A' | 'L10S'

function drillCore(q: Question): { a: number; op: '+' | '-'; b: number; c: number } | { error: string } {
  const matches = [...q.explain.matchAll(/(\d+)\s*(加|减)\s*(\d+)\s*等于\s*(\d+)/g)]
  if (matches.length === 0) return { error: `explain 里没有“加/减…等于…”核心等式：${q.explain}` }
  const m = matches[matches.length - 1]
  const a = Number(m[1])
  const op = (m[2] === '加' ? '+' : '-') as '+' | '-'
  const b = Number(m[3])
  const c = Number(m[4])
  if (op === '+' ? a + b !== c : a - b !== c) {
    return { error: `核心等式 ${a} ${op} ${b} 等于 ${c} 验算不对` }
  }
  const aNum = answerNumber(q)
  if (aNum === null || aNum !== c) {
    return { error: `正确答案应为 ${c}，实际选项为 ${q.options[q.answer]}` }
  }
  const nums = storyNumbers(q)
  if (nums.length > 0) {
    // A、B 按顺序出现在 story 数字里（子序列；故事可含额外数字，如天数）
    let ai = nums.indexOf(a)
    if (ai === -1) return { error: `story 数字里没有 ${a}：${JSON.stringify(nums)}` }
    const bi = nums.indexOf(b, ai + 1)
    if (bi === -1 && b !== a) return { error: `story 数字里 ${a} 之后没有 ${b}：${JSON.stringify(nums)}` }
    if (bi === -1 && b === a && nums.filter((n) => n === a).length < 2) {
      return { error: `story 数字里 ${a} 只出现 1 次，应出现 2 次：${JSON.stringify(nums)}` }
    }
  }
  const vis = visualNumbers(q)
  if (vis && !sameNums(vis, [a, b])) return { error: `数字卡片应为 [${a}, ${b}]，实际 ${JSON.stringify(q.visual)}` }
  return { a, op, b, c }
}

function drillSteps(
  q: Question,
  levelId: DrillLevelId,
): { data: BondDiagramData } | { error: string } {
  if (!/^LD\d+$/.test(q.id)) return { error: `不是补题题号 LD01–LD62：${q.id}` }
  const core = drillCore(q)
  if ('error' in core) return core
  const { a, op, b, c } = core
  const group = 0
  const mk = (steps: [BondStep, BondStep, BondStep], treeSpec: BondTreeSpec): { data: BondDiagramData } | { error: string } => {
    const tree = buildBondTree(treeSpec)
    if ('error' in tree) return { error: tree.error }
    return { data: { questionId: q.id, group, steps, tree } }
  }
  const resultStep = (n: 1 | 2 | 3): BondStep => ({ no: n, kind: 'result', title: '答案', resultText: `答案是 ${c}` })
  if (levelId === 'L2A') {
    if (op !== '+') return { error: `L2加应为加法，实际 ${a} ${op} ${b}` }
    return mk(
      [
        { no: 1, kind: 'split', title: `拆 ${c}`, tree: { whole: c, left: a, right: b } },
        { no: 2, kind: 'equation', title: '合起来', equation: { a, op: '+', b, result: c } },
        resultStep(3),
      ],
      // 仅拆法树：答案就是顶圆 c（整体）。
      { shape: 'split', b: c, left: a, right: b, answerIds: ['B'], answerValues: [c] },
    )
  }
  if (levelId === 'L3S') {
    if (op !== '-') return { error: `L3减应为减法，实际 ${a} ${op} ${b}` }
    return mk(
      [
        { no: 1, kind: 'split', title: `拆 ${a}`, tree: { whole: a, left: b, right: c } },
        { no: 2, kind: 'equation', title: '算一算', equation: { a, op: '-', b, result: c } },
        resultStep(3),
      ],
      // 仅拆法树：减法就是拆法倒读；答案是右下部分圆 c。
      { shape: 'split', b: a, left: b, right: c, answerIds: ['D'], answerValues: [c] },
    )
  }
  if (levelId === 'L4A' || levelId === 'L4S') {
    if (a < 11 || a > 19 || b > 9) return { error: `${levelId} 应为十几加/减一位数，实际 ${a} ${op} ${b}` }
    if (levelId === 'L4A' && op !== '+') return { error: `L4加应为加法` }
    if (levelId === 'L4S' && op !== '-') return { error: `L4减应为减法` }
    const ones = a - 10
    const mid = op === '+' ? ones + b : ones - b
    if (mid < 0 || mid > 9) return { error: `个位 ${ones} ${op} ${b} 等于 ${mid}，不在 0–9` }
    if (10 + mid !== c) return { error: `10 加 ${mid} 不等于 ${c}` }
    return mk(
      [
        { no: 1, kind: 'split', title: `拆 ${a}`, tree: { whole: a, left: 10, right: ones } },
        { no: 2, kind: 'equation', title: '算个位', equation: { a: ones, op, b, result: mid } },
        { no: 3, kind: 'equation', title: '合起来', equation: { a: 10, op: '+', b: mid, result: c } },
      ],
      // L4：个位（右部分圆）先与 b 汇合，10（左部分圆）最后再合；joinSide 为右。
      { shape: 'full', b: a, left: 10, right: ones, other: b, op, join: mid, result: c, joinSide: 'right', answerIds: ['S'], answerValues: [c] },
    )
  }
  if (levelId === 'L7A' || levelId === 'L7S') {
    const isTens = (n: number) => n % 10 === 0
    if (levelId === 'L7A' && op !== '+') return { error: `L7加应为加法` }
    if (levelId === 'L7S' && op !== '-') return { error: `L7减应为减法` }
    if (!isTens(b) && !isTens(a)) return { error: `L7 应含整十数，实际 ${a} ${op} ${b}` }
    if (isTens(a) && isTens(b)) {
      if (op === '+') {
        return mk(
          [
            { no: 1, kind: 'split', title: `拆 ${c}`, tree: { whole: c, left: a, right: b } },
            { no: 2, kind: 'equation', title: '算一算', equation: { a, op, b, result: c } },
            resultStep(3),
          ],
          // 仅拆法树：答案就是顶圆 c（整体）。
          { shape: 'split', b: c, left: a, right: b, answerIds: ['B'], answerValues: [c] },
        )
      }
      // 减法：a 拆成 b 和 c（得数在右部分圆）。旧代码错写成 c 拆成 a 和 b
      //（如 50 拆成 80 和 30，80＋30≠50），画出来是错图，现修正。
      return mk(
        [
          { no: 1, kind: 'split', title: `拆 ${a}`, tree: { whole: a, left: b, right: c } },
          { no: 2, kind: 'equation', title: '算一算', equation: { a, op, b, result: c } },
          resultStep(3),
        ],
        { shape: 'split', b: a, left: b, right: c, answerIds: ['D'], answerValues: [c] },
      )
    }
    const two = isTens(b) ? a : b
    const tens = Math.floor(two / 10) * 10
    const ones = two % 10
    return mk(
      [
        { no: 1, kind: 'split', title: `拆 ${two}`, tree: { whole: two, left: tens, right: ones } },
        { no: 2, kind: 'equation', title: '算一算', equation: { a, op, b, result: c } },
        resultStep(3),
      ],
      // 仅拆法树：只拆非整十的那个数作口算提示；答案 c 不是树上节点，不标 ★。
      { shape: 'split', b: two, left: tens, right: ones },
    )
  }
  // L10加 / L10减：两位数加/减两位数，分两步：先加/减整十数，再加/减一位数。
  const bTens = Math.floor(b / 10) * 10
  const bOnes = b % 10
  if (a < 10 || a > 99 || b < 10 || b > 99) return { error: `L10 应为两位数加/减两位数，实际 ${a} ${op} ${b}` }
  const mid = op === '+' ? a + bTens : a - bTens
  if (mid < 0 || mid > 99) return { error: `第一步 ${a} ${op} ${bTens} 等于 ${mid}，超出 0–99` }
  if (op === '+' ? mid + bOnes !== c : mid - bOnes !== c) {
    return { error: `第二步 ${mid} ${op} ${bOnes} 不等于 ${c}` }
  }
  return mk(
    [
      { no: 1, kind: 'split', title: `拆 ${b}`, tree: { whole: b, left: bTens, right: bOnes } },
      { no: 2, kind: 'equation', title: op === '+' ? '先加整十' : '先减整十', equation: { a, op, b: bTens, result: mid } },
      { no: 3, kind: 'equation', title: op === '+' ? '再加个位' : '再减个位', equation: { a: mid, op, b: bOnes, result: c } },
    ],
    // L10：先加/减整十（题干另一数 a ± 整十部分），再加/减个位；末步运算符与本题同号。
    { shape: 'full', b, left: bTens, right: bOnes, other: a, op, join: mid, result: c, joinSide: 'left', joinOrder: 'other-first', finalOp: op, answerIds: ['S'], answerValues: [c] },
  )
}

/** 推导一道阶梯补题的 3 步分解图；失败返回 null（调用处只显示讲解）。 */
export function deriveDrillDiagram(q: Question, levelId: DrillLevelId): BondDiagramData | null {
  try {
    const r = drillSteps(q, levelId)
    return 'data' in r ? r.data : null
  } catch {
    return null
  }
}

/** 供检查脚本用：返回失败原因。 */
export function tryDeriveDrillDiagram(q: Question, levelId: DrillLevelId): BondDeriveResult {
  try {
    const r = drillSteps(q, levelId)
    return 'data' in r ? r : { error: r.error }
  } catch (e) {
    return { error: String(e) }
  }
}
