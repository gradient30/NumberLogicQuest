// 数学侧“选择了”+ 第 1 批配图自查：node scripts/check-math-pick.mjs（先 npm run build）
// 静态：720 条“选择了”文本与 math-pick-texts-2026-12-07.json 逐字一致（加前缀前后同口径）、
//   地点/活动 emoji 前缀、pickOption/magicPick 单次调用序列（与空间版一致）、
//   动物位置牌、P1/S-1/S-2/S-4/P2-4 配图覆盖（SVG/emoji 代码画）。
// 浏览器（Playwright Firefox + mock speechSynthesis）：实点岛屿/练功房/阶梯/魔法，
//   断言真实朗读序列与位置牌跟位置不跟内容，及各配图渲染无溢出。
// 只读题库与 JSON，不改数据；不碰 Worker、不推代码。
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
const JSON_PATHS = [
  path.join(ROOT, '..', '..', 'research_notes', 'number-logic-quest', 'math-pick-texts-2026-12-07.json'),
  path.join(process.env.HOME ?? '', 'workspace', 'research_notes', 'number-logic-quest', 'math-pick-texts-2026-12-07.json'),
]
const JSON_PATH = JSON_PATHS.find((p) => existsSync(p))
if (!JSON_PATH) {
  console.error('找不到 math-pick-texts-2026-12-07.json：', JSON_PATHS.join(' / '))
  process.exit(2)
}
const PICK_JSON = JSON.parse(readFileSync(JSON_PATH, 'utf8'))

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

// ---------- 题库加载（esbuild 打包实读，与 /tmp 对照脚本同款） ----------
async function loadBanks() {
  const entry = path.join(os.tmpdir(), `check-math-pick-entry-${process.pid}.ts`)
  const out = path.join(os.tmpdir(), `check-math-pick-entry-${process.pid}.mjs`)
  writeFileSync(
    entry,
    `import { QUESTIONS } from '${path.join(ROOT, 'src', 'data', 'questions.ts')}'
import { PRACTICE_ROOM } from '${path.join(ROOT, 'src', 'data', 'practiceRoom.ts')}'
import { LADDER_DRILLS } from '${path.join(ROOT, 'src', 'data', 'ladderDrills.ts')}'
export { QUESTIONS, PRACTICE_ROOM, LADDER_DRILLS }
`,
  )
  await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'silent' })
  const mod = await import(pathToFileURL(out).href)
  try { unlinkSync(entry); unlinkSync(out) } catch { /* 忽略 */ }
  return mod
}
const { QUESTIONS, PRACTICE_ROOM, LADDER_DRILLS } = await loadBanks()
const ALL = [...QUESTIONS, ...PRACTICE_ROOM, ...LADDER_DRILLS]
const byId = new Map(ALL.map((q) => [q.id, q]))

// 与 App.tsx stripEmoji 同款口径（去全部 emoji、压空白、trim）；
// 并断言 App.tsx 源码里的正则与此逐字一致，防止两边漂移。
const STRIP_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu
const stripEmoji = (s) => s.replace(STRIP_RE, '').replace(/\s+/g, ' ').trim()
const pickedMathText = (opt) => {
  const t = stripEmoji(opt)
  return t ? `选择了${t}` : ''
}
const PRAISES = ['答对了。', '正确。', '算对了。', '对了。']
const OPT_ICONS = ['🐰', '🐶', '🐱', '🐼']

// ---------- 静态复刻：App.tsx 里的配图解析规则（与源码逐字核对，见 S6） ----------
const SHAPE_KEYS = ['三角形', '等边三角形', '直角三角形', '尖尖朝上的三角形', '尖尖朝下的三角形', '尖尖朝右的三角形', '正方形', '长方形', '圆形', '半圆形', '五边形', '变成三角形', '变成正方形', '还是长方形', '大三角形', '大正方形', '大圆形']
const ARROW_WORDS = { '向左': '←', '朝左': '←', '左边': '←', '向右': '→', '朝右': '→', '右边': '→', '向上': '↑', '朝上': '↑', '上面': '↑', '向下': '↓', '朝下': '↓', '下面': '↓', '左上方': '↖', '右上方': '↗', '左下方': '↙', '右下方': '↘', '前面': '↑', '后面': '↓', '右上角': '↗', '右下角': '↘', '左下角': '↙' }
const COMPASS_WORDS = { '北方': 'N', '东方': 'E', '南方': 'S', '西方': 'W' }
const CLASS_WORDS = { '按颜色分': 'color', '按大小分': 'size', '按形状分': 'shape' }
const TIME_RE = /^(?:上午|中午|下午|晚上)?\s*(\d+) 点(?:\s*(\d+) 分|半)?$/
function parseTimeOfDay(text) {
  const m = TIME_RE.exec(text)
  if (!m) return null
  const minute = m[2] !== undefined ? Number(m[2]) : /半$/.test(text) ? 30 : 0
  if (minute >= 60) return null
  return { hour: Number(m[1]) % 12, minute }
}
const CONTAINER_RE = /^(大|小)?(红|蓝|绿|黄)(圆|圆形|方|正方形|三角)?(箱子|盒子|山洞)?$/
function parseContainer(text) {
  const bag = /^(红|蓝)袋子 \d+ 颗$/.exec(text)
  if (bag) return { color: bag[1], kind: 'bag', shape: null, big: false }
  const m = CONTAINER_RE.exec(text)
  if (!m) return null
  const [, size, color, shapeName, kindName] = m
  if (!kindName && !shapeName) return null
  const shape = shapeName === '圆' || shapeName === '圆形' ? 'circle' : shapeName === '方' || shapeName === '正方形' ? 'square' : shapeName === '三角' ? 'triangle' : null
  const kind = kindName === '山洞' ? 'cave' : kindName === '盒子' ? 'box' : kindName === '箱子' ? 'crate' : 'disc'
  return { color, kind, shape, big: size === '大' }
}
const CN_NUM = { '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 }
function parseMoneyDenoms(text) {
  if (!/纸币|硬币/.test(text)) return null
  const out = []
  for (const part of text.split('加')) {
    const p = part.trim()
    const arabic = /^(\d+)\s*(元|角)(纸币|硬币)$/.exec(p)
    if (arabic) {
      out.push({ label: `${arabic[1]}${arabic[2]}`, kind: arabic[3] === '纸币' ? 'bill' : 'coin' })
      continue
    }
    const cn = /^([一二两三四五六七八九十])(张|枚)\s*(\d+)\s*(元|角)(纸币|硬币)$/.exec(p)
    if (cn) {
      for (let k = 0; k < CN_NUM[cn[1]]; k++) out.push({ label: `${cn[3]}${cn[4]}`, kind: cn[5] === '纸币' ? 'bill' : 'coin' })
      continue
    }
    return null
  }
  return out.length > 0 ? out : null
}
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
function parseCalendarRef(story) {
  const mToday = /今天是\s*(\d+)\s*号星期([日一二三四五六])/.exec(story)
  const mTomorrow = /明天是\s*(\d+)\s*号星期([日一二三四五六])/.exec(story)
  const mWeekdayOnly = /今天是星期([日一二三四五六])/.exec(story)
  if (mToday) return { day: Number(mToday[1]), weekday: WEEKDAYS.indexOf(mToday[2]), label: '今天' }
  if (mTomorrow) return { day: Number(mTomorrow[1]), weekday: WEEKDAYS.indexOf(mTomorrow[2]), label: '明天' }
  if (mWeekdayOnly) return { day: null, weekday: WEEKDAYS.indexOf(mWeekdayOnly[1]), label: '今天' }
  return null
}

// ---------- 地点/活动 emoji 前缀期望表（评估报告 §4.1 既有画法） ----------
// M10/M07 用无空格（与 M02 '💎宝石堆' 一致），M04 用空格（与该模块 '🌳 大树下' 一致）。
const PREFIX_MAP = {
  m10: { '大树下': '🌳', '宝藏岛': '🏝️', '宝藏洞里': '🕳️', '小木屋': '🏠', '小木屋里': '🏠', '小桥边': '🌉', '椰子岛': '🥥', '蜘蛛岛上': '🕷️', '蜘蛛洞里': '🕷️', '鳄鱼潭边': '🐊' },
  m04: { '大树上': '🌳 ', '小桥上': '🌉 ', '小河边': '🏞️ ', '帐篷旁': '⛺ ', '做饭': '🍲 ', '搭帐篷': '🏕️ ', '整理背包': '🎒 ', '生火': '🔥 ', '洗碗': '🥣 ', '看星星': '⭐ ', '睡觉': '😴 ', '讲故事': '📖 ' },
  m07: { '穿鞋': '👟', '背包': '🎒', '戴帽子': '🧢', '刷牙': '🪥', '洗澡': '🛁', '睡觉': '😴', '挖宝藏': '⛏️', '爬小山': '⛰️', '看藏宝图': '🗺️', '出门': '🚪', '吃早饭': '🍚', '起床': '🛏️', '吃午饭': '🍚', '游泳': '🏊', '画画': '🎨', '玩游戏': '🎮', '讲故事': '📖' },
}

// ================= 静态 =================
await check('S1 “选择了”文本 720 条与 JSON 逐字一致、纯 emoji 67 槽', async () => {
  assert(APP_SRC.includes("[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{2B00}-\\u{2BFF}\\u{FE0F}]"), 'App.tsx stripEmoji 正则与脚本口径不一致')
  const slots = ALL.flatMap((q) => q.options)
  assert(slots.length === PICK_JSON.totalSlots, `槽位 ${slots.length} ≠ JSON totalSlots ${PICK_JSON.totalSlots}`)
  const picked = slots.map((o) => pickedMathText(o)).filter(Boolean)
  const uniq = [...new Set(picked)]
  assert(uniq.length === PICK_JSON.speakableUnique, `唯一可朗读 ${uniq.length} ≠ ${PICK_JSON.speakableUnique}`)
  const want = new Set(PICK_JSON.pickedTexts)
  const missing = uniq.filter((t) => !want.has(t))
  const extra = [...want].filter((t) => !uniq.includes(t))
  assert(missing.length === 0 && extra.length === 0, `缺失 ${JSON.stringify(missing)} / 多余 ${JSON.stringify(extra)}`)
  const emojiOnly = slots.filter((o) => stripEmoji(o) === '')
  assert(emojiOnly.length === PICK_JSON.emojiOnlySlots.length, `纯 emoji 槽 ${emojiOnly.length} ≠ ${PICK_JSON.emojiOnlySlots.length}`)
  assert(new Set(emojiOnly).size === 32, `纯 emoji 唯一 raw ${new Set(emojiOnly).size} ≠ 32`)
  assert(emojiOnly.every((o) => byId && ALL.some((q) => q.id.startsWith('M') && q.options.includes(o))), '纯 emoji 应全在岛屿题')
  return `槽位 ${slots.length} / 唯一 ${uniq.length} / 纯 emoji ${emojiOnly.length} 槽 32 种，缺失多余均为 0`
})

await check('S2 地点 14 种 / 活动 23 种 emoji 前缀逐项到位，Q38 人名+地点组合不动', async () => {
  let n = 0
  for (const [file, map] of Object.entries(PREFIX_MAP)) {
    const mod = file === 'm10' ? 10 : file === 'm04' ? 4 : 7
    const qs = QUESTIONS.filter((q) => q.module === mod)
    for (const [word, prefix] of Object.entries(map)) {
      const bare = qs.flatMap((q) => q.options).filter((o) => o === word)
      assert(bare.length === 0, `M${String(mod).padStart(2, '0')} 仍有裸选项 ${word} × ${bare.length}`)
      const hit = qs.flatMap((q) => q.options).filter((o) => o === prefix + word)
      assert(hit.length > 0, `M${String(mod).padStart(2, '0')} 未找到 ${prefix}${word}`)
      n += hit.length
    }
  }
  assert(n === 56, `前缀槽位 ${n} ≠ 56（m10 19 + m04 14 含 Q14/Q36 已有 2 处 + m07 23）`)
  const combos = ['乐乐，宝藏洞', '乐乐，椰子岛', '小月，宝藏洞', '阿宝，椰子岛']
  for (const c of combos) {
    const q = QUESTIONS.find((x) => x.id === 'M10-Q38')
    assert(q.options.includes(c), `M10-Q38 组合 ${c} 被改动`)
  }
  return `前缀 56 槽（m10 19 + m04 14 + m07 23），地点 10+4 种、活动 8+15 种，Q38 组合 4 项未动`
})

await check('S3 pickOption 单次调用序列（与空间版一致），无两段式残留', async () => {
  assert(APP_SRC.includes('const head = pickedText ? [pickedText] : []'), 'pickOption 缺少 head 定义')
  assert(!APP_SRC.includes('speakMathFeedback'), '两段式 helper speakMathFeedback 仍残留')
  assert(!APP_SRC.includes('speakSegments([pickedText],'), '前置单读调用仍残留（应为单次调用）')
  const flat = APP_SRC.replace(/\s+/g, ' ')
  assert(flat.includes("[ ...head, stripEmoji(newPraise), quizQ.explain, ...(isPractice || isLadder ? [] : ['加 1 颗星星']), ]"), '答对数组不是 [...head, 表扬, 讲解, 星星条件]')
  assert(APP_SRC.includes("[...head, '再想一想。', `答错了，正确答案是 ${quizQ.options[quizQ.answer]}。`, quizQ.explain]"), '答错数组不是 [head, 再想一想。, 揭晓, 讲解]')
  assert(!APP_SRC.includes('stripEmoji(quizQ.options[quizQ.answer])'), '揭示答案段被套了 stripEmoji（⭕ 会被读空）')
  assert(APP_SRC.includes('`答错了，正确答案是 ${quizQ.options[quizQ.answer]}。`'), '揭示答案段不是原文 options[answer]')
  return '答对 [选择了X, 表扬, 讲解, (星星)]、答错 [选择了X, 再想一想。, 揭晓, 讲解]，单次调用'
})

await check('S4 magicPick 单次调用序列', async () => {
  assert(APP_SRC.includes('[...head, stripEmoji(newPraise), q.explain]'), '魔法答对数组不是 [head, 表扬, 讲解]')
  assert(APP_SRC.includes("[...head, MAGIC_COPY['magic-wrong'], q.hint]"), '魔法答错数组不是 [head, magic-wrong, hint]')
  return '魔法答对 [选择了X, 表扬, 讲解]、答错 [选择了X, magic-wrong, hint]'
})

await check('S5 动物位置牌 OPT_ICONS=[🐰,🐶,🐱,🐼]，跟位置不跟内容', async () => {
  assert(APP_SRC.includes("const MATH_OPT_ICONS = ['🐰', '🐶', '🐱', '🐼']"), 'MATH_OPT_ICONS 与空间版 OPT_ICONS 不一致')
  assert(APP_SRC.includes('{MATH_OPT_ICONS[pos]}'), '选项牌未用 MATH_OPT_ICONS[pos]')
  assert((APP_SRC.match(/\{MATH_OPT_ICONS\[pos\]\}/g) ?? []).length === 2, '位置牌应在岛屿/练功房/阶梯/错题重练（quiz 卡）与魔法卡两处出现')
  assert(CSS_SRC.includes(".quiz-card:not([data-testid='habit-quiz']) .options .option"), '徽章 flex 布局未排除习惯卡')
  assert(APP_SRC.includes('aria-hidden="true">{MATH_OPT_ICONS[pos]}'), '位置牌缺少 aria-hidden')
  return '两处选项牌均按显示位置取图标；习惯岛选项无此牌'
})

await check('S6 配图覆盖：P1/S-1/S-2/S-4/P2-4 静态核对', async () => {
  // P1-1 图形 12 张 SVG（17 个指名文本，大小复用）：每个键都在 MATH_SHAPE_KIND 里
  for (const k of SHAPE_KEYS) assert(APP_SRC.includes(`'${k}':`), `图形表缺 ${k}`)
  // P1-2 彩色容器：M10+M08 去重 28 种文字全解析，pictogram 变体恰好 24 种
  const containerTexts = new Set()
  for (const q of [...QUESTIONS.filter((x) => x.module === 10 || x.module === 8)]) {
    for (const o of q.options) if (parseContainer(stripEmoji(o))) containerTexts.add(stripEmoji(o))
  }
  assert(containerTexts.size === 28, `容器文字 ${containerTexts.size} ≠ 28：${JSON.stringify([...containerTexts])}`)
  const variants = new Set([...containerTexts].map((t) => { const s = parseContainer(t); return `${s.kind}|${s.color}|${s.shape ?? ''}|${s.big}` }))
  assert(variants.size === 24, `容器 pictogram 变体 ${variants.size} ≠ 24`)
  // P1-3 钟面：全部 26 种“X 点 Y 分”选项可解析
  const times = new Set()
  for (const q of QUESTIONS.filter((x) => x.module === 7)) {
    for (const o of q.options) if (parseTimeOfDay(stripEmoji(o))) times.add(stripEmoji(o))
  }
  assert(times.size === 26, `时刻选项 ${times.size} ≠ 26`)
  // P1-4 方向词 21 + 罗盘 4：每个词都在表里
  for (const [w, g] of Object.entries(ARROW_WORDS)) assert(APP_SRC.includes(`'${w}': '${g}'`), `箭头表缺 ${w}`)
  for (const [w, d] of Object.entries(COMPASS_WORDS)) assert(APP_SRC.includes(`'${w}': '${d}'`), `罗盘表缺 ${w}`)
  // P1-5 分类图标 3
  for (const w of Object.keys(CLASS_WORDS)) assert(APP_SRC.includes(`'${w}':`), `分类表缺 ${w}`)
  // P2-4 面额：M06-Q03/Q07/Q19 共 10 个组合全解析，合计 36/48/36 元
  const moneyQs = ['M06-Q03', 'M06-Q07', 'M06-Q19']
  let moneyCount = 0
  for (const id of moneyQs) {
    const q = byId.get(id)
    for (const o of q.options) {
      const ds = parseMoneyDenoms(stripEmoji(o))
      assert(ds, `${id} 组合解析失败：${o}`)
      moneyCount++
    }
  }
  assert(moneyCount === 10, `面额组合 ${moneyCount} ≠ 10`)
  const sum = (id) => byId.get(id).options.map((o) => parseMoneyDenoms(o).reduce((s, d) => s + Number(d.label.replace(/[元角]/, '')) * (d.label.endsWith('角') ? 0.1 : 1), 0))
  assert(JSON.stringify(sum('M06-Q03')) === JSON.stringify([36, 37, 17]), `M06-Q03 面额和不符：${JSON.stringify(sum('M06-Q03'))}`)
  assert(JSON.stringify(sum('M06-Q07')) === JSON.stringify([46, 48, 28, 36]), `M06-Q07 面额和不符：${JSON.stringify(sum('M06-Q07'))}`)
  // S-1 路线图 5 张：每题 visual.text 的路线 emoji 序列可解析
  for (const id of ['M02-Q05', 'M02-Q09', 'M02-Q16', 'M02-Q18', 'M02-Q30']) {
    const q = byId.get(id)
    const lines = q.visual.text.split('\n').filter(Boolean)
    assert(lines.length >= 3, `${id} 路线行数 ${lines.length} < 3`)
    for (const line of lines) assert(line.includes('→'), `${id} 路线行缺箭头：${line}`)
  }
  // S-2 影子 6 个：顺序与 visual.text 一致
  const shadowExpect = { 'M08-Q03': ['🔑', '☂️', '🍴'], 'M08-Q07': ['🚗', '⛵', '🏠'] }
  for (const [id, emojis] of Object.entries(shadowExpect)) {
    const q = byId.get(id)
    for (const e of emojis) assert(q.visual.text.includes(e), `${id} visual 缺 ${e}`)
  }
  assert(APP_SRC.includes("'M08-Q03': { target: '🔑', targetName: '钥匙', shadows: ['key', 'umbrella', 'fork'] }"), '影子映射 Q03 不符')
  assert(APP_SRC.includes("'M08-Q07': { target: '⛵', targetName: '小船', shadows: ['car', 'boat', 'house'] }"), '影子映射 Q07 不符')
  // S-4 日历条：11 道日期题 story 全可解析参考日，且只标今天/明天
  const dateQs = QUESTIONS.filter((q) => q.module === 7 && q.options.some((o) => /号|星期/.test(stripEmoji(o))))
  assert(dateQs.length === 11, `日期题 ${dateQs.length} ≠ 11`)
  for (const q of dateQs) assert(parseCalendarRef(q.story), `${q.id} story 解析不出参考日：${q.story}`)
  return '图形 17 文本 / 容器 28 文本 24 变体 / 时刻 26 种 / 方向 21+4 / 分类 3 / 面额 10 组合 / 路线 5 题 / 影子 6 个 / 日历 11 题'
})

await check('S7 星级分布与题量 0 改动', async () => {
  assert(QUESTIONS.length === 400 && PRACTICE_ROOM.length === 60 && LADDER_DRILLS.length === 62, '题量不符 400/60/62')
  const levels = { 1: 0, 2: 0, 3: 0 }
  for (const q of QUESTIONS) levels[q.level]++
  assert(levels[1] === 128 && levels[2] === 156 && levels[3] === 116, `星级分布 ${JSON.stringify(levels)} ≠ 128/156/116`)
  return '400/60/62 题，星级 128/156/116'
})

// ================= 浏览器 =================
const ISLAND_KEY = 'number-logic-quest-progress-v1'
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const LADDER_KEY = 'number-logic-quest-ladder-v1'
const MOCK_VOICES = [
  { name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN' },
  { name: 'Google 普通话（中国大陆）', lang: 'zh_CN' },
]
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
// 播种：练功房 5 组 done + 指定岛题之前全部答对（correct），使目标题成为该岛首道未答题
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
const MAGIC_WRONG = (() => {
  const m = /'magic-wrong': '([^']*)'/.exec(readFileSync(path.join(ROOT, 'src', 'data', 'magic.ts'), 'utf8'))
  return m ? m[1] : ''
})()

async function main() {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/index.html 不存在：请先 npm run build')
    process.exit(2)
  }
  assert(MAGIC_WRONG.length > 0, '读不到 MAGIC_COPY magic-wrong')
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
  // 按选项文字点选：优先按 .option-art-label 精确匹配（徽章/图示 SVG 文字不干扰）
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
  async function waitSpoken(page, before, n, timeout = 15000) {
    await page.waitForFunction((x) => window.__spoken.length >= x, before + n, { timeout })
    return page.evaluate((x) => window.__spoken.slice(x).map((s) => s.text), before)
  }
  async function pageErrors(page) {
    return page.evaluate(() => window.__pageErrors ?? [])
  }
  async function noOverflow(page, where) {
    const m = await page.evaluate(() => {
      const doc = document.documentElement.scrollWidth
      const bad = []
      for (const el of document.querySelectorAll('.option-art-svg, .route-map, .shadow-visual, .calendar-strip, .money-stack')) {
        const r = el.getBoundingClientRect()
        if (r.right > 391 || r.left < -1) bad.push(`${el.className || el.tagName}: left=${Math.round(r.left)} right=${Math.round(r.right)}`)
      }
      return { doc, bad }
    })
    assert(m.doc <= 391, `${where} 横向溢出：scrollWidth=${m.doc}`)
    assert(m.bad.length === 0, `${where} 元素溢出：${m.bad.join('; ')}`)
  }
  // 打开指定岛题（播种后点岛卡，首道未答题即目标题）
  async function openIslandQuestion(page, qid) {
    await gotoHome(page)
    const q = byId.get(qid)
    await page.locator(`[data-testid="island-card"][data-module="${q.module}"]`).click()
    await page.waitForSelector('.quiz-title', { timeout: 5000 })
    const cur = await currentQuestion(page)
    assert(cur.id === qid, `应打开 ${qid}，实际 ${cur.id}`)
    return cur
  }
  // 位置牌断言：每道题的按钮按显示顺序依次是 🐰/🐶/🐱/🐼，且 label 文字即选项原文
  async function assertBadges(page, q) {
    const keys = await page.evaluate(() =>
      [...document.querySelectorAll('.quiz-card:not([data-testid="habit-quiz"]) .options .option, .magic-card .options .option')].map((b) => ({
        key: b.querySelector('.option-key')?.textContent ?? null,
        hidden: b.querySelector('.option-key')?.getAttribute('aria-hidden'),
        label: b.querySelector('.option-art-label')?.textContent.trim() ?? b.textContent.trim(),
      })),
    )
    assert(keys.length === q.options.length, `位置牌 ${keys.length} 个 ≠ 选项 ${q.options.length} 个`)
    keys.forEach((k, i) => {
      assert(k.key === OPT_ICONS[i], `第 ${i + 1} 位位置牌应为 ${OPT_ICONS[i]}，实际 ${k.key}`)
      assert(k.hidden === 'true', `第 ${i + 1} 位位置牌缺少 aria-hidden`)
      assert(q.options.includes(k.label), `第 ${i + 1} 位 label 与选项原文不符：${k.label}`)
    })
    return keys.map((k) => k.key).join('')
  }

  await check('B1 岛屿答对：实测序列 [选择了X, 表扬, 讲解, 加 1 颗星星]', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M01-Q01'))
    try {
      const q = await openIslandQuestion(page, 'M01-Q01')
      const before = await spokenCount(page)
      await clickOptionText(page, q.options[q.answer])
      await page.waitForSelector('.correct-box', { timeout: 5000 })
      const spoken = await waitSpoken(page, before, 4)
      assert(spoken[0] === pickedMathText(q.options[q.answer]), `第 1 段不符：${spoken[0]}`)
      assert(PRAISES.includes(spoken[1]), `第 2 段应为表扬语：${spoken[1]}`)
      assert(spoken[2] === q.explain, `第 3 段应为讲解：${spoken[2]}`)
      assert(spoken[3] === '加 1 颗星星', `第 4 段应为星星后缀：${spoken[3]}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return spoken.join('｜')
    } finally { await ctx.close() }
  })

  await check('B2 岛屿答错：实测序列 [选择了X, 再想一想。, 揭晓, 讲解]', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M01-Q02'))
    try {
      const q = await openIslandQuestion(page, 'M01-Q02')
      const wrong = q.options.find((o, i) => i !== q.answer)
      const before = await spokenCount(page)
      await clickOptionText(page, wrong)
      await page.waitForSelector('.wrong-box', { timeout: 5000 })
      const spoken = await waitSpoken(page, before, 4)
      assert(spoken[0] === pickedMathText(wrong), `第 1 段不符：${spoken[0]}`)
      assert(spoken[1] === '再想一想。', `第 2 段不符：${spoken[1]}`)
      assert(spoken[2] === `答错了，正确答案是 ${q.options[q.answer]}。`, `第 3 段不符：${spoken[2]}`)
      assert(spoken[3] === q.explain, `第 4 段应为讲解：${spoken[3]}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return spoken.join('｜')
    } finally { await ctx.close() }
  })

  await check('B3 纯 emoji 选项：不读“选择了”，判定反馈照常读', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M02-Q01'))
    try {
      const q = await openIslandQuestion(page, 'M02-Q01')
      assert(q.options.every((o) => stripEmoji(o) === ''), `M02-Q01 应全为纯 emoji 选项：${JSON.stringify(q.options)}`)
      const wrong = q.options.find((o, i) => i !== q.answer)
      const before = await spokenCount(page)
      await clickOptionText(page, wrong)
      await page.waitForSelector('.wrong-box', { timeout: 5000 })
      const spoken = await waitSpoken(page, before, 3)
      assert(!spoken.some((t) => t.startsWith('选择了')), `纯 emoji 不应读选择了：${spoken.join('｜')}`)
      assert(spoken[0] === '再想一想。', `第 1 段不符：${spoken[0]}`)
      assert(spoken[1] === `答错了，正确答案是 ${q.options[q.answer]}。`, `第 2 段不符：${spoken[1]}`)
      assert(spoken[2] === q.explain, `第 3 段应为讲解：${spoken[2]}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return spoken.join('｜')
    } finally { await ctx.close() }
  })

  await check('B4 练功房答对：实测序列 [选择了X, 表扬, 讲解]（无星星）', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page)
      await page.locator('[data-testid="nav-practice"]').click()
      await page.waitForSelector('.module-grid', { timeout: 5000 })
      await page.locator('.module-card', { hasText: '补数对' }).first().click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      const q = await currentQuestion(page)
      assert(q.id === 'PR-Q01', `第 1 组首题应为 PR-Q01，实际 ${q.id}`)
      const before = await spokenCount(page)
      await clickOptionText(page, q.options[q.answer])
      await page.waitForSelector('.correct-box', { timeout: 5000 })
      const spoken = await waitSpoken(page, before, 3)
      assert(spoken[0] === pickedMathText(q.options[q.answer]), `第 1 段不符：${spoken[0]}`)
      assert(PRAISES.includes(spoken[1]), `第 2 段应为表扬语：${spoken[1]}`)
      assert(spoken[2] === q.explain, `第 3 段应为讲解：${spoken[2]}`)
      assert(!spoken.some((t) => t.includes('加 1 颗星星')), '练功房不应读星星后缀')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return spoken.join('｜')
    } finally { await ctx.close() }
  })

  await check('B5 阶梯答对：实测序列 [选择了X, 表扬, 讲解]（无星星）', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page)
      await page.locator('[data-testid="ladder-node"][data-level="L1"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      const q = await currentQuestion(page)
      const before = await spokenCount(page)
      await clickOptionText(page, q.options[q.answer])
      await page.waitForSelector('.correct-box', { timeout: 5000 })
      const spoken = await waitSpoken(page, before, 3)
      assert(spoken[0] === pickedMathText(q.options[q.answer]), `第 1 段不符：${spoken[0]}`)
      assert(PRAISES.includes(spoken[1]), `第 2 段应为表扬语：${spoken[1]}`)
      assert(spoken[2] === q.explain, `第 3 段应为讲解：${spoken[2]}`)
      assert(!spoken.some((t) => t.includes('加 1 颗星星')), '阶梯训练不应读星星后缀')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return `${q.id} ${spoken.join('｜')}`
    } finally { await ctx.close() }
  })

  await check('B6 魔法答对/答错：[选择了X, 表扬, 讲解] / [选择了X, magic-wrong, hint]', async () => {
    const { ctx, page } = await newPage({ [LADDER_KEY]: { trained: {}, quizzes: {}, medals: { 'M-MS1': new Date().toISOString() }, reviews: {}, magic: {} } })
    try {
      await gotoHome(page)
      await page.locator('[data-testid="magic-entry-go"][data-magic="magic1"]').click()
      await page.waitForSelector('[data-testid="magic-start"]', { timeout: 5000 })
      await page.locator('[data-testid="magic-start"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      let q = await currentQuestion(page)
      let before = await spokenCount(page)
      await clickOptionText(page, q.options[q.answer])
      await sleep(300)
      let spoken = await waitSpoken(page, before, 3)
      assert(spoken[0] === pickedMathText(q.options[q.answer]), `魔法答对第 1 段不符：${spoken[0]}`)
      assert(PRAISES.includes(spoken[1]), `魔法答对第 2 段应为表扬语：${spoken[1]}`)
      assert(spoken[2] === q.explain, `魔法答对第 3 段应为讲解：${spoken[2]}`)
      await page.locator('[data-testid="magic-next"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      q = await currentQuestion(page)
      const wrong = q.options.find((o, i) => i !== q.answer)
      before = await spokenCount(page)
      await clickOptionText(page, wrong)
      await sleep(300)
      spoken = await waitSpoken(page, before, 3)
      assert(spoken[0] === pickedMathText(wrong), `魔法答错第 1 段不符：${spoken[0]}`)
      assert(spoken[1] === MAGIC_WRONG, `魔法答错第 2 段不符：${spoken[1]}`)
      assert(spoken[2] === q.hint, `魔法答错第 3 段应为提示：${spoken[2]}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return `答对 ${spoken.join('｜')}`
    } finally { await ctx.close() }
  })

  await check('B7 位置牌跟位置不跟内容：两题 + 重进后仍按位', async () => {
    // 同一题重进两次：洗牌顺序可能不同，但第 k 位永远是 OPT_ICONS[k]
    const { ctx, page } = await newPage(islandSeedFor('M01-Q01'))
    let firstLabels, secondLabels
    try {
      let q = await openIslandQuestion(page, 'M01-Q01')
      const first = await assertBadges(page, q)
      firstLabels = await page.evaluate(() => [...document.querySelectorAll('.option .option-art-label')].map((x) => x.textContent.trim()).join(','))
      await gotoHome(page)
      q = await openIslandQuestion(page, 'M01-Q01')
      const second = await assertBadges(page, q)
      secondLabels = await page.evaluate(() => [...document.querySelectorAll('.option .option-art-label')].map((x) => x.textContent.trim()).join(','))
      const want = OPT_ICONS.slice(0, q.options.length).join('')
      assert(first === want && second === want, `重进前后位置牌应恒为 ${want}（3 个选项），实际 ${first} / ${second}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
    // 另一题（M08-Q01，含图形选项）同样按位
    const { ctx: ctx2, page: page2 } = await newPage(islandSeedFor('M08-Q01'))
    try {
      const q = await openIslandQuestion(page2, 'M08-Q01')
      const third = await assertBadges(page2, q)
      assert(third === OPT_ICONS.slice(0, q.options.length).join(''), `M08-Q01 位置牌不符：${third}`)
      assert((await pageErrors(page2)).length === 0, `页面报错：${(await pageErrors(page2)).join('; ')}`)
    } finally { await ctx2.close() }
    return `M01-Q01 两次均为 ${OPT_ICONS.slice(0, 3).join('')}（3 个选项；选项顺序 ${firstLabels} → ${secondLabels}）`
  })

  await check('B8 配图渲染：第 1 批各类型在位且 390px 无溢出', async () => {
    const cases = [
      { id: 'M08-Q01', what: '图形', sel: '[data-testid="option-art-shape"]', count: (q) => q.options.filter((o) => SHAPE_KEYS.includes(stripEmoji(o))).length },
      { id: 'M10-Q02', what: '彩色箱', sel: '[data-testid="option-art-container"]', count: (q) => q.options.filter((o) => parseContainer(stripEmoji(o))).length },
      { id: 'M07-Q04', what: '钟面', sel: '[data-testid="option-art-clock"]', count: (q) => q.options.filter((o) => parseTimeOfDay(stripEmoji(o))).length },
      { id: 'M02-Q02', what: '方向箭头', sel: '[data-testid="option-art-arrow"]', count: (q) => q.options.filter((o) => ARROW_WORDS[stripEmoji(o)]).length },
      { id: 'M02-Q23', what: '罗盘', sel: '[data-testid="option-art-compass"]', count: (q) => q.options.filter((o) => COMPASS_WORDS[stripEmoji(o)]).length },
      { id: 'M08-Q02', what: '分类图标', sel: '[data-testid="option-art-class"]', count: (q) => q.options.filter((o) => CLASS_WORDS[stripEmoji(o)]).length },
      { id: 'M06-Q03', what: '面额图', sel: '[data-testid="option-art-money"]', count: (q) => q.options.filter((o) => parseMoneyDenoms(stripEmoji(o))).length },
    ]
    const found = []
    for (const c of cases) {
      const { ctx, page } = await newPage(islandSeedFor(c.id))
      try {
        const q = await openIslandQuestion(page, c.id)
        const want = c.count(q)
        const got = await page.locator(c.sel).count()
        assert(got === want, `${c.id} ${c.what} 应 ${want} 个，实际 ${got} 个`)
        await noOverflow(page, `${c.id} ${c.what}`)
        assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
        found.push(`${c.id} ${c.what}×${got}`)
      } finally { await ctx.close() }
    }
    // 钟面时分针核对（M07-Q04 选项 7 点 45 分 / 7 点半 / 8 点）
    {
      const { ctx, page } = await newPage(islandSeedFor('M07-Q04'))
      try {
        const q = await openIslandQuestion(page, 'M07-Q04')
        const clocks = await page.evaluate(() => [...document.querySelectorAll('[data-testid="option-art-clock"]')].map((el) => [el.getAttribute('data-hour'), el.getAttribute('data-minute')]))
        const want = q.options.filter((o) => parseTimeOfDay(stripEmoji(o))).map((o) => { const t = parseTimeOfDay(stripEmoji(o)); return [String(t.hour), String(t.minute)] })
        // 显示顺序与选项洗牌一致：按 data-hour/minute 集合比对
        assert(JSON.stringify([...clocks].sort()) === JSON.stringify([...want].sort()), `钟面时分不符：${JSON.stringify(clocks)} 期望 ${JSON.stringify(want)}`)
        found.push('钟面时分 ✓')
      } finally { await ctx.close() }
    }
    // 面额 denoms 核对（M06-Q03：20+10+5+1 / 20+10+5+1+1 / 10+5+1+1；data-denoms 用逗号连接）
    {
      const { ctx, page } = await newPage(islandSeedFor('M06-Q03'))
      try {
        const q = await openIslandQuestion(page, 'M06-Q03')
        const denoms = await page.evaluate(() => [...document.querySelectorAll('[data-testid="option-art-money"]')].map((el) => el.getAttribute('data-denoms')))
        const want = q.options.filter((o) => parseMoneyDenoms(stripEmoji(o))).map((o) => parseMoneyDenoms(stripEmoji(o)).map((d) => d.label).join(','))
        assert(JSON.stringify([...denoms].sort()) === JSON.stringify([...want].sort()), `面额 denoms 不符：${JSON.stringify(denoms)} 期望 ${JSON.stringify(want)}`)
        found.push('面额 denoms ✓')
      } finally { await ctx.close() }
    }
    // 路线图（M02-Q05）：SVG 内 路1/路2/路3 文本即 3 条路线
    {
      const { ctx, page } = await newPage(islandSeedFor('M02-Q05'))
      try {
        const q = await openIslandQuestion(page, 'M02-Q05')
        assert((await page.locator('[data-testid="route-map"]').count()) === 1, 'M02-Q05 应有 1 张路线图')
        const lanes = await page.evaluate(() => [...document.querySelectorAll('[data-testid="route-map"] svg text')].map((el) => el.textContent).filter((t) => /^路\d+$/.test(t)))
        assert(lanes.length === 3, `路线图应有 3 条路线，实际 ${lanes.length}`)
        await noOverflow(page, 'M02-Q05 路线图')
        assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
        found.push('路线图 3 条')
      } finally { await ctx.close() }
    }
    // 影子（M08-Q03：钥匙目标 + key/umbrella/fork 顺序）
    {
      const { ctx, page } = await newPage(islandSeedFor('M08-Q03'))
      try {
        const q = await openIslandQuestion(page, 'M08-Q03')
        assert((await page.locator('[data-testid="shadow-visual"]').count()) === 1, 'M08-Q03 应有影子区')
        const shadows = await page.evaluate(() => [...document.querySelectorAll('[data-testid="shadow-cell"]')].map((el) => el.getAttribute('data-shadow')))
        assert(JSON.stringify(shadows) === JSON.stringify(['key', 'umbrella', 'fork']), `影子顺序不符：${JSON.stringify(shadows)}`)
        const target = await page.locator('[data-testid="shadow-visual"] .shadow-target').innerText()
        assert(target.includes('🔑'), `影子目标应为钥匙：${target}`)
        await noOverflow(page, 'M08-Q03 影子')
        found.push('影子 key/umbrella/fork')
      } finally { await ctx.close() }
    }
    // 日历条（M07-Q05：6 号星期三，7 日一格，只标今天）
    {
      const { ctx, page } = await newPage(islandSeedFor('M07-Q05'))
      try {
        const q = await openIslandQuestion(page, 'M07-Q05')
        assert((await page.locator('[data-testid="calendar-strip"]').count()) === 1, 'M07-Q05 应有日历条')
        const cells = await page.locator('[data-testid="calendar-strip"] .cal-cell').count()
        assert(cells === 7, `日历条应 7 格，实际 ${cells}`)
        const marked = await page.locator('[data-testid="calendar-strip"] .cal-cell.today').count()
        assert(marked === 1, `日历条应恰好 1 格标今天，实际 ${marked}`)
        const todayText = (await page.locator('[data-testid="calendar-strip"] .cal-cell.today').innerText()).trim()
        assert(todayText.includes('6号') && todayText.includes('三'), `今天格应为 6 号星期三：${todayText}`)
        await noOverflow(page, 'M07-Q05 日历条')
        found.push('日历条 7 格·今天 6 号星期三')
      } finally { await ctx.close() }
    }
    return found.join('；')
  })

  await browser.close()
  server.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} 通过`)
  if (failed.length > 0) process.exit(1)
}
await main()
