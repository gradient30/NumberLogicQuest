// 练功房自查：node scripts/check-practice-room.mjs（校验 src/data/practiceRoom.ts）
// 仿照 check-difficulty-sample-m09.mjs，规则按练功房调整：
// 60 题（五组各 12 题），id PR-Q01…PR-Q60，module 0；星级 L1=17 / L2=24 / L3=19；
// 故事恰好 1 句；讲解含“因为…所以…”；提示不泄露答案；禁用词 0 处；
// 全部数字 ≤100；讲解中每个等式逐题验算；数字答案须在讲解中出现为某道“等于”结果，
// 第 3/4/5 组（口算题）讲解最后一个“等于”须等于正确选项；
// 第 1 组前 5 题提示含凑十歌，文件头注释含完整凑十歌；题干不含裸算式。
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const file = path.join(dir, '..', 'src', 'data', 'practiceRoom.ts')
const src = readFileSync(file, 'utf8')
const errors = []
const stripTs = (s) =>
  s
    .replace(/import type[^\n]*\n/g, '')
    .replace(/\/\/[^\n]*\n/g, '')
    .replace(/export const (PRACTICE_ROOM): Question\[\] =/, 'const $1 =')
    .replace(/: Question/g, '')
const qs = new Function(`${stripTs(src)}; return PRACTICE_ROOM`)()
const BANNED = ['小小数学家', '太棒', '答对', '真聪明', '真棒', '好厉害', '哇', '小小探险家', '亮晶晶']

if (!Array.isArray(qs) || qs.length !== 60) errors.push(`应为 60 题，实际 ${qs?.length}`)
// 凑十歌：文件头注释与第 1 组提示
if (!/一凑九，二凑八，三凑七来四凑六，五五相凑就满十/.test(src)) {
  errors.push('文件头注释缺少完整凑十歌')
}
const levels = { 1: 0, 2: 0, 3: 0 }
let eqChecked = 0
qs.forEach((q, i) => {
  const tag = `PR-Q${String(i + 1).padStart(2, '0')}`
  if (q.id !== tag) errors.push(`${tag}: id 应为 ${tag}，实际 ${q.id}`)
  if (q.module !== 0) errors.push(`${tag}: module 应为 0，实际 ${q.module}`)
  levels[q.level] = (levels[q.level] || 0) + 1
  for (const f of ['title', 'story', 'question', 'hint', 'explain', 'skill']) {
    if (!q[f] || typeof q[f] !== 'string') errors.push(`${tag}: 字段 ${f} 缺失`)
  }
  if (!q.visual || typeof q.visual !== 'object') errors.push(`${tag}: visual 缺失`)
  if (!Array.isArray(q.options) || q.options.length < 3 || q.options.length > 4) {
    errors.push(`${tag}: options 应为 3-4 个`)
  } else {
    if (new Set(q.options).size !== q.options.length) errors.push(`${tag}: options 有重复`)
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) {
      errors.push(`${tag}: answer 下标非法`)
    }
  }
  // 组内星级：第 1 组为 5/4/3（5 对补数各需 1 道初见题），第 2/3/4 组各 4/4/4，
  // 第 5 组为 0/8/4（前 4 题 ★2、后 2 题 ★3，各半组内相同）
  const group = Math.floor(i / 12) + 1
  const posInGroup = (i % 12) + 1
  let expectLevel
  if (group === 1) expectLevel = posInGroup <= 5 ? 1 : posInGroup <= 9 ? 2 : 3
  else if (group === 5) expectLevel = posInGroup <= 4 || (posInGroup >= 7 && posInGroup <= 10) ? 2 : 3
  else expectLevel = posInGroup <= 4 ? 1 : posInGroup <= 8 ? 2 : 3
  if (q.level !== expectLevel) errors.push(`${tag}: 第 ${group} 组第 ${posInGroup} 题 level 应为 ${expectLevel}，实际 ${q.level}`)
  // 故事恰好 1 句
  const sentences = (q.story || '').split(/[。！？]/).filter((s) => s.trim()).length
  if (sentences !== 1) errors.push(`${tag}: story 应为 1 句，实际 ${sentences} 句`)
  // 讲解含因为…所以…
  if (!/因为/.test(q.explain || '') || !/所以/.test(q.explain || '')) {
    errors.push(`${tag}: explain 缺少“因为…所以…”`)
  }
  // 禁用词（题干/提示/讲解/标题/技能/故事）
  for (const f of ['title', 'story', 'question', 'hint', 'explain', 'skill']) {
    for (const w of BANNED) {
      if ((q[f] || '').includes(w)) errors.push(`${tag}: ${f} 含禁用词“${w}”`)
    }
  }
  // 全部数字 ≤100
  const nums = ((q.story || '') + ' ' + (q.question || '') + ' ' + (q.explain || '') + ' ' + (q.options || []).join(' '))
    .match(/\d+/g) || []
  for (const n of nums) if (Number(n) > 100) errors.push(`${tag}: 数字 ${n} 超过 100`)
  // 提示不泄露答案（按词界匹配）
  const ansText = q.options?.[q.answer] || ''
  if (ansText) {
    const esc = ansText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`(?<!\\d)${esc}(?!\\d)`).test(q.hint || '')) {
      errors.push(`${tag}: hint 泄露正确答案 ${ansText}`)
    }
  }
  // 题干不含裸算式
  if (/(\d+)\s*[+-]\s*(\d+)\s*=\s*？/.test(q.question || '')) errors.push(`${tag}: 题干含裸算式`)
  // 第 1 组前 5 题提示含凑十歌
  if (i < 5 && !/凑十歌/.test(q.hint || '')) errors.push(`${tag}: 第 1 组前 5 题 hint 应含凑十歌`)
  // 选项形态：第 10–12 题为数对，其余为纯数字
  const isPairQ = i >= 9 && i < 12
  if (!isPairQ && q.options?.some((o) => !/^\d+$/.test(o))) errors.push(`${tag}: options 应为纯数字`)
  if (isPairQ && q.options?.some((o) => !/^\d+ 和 \d+$/.test(o))) errors.push(`${tag}: options 应为“X 和 Y”数对`)
  // 讲解等式逐题验算
  const ex = q.explain || ''
  const checkEq = (a, b, c, op, label) => {
    eqChecked++
    const got = op === '+' ? a + b : a - b
    if (got !== c) errors.push(`${tag}: ${label} ${a}${op === '+' ? '+' : '-'}${b}=${c}，应为 ${got}`)
  }
  for (const m of ex.matchAll(/(\d+)\s*加\s*(\d+)\s*等于\s*(\d+)/g)) checkEq(+m[1], +m[2], +m[3], '+', '加法')
  for (const m of ex.matchAll(/(\d+)\s*减\s*(\d+)\s*等于\s*(\d+)/g)) checkEq(+m[1], +m[2], +m[3], '-', '减法')
  // 答案与讲解末尾等式的对应关系
  const lasts = [...ex.matchAll(/等于\s*(\d+)/g)]
  if (lasts.length === 0) {
    errors.push(`${tag}: explain 里找不到“等于”`)
  } else if (/^\d+$/.test(ansText)) {
    const results = lasts.map((m) => Number(m[1]))
    if (!results.includes(Number(ansText))) {
      errors.push(`${tag}: 讲解中没有“等于 ${ansText}”，答案未在讲解等式中出现`)
    }
    if (i >= 24) {
      // 第 3/4/5 组为口算题：讲解最后一个“等于”须等于正确选项
      const last = results[results.length - 1]
      if (last !== Number(ansText)) errors.push(`${tag}: 讲解末尾等于 ${last}，但正确选项是 ${ansText}`)
    }
  } else if (isPairQ) {
    if (!/等于\s*10/.test(ex)) errors.push(`${tag}: 数对题讲解应含“等于 10”`)
    if (!ex.includes(ansText)) errors.push(`${tag}: 讲解未提及正确数对 ${ansText}`)
  }
})

console.log(`题数: ${qs.length}（L1=${levels[1]} L2=${levels[2]} L3=${levels[3]}，目标 17/24/19）`)
console.log(`等式验算: ${eqChecked} 道`)
if (levels[1] !== 17 || levels[2] !== 24 || levels[3] !== 19) {
  errors.push(`难度分布应为 L1=17 L2=24 L3=19，实际 L1=${levels[1]} L2=${levels[2]} L3=${levels[3]}`)
}
// 结果弹框（2026-12-10，静态断言）：练功房答错框有队尾重练小字、无重来按钮；
// 弹框 testid 与 ResultDialog 就位。
const appSrc = readFileSync(path.join(dir, '..', 'src', 'App.tsx'), 'utf8')
if (!appSrc.includes('这道题会回到组末再练一次')) errors.push('练功房答错弹框缺“这道题会回到组末再练一次”小字')
if (!appSrc.includes('ResultDialog')) errors.push('App.tsx 缺 ResultDialog 组件')
for (const t of ['result-dialog', 'result-dialog-title', 'result-dialog-body', 'result-dialog-next', 'result-dialog-retry', 'result-dialog-back', 'result-dialog-listen']) {
  if (!appSrc.includes(`data-testid="${t}"`)) errors.push(`App.tsx 缺弹框 testid ${t}`)
}
if (errors.length) {
  console.log(`\n❌ 发现 ${errors.length} 个错误:`)
  errors.forEach((e) => console.log(' - ' + e))
  process.exit(1)
} else {
  console.log('\n✅ 练功房内容稿全部检查通过（结构/星级/单句情景/无禁用词/数字≤100/等式逐题验算/提示不泄露/凑十歌就位＋结果弹框静态断言）')
}
