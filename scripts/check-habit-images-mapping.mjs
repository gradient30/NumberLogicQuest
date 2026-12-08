// 生活习惯小岛图片映射 × 资产清单核对：node scripts/check-habit-images-mapping.mjs [--space]
// 专项 3a：把资产清单 §一各表的“出处/哪些题目用”逐行解析，与
//   habitImages.ts（网页版）/ 空间版 HABIT_OPTION_IMAGES 的映射逐项比对——
//   每个映射 key 必须能在清单里找到出处，且出处题号与 habits.ts 里该选项
//   实际出现的题号一致；不一致逐条列出。
// 口径：
//   - 真值 = habits.ts 里该选项文字（去 emoji 后）实际出现的选项槽位题号
//     （steps[].options 全量 + race.foods；match 左右卡都在 options 里）。
//   - 清单出处分两档：显式（出处栏写明了该选项文字，如“H2-01 轻轻绕过去”）
//     与隐含（出处栏只列题号，如 A1 食物行“H1-01、H1-08”，文字由该行资产
//     主题隐含；以及 A2 行里 explain/scenario 引用）。
//   - 硬 FAIL：① 映射 key 的文件在清单 §一找不到任何行；② 真值题号完全
//     不在清单出处里（清单漏记真实用法）；③ 清单显式出处写的选项文字是
//     映射 key，但该行文件不是该 key 的映射文件（A3 道具行除外）；
//     ④ 清单出处题号在 habits.ts 里完全找不到该选项文字的任何痕迹
//     （选项/scenario/explain/hint/title 均无）。
//   - INFO（逐条列出、人工复核，不计 FAIL）：清单出处多于真值的题号，
//     且该题号的题目文本里确实出现该选项文字（scenario/explain/hint 引用，
//     如 A1-01 鸡蛋行含 H1-04——H1-04 scenario 说“没有吃鸡蛋”）；
//     或组合选项组件文件在其他题的道具引用（如 item-cup 在 H4-03/H4-05）。
//   - 另附：§二场景图 50 张与 50 题号一一对应（文件名题号 = 题目 id）；
//     §四模块卡/勋章/宝盒、§三餐盘底图/嚼一嚼/穿衣步骤在清单里有出处。
// 只读 habits.ts、habitImages.ts、资产清单、images-manifest.json、空间版
// index.html；不改数据、不碰 Worker、不推代码。
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const SPACE = process.argv.includes('--space')
const SPACE_HTML = path.join(ROOT, '..', '..', 'ts-spaces', 'shu-zi-tan-xian-dao', 'index.html')
const ASSET_LIST = path.join(
  ROOT, '..', '..', 'research_notes', 'number-logic-quest', 'habits-visual-asset-list.md',
)
const MANIFEST_PATH = path.join(
  ROOT, '..', '..', 'research_notes', 'number-logic-quest', 'visual-batch', 'images-manifest.json',
)

const bundleHabits = path.join('/tmp', `habit-mapping-check-habits-${process.pid}.mjs`)
execSync(
  `"${path.join(ROOT, 'node_modules', '.bin', 'esbuild')}" "${path.join(ROOT, 'src', 'data', 'habits.ts')}" --bundle --format=esm --outfile="${bundleHabits}"`,
  { stdio: 'inherit' },
)
const { HABIT_ITEMS, stripOptionEmoji } = await import(bundleHabits)
// habitImages.ts 自带 stripOptionEmoji；用同一份（与 check-habit-images.mjs 同口径）
const bundleImages = path.join('/tmp', `habit-mapping-check-images-${process.pid}.mjs`)
execSync(
  `"${path.join(ROOT, 'node_modules', '.bin', 'esbuild')}" "${path.join(ROOT, 'src', 'data', 'habitImages.ts')}" --bundle --format=esm --outfile="${bundleImages}"`,
  { stdio: 'inherit' },
)
const webMod = await import(bundleImages)
const strip = webMod.stripOptionEmoji ?? stripOptionEmoji

// ---------- 映射表：网页版用 bundle；空间版解析 index.html 对象字面量 ----------
function extractObjectLiteral(src, marker) {
  const i = src.indexOf(marker)
  if (i < 0) throw new Error(`找不到 ${marker}`)
  const open = src.indexOf('{', i)
  let depth = 0
  for (let j = open; j < src.length; j++) {
    if (src[j] === '{') depth++
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(open, j + 1) }
  }
  throw new Error(`${marker} 对象字面量未闭合`)
}
function parseMappingLiteral(literal) {
  const map = {}
  const re = /'((?:[^'\\]|\\.)*)'\s*:\s*(\[[^\]]*\]|'[^']*')/g
  let m
  while ((m = re.exec(literal)) !== null) {
    const key = m[1]
    const val = m[2].trim()
    if (val.startsWith('[')) {
      map[key] = [...val.matchAll(/'([^']*)'/g)].map((x) => x[1])
    } else {
      map[key] = val.slice(1, -1)
    }
  }
  return map
}
const webMapping = webMod.HABIT_OPTION_IMAGES
let mapping = webMapping
let mappingSource = 'src/data/habitImages.ts'
if (SPACE) {
  const html = readFileSync(SPACE_HTML, 'utf8')
  const literal = extractObjectLiteral(html, 'HABIT_OPTION_IMAGES')
  mapping = parseMappingLiteral(literal)
  mappingSource = 'ts-spaces/shu-zi-tan-xian-dao/index.html HABIT_OPTION_IMAGES'
  // 空间版映射须与网页版逐项一致
  const wk = Object.keys(webMapping).sort()
  const sk = Object.keys(mapping).sort()
  if (JSON.stringify(wk) !== JSON.stringify(sk)) {
    console.error('FAIL: 空间版映射 key 与网页版不一致')
    process.exit(1)
  }
  for (const k of wk) {
    if (JSON.stringify(webMapping[k]) !== JSON.stringify(mapping[k])) {
      console.error(`FAIL: 空间版映射 ${k} 与网页版不一致`)
      process.exit(1)
    }
  }
  console.log(`映射来源：${mappingSource}（与网页版逐项一致，${wk.length} key）`)
} else {
  console.log(`映射来源：${mappingSource}（${Object.keys(mapping).length} key）`)
}

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
const inR2 = new Set(manifest.objects.map((o) => o.key.replace(/^images\//, '')))

let fail = 0
let info = 0
const failMsg = (m) => { fail += 1; console.error(`FAIL: ${m}`) }
const infoMsg = (m) => { info += 1; console.log(`INFO: ${m}`) }

// ---------- 真值：选项文字 → 实际出现的题号（选项槽位） ----------
const truth = new Map() // key -> Set<itemId>
const itemText = new Map() // itemId -> 全文（scenario + 各 step question/hint/explain + title），供“痕迹”判定
for (const item of HABIT_ITEMS) {
  const texts = [item.id, item.title, item.scenario]
  for (const st of item.steps) {
    texts.push(st.question, st.hint, st.explain)
    for (const o of st.options) {
      const k = strip(o)
      if (!truth.has(k)) truth.set(k, new Set())
      truth.get(k).add(item.id)
    }
  }
  if (item.race) for (const f of item.race.foods) {
    const k = strip(f)
    if (!truth.has(k)) truth.set(k, new Set())
    truth.get(k).add(item.id)
  }
  itemText.set(item.id, texts.join(' '))
}
const itemIds = new Set(HABIT_ITEMS.map((i) => i.id))

// ---------- 解析资产清单 §一各表 ----------
const listText = readFileSync(ASSET_LIST, 'utf8')
function cleanSegment(seg) {
  // 返回 { ids, explicit: Map<id, text> }；引文（“…”）是显式选项文字，
  // 括号内容是行级标注（概念名/说明），不归属到单个题号，题号只记隐含。
  let s = seg.trim()
  const ids = [...s.matchAll(/H[1-5]-\d\d/g)].map((m) => m[0])
  if (ids.length === 0) return null
  const explicit = new Map()
  // “选项"X"” / scenario/explain"X" 形式的引文（弯引号与直引号都认），
  // 只归属到引文前最近的一个题号（如 H1-05（选项"水"）、H1-07、H5-06 里的“水”只属于 H1-05）
  const idSpans = [...s.matchAll(/H[1-5]-\d\d/g)].map((m) => ({ id: m[0], index: m.index }))
  for (const qm of s.matchAll(/[“"]([^”"]+)[”"]/g)) {
    const q = qm[1]
    let target = null
    for (const sp of idSpans) if (sp.index < qm.index) target = sp.id
    if (target) explicit.set(target, q)
    else for (const sp of idSpans) explicit.set(sp.id, q)
  }
  // 去掉全部括号内容（行级标注，不归属题号）
  s = s.replace(/（[^）]*）/g, '')
  // 段首的“仅”标记（“仅 H2-06 scenario …”）去掉；“只”是指选项文字的一部分，绝不能 strip
  s = s.replace(/^\s*仅\s*/, '')
  // 剩余文字：去掉题号与 explain/scenario/hint 标记词，去掉段首分隔符；
  // 内部的“，”/“、”是选项文字本身（如“不喝水，忍着”“牙齿前面、后面都要刷”），必须保留
  let rest = s.replace(/H[1-5]-\d\d/g, '').replace(/explain|scenario|hint/g, '').replace(/^[、；\s]+/, '').trim()
  if (rest && explicit.size === 0) {
    for (const id of ids) if (!explicit.has(id)) explicit.set(id, rest)
  }
  return { ids, explicit }
}
const rows = [] // { assetId, file(webp), usageRaw, usages: [{id, text|null}] }
for (const line of listText.split('\n')) {
  const m = /^\|\s*(A\d+(?:-[A-Z]?\d+)?)\s*\|\s*([a-z0-9-]+\.png)\s*\|[^|]*\|\s*([^|]*)\|/.exec(line)
  if (!m) continue
  const [, assetId, filePng, usageRaw] = m
  const file = filePng.replace(/\.png$/, '.webp')
  const usages = []
  for (const seg of usageRaw.split('；')) {
    const parsed = cleanSegment(seg)
    if (!parsed) continue
    for (const id of parsed.ids) {
      usages.push({ id, text: parsed.explicit.get(id) ?? null })
    }
  }
  rows.push({ assetId, file, usageRaw: usageRaw.trim(), usages })
}
console.log(`清单 §一解析：${rows.length} 行（预期 192 行：A1 25 + A2 8 + A3 39 + A4 117 + A5 3）`)
if (rows.length !== 192) failMsg(`清单 §一解析出行数 ${rows.length} ≠ 192（解析口径可能漏行）`)
const rowsByFile = new Map()
for (const r of rows) {
  if (!rowsByFile.has(r.file)) rowsByFile.set(r.file, [])
  rowsByFile.get(r.file).push(r)
}

// 组合选项的组件文件（item-cup/item-picture-book/item-blocks/item-toy-car）在
// 其他题里是道具；A3 道具行不参与“显式文字→文件”反向校验
const PROP_FILES = new Set([
  'item-cup.webp', 'item-picture-book.webp', 'item-blocks.webp', 'item-toy-car.webp',
])

// ---------- 逐 key 核对 ----------
const keys = Object.keys(mapping).sort()
let checked = 0
for (const key of keys) {
  checked += 1
  const files = Array.isArray(mapping[key]) ? mapping[key] : [mapping[key]]
  const actual = truth.get(key) ?? new Set()
  if (actual.size === 0) failMsg(`映射 key「${key}」在 habits.ts 选项槽位里不存在`)
  // 清单出处：该 key 映射文件对应的全部行
  const listedExplicit = new Map() // id -> text（出处栏明确写了该选项文字）
  const listedImplied = new Set() // id（出处栏只列题号，文字隐含）
  let foundRow = false
  for (const f of files) {
    const rs = rowsByFile.get(f) ?? []
    if (rs.length === 0) {
      failMsg(`映射 key「${key}」→ ${f} 在清单 §一找不到出处行`)
      continue
    }
    foundRow = true
    for (const r of rs) {
      for (const u of r.usages) {
        if (u.text === key) listedExplicit.set(u.id, u.text)
        else if (u.text === null) listedImplied.add(u.id)
      }
    }
  }
  if (!foundRow) continue
  const listed = new Set([...listedExplicit.keys(), ...listedImplied.keys()])
  // ① 真值题号必须在清单出处里
  for (const id of [...actual].sort()) {
    if (!listed.has(id)) failMsg(`映射 key「${key}」真值题号 ${id} 不在清单出处里（清单漏记）`)
  }
  // ② 清单多出的题号：逐条列出并分类
  for (const id of [...listed].sort()) {
    if (actual.has(id)) continue
    const text = itemText.get(id) ?? ''
    const whyExplicit = listedExplicit.has(id) ? `（出处栏显式写“${listedExplicit.get(id)}”）` : '（出处栏只列题号）'
    if (!itemIds.has(id)) {
      failMsg(`映射 key「${key}」清单出处题号 ${id} 不是 habits.ts 的题号`)
    } else if (text.includes(key)) {
      infoMsg(`映射 key「${key}」清单出处多 ${id}${whyExplicit}：该题 scenario/explain/hint 里出现“${key}”，非选项槽位`)
    } else if (key.length >= 4 && [...key.matchAll(/../g)].map((m) => m[0]).every((w) => text.includes(w))) {
      infoMsg(`映射 key「${key}」清单出处多 ${id}${whyExplicit}：该题文本里概念词齐全（措辞不同，如“骨头和牙齿会结实”），属 explain 释义引用，非选项槽位`)
    } else if (files.some((f) => PROP_FILES.has(f))) {
      infoMsg(`映射 key「${key}」清单出处多 ${id}${whyExplicit}：组合选项组件文件在该题作道具/场景元素，非该组合选项本身`)
    } else {
      failMsg(`映射 key「${key}」清单出处多 ${id}${whyExplicit}：该题任何文本里都找不到“${key}”`)
    }
  }
}
console.log(`映射 key 核对：${checked} 个`)

// ---------- 反向：清单 §一显式选项文字 → 文件须与映射一致（A3 道具行除外） ----------
const OPTION_ROW_PREFIX = /^(A1|A2|A4|A5)-/
for (const r of rows) {
  const isPropRow = r.assetId.startsWith('A3-') && !['A3-01', 'A3-04', 'A3-07', 'A3-09', 'A3-10'].includes(r.assetId)
  if (isPropRow) continue
  if (!OPTION_ROW_PREFIX.test(r.assetId) && !['A3-01', 'A3-04', 'A3-07', 'A3-09', 'A3-10'].includes(r.assetId)) continue
  for (const u of r.usages) {
    if (!u.text) continue
    if (!(u.text in mapping)) continue // 非映射文字（如“白米饭”是 scenario 词、“肉”是 scenario/explain 词）
    const files = Array.isArray(mapping[u.text]) ? mapping[u.text] : [mapping[u.text]]
    if (!files.includes(r.file)) {
      // 组合组件文件：该行文件是组合选项的组件之一，不算错
      failMsg(`清单 ${r.assetId} ${r.file} 出处 ${u.id} 显式写选项「${u.text}」，但映射是 ${files.join(' + ')}`)
    }
  }
}

// ---------- §二场景图 50 张与 50 题号一一对应 ----------
const sceneRows = []
for (const line of listText.split('\n')) {
  const m = /^\|\s*(H[1-5]-\d\d)\s*\|[^|]*\|[^|]*\|[^|]*\|\s*(scene-[a-z0-9-]+\.png)/.exec(line)
  if (m) sceneRows.push({ id: m[1], file: m[2].replace(/\.png$/, '.webp') })
}
console.log(`清单 §二场景图行：${sceneRows.length} 行（预期 50）`)
if (sceneRows.length !== 50) failMsg(`清单 §二场景图行数 ${sceneRows.length} ≠ 50`)
let sceneOk = 0
for (const { id, file } of sceneRows) {
  const expect = `scene-${id.toLowerCase()}.webp`
  if (file !== expect) failMsg(`场景图错位：${id} 行写 ${file}，应为 ${expect}`)
  else sceneOk += 1
  if (!inR2.has(file)) failMsg(`场景图 ${file} 不在 R2 清单里`)
}
const manifestScenes = [...inR2].filter((f) => f.startsWith('scene-')).sort()
const expectScenes = HABIT_ITEMS.map((i) => `scene-${i.id.toLowerCase()}.webp`).sort()
if (JSON.stringify(manifestScenes) !== JSON.stringify(expectScenes)) {
  failMsg(`R2 场景图集合与 50 题号不完全一致：多 ${manifestScenes.filter((f) => !expectScenes.includes(f))}；缺 ${expectScenes.filter((f) => !manifestScenes.includes(f))}`)
}
console.log(`场景图一一对应：${sceneOk}/50 文件名题号 = 题目 id，R2 场景图 ${manifestScenes.length} 张与题号集合一致`)

// ---------- §三/§四派生文件在清单里有出处 ----------
const derived = [
  ['dyn-plate-empty.webp', '§三 D7 餐盘底图'],
  ['act-ok-chew.webp', '§三 D6 / A4-C46 嚼一嚼'],
  ['item-underwear.webp', '§三 D5 / A3-36 穿衣第 1 步'],
  ['item-coat.webp', '§三 D5 / A3-37 穿衣第 2 步'],
  ['box-habit-treasure.webp', '§四 BOX-1 宝盒'],
]
for (let m = 1; m <= 5; m++) {
  derived.push([`mod-m${m}-${['', 'eating', 'manners', 'selfcare', 'daily', 'sport'][m]}.webp`, `§四 MOD-${m} 模块卡`])
  derived.push([`medal-m${m}.webp`, `§四 MED-${m} 勋章`])
}
for (const [f, why] of derived) {
  if (!inR2.has(f)) failMsg(`派生文件 ${f}（${why}）不在 R2 清单里`)
  const hasRow = (rowsByFile.get(f) ?? []).length > 0 || listText.includes(f.replace(/\.webp$/, '.png'))
  if (!hasRow) failMsg(`派生文件 ${f}（${why}）在资产清单里找不到出处`)
}
console.log(`派生文件核对：${derived.length} 个（模块卡/勋章/宝盒/餐盘底图/嚼一嚼/穿衣步骤）`)

// ---------- 空间版：派生函数存在性 ----------
if (SPACE) {
  const html = readFileSync(SPACE_HTML, 'utf8')
  for (const pat of [
    'habitSceneImage', 'habitModuleImage', 'habitMedalImage',
    'HABIT_BOX_IMAGE', 'HABIT_PLATE_EMPTY_IMAGE', 'HABIT_CHEW_IMAGE', 'HABIT_DRESS_STEPS',
  ]) {
    if (!html.includes(pat)) failMsg(`空间版缺少 ${pat}`)
  }
  const sceneFn = html.match(/function habitSceneImage\([^)]*\)\s*\{[^}]*\}/)
  if (!sceneFn || !/scene-/.test(sceneFn[0]) || !/toLowerCase\(\)/.test(sceneFn[0])) {
    failMsg('空间版 habitSceneImage 未按 scene-<id> 推导')
  }
  console.log('空间版派生函数/常量存在性核对完成')
}

console.log(fail === 0 ? `PASS: 映射×清单核对全过（${checked} key，${info} 条 INFO 待人工复核见上）` : `FAIL: ${fail} 项未过（另 ${info} 条 INFO）`)
process.exit(fail === 0 ? 0 : 1)
