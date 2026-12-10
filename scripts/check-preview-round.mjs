// 家长预览本轮内存计数泄漏专项自查：node scripts/check-preview-round.mjs（先 npm run build）
// 覆盖 preview-round-leak-fix（2026-12-10）：pickOption 六处 set*Round、练功房重练队列、
// magicPick setMagicDone 在预览下都不写内存本轮状态；圆点/魔法圆点不亮、本轮结束计数为 0、
// 组卡片仍 0/12、全部 localStorage 进度键 0 变化；关预览重进后圆点复位。
// Playwright Firefox + mock speechSynthesis。只读题库取答案键，不改数据；不碰 Worker、不推代码。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { firefox } from 'playwright-core'

const SRC = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'App.tsx'), 'utf8')

// 题库只读解析（与 check-ladder.mjs 同款正则）
import { readFileSync as _rf, readdirSync as _rd } from 'node:fs'
function loadQuestionsFull() {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data')
  const qs = []
  const re =
    /\bid: '(M\d+-Q\d+|PR-Q\d+|LD\d+)',[\s\S]*?story: '([^']*)',[\s\S]*?question: '([^']*)',[\s\S]*?options: \[([^\]]*)\],\s*answer: (\d+),[\s\S]*?explain: '([^']*)',/g
  for (const f of _rd(dir).filter((x) => /^m\d+\.ts$/.test(x) || x === 'practiceRoom.ts' || x === 'ladderDrills.ts')) {
    const src = _rf(path.join(dir, f), 'utf8')
    for (const m of src.matchAll(re)) {
      const options = [...m[4].matchAll(/'([^']*)'/g)].map((x) => x[1])
      const mid = /^M(\d+)-Q\d+$/.exec(m[1])
      qs.push({ id: m[1], module: mid ? Number(mid[1]) : 0, title: '', story: m[2], question: m[3], options, answer: Number(m[5]), explain: m[6] })
    }
  }
  for (const f of _rd(dir).filter((x) => /^m\d+\.ts$/.test(x) || x === 'practiceRoom.ts' || x === 'ladderDrills.ts')) {
    const src = _rf(path.join(dir, f), 'utf8')
    for (const m of src.matchAll(/\bid: '(M\d+-Q\d+|PR-Q\d+|LD\d+)',[\s\S]*?title: '([^']*)',/g)) {
      const q = qs.find((x) => x.id === m[1])
      if (q) q.title = m[2]
    }
  }
  return qs
}
const QUESTIONS_FULL = loadQuestionsFull()
const ALL = QUESTIONS_FULL

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')

const ISLAND_KEY = 'number-logic-quest-progress-v1'
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const LADDER_KEY = 'number-logic-quest-ladder-v1'
const HABIT_KEY = 'number-logic-quest-habits-v1'
const PREVIEW_KEY = 'number-logic-quest-parent-preview-v1'
const PROGRESS_KEYS = [ISLAND_KEY, PRACTICE_KEY, LADDER_KEY, HABIT_KEY]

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
  return cands[0]
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
async function check(name, fn) {
  try {
    const detail = await fn()
    results.push({ name, ok: true, detail })
    console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`)
  } catch (e) {
    results.push({ name, ok: false, error: String(e && e.message ? e.message : e) })
    console.log(`FAIL  ${name} — ${e && e.message ? e.message : e}`)
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg) }
function answeredRecord(correct, daysAgo = 0) {
  return { correct, at: new Date(Date.now() - daysAgo * 86400000).toISOString() }
}
function islandSeed(answeredIds, correctIds = answeredIds) {
  const answered = {}
  const stars = {}
  for (const id of answeredIds) {
    const correct = correctIds.includes(id)
    answered[id] = answeredRecord(correct)
    if (correct) stars[id] = 1
  }
  return { answered, stars, deviceId: 'check-seed' }
}

async function main() {
  // S1 静态：六处 set*Round + 重练队列 + setMagicDone 在 pickOption/magicPick 里都有 !preview 防护
  await check('S1 源码：六处本轮计数、重练队列、魔法圆点都有 !preview 防护', async () => {
    const pick = SRC.slice(SRC.indexOf('function pickOption'), SRC.indexOf('function pickStepOption'))
    for (const name of ['setPracticeRound', 'setLqRound', 'setWrongRound']) {
      const calls = [...pick.matchAll(new RegExp(`(?<!if \\(!preview\\) )${name}\\(`, 'g'))]
      assert(calls.length === 0, `${name} 在 pickOption 里有未防护调用 ${calls.length} 处`)
      const guarded = [...pick.matchAll(new RegExp(`if \\(!preview\\) ${name}\\(`, 'g'))]
      assert(guarded.length === 2, `${name} 应恰有 2 处 !preview 防护调用（答对/答错各一），实际 ${guarded.length}`)
    }
    assert(/if \(!preview && !practiceRetried\.has\(quizQ\.id\)\)/.test(pick), '练功房重练入队应在 !preview 下')
    const magic = SRC.slice(SRC.indexOf('function magicPick'), SRC.indexOf('function goNextMagic'))
    assert(/if \(!preview\) setMagicDone/.test(magic), 'magicPick 里的 setMagicDone 应有 !preview 防护')
    return '6 处 set*Round 各 2 处防护 + 重练入队 + setMagicDone 均已防护'
  })

  const server = await serve()
  const base = `http://127.0.0.1:${server.address().port}/`
  const browser = await firefox.launch({ headless: true, executablePath: findFirefox() })

  async function newPage(seed = {}, viewport = null) {
    const ctx = await browser.newContext(viewport ? { viewport } : {})
    const page = await ctx.newPage()
    await page.addInitScript(mockInitScript())
    page.on('pageerror', (e) => console.log('  [pageerror]', e.message))
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    for (const [key, value] of Object.entries(seed)) {
      if (value === undefined) continue
      const raw = key === PREVIEW_KEY
      await page.evaluate(([k, v, r]) => window.localStorage.setItem(k, r ? v : JSON.stringify(v)), [key, value, raw])
    }
    if (Object.keys(seed).length > 0) await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.hero', { timeout: 5000 })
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
      const b = [...document.querySelectorAll('.option')].find(
        (x) => x.textContent.trim().replace(/^[🐰🐶🐱🐼]/u, '') === t,
      )
      if (!b) throw new Error('找不到选项: ' + t)
      b.click()
    }, text)
    await sleep(120)
  }
  async function clickPrimary(page, text) {
    await page.locator('button.primary', { hasText: text }).first().click()
    await sleep(200)
  }
  async function getStore(page, key) {
    return page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? 'null'), key)
  }
  async function snapshotKeys(page) {
    const out = {}
    for (const k of PROGRESS_KEYS) out[k] = await page.evaluate((kk) => window.localStorage.getItem(kk), k)
    return out
  }
  function assertSnapshotSame(before, after, label) {
    for (const k of PROGRESS_KEYS) {
      assert(before[k] === after[k], `${label}：进度键 ${k} 变了（前=${before[k]} 后=${after[k]}）`)
    }
  }
  async function pageErrors(page) { return page.evaluate(() => window.__pageErrors ?? []) }
  async function turnPreviewOn(page) {
    await page.locator('[data-testid="nav-settings"]').click()
    await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('设置'), null, { timeout: 5000 })
    await page.locator('[data-testid="parent-preview-toggle"]').click()
    await page.waitForSelector('[data-testid="adult-check"]', { timeout: 5000 })
    const checkText = await page.locator('[data-testid="adult-check"]').innerText()
    const m = /(\d+)\s*\+\s*(\d+)/.exec(checkText)
    assert(m, `成人验证应为两位数加法，实际：${checkText}`)
    await page.locator('[data-testid="adult-check-input"]').fill(String(Number(m[1]) + Number(m[2])))
    await page.locator('[data-testid="adult-check-submit"]').click()
    await page.waitForSelector('[data-testid="preview-banner"]', { timeout: 5000 })
  }
  async function turnPreviewOff(page) {
    await page.locator('[data-testid="nav-settings"]').click()
    await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('设置'), null, { timeout: 5000 })
    await page.locator('[data-testid="parent-preview-toggle"]').click()
    await sleep(200)
    assert((await page.locator('[data-testid="preview-banner"]').count()) === 0, '关掉预览后横条应消失')
  }
  async function openPracticeGroup(page, g) {
    await page.locator('[data-testid="nav-practice"]').click()
    await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), null, { timeout: 5000 })
    await page.locator('.module-card', { hasText: `第 ${g} 组` }).click()
    await page.waitForSelector('.quiz-title', { timeout: 5000 })
  }
  async function doneDotCount(page) {
    return page.locator('.quiz-dot.done').count()
  }

  // ① 预览里练功房答对 1 题：圆点不变绿、组卡片仍 0/12、进度键 0 变化
  await check('① 预览：练功房答对 1 题，圆点不绿、组卡片仍 0/12、进度键不变', async () => {
    const { ctx, page } = await newPage()
    try {
      await turnPreviewOn(page)
      const before = await snapshotKeys(page)
      await openPracticeGroup(page, 1)
      const q = await currentQuestion(page)
      await clickOptionText(page, q.options[q.answer])
      await sleep(200)
      assert((await doneDotCount(page)) === 0, '预览答对后应 0 个绿圆点')
      assert((await page.locator('[data-testid="result-dialog"]').count()) === 1, '预览答对后结果弹框应出现（框本身不写进度）')
      // 做题页没有顶部导航，用左上角返回键回练功房主页看组卡片；
      // 答对后弹框开着，先点框内“回练功房”关框（题下返回被遮罩盖住）
      if ((await page.locator('[data-testid="result-dialog"]').count()) > 0) {
        await page.locator('[data-testid="result-dialog-back"]').click()
      } else {
        await page.locator('button.back').click()
      }
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), null, { timeout: 5000 })
      const card = await page.locator('.module-card', { hasText: '第 1 组' }).innerText()
      assert(card.includes('答对 0/12 题'), `组卡片应仍为“答对 0/12 题”，实际：${card}`)
      const after = await snapshotKeys(page)
      assertSnapshotSame(before, after, '预览练功房答题')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return '圆点 0 绿、组卡片 0/12、四键快照一致'
    } finally { await ctx.close() }
  })

  // ② 预览里练完第 1 组 12 题：结果屏答对 0/12，进度键 0 变化
  await check('② 预览：练完第 1 组 12 题，结果屏答对 0/12、进度键不变', async () => {
    const { ctx, page } = await newPage()
    try {
      await turnPreviewOn(page)
      const before = await snapshotKeys(page)
      await openPracticeGroup(page, 1)
      for (let i = 0; i < 12; i++) {
        const q = await currentQuestion(page)
        await clickOptionText(page, q.options[q.answer])
        if (i < 11) await clickPrimary(page, '下一题')
        else await clickPrimary(page, '完成本组')
      }
      await page.waitForFunction(() => document.body.innerText.includes('答对 0/12 题'), null, { timeout: 5000 })
      const resText = await page.locator('.quiz-card').innerText()
      assert(resText.includes('答对 0/12 题'), `结果屏应为“答对 0/12 题”，实际：${resText}`)
      const after = await snapshotKeys(page)
      assertSnapshotSame(before, after, '预览练完一组')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return '结果屏 0/12、四键快照一致'
    } finally { await ctx.close() }
  })

  // ③ 预览里阶梯训练答对 1 题：圆点不绿、阶梯键不变
  await check('③ 预览：阶梯训练答对 1 题，圆点不绿、阶梯键不变', async () => {
    const { ctx, page } = await newPage()
    try {
      await turnPreviewOn(page)
      const before = await snapshotKeys(page)
      await gotoHome(page)
      await page.locator('[data-testid="ladder-node"][data-level="L1"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      const q = await currentQuestion(page)
      await clickOptionText(page, q.options[q.answer])
      await sleep(200)
      assert((await doneDotCount(page)) === 0, '预览阶梯答对后应 0 个绿圆点')
      const after = await snapshotKeys(page)
      assertSnapshotSame(before, after, '预览阶梯答题')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return '圆点 0 绿、四键快照一致'
    } finally { await ctx.close() }
  })

  // ④ 预览里错题重练答对 1 题：圆点不绿、岛屿键不变
  await check('④ 预览：错题重练答对 1 题，圆点不绿、岛屿键不变', async () => {
    const seed = islandSeed(['M01-Q01'], [])
    const { ctx, page } = await newPage({ [ISLAND_KEY]: seed })
    try {
      await turnPreviewOn(page)
      const before = await snapshotKeys(page)
      await gotoHome(page)
      await page.locator('[data-testid="wrong-review-btn"][data-module="1"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      const q = await currentQuestion(page)
      await clickOptionText(page, q.options[q.answer])
      await sleep(200)
      assert((await doneDotCount(page)) === 0, '预览错题重练答对后应 0 个绿圆点')
      const after = await snapshotKeys(page)
      assertSnapshotSame(before, after, '预览错题重练')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return '圆点 0 绿、四键快照一致'
    } finally { await ctx.close() }
  })

  // ⑤ 预览里魔法答对 1 题：魔法圆点不亮、阶梯键不变
  await check('⑤ 预览：魔法答对 1 题，魔法圆点不亮、阶梯键不变', async () => {
    const { ctx, page } = await newPage()
    try {
      await turnPreviewOn(page)
      const before = await snapshotKeys(page)
      await gotoHome(page)
      await page.locator('[data-testid="magic-entry-go"][data-magic="magic1"]').click()
      await page.waitForSelector('[data-testid="magic-intro"]', { timeout: 5000 })
      await page.locator('[data-testid="magic-start"]').click()
      await page.waitForSelector('[data-testid="magic-quiz"]', { timeout: 5000 })
      const q = await currentQuestion(page)
      await clickOptionText(page, q.options[q.answer])
      await sleep(200)
      const onDots = await page.locator('.magic-dot.on').count()
      assert(onDots === 0, `预览魔法答对后应 0 个亮圆点，实际 ${onDots} 个`)
      const after = await snapshotKeys(page)
      assertSnapshotSame(before, after, '预览魔法答题')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return '魔法圆点 0 亮、四键快照一致'
    } finally { await ctx.close() }
  })

  // ⑥ 关预览重进第 1 组：圆点复位（0 绿）；非预览答对 1 题仍正常变绿（回归：防护没误伤正常流程）
  await check('⑥ 关预览重进：圆点复位；非预览答对 1 题圆点正常变绿', async () => {
    const { ctx, page } = await newPage()
    try {
      await turnPreviewOn(page)
      await openPracticeGroup(page, 1)
      const q1 = await currentQuestion(page)
      await clickOptionText(page, q1.options[q1.answer])
      await sleep(200)
      assert((await doneDotCount(page)) === 0, '预览内应 0 个绿圆点')
      // 做题页没有顶部导航：先点返回键回练功房主页，再进设置关预览；
      // 答对后弹框开着，先点框内“回练功房”关框（题下返回被遮罩盖住）
      if ((await page.locator('[data-testid="result-dialog"]').count()) > 0) {
        await page.locator('[data-testid="result-dialog-back"]').click()
      } else {
        await page.locator('button.back').click()
      }
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), null, { timeout: 5000 })
      await turnPreviewOff(page)
      await openPracticeGroup(page, 1)
      assert((await doneDotCount(page)) === 0, '关预览重进后应 0 个绿圆点（复位）')
      const q2 = await currentQuestion(page)
      await clickOptionText(page, q2.options[q2.answer])
      await sleep(200)
      assert((await doneDotCount(page)) === 1, '非预览答对后应恰有 1 个绿圆点')
      const practice = await getStore(page, PRACTICE_KEY)
      assert(practice?.answered?.[q2.id]?.correct === true, '非预览答对后练功房进度应写入')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return '预览 0 绿 → 重进 0 绿 → 非预览 1 绿且进度写入'
    } finally { await ctx.close() }
  })

  // ⑦ 390px 下练功房做题页无横向溢出
  await check('⑦ 390px 练功房做题页无横向溢出', async () => {
    const { ctx, page } = await newPage({}, { width: 390, height: 844 })
    try {
      await gotoHome(page)
      await page.locator('[data-testid="nav-practice"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), null, { timeout: 5000 })
      await page.locator('.module-card', { hasText: '第 1 组' }).click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }))
      assert(o.sw <= o.iw + 1, `横向溢出 scrollWidth=${o.sw} innerWidth=${o.iw}`)
      return `scrollWidth=${o.sw} innerWidth=${o.iw}`
    } finally { await ctx.close() }
  })

  await browser.close()
  server.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} 通过`)
  if (failed.length > 0) {
    for (const f of failed) console.log(`  FAIL ${f.name}: ${f.error}`)
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
