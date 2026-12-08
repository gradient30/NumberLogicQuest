// 数字探险岛 · 练功房三步引导（2026-12-08）：第 3 组凑十 / 第 4 组破十
// 只读题目推导，绝不改题库：从 visual（a、b）与 explain（拆法＋等式）独立推导三步，
// 每一步算术独立验算；任一验算失败返回 { error }，App 不显示引导、走原流程，绝不画错步骤。
// 方法口径：杭州人教版 2024（凑十/破十；破十法是拆被减数）。
// 设计依据：research_notes/number-logic-quest/practice-three-step-design-2026-12-08.md
import type { Question } from './types'

export type ThreeStepGroup = 3 | 4

export interface ThreeStepStep {
  no: 1 | 2 | 3
  /** 步骤提示（读 + 显示同一句）。 */
  prompt: string
  /** 答对该步后显示的行（只显示，不读）；第 ③ 步是本题原答题，无此行。 */
  answerText: string
  /** 步骤选项（洗牌前顺序）；第 ③ 步就是本题原 options。 */
  options: string[]
  /** options 中的正确下标（洗牌前）。 */
  answer: number
}

export interface ThreeStepData {
  questionId: string
  group: ThreeStepGroup
  kind: 'make-ten' | 'break-ten'
  a: number
  b: number
  total: number
  /** 第 3 组：c = 10 - a（a 差几到 10，也是 b 要分出的数），r = b - c（还剩几）。 */
  c?: number
  r?: number
  /** 第 4 组：u = a - 10（个位），m = 10 - b。 */
  u?: number
  m?: number
  steps: [ThreeStepStep, ThreeStepStep, ThreeStepStep]
}

export type ThreeStepResult = { data: ThreeStepData } | { error: string }

/** 凑十歌对应句（第 3 组第 ① 步提示下方只显示，不读）。 */
export function makeTenSongLine(a: number): string | null {
  switch (a) {
    case 9:
      return '凑十歌：一凑九'
    case 8:
      return '凑十歌：二凑八'
    case 7:
      return '凑十歌：三凑七'
    case 6:
      return '凑十歌：四凑六'
    case 5:
      return '凑十歌：五五相凑就满十'
    default:
      return null
  }
}

/** 第 3 组步骤选项集：候选 {c-1, c, c+1} 过滤到 1..9，不足 3 个补 c+2。 */
export function makeTenStepOptions(c: number): string[] {
  const set = new Set<number>()
  for (const v of [c - 1, c, c + 1]) if (v >= 1 && v <= 9) set.add(v)
  let extra = c + 2
  while (set.size < 3 && extra <= 9) {
    set.add(extra)
    extra += 1
  }
  return [...set].sort((x, y) => x - y).map(String)
}

/** 第 4 组第 ② 步选项集：u=1 → {1,2,3}；其余 → {u-1, u, u+1}。 */
export function breakTenStep2Options(u: number): string[] {
  if (u === 1) return ['1', '2', '3']
  return [u - 1, u, u + 1].map(String)
}

/** visual numbers 里的两个数（第 3/4 组均为 [a, b]）。 */
function visualNumbers(q: Question): { a: number; b: number } | null {
  const v = q.visual as { type?: string; items?: unknown } | undefined
  if (!v || v.type !== 'numbers' || !Array.isArray(v.items) || v.items.length !== 2) return null
  const a = Number(v.items[0])
  const b = Number(v.items[1])
  if (!Number.isInteger(a) || !Number.isInteger(b)) return null
  return { a, b }
}

function correctTotal(q: Question): number | null {
  if (!Array.isArray(q.options) || !Number.isInteger(q.answer)) return null
  const total = Number(q.options[q.answer])
  return Number.isInteger(total) ? total : null
}

function deriveMakeTen(q: Question, ab: { a: number; b: number }, total: number): ThreeStepResult {
  const { a, b } = ab
  // explain 拆法：“把 b 拆成 c 和 r”
  const split = q.explain.match(/把 (\d+) 拆成 (\d+) 和 (\d+)/)
  if (!split) return { error: 'explain 无“把 b 拆成 c 和 r”' }
  const [, bText, cText, rText] = split
  const c = Number(cText)
  const r = Number(rText)
  if (Number(bText) !== b) return { error: `拆法被拆数 ${bText} ≠ b=${b}` }
  // 独立验算：c=10-a、r=b-c、10+r=正确答案、a+b=正确答案
  if (c !== 10 - a) return { error: `c=${c} ≠ 10-a=${10 - a}` }
  if (r !== b - c) return { error: `r=${r} ≠ b-c=${b - c}` }
  if (10 + r !== total) return { error: `10+r=${10 + r} ≠ 正确答案 ${total}` }
  if (a + b !== total) return { error: `a+b=${a + b} ≠ 正确答案 ${total}` }
  // 与 explain 等式逐句核对：a 加 c 等于 10、10 加 r 等于总数
  if (!q.explain.includes(`${a} 加 ${c} 等于 10`)) return { error: `explain 无“${a} 加 ${c} 等于 10”` }
  if (!q.explain.includes(`10 加 ${r} 等于 ${total}`)) return { error: `explain 无“10 加 ${r} 等于 ${total}”` }
  const opts = makeTenStepOptions(c)
  const data: ThreeStepData = {
    questionId: q.id,
    group: 3,
    kind: 'make-ten',
    a,
    b,
    total,
    c,
    r,
    steps: [
      {
        no: 1,
        prompt: `${a} 还差几个到 10？`,
        answerText: `对了，${a} 加 ${c} 等于 10。`,
        options: opts,
        answer: opts.indexOf(String(c)),
      },
      {
        no: 2,
        prompt: `${b} 要分出几个给 ${a}？`,
        answerText: `${b} 分出 ${c} 给 ${a}，${a} 变成 10，还剩 ${r}。`,
        options: opts,
        answer: opts.indexOf(String(c)),
      },
      {
        no: 3,
        prompt: `10 加 ${r} 等于几？`,
        answerText: '',
        options: [...q.options],
        answer: q.answer,
      },
    ],
  }
  return { data }
}

function deriveBreakTen(q: Question, ab: { a: number; b: number }, total: number): ThreeStepResult {
  const { a, b } = ab
  // explain 拆法：“把 a 拆成 10 和 u”；等式：“10 减 b 等于 m”“m 加 u 等于总数”
  const split = q.explain.match(/把 (\d+) 拆成 10 和 (\d+)/)
  if (!split) return { error: 'explain 无“把 a 拆成 10 和 u”' }
  const [, aText, uText] = split
  const u = Number(uText)
  if (Number(aText) !== a) return { error: `拆法被拆数 ${aText} ≠ a=${a}` }
  const eq1 = q.explain.match(/10 减 (\d+) 等于 (\d+)/)
  if (!eq1) return { error: 'explain 无“10 减 b 等于 m”' }
  const m = Number(eq1[2])
  if (Number(eq1[1]) !== b) return { error: `10 减的数 ${eq1[1]} ≠ b=${b}` }
  const eq2 = q.explain.match(/(\d+) 加 (\d+) 等于 (\d+)/)
  if (!eq2) return { error: 'explain 无“m 加 u 等于总数”' }
  if (Number(eq2[1]) !== m || Number(eq2[2]) !== u || Number(eq2[3]) !== total) {
    return { error: `“m 加 u 等于总数”${eq2[0]} 与推导 m=${m}、u=${u}、总数=${total} 不符` }
  }
  // 独立验算：u=a-10、10-b=m、m+u=正确答案、u<b（个位一定不够减）、a-b=正确答案
  if (u !== a - 10) return { error: `u=${u} ≠ a-10=${a - 10}` }
  if (m !== 10 - b) return { error: `m=${m} ≠ 10-b=${10 - b}` }
  if (m + u !== total) return { error: `m+u=${m + u} ≠ 正确答案 ${total}` }
  if (!(u < b)) return { error: `u=${u} 不小于 b=${b}，个位够减，不适用破十引导` }
  if (a - b !== total) return { error: `a-b=${a - b} ≠ 正确答案 ${total}` }
  const opts2 = breakTenStep2Options(u)
  const data: ThreeStepData = {
    questionId: q.id,
    group: 4,
    kind: 'break-ten',
    a,
    b,
    total,
    u,
    m,
    steps: [
      {
        no: 1,
        prompt: `${a} 的个位是几？够减 ${b} 吗？`,
        answerText: `${a} 的个位是 ${u}，${u} 比 ${b} 小，不够减，要把 ${a} 拆开。`,
        options: [`${u}，不够减`, `${u}，够减`, `${u + 1}，不够减`],
        answer: 0,
      },
      {
        no: 2,
        prompt: `把 ${a} 拆成 10 和几？`,
        answerText: `${a} 拆成 10 和 ${u}。`,
        options: opts2,
        answer: opts2.indexOf(String(u)),
      },
      {
        no: 3,
        prompt: `10 减 ${b} 等于几？再加 ${u} 等于几？`,
        answerText: '',
        options: [...q.options],
        answer: q.answer,
      },
    ],
  }
  return { data }
}

/**
 * 从题目独立推导三步引导。仅第 3/4 组练功房题可用；其它组、其它题型一律返回 error。
 * 验算失败返回 { error }——调用方不显示引导、走原流程，绝不画错步骤。
 */
export function tryDeriveThreeStep(
  q: Question | null | undefined,
  group: number,
): ThreeStepResult {
  if (!q) return { error: '题目为空' }
  if (group !== 3 && group !== 4) return { error: `第 ${group} 组不在三步引导范围（仅第 3/4 组）` }
  const ab = visualNumbers(q)
  if (!ab) return { error: 'visual 不是两个数字' }
  const total = correctTotal(q)
  if (total === null) return { error: '正确答案不是数字' }
  return group === 3 ? deriveMakeTen(q, ab, total) : deriveBreakTen(q, ab, total)
}
