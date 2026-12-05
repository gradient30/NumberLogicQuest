// 生活习惯小岛数据自验：node scripts/verify-habits.mjs
// 只读数据（habits.ts + habits-copy.json），不启动浏览器，不改数据，不推代码。
// 校验：① 50 项齐全（每模块 10 项）、id 唯一、标题唯一、story/question 不重复；
// ② options 不重复、answer 在范围内；③ match 恰好 3 对、配对表自洽；
// ④ sort 的 answer 是 0..n-1 的排列；⑤ race 参数合法（seconds > 0、
//   starsAt 严格递增、foods 数量 ≥ 最大星数、step options 与 race.foods 一致）；
// ⑥ plate 恰好 3 步、choice/match/sort/race 的步数符合约定；
// ⑦ scenario 恰好 1 句、explain 含“因为…所以…”；
// ⑧ COPY 的 key 全被 habits-copy.json 覆盖且文本逐字一致；
// ⑨ habits-copy.json 与 habits.ts 全部文本逐字一致（无多余、无缺失、无重复 id）；
// ⑩ 禁词扫描 0 命中（坏孩子/不乖/笨/丑/恶心/会生大病/住院/打针/会死/惩罚/
//   再不吃就…/太棒了/太棒啦/真棒/真聪明）；“容易生病”全文件至多出现 1 次；
// ⑪ 营养表述复核：全部文本中出现阿拉伯数字或 ml/g/毫升/克/每天…次等
//   数字型断言一律报出（期望 0 条，race 的秒数只在 race.seconds 数据里，不进文本）。
import { execSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const COPY_PATH = path.join(
  ROOT, '..', '..', 'research_notes', 'number-logic-quest', 'tts-audio', 'habits-copy.json',
)

const bundle = path.join('/tmp', `habits-verify-bundle-${process.pid}.mjs`)
execSync(
  `"${path.join(ROOT, 'node_modules', '.bin', 'esbuild')}" "${path.join(ROOT, 'src', 'data', 'habits.ts')}" --bundle --format=esm --outfile="${bundle}"`,
  { stdio: 'inherit' },
)
const { HABIT_COPY, HABIT_MODULES, HABIT_ITEMS } = await import(bundle)

const results = []
function check(name, fn) {
  try {
    const detail = fn()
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
const sentenceEnders = (s) => (s.match(/[。？！]/g) || []).length

// 全量文本收集：{ id, text, where }
const ALL_TEXTS = []
for (const [id, text] of Object.entries(HABIT_COPY)) ALL_TEXTS.push({ id, text, where: `COPY:${id}` })
for (const item of HABIT_ITEMS) {
  ALL_TEXTS.push({ id: `${item.id}-scenario`, text: item.scenario, where: `${item.id} scenario` })
  item.steps.forEach((step, si) => {
    const n = si + 1
    ALL_TEXTS.push({ id: `${item.id}-step${n}-q`, text: step.question, where: `${item.id} step${n} question` })
    step.options.forEach((opt, oi) => {
      ALL_TEXTS.push({ id: `${item.id}-step${n}-opt${oi}`, text: opt, where: `${item.id} step${n} option${oi}` })
    })
    ALL_TEXTS.push({ id: `${item.id}-step${n}-hint`, text: step.hint, where: `${item.id} step${n} hint` })
    ALL_TEXTS.push({ id: `${item.id}-step${n}-explain`, text: step.explain, where: `${item.id} step${n} explain` })
  })
}

check('50 项齐全，每模块 10 项', () => {
  assert(HABIT_ITEMS.length === 50, `共 ${HABIT_ITEMS.length} 项，期望 50`)
  for (let m = 1; m <= 5; m++) {
    const n = HABIT_ITEMS.filter((x) => x.module === m).length
    assert(n === 10, `模块 ${m} 有 ${n} 项，期望 10`)
  }
  assert(HABIT_MODULES.length === 5, `模块定义 ${HABIT_MODULES.length} 个，期望 5`)
  return '5 模块 × 10 项'
})

check('id 唯一、格式正确、标题唯一、scenario+question 不重复', () => {
  const ids = HABIT_ITEMS.map((x) => x.id)
  assert(new Set(ids).size === ids.length, 'item id 有重复')
  for (const item of HABIT_ITEMS) {
    assert(/^H[1-5]-\d{2}$/.test(item.id), `${item.id} 格式应为 H<模块>-<两位序号>`)
    assert(Number(item.id.slice(3)) >= 1 && Number(item.id.slice(3)) <= 10, `${item.id} 序号应在 01–10 内`)
    assert(item.module === Number(item.id[1]), `${item.id} 的 module 应与 id 中的模块号一致`)
    assert(typeof item.title === 'string' && item.title.length > 0 && item.title.length <= 12, `${item.id} 标题应为 1–12 字`)
  }
  const titles = HABIT_ITEMS.map((x) => x.title)
  assert(new Set(titles).size === titles.length, '标题有重复')
  const sq = HABIT_ITEMS.map((x) => x.scenario + '‖' + x.steps.map((s) => s.question).join('‖'))
  assert(new Set(sq).size === sq.length, 'scenario+question 有重复')
  const medalIds = HABIT_MODULES.map((m) => m.medal.id)
  assert(new Set(medalIds).size === medalIds.length, '勋章 id 有重复')
  assert(JSON.stringify(medalIds) === JSON.stringify(['H-M1', 'H-M2', 'H-M3', 'H-M4', 'H-M5']), `勋章 id 应为 H-M1…H-M5，实际 ${medalIds}`)
  const medalNames = HABIT_MODULES.map((m) => m.medal.name)
  assert(new Set(medalNames).size === medalNames.length, '勋章名目有重复')
  return `id ${ids.length} 个唯一，标题 ${titles.length} 个唯一`
})

check('步数约定：choice/match/sort/race 1 步，plate 3 步', () => {
  for (const item of HABIT_ITEMS) {
    const expect = item.kind === 'plate' ? 3 : 1
    assert(item.steps.length === expect, `${item.id}（${item.kind}）应为 ${expect} 步，实际 ${item.steps.length}`)
    assert(Array.isArray(item.visual) && item.visual.length > 0, `${item.id} visual 不应为空`)
  }
  return '步数约定全部符合'
})

check('options 不重复、answer 在范围内', () => {
  for (const item of HABIT_ITEMS) {
    item.steps.forEach((step, si) => {
      assert(step.options.length >= 3, `${item.id} step${si + 1} 选项少于 3 个`)
      assert(new Set(step.options).size === step.options.length, `${item.id} step${si + 1} 选项有重复：${step.options}`)
      if (item.kind === 'choice') {
        assert(step.options.length === 3, `${item.id} choice 应恰好 3 个选项，实际 ${step.options.length}`)
        assert(Number.isInteger(step.answer) && step.answer >= 0 && step.answer < 3, `${item.id} choice answer 应为 0–2，实际 ${step.answer}`)
      }
      if (item.kind === 'race') {
        assert(Number.isInteger(step.answer) && step.answer === 0, `${item.id} race step 的 answer 应固定为 0（不用）`)
      }
    })
  }
  return '全部选项无重复、答案在范围内'
})

check('match 恰好 3 对、配对表自洽', () => {
  const matches = HABIT_ITEMS.filter((x) => x.kind === 'match')
  assert(matches.length > 0, '应至少有 1 道 match 题')
  for (const item of matches) {
    const step = item.steps[0]
    assert(step.options.length === 6, `${item.id} match 应恰好 6 张卡，实际 ${step.options.length}`)
    assert(Array.isArray(step.answer) && step.answer.length === 6, `${item.id} match 配对表应为 6 项`)
    step.answer.forEach((pair, i) => {
      assert(Number.isInteger(pair) && pair >= 0 && pair < 6, `${item.id} 配对表第 ${i} 项越界：${pair}`)
      assert(pair !== i, `${item.id} 第 ${i} 张卡不能与自己配对`)
      assert(step.answer[pair] === i, `${item.id} 配对表不对称：第 ${i} 张配 ${pair}，但第 ${pair} 张配 ${step.answer[pair]}`)
    })
    const pairs = new Set()
    step.answer.forEach((pair, i) => { if (i < pair) pairs.add(`${i}-${pair}`) })
    assert(pairs.size === 3, `${item.id} 应恰好 3 对，实际 ${pairs.size} 对`)
  }
  return `${matches.length} 道 match，均为 3 对自洽`
})

check('sort 的 answer 是 0..n-1 的排列', () => {
  const sorts = HABIT_ITEMS.filter((x) => x.kind === 'sort')
  assert(sorts.length > 0, '应至少有 1 道 sort 题')
  for (const item of sorts) {
    const step = item.steps[0]
    assert(Array.isArray(step.answer), `${item.id} sort answer 应为数组`)
    const sorted = [...step.answer].sort((a, b) => a - b)
    assert(
      sorted.length === step.options.length && sorted.every((v, i) => v === i),
      `${item.id} sort answer 应为 0..${step.options.length - 1} 的排列，实际 ${JSON.stringify(step.answer)}`,
    )
  }
  return `${sorts.length} 道 sort，均为有效排列`
})

check('race 参数合法', () => {
  const races = HABIT_ITEMS.filter((x) => x.kind === 'race')
  assert(races.length > 0, '应至少有 1 道 race 题')
  for (const item of races) {
    assert(item.race, `${item.id} race 应有 race 参数`)
    assert(Number.isInteger(item.race.seconds) && item.race.seconds > 0, `${item.id} seconds 应为正整数`)
    const [a, b, c] = item.race.starsAt
    assert(Number.isInteger(a) && Number.isInteger(b) && Number.isInteger(c) && a < b && b < c, `${item.id} starsAt 应严格递增，实际 ${item.race.starsAt}`)
    assert(item.race.foods.length >= c, `${item.id} foods ${item.race.foods.length} 个少于最大星数 ${c}`)
    assert(new Set(item.race.foods).size === item.race.foods.length, `${item.id} race.foods 有重复`)
    assert(
      JSON.stringify(item.steps[0].options) === JSON.stringify(item.race.foods),
      `${item.id} step options 应与 race.foods 一致`,
    )
  }
  for (const item of HABIT_ITEMS.filter((x) => x.kind !== 'race')) {
    assert(!item.race, `${item.id} 非 race 题不应带 race 参数`)
  }
  return `${races.length} 道 race，参数合法`
})

check('scenario 恰好 1 句、explain 含“因为…所以…”', () => {
  for (const item of HABIT_ITEMS) {
    assert(sentenceEnders(item.scenario) === 1, `${item.id} scenario 应恰好 1 句，实际 ${sentenceEnders(item.scenario)} 句：${item.scenario}`)
    item.steps.forEach((step, si) => {
      assert(step.question.length > 0 && step.hint.length > 0 && step.explain.length > 0, `${item.id} step${si + 1} question/hint/explain 不应为空`)
      // explain 1–3 句：一般 1–2 句；3 对配对题（H1-01/H1-02）每对一种营养一句，
      // 共 3 句——事实审核要求双因双果拆句，避免孩子配错因果，故上限放宽到 3 句。
      assert(sentenceEnders(step.explain) >= 1 && sentenceEnders(step.explain) <= 3, `${item.id} step${si + 1} explain 应为 1–3 句，实际 ${sentenceEnders(step.explain)} 句`)
      assert(step.explain.includes('因为') && step.explain.includes('所以'), `${item.id} step${si + 1} explain 应含“因为…所以…”：${step.explain}`)
      assert(step.explain.indexOf('因为') < step.explain.indexOf('所以'), `${item.id} step${si + 1} explain 的“因为”应在“所以”之前`)
    })
  }
  return 'scenario 均为 1 句，explain 均含因为…所以…'
})

check('模块 intro 与 COPY 一致', () => {
  for (const m of HABIT_MODULES) {
    assert(m.intro === HABIT_COPY[`habit-m${m.id}-intro`], `模块 ${m.id} intro 应等于 COPY habit-m${m.id}-intro`)
  }
  return '5 个模块 intro 均取自 COPY'
})

check('禁词扫描 0 命中、“容易生病”至多 1 次', () => {
  const banned = ['坏孩子', '不乖', '笨', '丑', '恶心', '会生大病', '住院', '打针', '会死', '惩罚', '再不吃就', '太棒了', '太棒啦', '真棒', '真聪明']
  const hits = []
  for (const t of ALL_TEXTS) {
    for (const w of banned) {
      if (t.text.includes(w)) hits.push(`${t.where} 含禁词「${w}」：${t.text}`)
    }
  }
  assert(hits.length === 0, `禁词命中 ${hits.length} 处：${hits.join('；')}`)
  const sickCount = ALL_TEXTS.reduce((n, t) => n + (t.text.match(/容易生病/g) || []).length, 0)
  assert(sickCount <= 1, `“容易生病”出现 ${sickCount} 次，应至多 1 次`)
  return `禁词 0 命中，“容易生病”出现 ${sickCount} 次`
})

check('营养表述复核：文本中无数字型断言', () => {
  const flagged = []
  for (const t of ALL_TEXTS) {
    if (/\d/.test(t.text)) flagged.push(`${t.where} 含阿拉伯数字：${t.text}`)
    if (/ml|毫升|克\b|每天.*次|每天\d/.test(t.text)) flagged.push(`${t.where} 含数字单位/每天…次：${t.text}`)
    if (/\bg\b|\bmg\b|\bkcal\b/.test(t.text)) flagged.push(`${t.where} 含单位缩写：${t.text}`)
  }
  assert(flagged.length === 0, `数字型断言 ${flagged.length} 处：${flagged.join('；')}`)
  return '全部文本无阿拉伯数字、无 ml/g/毫升/克等单位'
})

check('habits-copy.json 与 habits.ts 全部文本逐字一致', () => {
  assert(existsSync(COPY_PATH), `清单文件不存在：${COPY_PATH}`)
  const list = JSON.parse(readFileSync(COPY_PATH, 'utf8'))
  assert(Array.isArray(list), '清单应为数组')
  const ids = list.map((x) => x.id)
  assert(new Set(ids).size === ids.length, '清单 id 有重复')
  assert(list.length === ALL_TEXTS.length, `清单应为 ${ALL_TEXTS.length} 条，实际 ${list.length} 条`)
  const byId = new Map(ALL_TEXTS.map((t) => [t.id, t.text]))
  for (const item of list) {
    assert(typeof item.text === 'string' && item.text.length > 0, `清单 ${item.id} 文本不应为空`)
    assert(!item.text.includes('{') && !item.text.includes('}'), `清单 ${item.id} 不应含占位符`)
    assert(byId.has(item.id), `清单 ${item.id} 在 habits.ts 里不存在`)
    assert(byId.get(item.id) === item.text, `清单 ${item.id} 与 habits.ts 不一致：${item.text} vs ${byId.get(item.id)}`)
  }
  for (const t of ALL_TEXTS) {
    assert(ids.includes(t.id), `habits.ts 文本 ${t.id}（${t.where}）在清单里缺失`)
  }
  return `清单 ${list.length} 条，与 habits.ts 逐字一致`
})

check('COPY 的 key 全被清单覆盖', () => {
  assert(existsSync(COPY_PATH), `清单文件不存在：${COPY_PATH}`)
  const list = JSON.parse(readFileSync(COPY_PATH, 'utf8'))
  const ids = new Set(list.map((x) => x.id))
  for (const id of Object.keys(HABIT_COPY)) {
    assert(ids.has(id), `COPY key ${id} 在清单里缺失`)
    const entry = list.find((x) => x.id === id)
    assert(entry.text === HABIT_COPY[id], `COPY ${id} 与清单文本不一致`)
  }
  return `${Object.keys(HABIT_COPY).length} 个 COPY key 全部覆盖且逐字一致`
})

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
if (failed.length) {
  console.log('失败项:')
  failed.forEach((r) => console.log(` - ${r.name}: ${r.detail}`))
  process.exit(1)
}
console.log('✅ 生活习惯小岛数据自验全部通过')
