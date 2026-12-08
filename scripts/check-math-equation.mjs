// 拆数/补数题列式显示自查：node scripts/check-math-equation.mjs（先 npm run build）
// 2026-12-07 John 反馈：练功房 PR-Q14 下方两个数字卡片应显示成正常加减法列式
//   （如 9 - 4 = ?），同类题一并覆盖。只改显示层：题目文本/答案/讲解一字不动。
// 静态：equationFor(q) 在全库 522 题上的命中集合恰为期望的 22 题；每道题列式
//   独立再验算（列式算出的答案 == 该题 answer 指向的选项值）；其余 236 道
//   numbers/sequence 题一律返回 null（visual 不动）；App.tsx 两处分支与
//   CSS（含打印）就位；toggleSpeak 仍只读 story + question。
// 浏览器（Playwright Firefox + mock speechSynthesis，390px）：实点练功房
//   第 1/2/3 组与岛题 M01-Q26 / M09-Q33，断言列式显示/不显示、听一听不读列式、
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
  'PR-Q01': '1 + ? = 10', 'PR-Q02': '2 + ? = 10', 'PR-Q03': '3 + ? = 10',
  'PR-Q04': '4 + ? = 10', 'PR-Q05': '5 + ? = 10', 'PR-Q06': '9 + ? = 10',
  'PR-Q07': '8 + ? = 10', 'PR-Q08': '7 + ? = 10', 'PR-Q09': '6 + ? = 10',
  'PR-Q13': '8 - 3 = ?', 'PR-Q14': '9 - 4 = ?', 'PR-Q15': '7 - 2 = ?',
  'PR-Q16': '6 - 4 = ?', 'PR-Q17': '47 - 40 = ?', 'PR-Q18': '35 - 30 = ?',
  'PR-Q19': '62 - 60 = ?', 'PR-Q20': '28 - 20 = ?', 'PR-Q21': '6 - 2 = ?',
  'PR-Q22': '5 - 1 = ?', 'PR-Q23': '13 - 10 = ?', 'PR-Q24': '15 - 10 = ?',
  'M01-Q26': '60 + ? = 100',
}

// 独立于 equationFor 的列式验算：只解析列式文本本身，算出答案再与正确选项比对
function evalEquationText(text, ans) {
  const mSub = /^(\d+) - (\d+) = \?$/.exec(text)
  if (mSub) return Number(mSub[1]) - Number(mSub[2]) === ans
  const mAdd = /^(\d+) \+ \? = (\d+)$/.exec(text)
  if (mAdd) return Number(mAdd[1]) + ans === Number(mAdd[2])
  return false
}

await check('S1 同类题清单恰为 22 题且列式与期望表一致', async () => {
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
  return `22 题全部命中：补数 9（PR-Q01–Q09）/ 拆数 12（PR-Q13–Q24）/ 凑百 1（M01-Q26）`
})

await check('S2 列式逐题独立验算：算出的答案 == 正确选项', async () => {
  for (const [id, text] of Object.entries(EXPECTED)) {
    const q = byId.get(id)
    const ans = Number(q.options[q.answer])
    assert(/^\d+$/.test(String(ans)), `${id} 正确答案非纯数字：${q.options[q.answer]}`)
    assert(evalEquationText(text, ans), `${id} 列式 ${text} 验算 ≠ 正确答案 ${ans}`)
  }
  return '22/22 验算通过；验算失败保持原样的题：0 道'
})

await check('S3 其余 numbers/sequence 题一律不改（visual 不动）', async () => {
  const rest = ALL.filter(
    (q) => (q.visual.type === 'numbers' || q.visual.type === 'sequence') && !(q.id in EXPECTED),
  )
  assert(rest.length === 236, `其余 numbers/sequence 题应为 236 道，实际 ${rest.length}`)
  const bad = rest.filter((q) => equationFor(q) !== null).map((q) => q.id)
  assert(bad.length === 0, `不应改列式的题被命中：${bad.join(', ')}`)
  // 重点排除项点名：口算题与 explain 数字≠visual 的题
  for (const id of ['PR-Q10', 'PR-Q11', 'PR-Q12', 'PR-Q25', 'PR-Q37', 'PR-Q49', 'PR-Q55', 'LD01', 'LD14', 'LD61', 'LD62', 'M09-Q33', 'M09-Q39', 'M05-Q01']) {
    assert(equationFor(byId.get(id)) === null, `${id} 应保持原样，实际被命中`)
  }
  const ladderHit = LADDER_DRILLS.filter((q) => equationFor(q) !== null)
  assert(ladderHit.length === 0, `阶梯补题 62 道应全不改，命中 ${ladderHit.map((q) => q.id).join(', ')}`)
  return '236 道全返回 null：练功房第 3/4/5 组 36 道、阶梯补题 62 道、其余岛题 138 道'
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
    await page.locator('.quiz-side .primary', { hasText: '下一题' }).click()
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
      await page.locator('.speak-btn').click()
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

  await check('B3 练功房第 3 组首题 PR-Q25（口算题）：不改列式，仍为数字卡片', async () => {
    const { ctx, page } = await newPage()
    try {
      await openPracticeGroup(page, '凑十口算')
      const q = await currentQuestion(page)
      assert(q.id === 'PR-Q25', `第 3 组首题应为 PR-Q25，实际 ${q.id}`)
      assert((await equationText(page)) === null, '口算题不应显示列式')
      const cards = (await numCardTexts(page)).map((t) => t.trim())
      assert(cards.includes('9') && cards.includes('5'), `PR-Q25 卡片应为 9 与 5，实际 ${JSON.stringify(cards)}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'PR-Q25 仍为 9 / 5 两张数字卡片'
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

  await check('B5 岛题 M09-Q33（explain 数字≠visual）：不改列式，仍为数字卡片', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M09-Q33'))
    try {
      await openIslandQuestion(page, 'M09-Q33')
      assert((await equationText(page)) === null, 'M09-Q33 不应显示列式')
      const cards = (await numCardTexts(page)).map((t) => t.trim())
      assert(cards.includes('71') && cards.includes('28'), `M09-Q33 卡片应为 71 与 28，实际 ${JSON.stringify(cards)}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'M09-Q33 仍为 71 / 28 两张数字卡片'
    } finally { await ctx.close() }
  })

  await browser.close()
  server.close()
}

await main()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} 通过${failed.length ? `，失败：${failed.map((r) => r.name).join('；')}` : '，全部通过'}`)
if (failed.length) process.exit(1)
