// 题库自查脚本：node scripts/verify-questions.mjs
// 检查：总数/分模块数、id 连续、难度分布、answer 下标合法、options 不重复、
// sequence 只有一个 '？'、story 恰好 1 句、explain 含“因为…所以…”、
// hint 不含正确答案原文（中文数字泄露靠人工逐题核对）。
// grid 格子表（2026-11-30 新增）：rows 非空矩形、每格非空字符串、
// start 为 null 或界内 [行,列]、起点格为 🧭；移动题做路径验算
// （从 story 解析“向×走 N 格”与“向右/左转＋向前走 N 格”，逐步走，
// 落点 emoji 须与答案选项的 emoji 一致，或落点行列须与“第 X 行第 Y 列”
// 答案一致）；其余 grid 题只做矩形与 start 校验。
// 2026-12-01 扩题到 400 题：每模块 40 题（Q01-Q40）。
// 难度分布按模块查表（2026-12-01 审计后星级修正；2026-12-02 P0/P1 修复后 M02、M05 微调；
// 2026-12-03 难度上调修稿后重定星级）：
// M01 L1=14 L2=15 L3=11；M02 L1=14 L2=15 L3=11；M03 L1=13 L2=16 L3=11；
// M04 L1=13 L2=15 L3=12；M05 L1=13 L2=15 L3=12；M06 L1=11 L2=17 L3=12；
// M07 L1=10 L2=20 L3=10；M08 L1=16 L2=12 L3=12；M09 L1=12 L2=16 L3=12；
// M10 L1=12 L2=15 L3=13；总量 L1=128 L2=156 L3=116。
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data')
const errors = []
const warnings = []
let total = 0
const perModule = {}
// 每模块期望难度分布 [L1, L2, L3]（星级按题目内容定，位置不再决定星级）
const EXPECTED_LEVELS = {
  1: [14, 15, 11],
  2: [14, 15, 11],
  3: [13, 16, 11],
  4: [13, 15, 12],
  5: [13, 15, 12],
  6: [11, 17, 12],
  7: [10, 20, 10],
  8: [16, 12, 12],
  9: [12, 16, 12],
  10: [12, 15, 13],
}
const totalLevels = { 1: 0, 2: 0, 3: 0 }

// 方向 → [行增量, 列增量]：行从上往下数，向上行号减小
const DIRS = { 右: [0, 1], 左: [0, -1], 上: [-1, 0], 下: [1, 0] }
// 旋转题（如 M02-Q33）硬校验 id：含“向右/左转＋向前走”指令
const ROTATE_CHECK_IDS = new Set(['M02-Q33'])
const CN_NUM = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5 }
const toNum = (s) => (CN_NUM[s] !== undefined ? CN_NUM[s] : Number(s))
// 沿 story 里的移动指令走格子：支持“向×走 N 格”（N 为数字或一二两三四五）
// 与“向右/左转＋向前走 N 格”（需 story 写明初始朝向“面朝×”）。
// 返回 {r, c} 落点、{out:true} 出界，或 null（无可解析指令）。
function walkGrid(rows, start, story) {
  const cols = rows[0].length
  let [r, c] = start
  let facing = null
  const faceMatch = /面朝(上|下|左|右)/.exec(story || '')
  if (faceMatch) facing = faceMatch[1]
  const re = /向右转|向左转|向(右|左|上|下)走\s*([一二两三四五\d])\s*格|向前走\s*([一二两三四五\d])\s*格/g
  let steps = 0
  for (const m of (story || '').matchAll(re)) {
    if (m[0] === '向右转' || m[0] === '向左转') {
      if (!facing) return null
      const order = ['上', '右', '下', '左']
      let fi = order.indexOf(facing)
      fi = (fi + (m[0] === '向右转' ? 1 : 3)) % 4
      facing = order[fi]
      continue
    }
    steps++
    let dir
    if (m[1]) dir = m[1]
    else if (m[3] !== undefined) {
      if (!facing) return null
      dir = facing
    } else continue
    const n = toNum(m[2] ?? m[3])
    const [dr, dc] = DIRS[dir]
    for (let k = 0; k < n; k++) {
      r += dr
      c += dc
      if (r < 0 || r >= rows.length || c < 0 || c >= cols) return { out: true, r, c }
    }
  }
  if (steps === 0) return null
  return { r, c }
}
// 去掉变体选择符 U+FE0F（如 ⛰️ 与 ⛰ 视为同一 emoji），用于落点比对
const stripVS = (s) => String(s).replace(/\uFE0F/g, '')

function stripTs(src) {
  return src
    .replace(/import type[^\n]*\n/g, '')
    .replace(/export const (M\d+): Question\[\] =/, 'const $1 =')
    .replace(/: Question/g, '')
}

for (const f of readdirSync(dir).filter((x) => /^m\d{2}\.ts$/.test(x))) {
  const mod = Number(f.slice(1, 3))
  const src = stripTs(readFileSync(path.join(dir, f), 'utf8'))
  const name = 'M' + String(mod).padStart(2, '0')
  const fn = new Function(`${src}; return ${name}`)
  let qs
  try {
    qs = fn()
  } catch (e) {
    errors.push(`${f}: 解析失败 ${e.message}`)
    continue
  }
  if (!Array.isArray(qs)) { errors.push(`${f}: 未导出数组`); continue }
  perModule[mod] = qs.length
  total += qs.length
  const levels = { 1: 0, 2: 0, 3: 0 }
  qs.forEach((q, i) => {
    const tag = `${f} #${i + 1} (${q.id || '无id'})`
    const expectId = `M${String(mod).padStart(2, '0')}-Q${String(i + 1).padStart(2, '0')}`
    if (q.id !== expectId) errors.push(`${tag}: id 应为 ${expectId}`)
    if (q.module !== mod) errors.push(`${tag}: module 应为 ${mod}`)
    // 难度分布按模块查表校验（见文件头 EXPECTED_LEVELS）：位置不再决定星级
    levels[q.level] = (levels[q.level] || 0) + 1
    if (!q.title || !q.story || !q.question || !q.hint || !q.explain || !q.skill) {
      errors.push(`${tag}: 字段缺失`)
    }
    if (!Array.isArray(q.options) || q.options.length < 3 || q.options.length > 4) {
      errors.push(`${tag}: options 应为 3-4 个`)
    } else {
      if (new Set(q.options).size !== q.options.length) errors.push(`${tag}: options 有重复`)
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) {
        errors.push(`${tag}: answer 下标非法`)
      }
    }
    // 加减法验算：只在选项全为纯数字时校验（钱币/比较类题的算式嵌在
    // 文字题干里、选项是文字时不适用此规则，改为人工抽查）。
    const allNumeric = q.options.every((o) => /^\d+$/.test(o))
    const m = /(\d+)\s*([+-])\s*(\d+)\s*=\s*？/.exec(q.question || '')
    if (m && allNumeric) {
      const a = Number(m[1]), b = Number(m[3])
      const expect = m[2] === '+' ? a + b : a - b
      const got = Number(q.options?.[q.answer])
      if (got !== expect) errors.push(`${tag}: 算式 ${a}${m[2]}${b}=${expect}，但答案选项是 ${q.options?.[q.answer]}`)
    }
    // 注意（2026-11-30 重设计后）：旧的模块 1 数数校验、模块 4/5 图示
    // 物品数校验已删除——新题库没有纯数数题，加减全部藏在故事里，
    // visual 里的 emoji 是情景图示而非计数对象，不能按个数校验。
    // sequence 的 '？' 可以是 0–3 个：多空填数题（如中间少两个数、从 7 数 3 级）
    // 用 2–3 个 '？'；0 个 '？' 只允许预测第几项的题（问题含“第”，如“第十次拍几下”）
    if (q.visual?.type === 'sequence') {
      const n = q.visual.items.filter((x) => x === '？').length
      if (n > 3) errors.push(`${tag}: sequence 有 ${n} 个 '？'，最多 3 个`)
      if (n === 0 && !/第/.test(q.question || '')) errors.push(`${tag}: sequence 没有 '？'，问题里也没有“第”，无待求项`)
    }
    // grid 格子表校验（2026-11-30 新增，M02 的 6 道格子题改用 grid）。
    // 注意：grid 题没有 items 字段，原先针对 items 的检查（如 sequence）
    // 只在对应 type 下触发，不会因缺少 items 误报。
    if (q.visual?.type === 'grid') {
      const rows = q.visual.rows
      const start = q.visual.start
      let cols = 0
      let rectOk = false
      if (!Array.isArray(rows) || rows.length === 0) {
        errors.push(`${tag}: grid rows 应为非空二维数组`)
      } else {
        cols = Array.isArray(rows[0]) ? rows[0].length : 0
        rectOk = cols > 0
        if (cols === 0) errors.push(`${tag}: grid 第一行不能为空`)
        rows.forEach((row, ri) => {
          if (!Array.isArray(row) || row.length === 0) {
            errors.push(`${tag}: grid 第 ${ri + 1} 行为空`)
            rectOk = false
          } else if (row.length !== cols) {
            errors.push(`${tag}: grid 第 ${ri + 1} 行有 ${row.length} 格，与第一行 ${cols} 格不等长`)
            rectOk = false
          } else {
            row.forEach((cell, ci) => {
              if (typeof cell !== 'string' || !cell.trim()) {
                errors.push(`${tag}: grid [${ri}][${ci}] 格内容为空`)
                rectOk = false
              }
            })
          }
        })
      }
      // start：null（行列定位题）或界内 [行,列]（移动题），行列从 0 起
      const startInBounds = Array.isArray(start) && start.length === 2 &&
        Number.isInteger(start[0]) && Number.isInteger(start[1]) &&
        rectOk && start[0] >= 0 && start[0] < rows.length && start[1] >= 0 && start[1] < cols
      if (start !== null && start !== undefined && !startInBounds) {
        errors.push(`${tag}: grid start 应为 null 或界内 [行,列]，实际 ${JSON.stringify(start)}`)
      }
      if (start === undefined) errors.push(`${tag}: grid 缺少 start 字段（应为 null 或 [行,列]）`)
      // 起点格内容应为 🧭（起点标记格）
      if (startInBounds && stripVS(rows[start[0]][start[1]]) !== '🧭') {
        errors.push(`${tag}: grid 起点格 [${start[0]}][${start[1]}] 应为 🧭，实际 ${rows[start[0]][start[1]]}`)
      }
      // 路径验算：所有带起点且 story 写明移动指令的 grid 题。
      // 路线题（story 含“路线”）三条路线各有指令，不做顺序行走，人工核对；
      // 行列定位题（start 为 null）无移动，不验算。
      const hardCheck = ['M02-Q04', 'M02-Q08', 'M02-Q10', 'M02-Q33'].includes(q.id)
      if (start !== null && start !== undefined && !(q.story || '').includes('路线')) {
        if (!startInBounds) {
          errors.push(`${tag}: 路径验算需要合法的 start，实际 ${JSON.stringify(start)}`)
        } else {
          const walk = walkGrid(rows, start, q.story)
          if (walk === null) {
            if (hardCheck) errors.push(`${tag}: story 里解析不到移动指令`)
          } else if (walk.out) {
            errors.push(`${tag}: 按 story 指令从起点走会出界`)
          } else {
            const ansOpt = q.options?.[q.answer] || ''
            // 去掉中文/字母/空格/数字后剩 emoji（数字也要去掉，否则“第1行第4列”会被误读为 emoji“14”）
            const ansEmoji = stripVS(ansOpt.replace(/[\u4e00-\u9fff\sa-zA-Z0-9]/g, ''))
            const rc = /第(\d+)行第(\d+)列/.exec(ansOpt)
            if (ansEmoji) {
              const cellEmoji = stripVS(rows[walk.r][walk.c])
              if (cellEmoji !== ansEmoji) {
                errors.push(`${tag}: 路径落点 [${walk.r}][${walk.c}] 是 ${rows[walk.r][walk.c]}，与答案选项 ${ansOpt} 不符`)
              }
            } else if (rc) {
              if (walk.r + 1 !== Number(rc[1]) || walk.c + 1 !== Number(rc[2])) {
                errors.push(`${tag}: 路径落点为第 ${walk.r + 1} 行第 ${walk.c + 1} 列，与答案选项 ${ansOpt} 不符`)
              }
            } else if (hardCheck) {
              errors.push(`${tag}: 答案选项 ${ansOpt} 里解析不到 emoji 或行列，无法比对落点`)
            }
          }
        }
      }
    }
    // 新题硬要求：story 恰好 1 句（2026-12-03 难度上调新标准）、explain 含“因为…所以…”、hint 不含答案
    const storySentences = (q.story || '').split(/[。！？]/).filter((s) => s.trim()).length
    if (storySentences !== 1) errors.push(`${tag}: story 应为 1 句，实际 ${storySentences} 句`)
    if (!/因为/.test(q.explain || '') || !/所以/.test(q.explain || '')) errors.push(`${tag}: explain 缺少“因为…所以…”推理链`)
    // hint 泄露检查：答案原文出现在 hint 里即报错；但数字答案须按词界匹配，
    // 否则“6”会误命中“16 颗”里的 6、“2 颗”会误命中“12 颗”里的 2 颗
    const ansText = q.options?.[q.answer] || ''
    if (ansText) {
      const escRe = ansText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      if (new RegExp(`(?<!\\d)${escRe}(?!\\d)`).test(q.hint || '')) {
        errors.push(`${tag}: hint 疑似泄露正确答案选项`)
      }
    }
    if (/以上都对|以上都不对/.test((q.options || []).join(''))) errors.push(`${tag}: 选项含“以上都对/不对”`)
  })
  const lv = `L1=${levels[1] || 0} L2=${levels[2] || 0} L3=${levels[3] || 0}`
  if (qs.length !== 40) errors.push(`${f}: 应为 40 题，实际 ${qs.length} 题`)
  const exp = EXPECTED_LEVELS[mod]
  if (levels[1] !== exp[0] || levels[2] !== exp[1] || levels[3] !== exp[2]) errors.push(`${f}: 难度分布应为 L1=${exp[0]} L2=${exp[1]} L3=${exp[2]}，实际 ${lv}`)
  totalLevels[1] += levels[1] || 0
  totalLevels[2] += levels[2] || 0
  totalLevels[3] += levels[3] || 0
  console.log(`${f}: ${qs.length} 题 (${lv})`)
}

console.log(`\n总数: ${total} 题（目标 400）`)
console.log('分模块:', JSON.stringify(perModule))
if (total !== 400) errors.push(`总数 ${total} ≠ 400`)

// ---------- 阶梯补题 62 道（设计稿 §2.2）：直接 import，不走岛题的模块循环 ----------
// 补题形状与岛题不同：id LD01–LD62、module 0、level 为关卡名（'L2加' 等，
// LadderDrill extends Omit<Question,'level'>）；星级映射在 App 接线时做
// （L2/L3≈1 星、L4≈2 星、L7≈2 星、L10≈3 星），本脚本只核对题面与分解图。
const { LADDER_DRILLS } = await import('../src/data/ladderDrills.ts')
const { tryDeriveDrillDiagram } = await import('../src/components/bondDiagram.ts')
const DRILL_LEVEL_TO_ID = {
  'L2加': 'L2A', 'L3减': 'L3S', 'L4加': 'L4A', 'L4减': 'L4S',
  'L7加': 'L7A', 'L7减': 'L7S', 'L10加': 'L10A', 'L10减': 'L10S',
}
const EXPECTED_DRILLS = { 'L2加': 10, 'L3减': 10, 'L4加': 10, 'L4减': 10, 'L7加': 4, 'L7减': 6, 'L10加': 6, 'L10减': 6 }
let drillsTotal = 0
const drillCounts = {}
if (!Array.isArray(LADDER_DRILLS) || LADDER_DRILLS.length !== 62) {
  errors.push(`补题应为 62 道，实际 ${LADDER_DRILLS?.length}`)
} else {
  LADDER_DRILLS.forEach((q, i) => {
    const tag = `ladderDrills #${i + 1} (${q.id || '无id'})`
    const expectId = `LD${String(i + 1).padStart(2, '0')}`
    if (q.id !== expectId) errors.push(`${tag}: id 应为 ${expectId}`)
    if (q.module !== 0) errors.push(`${tag}: module 应为 0，实际 ${q.module}`)
    if (!EXPECTED_DRILLS[q.level]) errors.push(`${tag}: level 应为 8 个关卡名之一，实际 ${q.level}`)
    drillCounts[q.level] = (drillCounts[q.level] || 0) + 1
    drillsTotal++
    for (const f of ['title', 'story', 'question', 'hint', 'explain', 'skill']) {
      if (!q[f] || typeof q[f] !== 'string') errors.push(`${tag}: 字段 ${f} 缺失`)
    }
    if (!Array.isArray(q.options) || q.options.length !== 3) errors.push(`${tag}: options 应为 3 个`)
    else {
      if (new Set(q.options).size !== q.options.length) errors.push(`${tag}: options 有重复`)
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= 3) errors.push(`${tag}: answer 下标非法`)
    }
    const storySentences = (q.story || '').split(/[。！？]/).filter((s) => s.trim()).length
    if (storySentences !== 1) errors.push(`${tag}: story 应为 1 句，实际 ${storySentences} 句`)
    if (!/因为/.test(q.explain || '') || !/所以/.test(q.explain || '')) errors.push(`${tag}: explain 缺少“因为…所以…”推理链`)
    const nums = ((q.story || '') + ' ' + (q.question || '') + ' ' + (q.explain || '') + ' ' + (q.options || []).join(' ')).match(/\d+/g) || []
    for (const n of nums) if (Number(n) > 100) errors.push(`${tag}: 数字 ${n} 超过 100`)
    const ansText = q.options?.[q.answer] || ''
    if (ansText) {
      const escRe = ansText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      if (new RegExp(`(?<!\\d)${escRe}(?!\\d)`).test(q.hint || '')) errors.push(`${tag}: hint 疑似泄露正确答案选项`)
    }
    // 核心等式验算：explain 最后一个“A 加/减 B 等于 C”须成立且等于正确答案
    const eqs = [...(q.explain || '').matchAll(/(\d+)\s*(加|减)\s*(\d+)\s*等于\s*(\d+)/g)]
    if (eqs.length === 0) errors.push(`${tag}: explain 里没有核心等式`)
    else {
      const m = eqs[eqs.length - 1]
      const a = Number(m[1]), b = Number(m[3]), c = Number(m[4])
      const expect = m[2] === '加' ? a + b : a - b
      if (expect !== c) errors.push(`${tag}: 核心等式 ${a}${m[2]}${b} 等于 ${c} 验算不对`)
      if (ansText !== String(c)) errors.push(`${tag}: 正确答案应为 ${c}，实际选项为 ${ansText}`)
    }
    // 分解图：按关卡推导，须与 explain 核对通过（推导失败即报错，不静默跳过）
    const levelId = DRILL_LEVEL_TO_ID[q.level]
    if (levelId) {
      const r = tryDeriveDrillDiagram(q, levelId)
      if (!('data' in r)) errors.push(`${tag}: 分解图推导失败：${r.error}`)
    }
  })
  for (const [lv, n] of Object.entries(EXPECTED_DRILLS)) {
    if (drillCounts[lv] !== n) errors.push(`补题 ${lv} 应为 ${n} 道，实际 ${drillCounts[lv] ?? 0}`)
  }
  console.log(`ladderDrills: ${drillsTotal} 题 (${JSON.stringify(drillCounts)})`)
}
console.log(`\n岛题 + 补题总数: ${total + drillsTotal} 题（目标 462 = 400 + 62）`)
if (total + drillsTotal !== 462) errors.push(`岛题 + 补题总数 ${total + drillsTotal} ≠ 462`)
if (totalLevels[1] !== 128 || totalLevels[2] !== 156 || totalLevels[3] !== 116) errors.push(`难度总量应为 L1=128 L2=156 L3=116，实际 L1=${totalLevels[1]} L2=${totalLevels[2]} L3=${totalLevels[3]}`)
for (let m = 1; m <= 10; m++) if (perModule[m] !== 40) errors.push(`模块 ${m} 为 ${perModule[m] ?? 0} 题`)

if (warnings.length) { console.log('\n⚠️ 警告:'); warnings.forEach((w) => console.log(' - ' + w)) }
if (errors.length) {
  console.log(`\n❌ 发现 ${errors.length} 个错误:`)
  errors.forEach((e) => console.log(' - ' + e))
  process.exit(1)
} else {
  console.log('\n✅ 全部结构与验算检查通过')
}
