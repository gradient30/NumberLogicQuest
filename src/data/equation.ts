// 数字探险岛 · 拆数/补数题列式显示 —— 纯推导函数（2026-12-07，John 反馈：
//   练功房 PR-Q14 下方两个数字卡片应显示成正常加减法列式，如 9 - 4 = ?）
// 只动显示层：本文件不改任何题目数据（story/question/options/answer/explain/
//   hint/level 一字不动），只从 explain 首句 + visual 推导列式；推导不出或
//   验算失败返回 null，调用方回落到原数字卡片，绝不画错式。
// 推导规则（explain 是唯一依据，列式逐题验算等于正确答案）：
//   ① 拆数题：visual 为 numbers 两数 [a, b]，explain 首句为“因为 a 减 b 等于 c”，
//      且 a - b = c = 正确答案 → 列式“a - b = ?”。
//   ② 补数题：visual 为 numbers [n, 10]，explain 首句为“因为 10 减 n 等于 c”，
//      且 n + c = 10 = 目标和，c = 正确答案 → 列式“n + ? = 10”。
//      （explain 首句是减法核对式，但题干问“再添上几”，按任务规则取加法列式。）
//   ③ 凑百拆分（sequence 型）：visual 为 sequence [a, '？']，explain 首句为
//      “因为两个数加起来是 T，a 加 c 等于 T”，且 a + c = T，c = 正确答案
//      → 列式“a + ? = T”。
//   ④ 口算题（mental）：visual 为 numbers 两数 [a, b]，explain 中第一个
//      “所以 a 加/减 b 等于 c”，且 a、b 与 visual 两数一致，a±b=c=正确答案
//      → 列式“a + b = ?”或“a - b = ?”。覆盖练功房第 3/4/5 组（PR-Q25–Q60）、
//      阶梯补题（LD01–LD62）、M09-Q01–Q36，共 137 道（2026-12-10：M08-Q11/Q13/Q16
//      三道答案选项带单位“个”，取开头数字作答案值后纳入）。
//      M09-Q33 首句“因为 71 减 20 等于 51”是破十法中间步（规则①排除），
//      但末句“所以 71 减 28 等于 43”与卡片 [71,28]、答案 43 完全一致，
//      规则④用末句推导是正确的，包含在内。
//   其余一律返回 null：数数/规律/比较/平均分等岛题、以及 explain 数字与
//   visual 不符或无“所以 a 加/减 b 等于 c”句的题，visual 不动。
import type { Question } from './types'

export type EquationKind = 'split' | 'complement' | 'hundred' | 'mental'

export interface EquationDisplay {
  kind: EquationKind
  tokens: string[] // 如 ['9', '-', '4', '=', '?']
  text: string // 如 '9 - 4 = ?'
}

function answerValue(q: Question): number | null {
  const v = q.options[q.answer]
  if (typeof v !== 'string') return null
  // 2026-12-10：答案选项带单位时取开头数字（如“14 个”→ 14），只为纳入
  // M08-Q11/Q13/Q16 三道纯加法题；其余验算（visual 两数、a±b=c）一字不动，
  // 全库新命中必须恰好是这 3 道（检查脚本 check-math-equation.mjs 精确断言）。
  const m = /^(\d+)/.exec(v)
  if (!m) return null
  return Number(m[1])
}

export function equationFor(q: Question): EquationDisplay | null {
  const ans = answerValue(q)
  if (ans === null) return null
  const v = q.visual
  const ex = q.explain ?? ''
  if (v.type === 'numbers' && v.items.length === 2 && v.items.every((x) => /^\d+$/.test(x))) {
    // ① 拆数题：a - b = ?
    const m = /^因为 (\d+) 减 (\d+) 等于 (\d+)/.exec(ex)
    if (m && +m[1] === +v.items[0] && +m[2] === +v.items[1] && +m[1] - +m[2] === +m[3] && +m[3] === ans) {
      return { kind: 'split', tokens: [m[1], '-', m[2], '=', '?'], text: `${m[1]} - ${m[2]} = ?` }
    }
    // ② 补数题：n + ? = 10
    const mc = /^因为 10 减 (\d+) 等于 (\d+)/.exec(ex)
    if (mc && +v.items[1] === 10 && +mc[1] === +v.items[0] && 10 - +mc[1] === +mc[2] && +mc[2] === ans) {
      return { kind: 'complement', tokens: [mc[1], '+', '?', '=', '10'], text: `${mc[1]} + ? = 10` }
    }
    // ④ 口算题：a + b = ? / a - b = ?（explain 中第一个“所以 a 加/减 b 等于 c”）
    const mm = /所以\s*(\d+)\s*(加|减)\s*(\d+)\s*等于\s*(\d+)/.exec(ex)
    if (mm) {
      const a = +mm[1]
      const b = +mm[3]
      const c = +mm[4]
      const op = mm[2] === '加' ? '+' : '-'
      const calc = op === '+' ? a + b : a - b
      if (a === +v.items[0] && b === +v.items[1] && calc === c && c === ans) {
        return { kind: 'mental', tokens: [mm[1], op, mm[3], '=', '?'], text: `${mm[1]} ${op} ${mm[3]} = ?` }
      }
    }
    return null
  }
  // ③ 凑百拆分：a + ? = T
  if (v.type === 'sequence' && v.items.length === 2 && /^\d+$/.test(v.items[0]) && v.items[1] === '？') {
    const mh = /^因为两个数加起来是 (\d+)，(\d+) 加 (\d+) 等于 (\d+)/.exec(ex)
    if (mh && +mh[1] === +mh[4] && +mh[2] === +v.items[0] && +mh[2] + +mh[3] === +mh[1] && +mh[3] === ans) {
      return { kind: 'hundred', tokens: [mh[2], '+', '?', '=', mh[1]], text: `${mh[2]} + ? = ${mh[1]}` }
    }
  }
  return null
}
