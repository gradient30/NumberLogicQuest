// 分解图自查：node scripts/check-bond-diagrams.mjs（先 npm run build）
// 静态部分：60 题逐题核对——推导出的每一步数字必须与该题 explain 里的数字及顺序一致，
//   且每步算术独立验算正确；5 组示范图存在且与组方法一致；不渲染的题逐一列出原因。
//   静态核对用独立的 explain 解析（不复用 bondDiagram.ts 内部的正则），只信任 explain 文本。
// 树核对（新增）：60 练功房题＋62 补题逐题核对——树节点/边与 explain 独立解析出的
//   期望树逐项一致（值、顺序、角色、答案节点、边标注）；边算术独立验算；单张连通；
//   答案节点与正确选项一致；练功房 60 题＋L2A/L3S 的节点值须是 explain 数字的子序列
//   （L4/L7/L10 的树节点含 explain 只以“十位是几/几个十”表述的隐含数——10、整十
//   部分、中间得数——由独立解析＋算术验算覆盖，不做字面子序列比对）。
// 浏览器部分（Playwright Firefox + mock speechSynthesis，复用 check-nav-settings 模式）：
//   390px 与 1280px 下图示不溢出；反馈区答对/答错都有图；岛屿反馈区无图；
//   图示文字不被朗读（只读 [表扬语/答错前缀, explain]）；进度与重练逻辑未变（答错回队尾）。
//   示范图只画拆法树（split 模式）；反馈图为单张连通树（PR-Q25/Q42/Q23＋补题首题实渲）。
// 只读题库，不改数据；不碰 Worker、不推代码。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { firefox } from 'playwright-core'
import { PRACTICE_ROOM } from '../src/data/practiceRoom.ts'
import { LADDER_DRILLS } from '../src/data/ladderDrills.ts'
import { tryDeriveBondDiagram, tryDeriveDrillDiagram } from '../src/components/bondDiagram.ts'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const ISLAND_KEY = 'number-logic-quest-progress-v1'
const LADDER_KEY = 'number-logic-quest-ladder-v1'
const CLOUD_VOICE_KEY = 'number-logic-quest-cloud-voice-v1'
// 补题关卡中文名 → DrillLevelId（ladder.ts 不能被 Node 直接 import，见 check-ladder.mjs）
const DRILL_LEVEL_TO_ID = { 'L2加': 'L2A', 'L3减': 'L3S', 'L4加': 'L4A', 'L4减': 'L4S', 'L7加': 'L7A', 'L7减': 'L7S', 'L10加': 'L10A', 'L10减': 'L10S' }

// 岛屿题库：Node ESM 解析不了 questions.ts 里无后缀的 ./m01 导入（bundler 解析），
// 故沿用 check-nav-settings.mjs 的正则解析（只读，用于取答案键）。
function loadIslandQuestions() {
  const files = readdirSync(path.join(ROOT, 'src', 'data')).filter((f) => /^m\d+\.ts$/.test(f))
  const qs = []
  const re =
    /\bid: '(M\d+-Q\d+)',[\s\S]*?story: '([^']*)',[\s\S]*?question: '([^']*)',[\s\S]*?options: \[([^\]]*)\],\s*answer: (\d+),[\s\S]*?explain: '([^']*)',/g
  for (const f of files) {
    const src = readFileSync(path.join(ROOT, 'src', 'data', f), 'utf8')
    for (const m of src.matchAll(re)) {
      const options = [...m[4].matchAll(/'([^']*)'/g)].map((x) => x[1])
      qs.push({ id: m[1], story: m[2], question: m[3], options, answer: Number(m[5]), explain: m[6] })
    }
  }
  return qs
}
const QUESTIONS = loadIslandQuestions()

const results = []
async function check(name, fn) {
  try {
    const detail = await fn()
    results.push({ name, ok: true, detail })
    console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`)
  } catch (e) {
    results.push({ name, ok: false, detail: e.message })
    console.log(`FAIL  ${name} — ${e.message}`)
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ================= 静态核对：独立解析 explain =================
// explain 里的全部等式（按出现顺序），如“9 加 1 等于 10”
function explainEquations(ex) {
  return [...ex.matchAll(/(\d+)\s*(加|减)\s*(\d+)\s*等于\s*(\d+)/g)].map((m) => ({
    a: Number(m[1]),
    op: m[2] === '加' ? '+' : '-',
    b: Number(m[3]),
    result: Number(m[4]),
  }))
}
// explain 里的拆法陈述：“把 b 拆成 c 和 d”或“w 可以拆成 k 和 a”
function explainSplit(ex) {
  let m = ex.match(/把 (\d+) 拆成 (\d+) 和 (\d+)/)
  if (m) return { whole: Number(m[1]), left: Number(m[2]), right: Number(m[3]) }
  m = ex.match(/(\d+) 可以拆成 (\d+) 和 (\d+)/)
  if (m) return { whole: Number(m[1]), left: Number(m[2]), right: Number(m[3]) }
  return null
}
const eqStr = (e) => `${e.a}${e.op}${e.b}=${e.result}`

const staticFailures = []
let staticChecked = 0
let staticEqChecked = 0

PRACTICE_ROOM.forEach((q, i) => {
  const tag = q.id
  const group = Math.floor(i / 12) + 1
  const pos = (i % 12) + 1
  const fail = (reason) => staticFailures.push(`${tag}: ${reason}`)
  staticChecked++
  try {
    const r = tryDeriveBondDiagram(q, group)
    if (!('data' in r)) {
      fail(`不渲染：${r.error}`)
      return
    }
    const data = r.data
    assert(data.questionId === q.id, 'questionId 不符')
    assert(data.group === group, 'group 不符')
    assert(Array.isArray(data.steps) && data.steps.length === 3, '应恰好 3 步')
    assert(data.steps.map((s) => s.no).join(',') === '1,2,3', '步骤编号应为 1,2,3')

    // 独立解析 explain：等式逐道验算；拆法与等式顺序作为期望步骤
    const eqs = explainEquations(q.explain)
    const split = explainSplit(q.explain)
    for (const e of eqs) {
      staticEqChecked++
      const got = e.op === '+' ? e.a + e.b : e.a - e.b
      if (got !== e.result) throw new Error(`explain 等式 ${eqStr(e)} 不成立，应为 ${got}`)
    }
    // 每组期望的等式条数与步骤映射（explain 等式按顺序出现）
    // G1 单题：1 道（10 减 n 等于 m），拆法由该等式隐含；G1 数对：1 道（a 加 b 等于 10）
    // G2 前 8 题：1 道；Q21/22：1 道“等于”等式 + 1 句“c 和 o 凑成 10”（不是等式句式）；
    // Q23/24：3 道；G3/G4/G5：3 道（前 2 道是步骤，末道是“所以”结论）
    let expectEqCount
    if (group === 1) expectEqCount = 1
    else if (group === 2) expectEqCount = pos <= 10 ? 1 : 3
    else expectEqCount = 3
    if (eqs.length !== expectEqCount) throw new Error(`explain 等式应为 ${expectEqCount} 道，实际 ${eqs.length} 道：${q.explain}`)
    // 末道等式的结果与正确答案的对应关系：
    // G2 Q23/24 问的是拆出的数 d（= 首道等式结果），不是末道得数 r；其余题末道结果即答案
    // （G1 数对题除外：末道等于 10 且数对即正确选项）。
    const lastEq = eqs[eqs.length - 1]
    if (group === 2 && pos >= 11) {
      if (Number(q.options[q.answer]) !== eqs[0].result) {
        throw new Error(`正确答案应为首道等式结果 ${eqs[0].result}（拆出的数），实际选项 ${q.options[q.answer]}`)
      }
    } else if (pos >= 10 && pos <= 12 && group === 1) {
      if (lastEq.result !== 10) throw new Error(`数对题末道等式应等于 10，实际 ${lastEq.result}`)
      if (q.options[q.answer] !== `${eqs[0].a} 和 ${eqs[0].b}`) throw new Error('正确数对与 explain 首道等式不一致')
    } else if (Number(q.options[q.answer]) !== lastEq.result) {
      throw new Error(`末道等式结果 ${lastEq.result} 与正确选项 ${q.options[q.answer]} 不一致`)
    }

    // 期望步骤：① 拆（树）②③ 按组取 explain 等式
    let expectSplit
    let expectEqSteps // [step2, step3] 的期望等式；result 步则为 null
    let expectResultText
    if (group === 1 && pos <= 9) {
      const e = eqs[0] // 10 减 n 等于 m
      expectSplit = { whole: 10, left: e.b, right: e.result }
      expectEqSteps = [{ a: e.b, op: '+', b: e.result, result: 10 }, null]
      expectResultText = `答案是 ${e.result}`
    } else if (group === 1) {
      const e = eqs[0] // a 加 b 等于 10
      expectSplit = { whole: 10, left: e.a, right: e.b }
      expectEqSteps = [e, null]
      expectResultText = `${e.a} 和 ${e.b} 正好凑成 10`
    } else if (group === 2 && pos <= 8) {
      expectSplit = split
      expectEqSteps = [eqs[0], null]
      expectResultText = `答案是 ${eqs[0].result}`
    } else if (group === 2 && pos <= 10) {
      // Q21/22：第 2 步“c 和 o 凑成 10”来自“凑成 10”句式，不是“等于”等式，单独解析
      const mt = q.explain.match(/(\d+) 和 (\d+) 凑成 10/)
      if (!mt) throw new Error('explain 里找不到“c 和 o 凑成 10”')
      const c = Number(mt[1])
      const o = Number(mt[2])
      if (c + o !== 10) throw new Error(`${c} 和 ${o} 凑不成 10`)
      if (!split || split.left !== c) throw new Error(`“凑成 10”的 ${c} 应为拆出的第一部分，拆法为 ${JSON.stringify(split)}`)
      expectSplit = split
      expectEqSteps = [{ a: c, op: '+', b: o, result: 10 }, null]
      expectResultText = `答案是 ${eqs[0].result}`
    } else if (group === 2) {
      expectSplit = split
      expectEqSteps = [eqs[1], eqs[2]]
    } else {
      // G3/G4/G5：步骤等式 = explain 前 2 道等式，末道是“所以”结论
      expectSplit = split
      expectEqSteps = [eqs[0], eqs[1]]
    }
    // 第 1 组拆法由等式隐含（无“拆成”陈述），其余组 explain 里须有拆法陈述
    if (group !== 1 && !split) throw new Error('explain 里找不到拆法陈述')

    // 逐项比对推导结果与 explain 独立解析
    const [s1, s2, s3] = data.steps
    if (s1.kind !== 'split' || !s1.tree) throw new Error('第 1 步应为分合树')
    if (JSON.stringify(s1.tree) !== JSON.stringify(expectSplit)) {
      throw new Error(`第 1 步树应为 ${JSON.stringify(expectSplit)}，推导为 ${JSON.stringify(s1.tree)}`)
    }
    if (s1.tree.left + s1.tree.right !== s1.tree.whole) throw new Error('第 1 步树左右之和不等于整体')
    const checkEqStep = (step, expect, no) => {
      if (expect === null) {
        if (step.kind !== 'result' || !step.resultText) throw new Error(`第 ${no} 步应为答案收尾`)
        if (expectResultText && step.resultText !== expectResultText) {
          throw new Error(`第 ${no} 步文案应为“${expectResultText}”，推导为“${step.resultText}”`)
        }
        return
      }
      if (step.kind !== 'equation' || !step.equation) throw new Error(`第 ${no} 步应为算式`)
      if (JSON.stringify(step.equation) !== JSON.stringify(expect)) {
        throw new Error(`第 ${no} 步算式应为 ${eqStr(expect)}，推导为 ${eqStr(step.equation)}`)
      }
      const got = step.equation.op === '+' ? step.equation.a + step.equation.b : step.equation.a - step.equation.b
      if (got !== step.equation.result) throw new Error(`第 ${no} 步算式 ${eqStr(step.equation)} 不成立`)
    }
    checkEqStep(s2, expectEqSteps[0], 2)
    checkEqStep(s3, expectEqSteps[1], 3)
  } catch (e) {
    fail(e.message)
  }
})

await check('静态：60 题逐题核对（推导数字与 explain 顺序一致、算术独立验算）', () => {
  if (staticFailures.length) {
    throw new Error(`${staticFailures.length} 题不通过：\n  - ` + staticFailures.join('\n  - '))
  }
  return `${staticChecked} 题全部通过，等式验算 ${staticEqChecked} 道`
})

await check('静态：5 组示范图存在且与组方法一致', () => {
  const demos = { 1: 'PR-Q01', 2: 'PR-Q13', 3: 'PR-Q25', 4: 'PR-Q37', 5: 'PR-Q49' }
  const expectStep2 = { 1: '凑成 10', 2: '算一算', 3: '凑成 10', 4: '破十', 5: '凑成整十' }
  for (const [g, id] of Object.entries(demos)) {
    const q = PRACTICE_ROOM.find((x) => x.id === id)
    const r = tryDeriveBondDiagram(q, Number(g))
    assert('data' in r, `${id} 示范图推导失败：${'error' in r ? r.error : ''}`)
    assert(r.data.steps[1].title === expectStep2[g], `${id} 第 2 步应为“${expectStep2[g]}”，实际“${r.data.steps[1].title}”`)
    assert(r.data.steps[0].kind === 'split', `${id} 第 1 步应为分合树`)
  }
  return 'Q01/Q13/Q25/Q37/Q49 均可推导，第 2 步标题分别为 凑成 10 / 算一算 / 凑成 10 / 破十 / 凑成整十'
})

// ================= 静态核对：树（独立解析 explain 组装期望树，深比对） =================
// 与 bondDiagram.ts 的 buildBondTree 同构、但独立实现：从 explain 独立解析出的数字
// 组装期望树；任一数字/顺序/角色/答案节点/边标注对不上即失败。
function expTree({ shape, b, left, right, other, op, join, result, joinSide = 'left', joinNote, resultNote, finalOp = '+', answerIds = [] }) {
  const nodes = [
    { id: 'B', value: b, role: 'split', answer: answerIds.includes('B'), note: null },
    { id: 'C', value: left, role: 'part', answer: answerIds.includes('C'), note: null },
    { id: 'D', value: right, role: 'part', answer: answerIds.includes('D'), note: null },
  ]
  const edges = [
    { from: 'B', to: 'C', label: '拆成' },
    { from: 'B', to: 'D', label: '拆成' },
  ]
  if (shape === 'diamond') {
    nodes.push({ id: 'T', value: join, role: 'join', answer: false, note: joinNote ?? null })
    edges.push({ from: 'C', to: 'T', label: '+' }, { from: 'D', to: 'T', label: '+' })
  } else if (shape === 'join' || shape === 'full') {
    const jId = joinSide === 'left' ? 'C' : 'D'
    const rId = joinSide === 'left' ? 'D' : 'C'
    const opLabel = op === '-' ? '−' : '+'
    nodes.push(
      { id: 'A', value: other, role: 'other', answer: false, note: null },
      { id: 'T', value: join, role: 'join', answer: answerIds.includes('T'), note: joinNote ?? null },
    )
    edges.push({ from: 'A', to: 'T', label: opLabel }, { from: jId, to: 'T', label: opLabel })
    if (shape === 'full') {
      const finalLabel = finalOp === '-' ? '−' : '+'
      nodes.push({ id: 'S', value: result, role: 'result', answer: answerIds.includes('S'), note: resultNote ?? null })
      edges.push({ from: 'T', to: 'S', label: finalLabel }, { from: rId, to: 'S', label: finalLabel })
    }
  }
  return { shape, nodes, edges }
}
function normTree(t) {
  return {
    shape: t.shape,
    nodes: t.nodes.map((n) => ({ id: n.id, value: n.value, role: n.role, answer: !!n.answer, note: n.note ?? null })),
    edges: t.edges.map((e) => ({ from: e.from, to: e.to, label: e.label })),
  }
}
function assertTreeEqual(actual, expect, id) {
  const a = JSON.stringify(normTree(actual))
  const e = JSON.stringify(normTree(expect))
  if (a !== e) throw new Error(`树与 explain 独立解析不一致：\n  期望 ${e}\n  推导 ${a}`)
}
function explainNumbers(ex) {
  return (ex.match(/\d+/g) ?? []).map(Number)
}
function assertSubsequence(need, have, id) {
  let j = 0
  for (const v of need) {
    while (j < have.length && have[j] !== v) j++
    if (j >= have.length) throw new Error(`树节点值 [${need}] 不是 explain 数字 [${have}] 的子序列（卡在 ${v}）`)
    j++
  }
}
function assertTreeInvariants(tree, q, { allowNoAnswer = false } = {}) {
  const byId = Object.fromEntries(tree.nodes.map((n) => [n.id, n.value]))
  // 单张连通：从 B 出发无向可达全部节点
  const adj = {}
  for (const e of tree.edges) {
    ;(adj[e.from] ??= []).push(e.to)
    ;(adj[e.to] ??= []).push(e.from)
  }
  const seen = new Set(['B'])
  const stack = ['B']
  while (stack.length) for (const n of adj[stack.pop()] ?? []) if (!seen.has(n)) { seen.add(n); stack.push(n) }
  if (seen.size !== tree.nodes.length) throw new Error(`树不连通：可达 ${[...seen]}，节点 ${tree.nodes.map((n) => n.id)}`)
  // 拆法：两条拆成边均从 B 出发，两部分之和等于 B
  const splits = tree.edges.filter((e) => e.label === '拆成')
  if (splits.length !== 2 || !splits.every((e) => e.from === 'B')) throw new Error('拆成边应恰好 2 条、均从 B 出发')
  if (byId[splits[0].to] + byId[splits[1].to] !== byId.B) throw new Error('拆法两部分之和不等于 B')
  // 汇合算术：两条入边标注一致；减法两边顺序由深比对钉死，此处只验“某顺序成立”
  for (const n of tree.nodes) {
    if (n.id === 'B' || n.id === 'A') continue // B 与 A 是源头节点，只有出边
    const ins = tree.edges.filter((e) => e.to === n.id)
    if (ins.length < 1 || ins.length > 2) throw new Error(`节点 ${n.id} 入边应为 1 或 2 条，实际 ${ins.length}`)
    if (ins.length === 2) {
      if (ins[0].label !== ins[1].label) throw new Error(`汇合进 ${n.id} 的两条边标注不一致：${ins[0].label}/${ins[1].label}`)
      const lab = ins[0].label
      const x = byId[ins[0].from]
      const y = byId[ins[1].from]
      const ok = lab === '+' ? x + y === n.value : x - y === n.value || y - x === n.value
      if (!ok) throw new Error(`汇合进 ${n.id} 验算不对：${x} ${lab} ${y} ≠ ${n.value}`)
    }
  }
  // 答案节点与正确选项一致
  const flagged = tree.nodes.filter((n) => n.answer)
  const opt = q.options[q.answer]
  if (/^\d+$/.test(opt)) {
    const ans = Number(opt)
    if (allowNoAnswer && flagged.length === 0) return
    if (flagged.length !== 1 || flagged[0].value !== ans) {
      throw new Error(`答案节点应恰好 1 个且值为 ${ans}，实际 ${JSON.stringify(flagged.map((n) => [n.id, n.value]))}`)
    }
  } else {
    const m = /^(\d+) 和 (\d+)$/.exec(opt ?? '')
    if (!m) throw new Error(`正确选项既不是纯数字也不是数对：${opt}`)
    const pair = [Number(m[1]), Number(m[2])].sort((a, b) => a - b)
    const got = flagged.map((n) => n.value).sort((a, b) => a - b)
    if (JSON.stringify(got) !== JSON.stringify(pair)) throw new Error(`答案节点应为数对 ${pair}，实际 ${got}`)
  }
}

function expectTreeForPR(q, group, pos) {
  const eqs = explainEquations(q.explain)
  const split = explainSplit(q.explain)
  if (group === 1 && pos <= 9) {
    const e = eqs[0] // 10 减 n 等于 m
    return expTree({ shape: 'diamond', b: 10, left: e.b, right: e.result, join: 10, joinNote: '凑成 10', answerIds: ['D'] })
  }
  if (group === 1) {
    const e = eqs[0] // a 加 b 等于 10
    return expTree({ shape: 'diamond', b: 10, left: e.a, right: e.b, join: 10, joinNote: '凑成 10', answerIds: ['C', 'D'] })
  }
  if (group === 2 && pos <= 8) {
    return expTree({ shape: 'split', b: split.whole, left: split.left, right: split.right, answerIds: ['D'] })
  }
  if (group === 2 && pos <= 10) {
    const mt = q.explain.match(/(\d+) 和 (\d+) 凑成 10/)
    if (!mt) throw new Error('explain 里找不到“c 和 o 凑成 10”')
    return expTree({ shape: 'join', b: split.whole, left: split.left, right: split.right, other: Number(mt[2]), op: '+', join: 10, joinNote: '凑成 10', answerIds: ['D'] })
  }
  if (group === 2) {
    // 破十拆：答案是拆出的 d（右部分圆），不是破十得数 e，更不是末步 r
    return expTree({ shape: 'full', b: split.whole, left: split.left, right: split.right, other: eqs[1].b, op: '-', join: eqs[1].result, result: eqs[2].result, joinSide: 'left', joinNote: '破十', resultNote: '合起来', answerIds: ['D'] })
  }
  if (group === 3) {
    return expTree({ shape: 'full', b: split.whole, left: split.left, right: split.right, other: eqs[0].a, op: '+', join: eqs[0].result, result: eqs[1].result, joinSide: 'left', joinNote: '凑成 10', answerIds: ['S'] })
  }
  if (group === 4) {
    // 破十：步骤等式是 explain 前 2 道（eqs[0] 破十、eqs[1] 合起来），末道是“所以”结论
    return expTree({ shape: 'full', b: split.whole, left: split.left, right: split.right, other: eqs[0].b, op: '-', join: eqs[0].result, result: eqs[1].result, joinSide: 'left', joinNote: '破十', answerIds: ['S'] })
  }
  if (pos <= 6) {
    return expTree({ shape: 'full', b: split.whole, left: split.left, right: split.right, other: eqs[0].a, op: '+', join: eqs[0].result, result: eqs[1].result, joinSide: 'left', joinNote: '凑成整十', answerIds: ['S'] })
  }
  // 两位数减一位数退位：步骤等式是 explain 前 2 道（eqs[0] 破十、eqs[1] 合起来）
  return expTree({ shape: 'full', b: split.whole, left: split.left, right: split.right, other: eqs[0].b, op: '-', join: eqs[0].result, result: eqs[1].result, joinSide: 'right', joinNote: '破十', answerIds: ['S'] })
}

function expectTreeForLD(q, levelId) {
  const ex = q.explain
  const num = (a) => a.map(Number)
  let m
  if (levelId === 'L2A') {
    m = /^因为 (\d+) 和 (\d+) 组成 (\d+)，所以 (\d+) 加 (\d+) 等于 (\d+)。$/.exec(ex)
    if (!m) throw new Error(`L2A explain 格式不符：${ex}`)
    const [a, b, c, a2, b2, c2] = num(m.slice(1))
    if (a !== a2 || b !== b2 || c !== c2) throw new Error('L2A 前后数字不一致')
    if (a + b !== c) throw new Error(`${a} 加 ${b} 不等于 ${c}`)
    return expTree({ shape: 'split', b: c, left: a, right: b, answerIds: ['B'] })
  }
  if (levelId === 'L3S') {
    m = /^因为从 (\d+) 里拿走 (\d+)，还剩 (\d+)，所以 (\d+) 减 (\d+) 等于 (\d+)。$/.exec(ex)
    if (!m) throw new Error(`L3S explain 格式不符：${ex}`)
    const [a, b, c, a2, b2, c2] = num(m.slice(1))
    if (a !== a2 || b !== b2 || c !== c2) throw new Error('L3S 前后数字不一致')
    if (a - b !== c) throw new Error(`${a} 减 ${b} 不等于 ${c}`)
    return expTree({ shape: 'split', b: a, left: b, right: c, answerIds: ['D'] })
  }
  if (levelId === 'L4A' || levelId === 'L4S') {
    const opCh = levelId === 'L4A' ? '加' : '减'
    const op = levelId === 'L4A' ? '+' : '-'
    m = new RegExp(`^因为个位 (\\d+) ${opCh} (\\d+) 等于 (\\d+)，十位是 1，所以 (\\d+) ${opCh} (\\d+) 等于 (\\d+)。$`).exec(ex)
    if (!m) throw new Error(`${levelId} explain 格式不符：${ex}`)
    const [ones, b, mid, a, b2, c] = num(m.slice(1))
    if (b2 !== b) throw new Error('L4 前后 b 不一致')
    if (a !== 10 + ones) throw new Error(`十几 ${a} 应为 10 加 ${ones}`)
    const gotMid = op === '+' ? ones + b : ones - b
    if (gotMid !== mid) throw new Error(`个位 ${ones} ${opCh} ${b} 等于 ${gotMid}，不是 ${mid}`)
    if (10 + mid !== c) throw new Error(`10 加 ${mid} 不等于 ${c}`)
    return expTree({ shape: 'full', b: a, left: 10, right: ones, other: b, op, join: mid, result: c, joinSide: 'right', answerIds: ['S'] })
  }
  if (levelId === 'L7A' || levelId === 'L7S') {
    const opCh = levelId === 'L7A' ? '加' : '减'
    const op = levelId === 'L7A' ? '+' : '-'
    m = new RegExp(`^因为 (\\d+) 个十${opCh} (\\d+) 个十等于 (\\d+) 个十，所以 (\\d+) ${opCh} (\\d+) 等于 (\\d+)。$`).exec(ex)
    if (m) {
      const [ta, tb, tc, a, b, c] = num(m.slice(1))
      if (a !== ta * 10 || b !== tb * 10 || c !== tc * 10) throw new Error('L7 整十数与“几个十”不一致')
      if (op === '+' ? ta + tb !== tc : ta - tb !== tc) throw new Error('L7 几个十算式不对')
      if (levelId === 'L7A') return expTree({ shape: 'split', b: c, left: a, right: b, answerIds: ['B'] })
      return expTree({ shape: 'split', b: a, left: b, right: c, answerIds: ['D'] })
    }
    m = new RegExp(`^因为个位是 (\\d+)，十位 (\\d+) ${opCh} (\\d+) 等于 (\\d+)，所以 (\\d+) ${opCh} (\\d+) 等于 (\\d+)。$`).exec(ex)
    if (!m) throw new Error(`${levelId} explain 两种格式都不符：${ex}`)
    const [ones, ta, tb, tres, a, b, c] = num(m.slice(1))
    if (a !== ta * 10 + ones) throw new Error(`被拆数 ${a} 应为 ${ta} 个十加 ${ones}`)
    if (b !== tb * 10) throw new Error(`整十数 ${b} 应为 ${tb} 个十`)
    if (op === '+' ? ta + tb !== tres : ta - tb !== tres) throw new Error('L7 十位算式不对')
    if (op === '+' ? a + b !== c : a - b !== c) throw new Error('L7 末道等式不对')
    return expTree({ shape: 'split', b: a, left: ta * 10, right: ones, answerIds: [] })
  }
  // L10A / L10S：简单格式（个位/十位分算）或进位/退位变体格式。
  // 变体只在讲解里多一步凑整十/拆十几的细化（如 76＋4＝80、80＋3＝83；53 分成 40 和 13），
  // 树仍按推导的两步画（先加/减整十，再加/减个位）；变体解析只核对核心数字与树一致。
  const opCh = levelId === 'L10A' ? '加' : '减'
  const op = levelId === 'L10A' ? '+' : '-'
  m = new RegExp(`^因为个位 (\\d+) ${opCh} (\\d+) 等于 (\\d+)，十位 (\\d+) ${opCh} (\\d+) 等于 (\\d+)，所以 (\\d+) ${opCh} (\\d+) 等于 (\\d+)。$`).exec(ex)
  if (m) {
    const [oa, ob, oc, ta, tb, tc, a, b, c] = num(m.slice(1))
    if (a !== ta * 10 + oa || b !== tb * 10 + ob) throw new Error('L10 两位数与个位/十位不一致')
    const ocGot = op === '+' ? oa + ob : oa - ob
    if (ocGot !== oc) throw new Error(`L10 个位 ${oa} ${opCh} ${ob} 等于 ${ocGot}，不是 ${oc}`)
    const tcGot = op === '+' ? ta + tb : ta - tb
    if (tcGot !== tc) throw new Error(`L10 十位 ${ta} ${opCh} ${tb} 等于 ${tcGot}，不是 ${tc}`)
    if (op === '+' ? a + b !== c : a - b !== c) throw new Error('L10 末道等式不对')
    const mid = op === '+' ? a + tb * 10 : a - tb * 10
    return expTree({ shape: 'full', b, left: tb * 10, right: ob, other: a, op, join: mid, result: c, joinSide: 'left', finalOp: op, answerIds: ['S'] })
  }
  if (levelId === 'L10A') {
    // 进位变体：因为 a 加 bTens 等于 mid，把 bOnes 拆成 x 和 y，mid 加 x 等于 80，80 加 y 等于 c
    m = /^因为 (\d+) 加 (\d+) 等于 (\d+)，把 (\d+) 拆成 (\d+) 和 (\d+)，(\d+) 加 (\d+) 等于 80，80 加 (\d+) 等于 (\d+)，所以 (\d+) 加 (\d+) 等于 (\d+)。$/.exec(ex)
    if (!m) throw new Error(`L10A explain 两种格式都不符：${ex}`)
    const [a, bTens, mid, bOnes, x, y, mid2, x2, y2, c, a2, b2, c2] = num(m.slice(1))
    if (a2 !== a || b2 !== bTens + bOnes || c2 !== c) throw new Error('L10A 进位变体前后数字不一致')
    if (a + bTens !== mid || mid2 !== mid || x2 !== x || y2 !== y) throw new Error('L10A 进位变体中间数字不一致')
    if (bOnes !== x + y) throw new Error(`个位 ${bOnes} 应拆成 ${x} 和 ${y}`)
    if (mid + x !== 80 || 80 + y !== c) throw new Error('L10A 进位变体凑整十不对')
    if (a + bTens + bOnes !== c) throw new Error('L10A 进位变体末道等式不对')
    return expTree({ shape: 'full', b: bTens + bOnes, left: bTens, right: bOnes, other: a, op: '+', join: mid, result: c, joinSide: 'left', finalOp: '+', answerIds: ['S'] })
  }
  // 退位变体：因为 a 减 bTens 等于 mid，把 mid 分成 tens2 和 ones2，ones2 减 bOnes 等于 e，tens2 加 e 等于 c
  m = /^因为 (\d+) 减 (\d+) 等于 (\d+)，把 (\d+) 分成 (\d+) 和 (\d+)，(\d+) 减 (\d+) 等于 (\d+)，(\d+) 加 (\d+) 等于 (\d+)，所以 (\d+) 减 (\d+) 等于 (\d+)。$/.exec(ex)
  if (!m) throw new Error(`L10S explain 两种格式都不符：${ex}`)
  const [a, bTens, mid, mid2, tens2, ones2, ones2b, bOnes, e, tens2b, e2, c, a2, b2, c2] = num(m.slice(1))
  if (a2 !== a || b2 !== bTens + bOnes || c2 !== c) throw new Error('L10S 退位变体前后数字不一致')
  if (a - bTens !== mid || mid2 !== mid || ones2b !== ones2 || tens2b !== tens2 || e2 !== e) {
    throw new Error('L10S 退位变体中间数字不一致')
  }
  if (tens2 + ones2 !== mid) throw new Error(`mid ${mid} 应分成 ${tens2} 和 ${ones2}`)
  if (ones2 - bOnes !== e || tens2 + e !== c) throw new Error('L10S 退位变体借位不对')
  if (a - bTens - bOnes !== c) throw new Error('L10S 退位变体末道等式不对')
  return expTree({ shape: 'full', b: bTens + bOnes, left: bTens, right: bOnes, other: a, op: '-', join: mid, result: c, joinSide: 'left', finalOp: '-', answerIds: ['S'] })
}

const treeFailures = []
let treeChecked = 0
let treeSubseqChecked = 0
PRACTICE_ROOM.forEach((q, i) => {
  const group = Math.floor(i / 12) + 1
  const pos = (i % 12) + 1
  treeChecked++
  try {
    const r = tryDeriveBondDiagram(q, group)
    if (!('data' in r)) throw new Error(`不渲染：${r.error}`)
    if (!r.data.tree) throw new Error('推导成功但没有 tree')
    assertTreeEqual(r.data.tree, expectTreeForPR(q, group, pos), q.id)
    assertTreeInvariants(r.data.tree, q)
    assertSubsequence(
      r.data.tree.nodes.map((n) => n.value),
      explainNumbers(q.explain),
      q.id,
    )
    treeSubseqChecked++
  } catch (e) {
    treeFailures.push(`${q.id}: ${e.message}`)
  }
})
LADDER_DRILLS.forEach((q) => {
  const levelId = DRILL_LEVEL_TO_ID[q.level]
  treeChecked++
  try {
    const r = tryDeriveDrillDiagram(q, levelId)
    if (!('data' in r)) throw new Error(`不渲染：${r.error}`)
    if (!r.data.tree) throw new Error('推导成功但没有 tree')
    assertTreeEqual(r.data.tree, expectTreeForLD(q, levelId), q.id)
    // L7 混合拆（LD43/44/47–50）：答案 c 不是树上节点，允许无答案节点
    const mixedL7 = (levelId === 'L7A' || levelId === 'L7S') && !/^因为 \d+ 个十/.test(q.explain)
    assertTreeInvariants(r.data.tree, q, { allowNoAnswer: mixedL7 })
    if (levelId === 'L2A' || levelId === 'L3S') {
      assertSubsequence(
        r.data.tree.nodes.map((n) => n.value),
        explainNumbers(q.explain),
        q.id,
      )
      treeSubseqChecked++
    }
  } catch (e) {
    treeFailures.push(`${q.id}: ${e.message}`)
  }
})

await check('静态：122 题树核对（节点值与 explain 顺序一致、边算术、单张连通、答案节点）', () => {
  if (treeFailures.length) {
    throw new Error(`${treeFailures.length} 题不通过：\n  - ` + treeFailures.join('\n  - '))
  }
  return `${treeChecked} 题全部通过（练功房 60＋补题 62），其中 ${treeSubseqChecked} 题节点值是 explain 数字的子序列`
})

// ================= 浏览器检查 =================
const MOCK_VOICES = [
  { name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN' },
  { name: 'Google 普通话（中国大陆）', lang: 'zh_CN' },
  { name: 'Microsoft Yunyang Online', lang: 'zh-TW' },
  { name: 'Google US English', lang: 'en-US' },
]

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }
function serve() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]).replace(/^\/NumberLogicQuest\//, '/').replace(/^\/+/, '')
      const p = path.join(DIST, urlPath || 'index.html')
      if (!p.startsWith(DIST) || !existsSync(p) || !statSync(p).isFile()) {
        res.writeHead(404).end('not found')
        return
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(p)] ?? 'application/octet-stream' })
      res.end(readFileSync(p))
    })
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
}

function mockInitScript() {
  return `(() => {
    const voices = ${JSON.stringify(MOCK_VOICES)};
    window.__spoken = [];
    window.__pageErrors = [];
    window.addEventListener('error', (e) => window.__pageErrors.push(String(e.message)));
    class MockUtterance {
      constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; this.onend = null; this.onerror = null; }
    }
    const listeners = new Set();
    const mock = {
      getVoices() { return voices.map((v) => ({ ...v })); },
      speak(u) {
        window.__spoken.push({ text: u.text, voice: u.voice ? u.voice.name : null, lang: u.lang, rate: u.rate, pitch: u.pitch });
        setTimeout(() => { try { u.onend && u.onend(); } catch (e) {} }, 10);
      },
      cancel() {},
      pause() {},
      resume() {},
      addEventListener(t, fn) { if (t === 'voiceschanged') listeners.add(fn); },
      removeEventListener(t, fn) { listeners.delete(fn); },
      dispatchEvent() { return true; },
    };
    Object.defineProperty(window, 'speechSynthesis', { value: mock, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: MockUtterance, configurable: true });
  })();`
}

function findFirefox() {
  const base = path.join(process.env.HOME ?? '', '.cache', 'ms-playwright')
  if (!existsSync(base)) return undefined
  const cands = readdirSync(base)
    .filter((d) => d.startsWith('firefox-'))
    .map((d) => path.join(base, d, 'firefox', 'firefox'))
    .filter((p) => existsSync(p))
  if (cands.length === 0) return undefined
  cands.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  return cands[0]
}

async function currentQuestion(page, list) {
  const story = (await page.locator('.quiz-story').innerText()).trim()
  const question = (await page.locator('.quiz-question').innerText()).trim()
  const matches = list.filter((q) => q.story === story && q.question === question)
  assert(matches.length === 1, `题干定位到 ${matches.length} 道题（story=${story}）`)
  return matches[0]
}
async function clickOptionText(page, text) {
  const opts = page.locator('.option')
  const n = await opts.count()
  for (let i = 0; i < n; i++) {
    // 数学选项按钮开头有位置动物牌（🐰/🐶/🐱/🐼，aria-hidden），比对前先剥掉；
    // 用 textContent 而不用 innerText：flex 布局下 innerText 会在徽章与文字间插换行。
    if ((await opts.nth(i).evaluate((el) => el.textContent)).trim().replace(/^[🐰🐶🐱🐼]/u, '') === text) {
      await opts.nth(i).click()
      await sleep(150)
      return
    }
  }
  throw new Error(`选项里找不到“${text}”`)
}
// 三步引导的步骤选项：只在 [data-testid="three-step-options"] 内找
async function clickStepOptionText(page, text) {
  const opts = page.locator('[data-testid="three-step-options"] .option')
  const n = await opts.count()
  for (let i = 0; i < n; i++) {
    if ((await opts.nth(i).evaluate((el) => el.textContent)).trim().replace(/^[🐰🐶🐱🐼]/u, '') === text) {
      await opts.nth(i).click()
      await sleep(150)
      return
    }
  }
  throw new Error(`步骤选项里找不到“${text}”`)
}
// 练功房答题：三步引导题（第 3/4 组）先走 ①② 步再点总数；其余题直接点总数。
// 第 3 组：①② 步正确答案都是 c = 10 - a；第 4 组：① 步为“u，不够减”，② 步为 u（u = a - 10）。
async function answerPracticeQuestion(page, q) {
  const panel = await page.locator('[data-testid="three-step-panel"]').count()
  if (panel > 0) {
    const group = await page.locator('[data-testid="three-step-panel"]').getAttribute('data-group')
    const [a] = q.visual.items.map(Number)
    if (group === '3') {
      const c = 10 - a
      await clickStepOptionText(page, String(c))
      await page.waitForSelector('[data-testid="three-step-panel"][data-step="2"]', { timeout: 5000 })
      await clickStepOptionText(page, String(c))
    } else {
      const u = a - 10
      await clickStepOptionText(page, `${u}，不够减`)
      await page.waitForSelector('[data-testid="three-step-panel"][data-step="2"]', { timeout: 5000 })
      await clickStepOptionText(page, String(u))
    }
    await page.waitForSelector('[data-testid="three-step-panel"][data-step="3"]', { timeout: 5000 })
  }
  await clickOptionText(page, q.options[q.answer])
}
// “选择了X”文本口径：与 App.tsx stripEmoji 同款（去全部 emoji、压空白、trim）
const stripEmoji = (s) =>
  s
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
const pickedMathText = (opt) => {
  const t = stripEmoji(opt)
  return t ? `选择了${t}` : ''
}
async function spokenCount(page) {
  return page.evaluate(() => window.__spoken.length)
}
async function waitSpoken(page, before, n, timeout = 5000) {
  await page.waitForFunction((x) => window.__spoken.length >= x, before + n, { timeout })
  return page.evaluate((x) => window.__spoken.slice(x), before)
}
async function noOverflow(page, where) {
  const m = await page.evaluate(() => {
    const bad = []
    document.querySelectorAll('.bond-diagram').forEach((el) => {
      const r = el.getBoundingClientRect()
      if (r.right > window.innerWidth + 1 || r.left < -1) {
        bad.push(`${el.getAttribute('data-question')}: left=${Math.round(r.left)} right=${Math.round(r.right)}`)
      }
    })
    return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, bad }
  })
  assert(m.scrollWidth <= m.innerWidth, `${where} 横向溢出：scrollWidth=${m.scrollWidth} > innerWidth=${m.innerWidth}`)
  assert(m.bad.length === 0, `${where} 分解图超出视口：${m.bad.join('；')}`)
  return `scrollWidth=${m.scrollWidth}<=innerWidth=${m.innerWidth}，${m.bad.length === 0 ? '分解图均在视口内' : ''}`
}

async function main() {
  // 静态部分已在顶层跑完；浏览器部分需要构建产物
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/index.html 不存在：请先 npm run build（浏览器部分未跑）')
    const failed = results.filter((r) => !r.ok)
    console.log(`\n${results.length - failed.length}/${results.length} 通过（仅静态）`)
    process.exit(failed.length ? 1 : 2)
  }
  const server = await serve()
  const port = server.address().port
  const base = `http://127.0.0.1:${port}/`
  const exe = findFirefox()
  const browser = await firefox.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
  console.log(`Firefox: ${exe ?? '(playwright 默认)'}`)

  async function newPage({ viewport, presetPractice, presetLadder } = {}) {
    const ctx = await browser.newContext({ ...(viewport ? { viewport } : {}) })
    const page = await ctx.newPage()
    if (presetPractice !== undefined) {
      await page.addInitScript(
        `window.localStorage.setItem(${JSON.stringify(PRACTICE_KEY)}, ${JSON.stringify(JSON.stringify(presetPractice))});`,
      )
    }
    if (presetLadder !== undefined) {
      await page.addInitScript(
        `window.localStorage.setItem(${JSON.stringify(LADDER_KEY)}, ${JSON.stringify(JSON.stringify(presetLadder))});`,
      )
    }
    // 云声音预设为 system：反馈朗读直走 mock 的 speechSynthesis，不走网络
    await page.addInitScript(
      `window.localStorage.setItem(${JSON.stringify(CLOUD_VOICE_KEY)}, 'system');`,
    )
    await page.addInitScript(mockInitScript())
    page.on('pageerror', (e) => console.log('  [pageerror]', e.message))
    return { ctx, page }
  }
  async function gotoHome(page) {
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.hero', { timeout: 5000 })
  }
  async function gotoPractice(page) {
    await page.locator('[data-testid="nav-practice"]').click()
    await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), { timeout: 5000 })
  }

  // ① 390px 练功房首页：5 组示范图都在，不溢出；只画拆法树，不泄漏答案
  {
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 } })
    try {
      await check('① 390px 练功房首页：5 组示范图只画拆法树且不溢出', async () => {
        await gotoHome(page, base)
        await gotoPractice(page)
        const ids = await page.$$eval('.bond-demo [data-testid="bond-diagram"]', (els) =>
          els.map((el) => el.getAttribute('data-question')),
        )
        assert(ids.length === 5, `示范图应为 5 个，实际 ${ids.length} 个`)
        assert(
          JSON.stringify(ids) === JSON.stringify(['PR-Q01', 'PR-Q13', 'PR-Q25', 'PR-Q37', 'PR-Q49']),
          `示范图题号不符：${ids.join(',')}`,
        )
        const demos = await page.$$eval('.bond-demo [data-testid="bond-diagram"]', (els) =>
          els.map((el) => {
            const svg = el.querySelector('svg.bond-tree-svg')
            return {
              q: el.getAttribute('data-question'),
              label: el.querySelector('.bond-label')?.textContent ?? '',
              mode: svg?.getAttribute('data-mode') ?? '',
              circles: [...el.querySelectorAll('circle[data-node]')].map((c) => c.getAttribute('data-node')),
              edges: [...el.querySelectorAll('line[data-edge]')].map((l) => l.getAttribute('data-edge')),
              text: el.textContent ?? '',
            }
          }),
        )
        for (const d of demos) {
          assert(d.mode === 'split', `${d.q} 示范图应为 split 模式，实际 ${d.mode}`)
          assert(d.label === '示范：拆法', `${d.q} 示范 label 应为“示范：拆法”，实际“${d.label}”`)
          assert(JSON.stringify(d.circles) === JSON.stringify(['B', 'C', 'D']), `${d.q} 示范图节点应为 B/C/D，实际 ${d.circles}`)
          assert(d.edges.length === 2, `${d.q} 示范图拆成线应为 2 条，实际 ${d.edges.length}`)
          assert(!/★|答案|①|②|③/.test(d.text), `${d.q} 示范图泄漏了答案或步骤号：${d.text}`)
        }
        assert((await page.locator('.bond-step').count()) === 0, '不应再有旧式步骤卡片')
        return (await noOverflow(page, '练功房首页 390px')) + `；示范图 ${ids.join('/')}，均为拆法树`
      })
    } finally {
      await ctx.close()
    }
  }

  // ② 1280px：练功房首页不溢出；反馈区为单张连通树
  {
    const { ctx, page } = await newPage({ viewport: { width: 1280, height: 800 } })
    try {
      await check('② 1280px 练功房首页不溢出，反馈区为单张连通树', async () => {
        await gotoHome(page, base)
        await gotoPractice(page)
        await noOverflow(page, '练功房首页 1280px')
        await page.locator('.module-card', { hasText: '补数对' }).first().click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        const q1 = await currentQuestion(page, PRACTICE_ROOM)
        assert(q1.id === 'PR-Q01', `第 1 组首题应为 PR-Q01，实际 ${q1.id}`)
        const before = await spokenCount(page)
        await clickOptionText(page, q1.options.find((o, i) => i !== q1.answer))
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        // 反馈区已搬进结果弹框（2026-12-10）：wrong-box 在框内，题下无残留
        assert((await page.locator('[data-testid="result-dialog"]').count()) === 1, '答错反馈应在结果弹框里')
        const tree = await page.$eval('.wrong-box [data-testid="bond-diagram"]', (el) => {
          const svg = el.querySelector('svg.bond-tree-svg')
          return {
            shape: svg?.getAttribute('data-shape') ?? '',
            circles: [...el.querySelectorAll('circle[data-node]')].map((c) => `${c.getAttribute('data-node')}=${c.getAttribute('data-value')}`),
            lines: el.querySelectorAll('line[data-edge]').length,
            text: el.textContent ?? '',
          }
        })
        assert(tree.shape === 'diamond', `PR-Q01 反馈树应为 diamond，实际 ${tree.shape}`)
        assert(JSON.stringify(tree.circles) === JSON.stringify(['B=10', 'C=1', 'D=9', 'T=10']), `PR-Q01 树节点不符：${tree.circles}`)
        assert(tree.lines === 4, `PR-Q01 树连线应为 4 条，实际 ${tree.lines}`)
        assert(!/①|②|③|答案是|=/.test(tree.text), `反馈图仍有旧式文字：${tree.text}`)
        assert((await page.locator('.bond-step').count()) === 0, '不应再有旧式步骤卡片')
        await noOverflow(page, '反馈区 1280px')
        const spoken = await waitSpoken(page, before, 4)
        assert(spoken.length === 4, `答错反馈应读 4 段，实际 ${spoken.length} 段`)
        assert(spoken[0].text === pickedMathText(q1.options.find((o, i) => i !== q1.answer)), `答错反馈第 1 段应为选择了：${spoken[0].text}`)
        assert(spoken[1].text === '再想一想。', `答错反馈第 2 段应为再想一想：${spoken[1].text}`)
        assert(spoken[3].text === q1.explain, '答错反馈第 4 段应为 explain 原文')
        assert(!spoken.some((s) => /分解图|①|②|③/.test(s.text)), `朗读混入图示文字：${JSON.stringify(spoken.map((s) => s.text))}`)
        return `首页无溢出；答错反馈图为 diamond 单张树（10→1、9→10），第 1 题 ${q1.id}，朗读 4 段且无图示文字`
      })
    } finally {
      await ctx.close()
    }
  }

  // ③ 练功房反馈：答错有图、答对有图、图示文字不被读、答错回队尾、进度键正确
  {
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 } })
    try {
      await check('③ 练功房反馈：答错/答对都有图，不读图示文字，答错回队尾', async () => {
        await gotoHome(page, base)
        await gotoPractice(page)
        await page.locator('.module-card', { hasText: '补数对' }).first().click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        // 第 1 题答错：wrong-box 有图
        const q1 = await currentQuestion(page, PRACTICE_ROOM)
        let before = await spokenCount(page)
        await clickOptionText(page, q1.options.find((o, i) => i !== q1.answer))
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        assert((await page.locator('[data-testid="result-dialog"]').count()) === 1, '答错反馈应在结果弹框里')
        let dq = await page.$eval('.wrong-box [data-testid="bond-diagram"]', (el) => el.getAttribute('data-question'))
        assert(dq === q1.id, `答错反馈图题号应为 ${q1.id}，实际 ${dq}`)
        let spoken = await waitSpoken(page, before, 4)
        assert(spoken[0].text === pickedMathText(q1.options.find((o, i) => i !== q1.answer)), `答错朗读第 1 段应为选择了：${spoken[0].text}`)
        assert(spoken[3].text === q1.explain, '答错朗读第 4 段应为 explain')
        assert(!spoken.some((s) => /分解图|①|②|③/.test(s.text)), '答错朗读混入图示文字')
        await noOverflow(page, '答错反馈 390px')
        // 其余 11 题答对：第 2 题答对时 correct-box 有图且朗读 2 段
        for (let n = 0; n < 11; n++) {
          await page.locator('button.primary', { hasText: '下一题' }).click()
          await sleep(200)
          const q = await currentQuestion(page, PRACTICE_ROOM)
          before = await spokenCount(page)
          await clickOptionText(page, q.options[q.answer])
          await page.waitForSelector('.correct-box', { timeout: 5000 })
          if (n === 0) {
            dq = await page.$eval('.correct-box [data-testid="bond-diagram"]', (el) => el.getAttribute('data-question'))
            assert(dq === q.id, `答对反馈图题号应为 ${q.id}，实际 ${dq}`)
            spoken = await waitSpoken(page, before, 3)
            assert(spoken[0].text === pickedMathText(q.options[q.answer]), `答对朗读第 1 段应为选择了：${spoken[0].text}`)
            assert(spoken[2].text === q.explain, '答对朗读第 3 段应为 explain')
            assert(!spoken.some((s) => /分解图|①|②|③/.test(s.text)), '答对朗读混入图示文字')
            await noOverflow(page, '答对反馈 390px')
          }
        }
        // 下一题应回到队尾重练的第 1 题
        await page.locator('button.primary', { hasText: '下一题' }).click()
        await sleep(200)
        const qBack = await currentQuestion(page, PRACTICE_ROOM)
        assert(qBack.id === q1.id, `队尾重练的题不是第 1 题：${qBack.id}，期望 ${q1.id}`)
        await clickOptionText(page, qBack.options[qBack.answer])
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        await page.locator('button.primary', { hasText: '完成本组' }).click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        const result = (await page.locator('.quiz-story').innerText()).trim()
        assert(result.includes('12/12'), `本组结果不符：${result}`)
        const practice = await page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? 'null'), PRACTICE_KEY)
        assert(practice?.groups['1']?.done === true, '练功房键未记第 1 组 done')
        const island = await page.evaluate((k) => window.localStorage.getItem(k), ISLAND_KEY)
        const islandAnswered = island ? Object.keys(JSON.parse(island).answered ?? {}) : []
        assert(islandAnswered.length === 0, `岛进度被污染：${islandAnswered.join(',')}`)
        return `${q1.id} 答错回队尾重练答对，本组 12/12；反馈图答对答错都有，朗读无图示文字，岛进度 0 条`
      })
    } finally {
      await ctx.close()
    }
  }

  // ④ 岛屿反馈区无图（答错与答对各一题）
  // 今日站按设计 §7 先指练功房：本块要进岛题，播种练功房全 done
  {
    const PRACTICE_ALL_DONE = { answered: {}, groups: { 1: { done: true, correct: 12 }, 2: { done: true, correct: 12 }, 3: { done: true, correct: 12 }, 4: { done: true, correct: 12 }, 5: { done: true, correct: 12 } }, lastPlayedAt: null }
    const { ctx, page } = await newPage({ presetPractice: PRACTICE_ALL_DONE })
    try {
      await check('④ 岛屿反馈区无图（答错/答对）', async () => {
        await gotoHome(page, base)
        await page.locator('button', { hasText: '开始探险' }).first().click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        const q1 = await currentQuestion(page, QUESTIONS)
        assert(!q1.id.startsWith('PR-'), `岛屿首题不应为练功房题：${q1.id}`)
        await clickOptionText(page, q1.options.find((o, i) => i !== q1.answer))
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        assert((await page.locator('[data-testid="result-dialog"]').count()) === 1, '岛屿答错反馈应在结果弹框里')
        assert((await page.locator('.wrong-box [data-testid="bond-diagram"]').count()) === 0, '岛屿答错反馈出现了分解图')
        await page.locator('button.primary', { hasText: '下一题' }).click()
        await sleep(200)
        const q2 = await currentQuestion(page, QUESTIONS)
        await clickOptionText(page, q2.options[q2.answer])
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        assert((await page.locator('.correct-box [data-testid="bond-diagram"]').count()) === 0, '岛屿答对反馈出现了分解图')
        return `${q1.id} 答错无图，${q2.id} 答对无图`
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑤ 树状反馈实渲：PR-Q25（凑十）/ PR-Q42（破十）/ PR-Q23（陷阱：★ 在 D 不在 S）/ 补题首题
  // 每道：单张 SVG、节点值与推导一致、线连对、★ 标在答案节点、无旧式文字（①②③/答案是/=）
  {
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 } })
    try {
      await check('⑤ 树状反馈：Q25/Q42/Q23 树连对、★ 标对、无重复文字', async () => {
        async function readTree(box) {
          return page.$eval(`${box} [data-testid="bond-diagram"]`, (el) => {
            const svg = el.querySelector('svg.bond-tree-svg')
            return {
              q: el.getAttribute('data-question'),
              shape: svg?.getAttribute('data-shape') ?? '',
              mode: svg?.getAttribute('data-mode') ?? '',
              svgCount: el.querySelectorAll('svg.bond-tree-svg').length,
              nodes: [...el.querySelectorAll('circle[data-node]')].map((c) => ({
                id: c.getAttribute('data-node'),
                value: Number(c.getAttribute('data-value')),
                answer: c.getAttribute('data-answer') === 'true',
              })),
              edges: [...el.querySelectorAll('line[data-edge]')].map((l) => l.getAttribute('data-edge')),
              edgeLabels: [...el.querySelectorAll('[data-edge-label]')].map((t) => t.textContent),
              text: (el.textContent ?? '').replace(/\s+/g, ''),
            }
          })
        }
        function assertTreeText(t) {
          assert(t.svgCount === 1, `${t.q} 应恰好 1 张 SVG，实际 ${t.svgCount} 张`)
          assert(t.mode === 'full', `${t.q} 反馈图应为 full 模式，实际 ${t.mode}`)
          assert(!/①|②|③|答案是|=/.test(t.text), `${t.q} 反馈图仍有旧式文字：${t.text}`)
        }
        function assertNodes(t, expect) {
          const got = t.nodes.map((n) => `${n.id}=${n.value}${n.answer ? '★' : ''}`).join(',')
          assert(got === expect, `${t.q} 树节点应为 ${expect}，实际 ${got}`)
        }
        async function answerGroupFirst(page, groupName, correctCount, targetId) {
          // 从练功房首页进组，先答对 correctCount 道，再答目标题；返回目标题反馈的树
          // 上一题的弹框开着：先点框内“回练功房”关框（题下返回被遮罩盖住）
          if ((await page.locator('[data-testid="result-dialog"]').count()) > 0) {
            await page.locator('[data-testid="result-dialog-back"]').click()
          } else {
            await page.locator('.back').first().click()
          }
          await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), { timeout: 5000 })
          await page.locator('.module-card', { hasText: groupName }).first().click()
          await page.waitForSelector('.quiz-title', { timeout: 5000 })
          for (let n = 0; n < correctCount; n++) {
            const q = await currentQuestion(page, PRACTICE_ROOM)
            await answerPracticeQuestion(page, q)
            await page.waitForSelector('.correct-box', { timeout: 5000 })
            await page.locator('button.primary', { hasText: '下一题' }).click()
            await sleep(200)
          }
          const q = await currentQuestion(page, PRACTICE_ROOM)
          assert(q.id === targetId, `应轮到 ${targetId}，实际 ${q.id}`)
          await answerPracticeQuestion(page, q)
          await page.waitForSelector('.correct-box', { timeout: 5000 })
          return readTree('.correct-box')
        }

        await gotoHome(page, base)
        await gotoPractice(page)
        // 第 3 组首题即 PR-Q25
        await page.locator('.module-card', { hasText: '凑十口算' }).first().click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        let q = await currentQuestion(page, PRACTICE_ROOM)
        assert(q.id === 'PR-Q25', `第 3 组首题应为 PR-Q25，实际 ${q.id}`)
        await answerPracticeQuestion(page, q)
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        let t = await readTree('.correct-box')
        assert(t.q === 'PR-Q25', `反馈图题号应为 PR-Q25，实际 ${t.q}`)
        assert(t.shape === 'full', `PR-Q25 树应为 full，实际 ${t.shape}`)
        assertNodes(t, 'B=5,C=1,D=4,A=9,T=10,S=14★')
        assert(t.edges.length === 6, `PR-Q25 树连线应为 6 条，实际 ${t.edges.length}`)
        assert(t.edgeLabels.filter((x) => x === '拆成').length === 2, `PR-Q25 拆成标注应为 2 处`)
        assert(t.edgeLabels.filter((x) => x === '+').length === 4, `PR-Q25 ＋标注应为 4 处`)
        assert(t.text.includes('凑成10'), `PR-Q25 树应注“凑成 10”，实际：${t.text}`)
        assert(t.text.includes('★答案'), `PR-Q25 树应标“★ 答案”，实际：${t.text}`)
        assertTreeText(t)
        await noOverflow(page, 'Q25 反馈 390px')
        // 第 4 组：第 6 题 PR-Q42（先答对前 5 道）
        t = await answerGroupFirst(page, '破十口算', 5, 'PR-Q42')
        assert(t.q === 'PR-Q42', `反馈图题号应为 PR-Q42，实际 ${t.q}`)
        assert(t.shape === 'full', `PR-Q42 树应为 full，实际 ${t.shape}`)
        assertNodes(t, 'B=13,C=10,D=3,A=7,T=3,S=6★')
        assert(t.edges.length === 6, `PR-Q42 树连线应为 6 条，实际 ${t.edges.length}`)
        assert(t.edgeLabels.filter((x) => x === '−').length === 2, `PR-Q42 −标注应为 2 处`)
        assert(t.edgeLabels.filter((x) => x === '+').length === 2, `PR-Q42 ＋标注应为 2 处`)
        assert(t.text.includes('破十'), `PR-Q42 树应注“破十”，实际：${t.text}`)
        assertTreeText(t)
        await noOverflow(page, 'Q42 反馈 390px')
        // 第 2 组：第 11 题 PR-Q23（先答对前 10 道）；陷阱：★ 在 D=3，不在 T=3、S=6
        t = await answerGroupFirst(page, '拆数', 10, 'PR-Q23')
        assert(t.q === 'PR-Q23', `反馈图题号应为 PR-Q23，实际 ${t.q}`)
        assertNodes(t, 'B=13,C=10,D=3★,A=7,T=3,S=6')
        assert(t.text.includes('合起来'), `PR-Q23 底圆 S 应注“合起来”，实际：${t.text}`)
        assert((t.text.match(/★答案/g) ?? []).length === 1, `PR-Q23 应恰好 1 处“★ 答案”，实际：${t.text}`)
        assertTreeText(t)
        await noOverflow(page, 'Q23 反馈 390px')
        return 'Q25（5→1、4，1＋9→10，10＋4→14★）、Q42（13→10、3，10－7→3，3＋3→6★）、Q23（★ 在 D=3，S=6 只注合起来）树均连对、无旧式文字'
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑥ 补题反馈实渲：L2A 测验首题（LD01–LD10 任一），树与推导一致
  {
    const PR = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => 'PR-Q' + String(a + i).padStart(2, '0'))
    const seed = {
      trained: { L1: PR(13, 24), L2A: ['LD01', 'LD02', 'LD03', 'LD04', 'LD05', 'LD06', 'LD07', 'LD08', 'LD09', 'LD10'] },
      quizzes: { L1: { passed: true, best: 10, attempts: 1, lastAt: new Date().toISOString() } },
      medals: { 'M-L1': new Date().toISOString() },
      reviews: { L1: { dueAt: new Date(Date.now() + 7 * 86400000).toISOString(), dimmed: false, lastScore: null, lastAt: null } },
    }
    const { ctx, page } = await newPage({ presetLadder: seed })
    try {
      await check('⑥ 补题反馈：L2A 测验首题树与推导一致', async () => {
        await gotoHome(page, base)
        await page.locator('[data-testid="ladder-node"][data-level="L2A"]').click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        const q = await currentQuestion(page, LADDER_DRILLS)
        assert(q.id.startsWith('LD'), `L2A 测验首题应为补题，实际 ${q.id}`)
        await clickOptionText(page, q.options[q.answer])
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        assert((await page.locator('[data-testid="result-dialog"]').count()) === 1, '补题反馈应在结果弹框里')
        const t = await page.$eval('.correct-box [data-testid="bond-diagram"]', (el) => {
          const svg = el.querySelector('svg.bond-tree-svg')
          return {
            q: el.getAttribute('data-question'),
            shape: svg?.getAttribute('data-shape') ?? '',
            nodes: [...el.querySelectorAll('circle[data-node]')].map((c) => ({
              id: c.getAttribute('data-node'),
              value: Number(c.getAttribute('data-value')),
              answer: c.getAttribute('data-answer') === 'true',
            })),
            edges: [...el.querySelectorAll('line[data-edge]')].map((l) => l.getAttribute('data-edge')),
            text: (el.textContent ?? '').replace(/\s+/g, ''),
          }
        })
        const r = tryDeriveDrillDiagram(q, 'L2A')
        assert('data' in r, `${q.id} 补题推导失败`)
        const expect = {
          shape: r.data.tree.shape,
          nodes: r.data.tree.nodes.map((n) => ({ id: n.id, value: n.value, answer: !!n.answer })),
          edges: r.data.tree.edges.map((e) => `${e.from}-${e.to}`),
        }
        assert(t.q === q.id, `反馈图题号应为 ${q.id}，实际 ${t.q}`)
        assert(t.shape === expect.shape, `${q.id} 树形应为 ${expect.shape}，实际 ${t.shape}`)
        assert(JSON.stringify(t.nodes) === JSON.stringify(expect.nodes), `${q.id} 树节点不符：${JSON.stringify(t.nodes)}，期望 ${JSON.stringify(expect.nodes)}`)
        assert(JSON.stringify(t.edges) === JSON.stringify(expect.edges), `${q.id} 树连线不符：${t.edges}，期望 ${expect.edges}`)
        assert(!/①|②|③|答案是|=/.test(t.text), `${q.id} 反馈图仍有旧式文字：${t.text}`)
        await noOverflow(page, '补题反馈 390px')
        return `${q.id} 补题反馈树渲染一致（${t.shape}，节点 ${t.nodes.map((n) => `${n.id}=${n.value}`).join(',')}）`
      })
    } finally {
      await ctx.close()
    }
  }

  await browser.close()
  server.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} 通过`)
  if (failed.length > 0) {
    console.log('失败：' + failed.map((r) => r.name).join('；'))
    process.exit(1)
  }
}

main().catch((e) => {
  console.error('自查脚本异常：', e)
  process.exit(2)
})
