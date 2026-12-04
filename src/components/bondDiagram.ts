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

export interface BondTree {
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
  tree?: BondTree
  equation?: BondEquation
  /** 答案收尾文案，如“答案是 9”“4 和 6 正好凑成 10” */
  resultText?: string
}

export interface BondDiagramData {
  questionId: string
  group: number
  steps: [BondStep, BondStep, BondStep]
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
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: '拆 10', tree: { whole: 10, left: n, right: ans } },
        { no: 2, kind: 'equation', title: '凑成 10', equation: { a: n, op: '+', b: ans, result: 10 } },
        { no: 3, kind: 'result', title: '答案', resultText: `答案是 ${ans}` },
      ],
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
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: '拆 10', tree: { whole: 10, left: a, right: b } },
        { no: 2, kind: 'equation', title: '凑成 10', equation: { a, op: '+', b, result: 10 } },
        { no: 3, kind: 'result', title: '答案', resultText: `${a} 和 ${b} 正好凑成 10` },
      ],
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
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${w}`, tree: { whole: w, left: k, right: a } },
        { no: 2, kind: 'equation', title: '算一算', equation: { a: w, op: '-', b: k, result: a } },
        { no: 3, kind: 'result', title: '答案', resultText: `答案是 ${a}` },
      ],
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
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${w}`, tree: { whole: w, left: c, right: a } },
        { no: 2, kind: 'equation', title: '凑成 10', equation: { a: c, op: '+', b: o, result: 10 } },
        { no: 3, kind: 'result', title: '答案', resultText: `答案是 ${a}` },
      ],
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
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${w}`, tree: { whole: w, left: 10, right: d } },
        { no: 2, kind: 'equation', title: '破十', equation: { a: 10, op: '-', b, result: e } },
        { no: 3, kind: 'equation', title: '合起来', equation: { a: e, op: '+', b: d, result: r } },
      ],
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
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${b}`, tree: { whole: b, left: c, right: d } },
        { no: 2, kind: 'equation', title: '凑成 10', equation: { a, op: '+', b: c, result: 10 } },
        { no: 3, kind: 'equation', title: '合起来', equation: { a: 10, op: '+', b: d, result: s } },
      ],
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
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${a}`, tree: { whole: a, left: 10, right: d } },
        { no: 2, kind: 'equation', title: '破十', equation: { a: 10, op: '-', b, result: e } },
        { no: 3, kind: 'equation', title: '合起来', equation: { a: e, op: '+', b: d, result: r } },
      ],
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
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${b}`, tree: { whole: b, left: c, right: d } },
        { no: 2, kind: 'equation', title: '凑成整十', equation: { a, op: '+', b: c, result: t } },
        { no: 3, kind: 'equation', title: '合起来', equation: { a: t, op: '+', b: d, result: s } },
      ],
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
  return {
    data: {
      questionId: q.id,
      group,
      steps: [
        { no: 1, kind: 'split', title: `拆 ${a}`, tree: { whole: a, left: t, right: mm } },
        { no: 2, kind: 'equation', title: '破十', equation: { a: mm, op: '-', b, result: e } },
        { no: 3, kind: 'equation', title: '合起来', equation: { a: t, op: '+', b: e, result: r } },
      ],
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
  const mk = (steps: [BondStep, BondStep, BondStep]): { data: BondDiagramData } => ({
    data: { questionId: q.id, group, steps },
  })
  const resultStep = (n: 1 | 2 | 3): BondStep => ({ no: n, kind: 'result', title: '答案', resultText: `答案是 ${c}` })
  if (levelId === 'L2A') {
    if (op !== '+') return { error: `L2加应为加法，实际 ${a} ${op} ${b}` }
    return mk([
      { no: 1, kind: 'split', title: `拆 ${c}`, tree: { whole: c, left: a, right: b } },
      { no: 2, kind: 'equation', title: '合起来', equation: { a, op: '+', b, result: c } },
      resultStep(3),
    ])
  }
  if (levelId === 'L3S') {
    if (op !== '-') return { error: `L3减应为减法，实际 ${a} ${op} ${b}` }
    return mk([
      { no: 1, kind: 'split', title: `拆 ${a}`, tree: { whole: a, left: b, right: c } },
      { no: 2, kind: 'equation', title: '算一算', equation: { a, op: '-', b, result: c } },
      resultStep(3),
    ])
  }
  if (levelId === 'L4A' || levelId === 'L4S') {
    if (a < 11 || a > 19 || b > 9) return { error: `${levelId} 应为十几加/减一位数，实际 ${a} ${op} ${b}` }
    if (levelId === 'L4A' && op !== '+') return { error: `L4加应为加法` }
    if (levelId === 'L4S' && op !== '-') return { error: `L4减应为减法` }
    const ones = a - 10
    const mid = op === '+' ? ones + b : ones - b
    if (mid < 0 || mid > 9) return { error: `个位 ${ones} ${op} ${b} 等于 ${mid}，不在 0–9` }
    if (10 + mid !== c) return { error: `10 加 ${mid} 不等于 ${c}` }
    return mk([
      { no: 1, kind: 'split', title: `拆 ${a}`, tree: { whole: a, left: 10, right: ones } },
      { no: 2, kind: 'equation', title: '算个位', equation: { a: ones, op, b, result: mid } },
      { no: 3, kind: 'equation', title: '合起来', equation: { a: 10, op: '+', b: mid, result: c } },
    ])
  }
  if (levelId === 'L7A' || levelId === 'L7S') {
    const isTens = (n: number) => n % 10 === 0
    if (levelId === 'L7A' && op !== '+') return { error: `L7加应为加法` }
    if (levelId === 'L7S' && op !== '-') return { error: `L7减应为减法` }
    if (!isTens(b) && !isTens(a)) return { error: `L7 应含整十数，实际 ${a} ${op} ${b}` }
    if (isTens(a) && isTens(b)) {
      return mk([
        { no: 1, kind: 'split', title: `拆 ${c}`, tree: { whole: c, left: a, right: b } },
        { no: 2, kind: 'equation', title: '算一算', equation: { a, op, b, result: c } },
        resultStep(3),
      ])
    }
    const two = isTens(b) ? a : b
    const tens = Math.floor(two / 10) * 10
    const ones = two % 10
    return mk([
      { no: 1, kind: 'split', title: `拆 ${two}`, tree: { whole: two, left: tens, right: ones } },
      { no: 2, kind: 'equation', title: '算一算', equation: { a, op, b, result: c } },
      resultStep(3),
    ])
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
  return mk([
    { no: 1, kind: 'split', title: `拆 ${b}`, tree: { whole: b, left: bTens, right: bOnes } },
    { no: 2, kind: 'equation', title: op === '+' ? '先加整十' : '先减整十', equation: { a, op, b: bTens, result: mid } },
    { no: 3, kind: 'equation', title: op === '+' ? '再加个位' : '再减个位', equation: { a: mid, op, b: bOnes, result: c } },
  ])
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
