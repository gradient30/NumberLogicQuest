// 拆数/补数/口算题列式显示自查：node scripts/check-math-equation.mjs（先 npm run build）
// 2026-12-07 John 反馈：练功房 PR-Q14 下方两个数字卡片应显示成正常加减法列式
//   （如 9 - 4 = ?），同类题一并覆盖。2026-12-08 John 批准扩展到 156 道；
//   2026-12-10 M08-Q11/Q13/Q16 三道答案选项带单位“个”，取开头数字后纳入，共 159 道：
//   规则④ mental 覆盖练功房第 3/4/5 组（PR-Q25–Q60）、阶梯补题（LD01–LD62）、
//   M09-Q01–Q36、M08-Q11/Q13/Q16，共 137 道。只改显示层：题目文本/答案/讲解一字不动。
// 静态：equationFor(q) 在全库 522 题上的命中集合恰为期望的 159 题；每道题列式
//   独立再验算（列式算出的答案 == 该题 answer 指向的选项开头数字）；0 重叠（无题同时
//   命中两条规则）；其余 363 道按排除原因分组计数（319 岛题 visual 非 numbers
//   型 + 27 numbers 非 2 个数 + 1 含“？” + 13 无“所以 a 加/减 b 等于 c”句 +
//   3 道 PR-Q10–Q12 文字卡片）；App.tsx 两处分支与 CSS（含打印）就位；
//   toggleSpeak 仍只读 story + question。
// 浏览器（Playwright Firefox + mock speechSynthesis，390px）：实点练功房
//   第 1/2/3 组与岛题 M01-Q26 / M09-Q01 / M09-Q33，断言列式显示/不显示、听一听不读列式、
//   390px 下列式无横向溢出。只读题库与 dist，不改数据；不碰 Worker、不推代码。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync, writeFileSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { firefox } from 'playwright-core'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const APP_SRC = readFileSync(path.join(ROOT, 'src', 'App.tsx'), 'utf8')
const CSS_SRC = readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8')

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

// ---------- 题库 + equationFor 加载（esbuild 打包实读，与 check-math-pick 同款） ----------
async function loadBanks() {
  const entry = path.join(os.tmpdir(), `check-math-equation-entry-${process.pid}.ts`)
  const out = path.join(os.tmpdir(), `check-math-equation-entry-${process.pid}.mjs`)
  writeFileSync(
    entry,
    `import { QUESTIONS } from '${path.join(ROOT, 'src', 'data', 'questions.ts')}'\nimport { PRACTICE_ROOM } from '${path.join(ROOT, 'src', 'data', 'practiceRoom.ts')}'\nimport { LADDER_DRILLS } from '${path.join(ROOT, 'src', 'data', 'ladderDrills.ts')}'\nimport { equationFor } from '${path.join(ROOT, 'src', 'data', 'equation.ts')}'\nexport { QUESTIONS, PRACTICE_ROOM, LADDER_DRILLS, equationFor }\n`,
  )
  await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'silent' })
  const mod = await import(pathToFileURL(out).href)
  try { unlinkSync(entry); unlinkSync(out) } catch { /* 忽略 */ }
  return mod
}
const { QUESTIONS, PRACTICE_ROOM, LADDER_DRILLS, equationFor } = await loadBanks()
const ALL = [...QUESTIONS, ...PRACTICE_ROOM, ...LADDER_DRILLS]
const byId = new Map(ALL.map((q) => [q.id, q]))

// 期望的 22 题列式（独立于 equationFor 的期望表；推导规则见 src/data/equation.ts）
// 补数题：已知 + ? = 目标和；拆数题：被拆数 - 已知部分 = ?；凑百拆分：60 + ? = 100
const EXPECTED = {
  // 规则①②③（2026-12-07，22 道不变）
  'PR-Q01': '1 + ? = 10', 'PR-Q02': '2 + ? = 10', 'PR-Q03': '3 + ? = 10',
  'PR-Q04': '4 + ? = 10', 'PR-Q05': '5 + ? = 10', 'PR-Q06': '9 + ? = 10',
  'PR-Q07': '8 + ? = 10', 'PR-Q08': '7 + ? = 10', 'PR-Q09': '6 + ? = 10',
  'PR-Q13': '8 - 3 = ?', 'PR-Q14': '9 - 4 = ?', 'PR-Q15': '7 - 2 = ?',
  'PR-Q16': '6 - 4 = ?', 'PR-Q17': '47 - 40 = ?', 'PR-Q18': '35 - 30 = ?',
  'PR-Q19': '62 - 60 = ?', 'PR-Q20': '28 - 20 = ?', 'PR-Q21': '6 - 2 = ?',
  'PR-Q22': '5 - 1 = ?', 'PR-Q23': '13 - 10 = ?', 'PR-Q24': '15 - 10 = ?',
  'M01-Q26': '60 + ? = 100',
  // 规则④ mental（2026-12-08 扩展 134 道；2026-12-10 加 M08-Q11/Q13/Q16 3 道，共 137 道）：练功房第 3/4/5 组 PR-Q25–Q60（36 道）
  'PR-Q25': '9 + 5 = ?',
  'PR-Q26': '9 + 3 = ?',
  'PR-Q27': '9 + 7 = ?',
  'PR-Q28': '9 + 2 = ?',
  'PR-Q29': '8 + 6 = ?',
  'PR-Q30': '8 + 5 = ?',
  'PR-Q31': '7 + 6 = ?',
  'PR-Q32': '7 + 8 = ?',
  'PR-Q33': '6 + 7 = ?',
  'PR-Q34': '6 + 5 = ?',
  'PR-Q35': '5 + 8 = ?',
  'PR-Q36': '8 + 9 = ?',
  'PR-Q37': '11 - 2 = ?',
  'PR-Q38': '11 - 4 = ?',
  'PR-Q39': '12 - 5 = ?',
  'PR-Q40': '12 - 3 = ?',
  'PR-Q41': '13 - 5 = ?',
  'PR-Q42': '13 - 7 = ?',
  'PR-Q43': '14 - 6 = ?',
  'PR-Q44': '14 - 9 = ?',
  'PR-Q45': '15 - 7 = ?',
  'PR-Q46': '16 - 8 = ?',
  'PR-Q47': '17 - 9 = ?',
  'PR-Q48': '18 - 9 = ?',
  'PR-Q49': '47 + 6 = ?',
  'PR-Q50': '28 + 5 = ?',
  'PR-Q51': '36 + 9 = ?',
  'PR-Q52': '59 + 4 = ?',
  'PR-Q53': '65 + 8 = ?',
  'PR-Q54': '74 + 7 = ?',
  'PR-Q55': '52 - 7 = ?',
  'PR-Q56': '43 - 6 = ?',
  'PR-Q57': '61 - 8 = ?',
  'PR-Q58': '74 - 9 = ?',
  'PR-Q59': '85 - 6 = ?',
  'PR-Q60': '96 - 8 = ?',
  // 阶梯补题 LD01–LD62（62 道）
  'LD01': '2 + 3 = ?',
  'LD02': '1 + 4 = ?',
  'LD03': '3 + 3 = ?',
  'LD04': '2 + 5 = ?',
  'LD05': '4 + 3 = ?',
  'LD06': '1 + 8 = ?',
  'LD07': '4 + 5 = ?',
  'LD08': '3 + 4 = ?',
  'LD09': '5 + 5 = ?',
  'LD10': '2 + 8 = ?',
  'LD11': '7 - 3 = ?',
  'LD12': '9 - 3 = ?',
  'LD13': '8 - 5 = ?',
  'LD14': '6 - 3 = ?',
  'LD15': '9 - 2 = ?',
  'LD16': '7 - 5 = ?',
  'LD17': '9 - 5 = ?',
  'LD18': '5 - 4 = ?',
  'LD19': '6 - 1 = ?',
  'LD20': '8 - 2 = ?',
  'LD21': '13 + 4 = ?',
  'LD22': '15 + 2 = ?',
  'LD23': '12 + 6 = ?',
  'LD24': '14 + 3 = ?',
  'LD25': '13 + 2 = ?',
  'LD26': '11 + 5 = ?',
  'LD27': '16 + 3 = ?',
  'LD28': '13 + 5 = ?',
  'LD29': '12 + 4 = ?',
  'LD30': '15 + 4 = ?',
  'LD31': '15 - 3 = ?',
  'LD32': '17 - 4 = ?',
  'LD33': '18 - 2 = ?',
  'LD34': '16 - 5 = ?',
  'LD35': '19 - 3 = ?',
  'LD36': '14 - 2 = ?',
  'LD37': '17 - 1 = ?',
  'LD38': '13 - 2 = ?',
  'LD39': '18 - 5 = ?',
  'LD40': '19 - 6 = ?',
  'LD41': '70 + 20 = ?',
  'LD42': '50 + 30 = ?',
  'LD43': '52 + 30 = ?',
  'LD44': '26 + 40 = ?',
  'LD45': '80 - 30 = ?',
  'LD46': '60 - 20 = ?',
  'LD47': '74 - 30 = ?',
  'LD48': '95 - 40 = ?',
  'LD49': '86 - 30 = ?',
  'LD50': '58 - 40 = ?',
  'LD51': '42 + 31 = ?',
  'LD52': '23 + 45 = ?',
  'LD53': '61 + 27 = ?',
  'LD54': '34 + 52 = ?',
  'LD55': '56 + 27 = ?',
  'LD56': '38 + 46 = ?',
  'LD57': '68 - 24 = ?',
  'LD58': '57 - 31 = ?',
  'LD59': '45 - 23 = ?',
  'LD60': '86 - 42 = ?',
  'LD61': '73 - 28 = ?',
  'LD62': '82 - 47 = ?',
  // M09-Q01–Q36（36 道）
  'M09-Q01': '43 + 5 = ?',
  'M09-Q02': '56 - 4 = ?',
  'M09-Q03': '30 + 40 = ?',
  'M09-Q04': '87 - 5 = ?',
  'M09-Q05': '24 + 3 = ?',
  'M09-Q06': '90 - 40 = ?',
  'M09-Q07': '65 + 2 = ?',
  'M09-Q08': '79 - 6 = ?',
  'M09-Q09': '50 + 20 = ?',
  'M09-Q10': '38 + 1 = ?',
  'M09-Q11': '96 - 3 = ?',
  'M09-Q12': '60 + 30 = ?',
  'M09-Q13': '47 + 6 = ?',
  'M09-Q14': '28 + 9 = ?',
  'M09-Q15': '56 + 8 = ?',
  'M09-Q16': '39 + 7 = ?',
  'M09-Q17': '68 + 5 = ?',
  'M09-Q18': '52 - 7 = ?',
  'M09-Q19': '41 - 8 = ?',
  'M09-Q20': '63 - 9 = ?',
  'M09-Q21': '74 - 6 = ?',
  'M09-Q22': '90 - 4 = ?',
  'M09-Q23': '35 + 40 = ?',
  'M09-Q24': '27 + 50 = ?',
  'M09-Q25': '46 + 30 = ?',
  'M09-Q26': '63 - 20 = ?',
  'M09-Q27': '85 - 40 = ?',
  'M09-Q28': '72 - 50 = ?',
  'M09-Q29': '48 + 35 = ?',
  'M09-Q30': '57 + 28 = ?',
  'M09-Q31': '64 + 28 = ?',
  'M09-Q32': '29 + 58 = ?',
  'M09-Q33': '71 - 28 = ?',
  'M09-Q34': '62 - 37 = ?',
  'M09-Q35': '84 - 56 = ?',
  'M09-Q36': '95 - 38 = ?',
  // M08-Q11/Q13/Q16（2026-12-10，答案选项带单位“个”，取开头数字后纳入规则④）
  'M08-Q11': '8 + 6 = ?',
  'M08-Q13': '7 + 5 = ?',
  'M08-Q16': '9 + 8 = ?',
}

// 独立于 equationFor 的列式验算：只解析列式文本本身，算出答案再与正确选项比对
function evalEquationText(text, ans) {
  const mSub = /^(\d+) - (\d+) = \?$/.exec(text)
  if (mSub) return Number(mSub[1]) - Number(mSub[2]) === ans
  const mAdd = /^(\d+) \+ \? = (\d+)$/.exec(text)
  if (mAdd) return Number(mAdd[1]) + ans === Number(mAdd[2])
  // 规则④ mental：a + b = ? / a - b = ?
  const mMental = /^(\d+) ([+-]) (\d+) = \?$/.exec(text)
  if (mMental) {
    const calc = mMental[2] === '+' ? Number(mMental[1]) + Number(mMental[3]) : Number(mMental[1]) - Number(mMental[3])
    return calc === ans
  }
  return false
}

await check('S1 同类题清单恰为 159 题且列式与期望表一致', async () => {
  const hits = ALL.filter((q) => equationFor(q) !== null).map((q) => q.id)
  const missing = Object.keys(EXPECTED).filter((id) => !hits.includes(id))
  const extra = hits.filter((id) => !(id in EXPECTED))
  assert(missing.length === 0, `漏命中：${missing.join(', ')}`)
  assert(extra.length === 0, `多命中：${extra.join(', ')}`)
  for (const [id, text] of Object.entries(EXPECTED)) {
    const eq = equationFor(byId.get(id))
    assert(eq && eq.text === text, `${id} 列式应为 ${text}，实际 ${eq?.text ?? 'null'}`)
    assert(eq.tokens.join(' ') === text, `${id} tokens 拼不出列式：${eq.tokens.join(' ')}`)
  }
  // 按 kind 分组计数：补数 9 / 拆数 12 / 凑百 1 / 口算 137
  const kinds = {}
  for (const id of hits) kinds[equationFor(byId.get(id)).kind] = (kinds[equationFor(byId.get(id)).kind] ?? 0) + 1
  assert(kinds.complement === 9, `补数应为 9 道，实际 ${kinds.complement ?? 0}`)
  assert(kinds.split === 12, `拆数应为 12 道，实际 ${kinds.split ?? 0}`)
  assert(kinds.hundred === 1, `凑百应为 1 道，实际 ${kinds.hundred ?? 0}`)
  assert(kinds.mental === 137, `口算应为 137 道，实际 ${kinds.mental ?? 0}`)
  // 0 重叠：规则④的 137 道无一命中规则①②③（kind 唯一即无重叠）
  const mentalIds = hits.filter((id) => equationFor(byId.get(id)).kind === 'mental')
  const overlap = mentalIds.filter((id) => ['split', 'complement', 'hundred'].includes(equationFor(byId.get(id)).kind))
  assert(overlap.length === 0, `重叠：${overlap.join(', ')}`)
  return `159 题全部命中：补数 9（PR-Q01–Q09）/ 拆数 12（PR-Q13–Q24）/ 凑百 1（M01-Q26）/ 口算 137（PR-Q25–Q60 36 + LD01–LD62 62 + M09-Q01–Q36 36 + M08-Q11/Q13/Q16 3），0 重叠`
})

await check('S2 列式逐题独立验算：算出的答案 == 正确选项', async () => {
  for (const [id, text] of Object.entries(EXPECTED)) {
    const q = byId.get(id)
    const ansM = /^(\d+)/.exec(String(q.options[q.answer]))
    assert(ansM, `${id} 正确答案无开头数字：${q.options[q.answer]}`)
    const ans = Number(ansM[1])
    assert(evalEquationText(text, ans), `${id} 列式 ${text} 验算 ≠ 正确答案 ${ans}`)
  }
  return '159/159 验算通过；验算失败保持原样的题：0 道'
})

await check('S3 其余 363 道一律不改（visual 不动），排除原因分组计数', async () => {
  const rest = ALL.filter((q) => !(q.id in EXPECTED))
  assert(rest.length === 363, `其余题应为 363 道，实际 ${rest.length}`)
  const bad = rest.filter((q) => equationFor(q) !== null).map((q) => q.id)
  assert(bad.length === 0, `不应改列式的题被命中：${bad.join(', ')}`)
  // 排除原因分组（与总协调员核实数字一致；分类顺序与核实口径相同）
  const RE_SO = /所以\s*(\d+)\s*(加|减)\s*(\d+)\s*等于\s*(\d+)/
  const groups = { nonNumbers: [], numbersNot2: [], hasQ: [], noSo: [], unitAns: [], other: [] }
  for (const q of rest) {
    const v = q.visual
    if (v.type !== 'numbers') groups.nonNumbers.push(q.id)
    else if (v.items.length !== 2) groups.numbersNot2.push(q.id)
    else if (v.items.some((x) => x.includes('？'))) groups.hasQ.push(q.id)
    else if (!RE_SO.test(q.explain ?? '')) groups.noSo.push(q.id)
    else if (!/^\d+$/.test(q.options[q.answer])) groups.unitAns.push(q.id)
    else groups.other.push(q.id)
  }
  assert(groups.nonNumbers.length === 322, `visual 非 numbers 型应为 322 道，实际 ${groups.nonNumbers.length}`)
  assert(groups.numbersNot2.length === 27, `numbers 非 2 个数应为 27 道，实际 ${groups.numbersNot2.length}`)
  assert(groups.hasQ.length === 1 && groups.hasQ[0] === 'M01-Q16', `含“？”应为 M01-Q16 1 道，实际 ${groups.hasQ.join(', ')}`)
  assert(groups.noSo.length === 13, `无“所以 a 加/减 b 等于 c”句应为 13 道，实际 ${groups.noSo.length}：${groups.noSo.join(', ')}`)
  assert(groups.unitAns.length === 0, `答案带单位应为 0 道（M08 三道已纳入规则④），实际 ${groups.unitAns.length}：${groups.unitAns.join(', ')}`)
  assert(groups.other.length === 0, `规则④正则命中但验算失败的题应为 0 道，实际 ${groups.other.join(', ')}`)
  // 岛题排除 360 道 + 练功房 PR-Q10–Q12 3 道 = 363 道
  const islandRest = rest.filter((q) => QUESTIONS.includes(q))
  const prRest = rest.filter((q) => PRACTICE_ROOM.includes(q))
  assert(islandRest.length === 360, `岛题排除应为 360 道，实际 ${islandRest.length}`)
  assert(prRest.length === 3, `练功房排除应为 3 道，实际 ${prRest.length}`)
  assert(groups.nonNumbers.filter((id) => islandRest.some((q) => q.id === id)).length === 319, '岛题 visual 非 numbers 型应为 319 道')
  // 重点排除项点名
  for (const id of ['PR-Q10', 'PR-Q11', 'PR-Q12', 'M01-Q16', 'M05-Q01', 'M09-Q39']) {
    assert(equationFor(byId.get(id)) === null, `${id} 应保持原样，实际被命中`)
  }
  // 规则④覆盖集全命中：阶梯补题 62 道、练功房第 3/4/5 组 36 道、M09-Q01–Q36 36 道
  const ladderHit = LADDER_DRILLS.filter((q) => equationFor(q) !== null)
  assert(ladderHit.length === 62, `阶梯补题 62 道应全命中规则④，实际命中 ${ladderHit.length}`)
  assert(ladderHit.every((q) => equationFor(q).kind === 'mental'), '阶梯补题命中应全为 mental')
  const pr345 = PRACTICE_ROOM.filter((q) => /^PR-Q(2[5-9]|[3-5][0-9]|60)$/.test(q.id))
  assert(pr345.length === 36, `练功房第 3/4/5 组应为 36 道，实际 ${pr345.length}`)
  assert(pr345.every((q) => equationFor(q)?.kind === 'mental'), '练功房第 3/4/5 组应全命中 mental')
  const m09 = QUESTIONS.filter((q) => /^M09-Q(0[1-9]|[12][0-9]|3[0-6])$/.test(q.id))
  assert(m09.length === 36, `M09-Q01–Q36 应为 36 道，实际 ${m09.length}`)
  assert(m09.every((q) => equationFor(q)?.kind === 'mental'), 'M09-Q01–Q36 应全命中 mental')
  const m09rest = QUESTIONS.filter((q) => q.module === 9 && !/^M09-Q(0[1-9]|[12][0-9]|3[0-6])$/.test(q.id))
  assert(m09rest.map((q) => q.id).join(',') === 'M09-Q37,M09-Q38,M09-Q39,M09-Q40', `M09 其余题应为 Q37–Q40，实际 ${m09rest.map((q) => q.id).join(', ')}`)
  assert(m09rest.every((q) => equationFor(q) === null), 'M09-Q37–Q40 应保持原样')
  return '363 道全返回 null：visual 非 numbers 322（岛 319 + PR-Q10–Q12 3）/ numbers 非 2 个数 27 / 含“？”1（M01-Q16）/ 无“所以 a 加/减 b 等于 c”句 13 / 答案带单位 0（M08-Q11/Q13/Q16 已纳入规则④）'
})

await check('S4 渲染接线与样式就位，朗读仍只读 story + question', async () => {
  assert(APP_SRC.includes("import { equationFor } from './data/equation'"), 'App.tsx 未引入 equationFor')
  assert(APP_SRC.includes('if (eq) return <EquationVisual eq={eq} qid={q.id} />'), 'VisualBody 未接 equationFor')
  assert((APP_SRC.match(/if \(eq\) return <EquationVisual eq=\{eq\} qid=\{q\.id\} \/>/g) || []).length === 2, 'numbers 与 sequence 两个分支都应接列式')
  assert(APP_SRC.includes('data-testid="visual-equation"'), '列式缺 data-testid')
  assert(APP_SRC.includes('aria-hidden="true"'), '列式应 aria-hidden（朗读不读列式）')
  assert(APP_SRC.includes('speakVoiceText(`${quizQ.story} ${quizQ.question}`'), 'toggleSpeak 应仍只读 story + question')
  assert(CSS_SRC.includes('.visual-equation {'), 'index.css 缺 .visual-equation')
  assert(CSS_SRC.includes('.visual-equation .eq-ask'), 'index.css 缺 .eq-ask 高亮')
  assert(CSS_SRC.includes('.visual-equation { font-size: 40px; }'), '宽屏下列式字号应为 40px（不小于 num-card）')
  assert(CSS_SRC.includes('.print-q .visual-equation'), '打印样式缺 .visual-equation')
  return 'App.tsx 两分支 + index.css 屏/宽屏/打印 + 朗读口径均就位'
})

// ================= 浏览器 =================
const ISLAND_KEY = 'number-logic-quest-progress-v1'
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const MOCK_VOICES = [
  { name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN' },
  { name: 'Google 普通话（中国大陆）', lang: 'zh_CN' },
]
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
      speak(u) { window.__spoken.push({ text: u.text }); setTimeout(() => { try { u.onend && u.onend(); } catch (e) {} }, 10); },
      cancel() {}, pause() {}, resume() {},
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
// 播种：指定岛题之前全部答对，使目标题成为该岛首道未答题（与 check-math-pick 同款）
function islandSeedFor(qid) {
  const q = byId.get(qid)
  const module = q.module
  const idx = QUESTIONS.filter((x) => x.module === module).findIndex((x) => x.id === qid)
  const answered = {}
  for (const x of QUESTIONS) {
    if (x.module < module || (x.module === module && QUESTIONS.filter((y) => y.module === module).findIndex((y) => y.id === x.id) < idx)) {
      answered[x.id] = { questionId: x.id, module: x.module, correct: true, answeredAt: new Date().toISOString() }
    }
  }
  const stars = {}
  for (const id of Object.keys(answered)) stars[id] = 1
  return {
    [ISLAND_KEY]: { answered, stars, lastPlayedAt: new Date().toISOString() },
    [PRACTICE_KEY]: { answered: {}, groups: { 1: { done: true }, 2: { done: true }, 3: { done: true }, 4: { done: true }, 5: { done: true } }, lastPlayedAt: new Date().toISOString() },
  }
}
function serve() {
  return new Promise((resolve) => {
    const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }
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

async function main() {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/index.html 不存在：请先 npm run build')
    process.exit(2)
  }
  const server = await serve()
  const port = server.address().port
  const base = `http://127.0.0.1:${port}/`
  const exe = findFirefox()
  const browser = await firefox.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
  console.log(`Firefox: ${exe ?? '(playwright 默认)'} @ 390px`)

  async function newPage(seed = {}) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await ctx.newPage()
    await page.addInitScript(mockInitScript())
    page.on('pageerror', (e) => console.log('  [pageerror]', e.message))
    if (Object.keys(seed).length > 0) {
      await page.goto(base, { waitUntil: 'domcontentloaded' })
      for (const [key, value] of Object.entries(seed)) {
        await page.evaluate(([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)), [key, value])
      }
      await page.goto(base, { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('.hero', { timeout: 5000 })
    }
    return { ctx, page }
  }
  async function gotoHome(page) {
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.hero', { timeout: 5000 })
  }
  async function currentQuestion(page) {
    const title = (await page.locator('.quiz-title').innerText()).trim()
    const question = (await page.locator('.quiz-question').innerText()).trim()
    const story = (await page.locator('.quiz-story').innerText()).trim()
    const matches = ALL.filter((q) => q.title === title && q.story === story && q.question === question)
    assert(matches.length === 1, `题干定位到 ${matches.length} 道题（标题=${title}）`)
    return matches[0]
  }
  async function clickOptionText(page, text) {
    await page.evaluate((t) => {
      const btns = [...document.querySelectorAll('.option')]
      const b = btns.find((x) => x.querySelector('.option-art-label')?.textContent.trim() === t)
        ?? btns.find((x) => x.textContent.trim().replace(/^[🐰🐶🐱🐼]/u, '') === t)
      if (!b) throw new Error('找不到选项: ' + t)
      b.click()
    }, text)
    await sleep(150)
  }
  async function spokenCount(page) {
    return page.evaluate(() => window.__spoken.length)
  }
  async function waitSpoken(page, before, n, timeout = 20000) {
    await page.waitForFunction((x) => window.__spoken.length >= x, before + n, { timeout })
    return page.evaluate((x) => window.__spoken.slice(x).map((s) => s.text), before)
  }
  async function pageErrors(page) {
    return page.evaluate(() => window.__pageErrors ?? [])
  }
  async function equationText(page) {
    const els = await page.locator('[data-testid="visual-equation"]').all()
    if (els.length === 0) return null
    assert(els.length === 1, `列式应恰好 1 个，实际 ${els.length}`)
    return page.evaluate(() =>
      [...document.querySelectorAll('.visual-equation .eq-token')].map((el) => el.textContent.trim()).join(' '),
    )
  }
  async function numCardTexts(page) {
    return page.locator('.num-card').allInnerTexts()
  }
  async function noOverflow(page, where) {
    const m = await page.evaluate(() => {
      const doc = document.documentElement.scrollWidth
      const el = document.querySelector('.visual-equation')
      const r = el ? el.getBoundingClientRect() : null
      return { doc, eq: r ? { left: Math.round(r.left), right: Math.round(r.right) } : null }
    })
    assert(m.doc <= 391, `${where} 横向溢出：scrollWidth=${m.doc}`)
    if (m.eq) assert(m.eq.left >= -1 && m.eq.right <= 391, `${where} 列式溢出：${JSON.stringify(m.eq)}`)
  }
  async function openPracticeGroup(page, name) {
    await gotoHome(page)
    await page.locator('[data-testid="nav-practice"]').click()
    await page.waitForSelector('.module-grid', { timeout: 5000 })
    await page.locator('.module-card', { hasText: name }).first().click()
    await page.waitForSelector('.quiz-title', { timeout: 5000 })
  }
  async function openIslandQuestion(page, qid) {
    await gotoHome(page)
    const q = byId.get(qid)
    await page.locator(`[data-testid="island-card"][data-module="${q.module}"]`).click()
    await page.waitForSelector('.quiz-title', { timeout: 5000 })
    const cur = await currentQuestion(page)
    assert(cur.id === qid, `应打开 ${qid}，实际 ${cur.id}`)
    return cur
  }
  async function nextQuestion(page) {
    // “下一题”已搬进结果弹框（2026-12-10），不在 .quiz-side 里
    await page.locator('[data-testid="result-dialog-next"]').click()
    await page.waitForSelector('.quiz-title', { timeout: 5000 })
    await sleep(150)
  }

  await check('B1 练功房第 1 组首题 PR-Q01：列式 1 + ? = 10，不读列式', async () => {
    const { ctx, page } = await newPage()
    try {
      await openPracticeGroup(page, '补数对')
      const q = await currentQuestion(page)
      assert(q.id === 'PR-Q01', `第 1 组首题应为 PR-Q01，实际 ${q.id}`)
      assert((await equationText(page)) === '1 + ? = 10', `列式不符：${await equationText(page)}`)
      assert((await numCardTexts(page)).length === 0, '列式题不应再有数字卡片')
      await noOverflow(page, 'PR-Q01')
      const before = await spokenCount(page)
      await page.locator('[data-testid="speak-question"]').click()
      const spoken = await waitSpoken(page, before, 1)
      assert(spoken.length === 1 && spoken[0] === `${q.story} ${q.question}`, `听一听应只读 story + question，实际：${JSON.stringify(spoken)}`)
      assert(!spoken[0].includes('1 +'), '听一听不应读出列式')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return '列式 1 + ? = 10，听一听只读 story + question'
    } finally { await ctx.close() }
  })

  await check('B2 练功房第 2 组 PR-Q13→Q14：列式 8 - 3 = ? / 9 - 4 = ?', async () => {
    const { ctx, page } = await newPage()
    try {
      await openPracticeGroup(page, '拆数')
      let q = await currentQuestion(page)
      assert(q.id === 'PR-Q13', `第 2 组首题应为 PR-Q13，实际 ${q.id}`)
      assert((await equationText(page)) === '8 - 3 = ?', `PR-Q13 列式不符：${await equationText(page)}`)
      await noOverflow(page, 'PR-Q13')
      await clickOptionText(page, q.options[q.answer])
      await page.waitForSelector('.correct-box', { timeout: 5000 })
      await nextQuestion(page)
      q = await currentQuestion(page)
      assert(q.id === 'PR-Q14', `第 2 题应为 PR-Q14（John 截图题），实际 ${q.id}`)
      assert((await equationText(page)) === '9 - 4 = ?', `PR-Q14 列式不符：${await equationText(page)}`)
      assert((await numCardTexts(page)).length === 0, '列式题不应再有数字卡片')
      await noOverflow(page, 'PR-Q14')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'PR-Q13 8 - 3 = ?，PR-Q14 9 - 4 = ?（截图题）'
    } finally { await ctx.close() }
  })

  await check('B3 练功房第 3 组首题 PR-Q25（口算题，规则④）：列式 9 + 5 = ?，不读列式', async () => {
    const { ctx, page } = await newPage()
    try {
      await openPracticeGroup(page, '凑十口算')
      const q = await currentQuestion(page)
      assert(q.id === 'PR-Q25', `第 3 组首题应为 PR-Q25，实际 ${q.id}`)
      assert((await equationText(page)) === '9 + 5 = ?', `PR-Q25 列式不符：${await equationText(page)}`)
      assert((await numCardTexts(page)).length === 0, '列式题不应再有数字卡片')
      await noOverflow(page, 'PR-Q25')
      // 三步引导题（设计 §5）：进题自动读第 ① 步提示 1 段；等它落袋后再取 before，
      // 再点“听一听”，应读 3 段 [story, question, 第 ① 步提示]，仍不读列式。
      await page.waitForFunction(() => window.__spoken.length >= 1, null, { timeout: 5000 })
      const before = await spokenCount(page)
      await page.locator('[data-testid="speak-question"]').click()
      const spoken = await waitSpoken(page, before, 3)
      assert(spoken.length === 3, `听一听应读 3 段，实际 ${spoken.length} 段：${JSON.stringify(spoken)}`)
      assert(
        spoken[0] === q.story && spoken[1] === q.question && spoken[2] === '9 还差几个到 10？',
        `听一听应读 story + question + 第 ① 步提示，实际：${JSON.stringify(spoken)}`,
      )
      assert(!spoken.join('').includes('9 +'), '听一听不应读出列式')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'PR-Q25 列式 9 + 5 = ?，听一听读 story + question + 第 ① 步提示，不读列式'
    } finally { await ctx.close() }
  })

  await check('B4 岛题 M01-Q26（凑百拆分）：列式 60 + ? = 100', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M01-Q26'))
    try {
      await openIslandQuestion(page, 'M01-Q26')
      assert((await equationText(page)) === '60 + ? = 100', `列式不符：${await equationText(page)}`)
      assert((await numCardTexts(page)).length === 0, '列式题不应再有数字卡片')
      await noOverflow(page, 'M01-Q26')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return '列式 60 + ? = 100'
    } finally { await ctx.close() }
  })

  await check('B5 岛题 M09-Q33（规则④用末句推导）：列式 71 - 28 = ?', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M09-Q33'))
    try {
      await openIslandQuestion(page, 'M09-Q33')
      assert((await equationText(page)) === '71 - 28 = ?', `M09-Q33 列式不符：${await equationText(page)}`)
      assert((await numCardTexts(page)).length === 0, '列式题不应再有数字卡片')
      await noOverflow(page, 'M09-Q33')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'M09-Q33 列式 71 - 28 = ?（末句“所以 71 减 28 等于 43”）'
    } finally { await ctx.close() }
  })

  await check('B6 岛题 M09-Q01（M09 首题，规则④）：列式 43 + 5 = ?', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M09-Q01'))
    try {
      await openIslandQuestion(page, 'M09-Q01')
      assert((await equationText(page)) === '43 + 5 = ?', `M09-Q01 列式不符：${await equationText(page)}`)
      assert((await numCardTexts(page)).length === 0, '列式题不应再有数字卡片')
      await noOverflow(page, 'M09-Q01')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'M09-Q01 列式 43 + 5 = ?'
    } finally { await ctx.close() }
  })

  await check('B7 岛题 M08-Q11（答案选项带单位）：列式 8 + 6 = ?，单位留选项', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M08-Q11'))
    try {
      await openIslandQuestion(page, 'M08-Q11')
      assert((await equationText(page)) === '8 + 6 = ?', `列式不符：${await equationText(page)}`)
      assert((await numCardTexts(page)).length === 0, '列式题不应再有数字卡片')
      await noOverflow(page, 'M08-Q11')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'M08-Q11 列式 8 + 6 = ?（答案选项“14 个”取数 14）'
    } finally { await ctx.close() }
  })

  await browser.close()
  server.close()
}

await main()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} 通过${failed.length ? `，失败：${failed.map((r) => r.name).join('；')}` : '，全部通过'}`)
if (failed.length) process.exit(1)
