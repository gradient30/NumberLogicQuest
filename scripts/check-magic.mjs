// 数字魔法关卡 headless 自查：node scripts/check-magic.mjs（先 npm run build）
// 覆盖：① 三关出现条件（里程碑未拿不显示、拿到后出现）；② 复用题与原题逐字相同
// （题目/选项/答案/讲解四项比对）且在前置关卡题池内、奖励名与 17 枚勋章不重复；
// ③ 答错提示重做不罚、3 道全对才庆祝发奖；④ 奖励进宝盒、宝盒 3/3 计数、
// 首页 + 家长报告可见；⑤ 魔法关卡不卡下一级阶梯；⑥ 家长预览进魔法关卡答题+通关后
// 进度与宝盒 0 变化（P0 快照比对）；⑦ 390px 与 1280px 下魔法场景无溢出、无遮挡；
// ⑧ magic-copy.json 与 App 内实际文案逐字一致。
// Playwright Firefox + mock speechSynthesis。只读题库取答案键，不改数据；不碰 Worker、不推代码。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { firefox } from 'playwright-core'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const MAGIC_COPY_PATH = path.join(ROOT, '..', '..', 'research_notes', 'number-logic-quest', 'tts-audio', 'magic-copy.json')

const ISLAND_KEY = 'number-logic-quest-progress-v1'
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const LADDER_KEY = 'number-logic-quest-ladder-v1'
const PREVIEW_KEY = 'number-logic-quest-parent-preview-v1'

// ---------- 题库只读解析（与 check-ladder.mjs 同口径） ----------
import { readFileSync as _rf, readdirSync as _rd } from 'node:fs'
function loadQuestionsFull() {
  const dir = path.join(ROOT, 'src', 'data')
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
    for (const m of src.matchAll(/\bid: '(M\d+-Q\d+|PR-Q\d+|LD\d+)',[\s\S]*?hint: '([^']*)',/g)) {
      const q = qs.find((x) => x.id === m[1])
      if (q) q.hint = m[2]
    }
  }
  return qs
}
const QUESTIONS_FULL = loadQuestionsFull()
const QUESTIONS = QUESTIONS_FULL.filter((q) => /^M\d+-Q\d+$/.test(q.id))
const PRACTICE_ROOM = QUESTIONS_FULL.filter((q) => /^PR-Q\d+$/.test(q.id))
const LADDER_DRILLS = QUESTIONS_FULL.filter((q) => /^LD\d+$/.test(q.id))
const PR = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => 'PR-Q' + String(a + i).padStart(2, '0'))
// 前置关卡题池（与 check-ladder.mjs / src/data/ladder.ts 同源，只取魔法关卡用到的）
const POOLS = {
  L2A: ['LD01', 'LD02', 'LD03', 'LD04', 'LD05', 'LD06', 'LD07', 'LD08', 'LD09', 'LD10'],
  L3S: [...PR(1, 12), 'LD11', 'LD12', 'LD13', 'LD14', 'LD15', 'LD16', 'LD17', 'LD18', 'LD19', 'LD20'],
  L5: PR(25, 36),
  L6: PR(37, 48),
  L10A: ['M09-Q29', 'M09-Q30', 'M09-Q31', 'M09-Q32', 'LD51', 'LD52', 'LD53', 'LD54', 'LD55', 'LD56'],
  L10S: ['M09-Q33', 'M09-Q34', 'M09-Q35', 'M09-Q36', 'LD57', 'LD58', 'LD59', 'LD60', 'LD61', 'LD62'],
}
const MAGIC_PREREQ_POOLS = {
  magic1: [...POOLS.L2A, ...POOLS.L3S],
  magic2: [...POOLS.L5, ...POOLS.L6],
  magic3: [...POOLS.L10A, ...POOLS.L10S],
}

// ---------- 魔法定义解析（src/data/magic.ts；与 App 同源，不手写第二份） ----------
const MAGIC_SRC = readFileSync(path.join(ROOT, 'src', 'data', 'magic.ts'), 'utf8')
const MAGIC_COPY = {}
{
  const block = /export const MAGIC_COPY: Record<string, string> = \{([\s\S]*?)\n\}/.exec(MAGIC_SRC)
  if (!block) throw new Error('magic.ts 里找不到 MAGIC_COPY')
  for (const m of block[1].matchAll(/'([\w-]+)': '([^']*)'/g)) MAGIC_COPY[m[1]] = m[2]
}
const MAGIC_DEFS = {}
for (const m of MAGIC_SRC.matchAll(/id: '(magic\d)',[\s\S]*?milestoneMedalId: '(M-MS\d)',[\s\S]*?questionIds: \[([^\]]*)\]/g)) {
  MAGIC_DEFS[m[1]] = {
    milestoneMedalId: m[2],
    questionIds: [...m[3].matchAll(/'([^']+)'/g)].map((x) => x[1]),
  }
}
const REWARD_NAMES = [...MAGIC_SRC.matchAll(/reward: \{ id: 'R-MAGIC\d', name: '([^']+)', shape: '([^']+)'/g)].map((m) => ({ name: m[1], shape: m[2] }))
// 现有 17 枚勋章名（src/data/ladder.ts 的 MEDALS）
const LADDER_SRC = readFileSync(path.join(ROOT, 'src', 'data', 'ladder.ts'), 'utf8')
const MEDAL_NAMES = [...LADDER_SRC.matchAll(/\{\s*id: 'M-[^']+', name: '([^']+)', shape:/g)].map((m) => m[1])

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

// ---------- 播种 helpers ----------
function ladderSeed({ trained = {}, quizzes = {}, medals = {}, reviews = {}, magic = {} } = {}) {
  return { trained, quizzes, medals, reviews, magic }
}
function quizRecord(passed, best, attempts = 1) {
  return { passed, best, attempts, lastAt: new Date().toISOString() }
}
function milestoneSeed(...msIds) {
  const medals = {}
  for (const id of msIds) medals[id] = new Date().toISOString()
  return ladderSeed({ medals })
}

// ---------- 页面 helpers ----------
async function gotoHome(page, base) {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.hero', { timeout: 5000 })
}
async function currentQuestion(page) {
  const title = (await page.locator('.quiz-title').innerText()).trim()
  const question = (await page.locator('.quiz-question').innerText()).trim()
  const story = (await page.locator('.quiz-story').innerText()).trim()
  const matches = QUESTIONS_FULL.filter((q) => q.title === title && q.story === story && q.question === question)
  assert(matches.length === 1, `题干定位到 ${matches.length} 道题（标题=${title}）`)
  return matches[0]
}
async function clickOptionText(page, text) {
  // 魔法选项按钮开头有位置动物牌（🐰/🐶/🐱/🐼，aria-hidden），比对前先剥掉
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
async function pageErrors(page) {
  return page.evaluate(() => window.__pageErrors ?? [])
}
/** 通关一个魔法关卡：入口 → 任务语 → 3 道题（首题可先答错一次）→ 庆祝页 */
async function playMagicLevel(page, magicId, { wrongFirst = false } = {}) {
  await page.locator(`[data-testid="magic-entry-go"][data-magic="${magicId}"]`).click()
  await page.waitForSelector('[data-testid="magic-intro"]', { timeout: 5000 })
  const introText = await page.locator('[data-testid="magic-intro"]').innerText()
  assert(introText.includes(MAGIC_COPY[`${magicId}-intro`]), `魔法任务语应与清单一致，实际：${introText}`)
  await page.locator('[data-testid="magic-start"]').click()
  await page.waitForSelector('[data-testid="magic-quiz"]', { timeout: 5000 })
  for (let qi = 0; qi < 3; qi++) {
    const q = await currentQuestion(page)
    if (qi === 0 && wrongFirst) {
      const wrongIdx = (q.answer + 1) % q.options.length
      await clickOptionText(page, q.options[wrongIdx])
      await page.waitForSelector('[data-testid="magic-hint"]', { timeout: 5000 })
      const hintText = await page.locator('[data-testid="magic-hint"]').innerText()
      assert(hintText.includes(MAGIC_COPY['magic-wrong']), `答错提示应含清单文案，实际：${hintText}`)
      assert(hintText.includes(q.hint), `答错提示应含原题 hint，实际：${hintText}`)
      const disabled = await page.locator('.magic-card .option:disabled').count()
      assert(disabled === 0, '答错后选项应仍可点（不罚、重做）')
      assert((await page.locator('[data-testid="magic-celebrate"]').count()) === 0, '答错后不应出现庆祝页')
    }
    await clickOptionText(page, q.options[q.answer])
    await page.waitForSelector('.magic-card .correct-box', { timeout: 5000 })
    if (qi < 2) {
      await clickPrimary(page, '下一题')
      await page.waitForSelector('[data-testid="magic-quiz"]', { timeout: 5000 })
    } else {
      await clickPrimary(page, '看庆祝')
    }
  }
  await page.waitForSelector('[data-testid="magic-celebrate"]', { timeout: 5000 })
  const celebrateText = await page.locator('[data-testid="magic-celebrate"]').innerText()
  assert(celebrateText.includes(MAGIC_COPY[`${magicId}-celebrate`]), `庆祝语应与清单一致，实际：${celebrateText}`)
  assert(celebrateText.includes(MAGIC_COPY[`${magicId}-reward`]), `奖励语应与清单一致，实际：${celebrateText}`)
  return celebrateText
}
async function assertNoOverflow(page, label) {
  const r = await page.evaluate(() => {
    const overlay = document.querySelector('.magic-overlay')
    const vw = window.innerWidth
    const wide = []
    document.querySelectorAll('.magic-overlay, .magic-overlay *').forEach((el) => {
      const rect = el.getBoundingClientRect()
      if (rect.right > vw + 0.5 || rect.left < -0.5) {
        wide.push(`${el.tagName}.${String(el.className).slice(0, 80)} left=${rect.left.toFixed(1)} right=${rect.right.toFixed(1)}`)
      }
    })
    return {
      doc: document.documentElement.scrollWidth,
      win: vw,
      overlay: overlay ? overlay.scrollWidth : null,
      overlayClient: overlay ? overlay.clientWidth : null,
      wide: wide.slice(0, 10),
    }
  })
  assert(r.doc <= r.win + 1, `${label}：页面横向溢出 scrollWidth=${r.doc} innerWidth=${r.win}；越界元素：${r.wide.join(' | ')}`)
  if (r.overlay !== null) {
    assert(r.overlay <= r.overlayClient + 1, `${label}：魔法场景横向溢出 scrollWidth=${r.overlay} clientWidth=${r.overlayClient}；越界元素：${r.wide.join(' | ')}`)
  }
  // 魔法场景内的主按钮须在视口内（无遮挡、可点）
  const btn = page.locator('.magic-card button.primary').first()
  if ((await btn.count()) > 0) {
    const box = await btn.boundingBox()
    assert(box && box.x >= 0 && box.x + box.width <= r.win + 1, `${label}：主按钮超出视口 ${JSON.stringify(box)}`)
  }
}

async function main() {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/index.html 不存在：请先 npm run build')
    process.exit(2)
  }
  assert(QUESTIONS.length === 400, `岛题 ${QUESTIONS.length} ≠ 400`)
  assert(PRACTICE_ROOM.length === 60, `练功房 ${PRACTICE_ROOM.length} ≠ 60`)
  assert(LADDER_DRILLS.length === 62, `补题 ${LADDER_DRILLS.length} ≠ 62`)
  assert(QUESTIONS_FULL.length === 522, `题库全文解析出 ${QUESTIONS_FULL.length} 道，期望 522`)
  assert(Object.keys(MAGIC_DEFS).length === 3, `魔法关卡应为 3 个，实际 ${Object.keys(MAGIC_DEFS).length}`)
  for (const [id, def] of Object.entries(MAGIC_DEFS)) {
    assert(def.questionIds.length === 3, `${id} 复用题应为 3 道，实际 ${def.questionIds.length}`)
  }
  assert(REWARD_NAMES.length === 3, `魔法奖励应为 3 枚，实际 ${REWARD_NAMES.length}`)
  assert(new Set(REWARD_NAMES.map((r) => r.name)).size === 3, '3 枚魔法奖励名目应互不相同')

  const server = await serve()
  const port = server.address().port
  const base = `http://127.0.0.1:${port}/`
  const exe = findFirefox()
  const browser = await firefox.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
  console.log(`Firefox: ${exe ?? '(playwright 默认)'}`)

  async function newPage(seed = {}, viewport = undefined) {
    const ctx = await browser.newContext({ ...(viewport ? { viewport } : {}) })
    const page = await ctx.newPage()
    await page.addInitScript(mockInitScript())
    page.on('pageerror', (e) => console.log('  [pageerror]', e.message))
    if (Object.keys(seed).length > 0) {
      await page.goto(base, { waitUntil: 'domcontentloaded' })
      for (const [key, value] of Object.entries(seed)) {
        if (value === undefined) continue
        await page.evaluate(
          ([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)),
          [key, value],
        )
      }
      await page.goto(base, { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('.hero', { timeout: 5000 })
    }
    return { ctx, page }
  }

  // ① 三关出现条件：未拿里程碑不显示，拿到后出现
  await check('三关出现条件：未拿不显示、拿到后出现', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      assert((await page.locator('[data-testid="magic-entry"]').count()) === 0, '新号不应显示任何魔法关卡入口')
      const boxText = await page.locator('[data-testid="magic-box"]').innerText()
      assert(boxText.includes('魔法宝盒'), '宝盒初始为空也应可见')
      assert(boxText.includes(MAGIC_COPY['magic-box-empty']), `空宝盒应显示清单文案，实际：${boxText}`)
      assert((await page.locator('[data-testid="magic-box-count"]').innerText()).trim() === '0', '空宝盒计数应为 0')
      // 只拿 MS1 → 只出现魔法一
      await page.evaluate(([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)), [LADDER_KEY, milestoneSeed('M-MS1')])
      await gotoHome(page, base)
      assert((await page.locator('[data-testid="magic-entry"][data-magic="magic1"]').count()) === 1, '拿到 MS1 后应出现魔法关卡一')
      assert((await page.locator('[data-testid="magic-entry"][data-magic="magic2"]').count()) === 0, '只拿 MS1 时不应出现魔法关卡二')
      assert((await page.locator('[data-testid="magic-entry"][data-magic="magic3"]').count()) === 0, '只拿 MS1 时不应出现魔法关卡三')
      // 再拿 MS2 → 出现魔法二；再拿 MS3 → 出现魔法三
      await page.evaluate(([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)), [LADDER_KEY, milestoneSeed('M-MS1', 'M-MS2')])
      await gotoHome(page, base)
      assert((await page.locator('[data-testid="magic-entry"][data-magic="magic2"]').count()) === 1, '拿到 MS2 后应出现魔法关卡二')
      assert((await page.locator('[data-testid="magic-entry"][data-magic="magic3"]').count()) === 0, '未拿 MS3 时不应出现魔法关卡三')
      await page.evaluate(([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)), [LADDER_KEY, milestoneSeed('M-MS1', 'M-MS2', 'M-MS3')])
      await gotoHome(page, base)
      assert((await page.locator('[data-testid="magic-entry"]').count()) === 3, '三枚里程碑都拿到后应出现 3 个魔法关卡入口')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ② 复用题与原题逐字相同（题目/选项/答案/讲解四项比对）+ 在前置关卡题池内 + 奖励名不重复
  await check('复用题逐字相同 + 前置题池内 + 奖励名不重复', async () => {
    // 静态比对：题号存在、在前置池内、奖励名与 17 枚勋章不重复、无表扬词
    for (const [magicId, def] of Object.entries(MAGIC_DEFS)) {
      for (const qid of def.questionIds) {
        const q = QUESTIONS_FULL.find((x) => x.id === qid)
        assert(q, `${magicId} 的复用题 ${qid} 在题库中不存在`)
        assert(MAGIC_PREREQ_POOLS[magicId].includes(qid), `${magicId} 的复用题 ${qid} 不在其里程碑前置关卡题池内`)
      }
      const skills = def.questionIds.map((qid) => QUESTIONS_FULL.find((x) => x.id === qid).explain)
      assert(new Set(skills).size === 3, `${magicId} 的 3 道复用题讲解应各不相同`)
    }
    for (const r of REWARD_NAMES) {
      assert(!MEDAL_NAMES.includes(r.name), `魔法奖励「${r.name}」与现有勋章重名`)
    }
    assert(MEDAL_NAMES.length === 17, `现有勋章应为 17 枚，实际 ${MEDAL_NAMES.length}`)
    for (const [id, text] of Object.entries(MAGIC_COPY)) {
      assert(!text.includes('太棒了') && !text.includes('太棒啦'), `魔法文案 ${id} 不应含表扬词堆砌：${text}`)
    }
    // 动态比对：魔法关卡里渲染的每道题，与原题逐字相同
    const { ctx, page } = await newPage({ [LADDER_KEY]: milestoneSeed('M-MS1', 'M-MS2', 'M-MS3') })
    try {
      await gotoHome(page, base)
      for (const magicId of ['magic1', 'magic2', 'magic3']) {
        const expectedIds = MAGIC_DEFS[magicId].questionIds
        await page.locator(`[data-testid="magic-entry-go"][data-magic="${magicId}"]`).click()
        await page.waitForSelector('[data-testid="magic-intro"]', { timeout: 5000 })
        await page.locator('[data-testid="magic-start"]').click()
        await page.waitForSelector('[data-testid="magic-quiz"]', { timeout: 5000 })
        for (let qi = 0; qi < 3; qi++) {
          const q = await currentQuestion(page)
          assert(q.id === expectedIds[qi], `${magicId} 第 ${qi + 1} 道应为 ${expectedIds[qi]}，实际渲染 ${q.id}`)
          // 读 .option-art-label 的文字（即选项原文）；不用 innerText：徽章是 flex 子项，
          // innerText 会在徽章与文字间插换行（"🐰\n7"）。
          const domOptions = await page.evaluate(() =>
            [...document.querySelectorAll('.magic-card .option')].map((b) =>
              b.querySelector('.option-art-label')?.textContent.trim() ??
              b.textContent.trim().replace(/^[🐰🐶🐱🐼]/u, ''),
            ),
          )
          const sortedDom = domOptions.map((t) => t.trim()).sort()
          const sortedOrig = [...q.options].sort()
          assert(JSON.stringify(sortedDom) === JSON.stringify(sortedOrig), `${q.id} 选项与原题不一致：${JSON.stringify(sortedDom)} vs ${JSON.stringify(sortedOrig)}`)
          await clickOptionText(page, q.options[q.answer])
          await page.waitForSelector('.magic-card .correct-box', { timeout: 5000 })
          const shownExplain = (await page.locator('.magic-card .correct-box .explain').innerText()).trim()
          assert(shownExplain === q.explain, `${q.id} 讲解与原题不一致：${shownExplain} vs ${q.explain}`)
          if (qi < 2) {
            await clickPrimary(page, '下一题')
            await sleep(150)
          }
        }
        await clickPrimary(page, '看庆祝')
        await page.waitForSelector('[data-testid="magic-celebrate"]', { timeout: 5000 })
        await page.locator('[data-testid="magic-home"]').click()
        await page.waitForSelector('.hero', { timeout: 5000 })
      }
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ③ 答错提示重做不罚、3 道全对才庆祝发奖
  await check('答错提示重做不罚、3 道全对才庆祝发奖', async () => {
    const { ctx, page } = await newPage({ [LADDER_KEY]: milestoneSeed('M-MS1') })
    try {
      await gotoHome(page, base)
      const before = await getStore(page, LADDER_KEY)
      await page.locator('[data-testid="magic-entry-go"][data-magic="magic1"]').click()
      await page.waitForSelector('[data-testid="magic-intro"]', { timeout: 5000 })
      await page.locator('[data-testid="magic-start"]').click()
      await page.waitForSelector('[data-testid="magic-quiz"]', { timeout: 5000 })
      // 第 1 道先答错：提示出现、不写进度、不庆祝；再答对才能前进
      const q1 = await currentQuestion(page)
      await clickOptionText(page, q1.options[(q1.answer + 1) % q1.options.length])
      await page.waitForSelector('[data-testid="magic-hint"]', { timeout: 5000 })
      const afterWrong = await getStore(page, LADDER_KEY)
      assert(JSON.stringify(afterWrong) === JSON.stringify(before), '魔法答错后阶梯键不应有任何写入')
      const island = await getStore(page, ISLAND_KEY)
      assert(!island || Object.keys(island.answered ?? {}).length === 0, '魔法答题不应写岛屿进度')
      await clickOptionText(page, q1.options[q1.answer])
      await page.waitForSelector('.magic-card .correct-box', { timeout: 5000 })
      await clickPrimary(page, '下一题')
      await sleep(150)
      // 第 2、3 道答对
      for (let qi = 1; qi < 3; qi++) {
        const q = await currentQuestion(page)
        await clickOptionText(page, q.options[q.answer])
        await page.waitForSelector('.magic-card .correct-box', { timeout: 5000 })
        if (qi < 2) {
          await clickPrimary(page, '下一题')
          await sleep(150)
        } else {
          await clickPrimary(page, '看庆祝')
        }
      }
      await page.waitForSelector('[data-testid="magic-celebrate"]', { timeout: 5000 })
      const ladder = await getStore(page, LADDER_KEY)
      assert(ladder.magic?.magic1, '3 道全对后魔法一奖励应写进宝盒')
      assert(!ladder.magic?.magic2 && !ladder.magic?.magic3, '只过魔法一不应发其他奖励')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ④ 奖励进宝盒、宝盒 3/3 计数、首页 + 家长报告可见；再玩不重复发奖
  await check('奖励进宝盒 3/3、首页 + 家长报告可见、再玩不重复发奖', async () => {
    const { ctx, page } = await newPage({ [LADDER_KEY]: milestoneSeed('M-MS1', 'M-MS2', 'M-MS3') })
    try {
      await gotoHome(page, base)
      for (const magicId of ['magic1', 'magic2', 'magic3']) {
        await playMagicLevel(page, magicId)
        await page.locator('[data-testid="magic-home"]').click()
        await page.waitForSelector('.hero', { timeout: 5000 })
      }
      const boxCount = (await page.locator('[data-testid="magic-box-count"]').innerText()).trim()
      assert(boxCount === '3', `宝盒计数应为 3，实际 ${boxCount}`)
      const boxText = await page.locator('[data-testid="magic-box"]').innerText()
      assert(boxText.includes(MAGIC_COPY['magic-box-complete']), `集满后宝盒应显示清单文案，实际：${boxText}`)
      for (const r of REWARD_NAMES) {
        assert(boxText.includes(r.name), `首页宝盒应显示奖励「${r.name}」`)
        const slotState = await page.locator(`[data-testid="magic-slot"][data-magic="magic${REWARD_NAMES.indexOf(r) + 1}"]`).getAttribute('data-state')
        assert(slotState === 'earned', `宝盒槽位 ${r.name} 应为 earned，实际 ${slotState}`)
      }
      // 家长报告可见
      await page.locator('[data-testid="nav-parent"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('家长报告'), null, { timeout: 5000 })
      const parentBox = await page.locator('[data-testid="parent-magic-box"]').innerText()
      assert(parentBox.includes('魔法宝盒'), '家长报告应有魔法宝盒卡片')
      assert(parentBox.includes('3/3'), `家长报告宝盒应为 3/3，实际：${parentBox}`)
      for (const r of REWARD_NAMES) {
        assert(parentBox.includes(r.name), `家长报告宝盒应显示奖励「${r.name}」`)
      }
      // 再玩魔法一并通过：计数仍为 3，获得时间不变（不重复发奖）
      const before = await getStore(page, LADDER_KEY)
      await gotoHome(page, base)
      await playMagicLevel(page, 'magic1')
      const after = await getStore(page, LADDER_KEY)
      assert(after.magic.magic1 === before.magic.magic1, '再玩一次不应重写奖励获得时间')
      assert(Object.keys(after.magic).length === 3, '再玩一次后宝盒仍应为 3 枚')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑤ 魔法关卡不卡下一级阶梯
  await check('魔法关卡不卡下一级阶梯', async () => {
    const seed = ladderSeed({
      trained: { L2A: POOLS.L2A, L3S: POOLS.L3S },
      quizzes: { L2A: quizRecord(true, 9), L3S: quizRecord(true, 10) },
      medals: { 'M-L2A': new Date().toISOString(), 'M-L3S': new Date().toISOString(), 'M-MS1': new Date().toISOString() },
      reviews: {},
    })
    const { ctx, page } = await newPage({ [LADDER_KEY]: seed })
    try {
      await gotoHome(page, base)
      const l4aBefore = await page.locator('[data-testid="ladder-node"][data-level="L4A"]').getAttribute('data-status')
      assert(l4aBefore === 'current', `魔法一未过时 L4加 应为 current，实际 ${l4aBefore}`)
      const l4sBefore = await page.locator('[data-testid="ladder-node"][data-level="L4S"]').getAttribute('data-status')
      assert(l4sBefore === 'current', `魔法一未过时 L4减 应为 current，实际 ${l4sBefore}`)
      await playMagicLevel(page, 'magic1')
      await page.locator('[data-testid="magic-home"]').click()
      await page.waitForSelector('.hero', { timeout: 5000 })
      const l4aAfter = await page.locator('[data-testid="ladder-node"][data-level="L4A"]').getAttribute('data-status')
      assert(l4aAfter === 'current', `魔法一通过后 L4加 仍应为 current，实际 ${l4aAfter}`)
      const l4sAfter = await page.locator('[data-testid="ladder-node"][data-level="L4S"]').getAttribute('data-status')
      assert(l4sAfter === 'current', `魔法一通过后 L4减 仍应为 current，实际 ${l4sAfter}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑥ P0 家长预览：进魔法关卡答题+通关后进度与宝盒 0 变化
  await check('P0 预览进魔法关卡答题+通关后进度与宝盒 0 变化', async () => {
    const eightDaysAgo = new Date(Date.now() - 8 * 86400000).toISOString()
    const seed = {
      [ISLAND_KEY]: {
        answered: {
          'M01-Q01': { questionId: 'M01-Q01', module: 1, correct: true, answeredAt: new Date().toISOString() },
          'M01-Q02': { questionId: 'M01-Q02', module: 1, correct: false, answeredAt: new Date().toISOString() },
        },
        stars: { 'M01-Q01': 1 },
        lastPlayedAt: new Date().toISOString(),
      },
      [PRACTICE_KEY]: {
        answered: Object.fromEntries(
          PRACTICE_ROOM.slice(0, 12).map((q, i) => [
            q.id,
            { questionId: q.id, module: 0, correct: i < 11, answeredAt: new Date().toISOString() },
          ]),
        ),
        groups: {},
        lastPlayedAt: new Date().toISOString(),
      },
      [LADDER_KEY]: ladderSeed({
        trained: { L1: PR(13, 24) },
        quizzes: { L1: quizRecord(true, 9) },
        medals: { 'M-L1': eightDaysAgo, 'M-MS1': new Date().toISOString() },
        reviews: { L1: { dueAt: new Date(Date.now() - 86400000).toISOString(), dimmed: false, lastScore: null, lastAt: null } },
      }),
      'number-logic-quest-voice-v1': '测试系统语音',
      'number-logic-quest-cloud-voice-v1': 'xiaoxiao',
    }
    const { ctx, page } = await newPage(seed)
    const SNAP_KEYS = [ISLAND_KEY, PRACTICE_KEY, LADDER_KEY, 'number-logic-quest-voice-v1', 'number-logic-quest-cloud-voice-v1', PREVIEW_KEY]
    const snapshot = () =>
      page.evaluate((keys) => {
        const out = {}
        keys.forEach((k) => { out[k] = window.localStorage.getItem(k) })
        return out
      }, SNAP_KEYS)
    const openPreview = async () => {
      await page.locator('[data-testid="nav-settings"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('设置'), null, { timeout: 5000 })
      await page.locator('[data-testid="parent-preview-toggle"]').click()
      await page.waitForSelector('[data-testid="adult-check"]', { timeout: 5000 })
      const q = await page.locator('[data-testid="adult-check"] p').first().innerText()
      const m = q.match(/(\d+)\s*\+\s*(\d+)/)
      assert(m, `成人验证题应为两位数加法，实际：${q}`)
      await page.locator('[data-testid="adult-check-input"]').fill(String(Number(m[1]) + Number(m[2])))
      await page.locator('[data-testid="adult-check-submit"]').click()
      await page.waitForSelector('[data-testid="preview-banner"]', { timeout: 5000 })
    }
    try {
      await gotoHome(page, base)
      const before = await snapshot()
      assert(before[LADDER_KEY] && before[ISLAND_KEY], '播种后进度键应存在')
      await openPreview()
      await gotoHome(page, base)
      // 预览下 3 个魔法关卡入口全部出现（锁失效）
      assert((await page.locator('[data-testid="magic-entry"]').count()) === 3, '预览开后 3 个魔法关卡入口应全部出现')
      // 预览里通关魔法一：先答错一次，再 3 道全对
      const celebrateText = await playMagicLevel(page, 'magic1', { wrongFirst: true })
      assert(celebrateText.includes(MAGIC_COPY['magic-preview-note']), `预览庆祝页应显示清单里的预览提示，实际：${celebrateText}`)
      await page.locator('[data-testid="magic-home"]').click()
      await page.waitForSelector('.hero', { timeout: 5000 })
      // 清除按钮在预览下保持禁用
      await page.locator('[data-testid="nav-settings"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('设置'), null, { timeout: 5000 })
      assert((await page.locator('[data-testid="clear-progress-btn"]').isDisabled()) === true, '预览打开时清除进度按钮应禁用')
      await page.locator('[data-testid="parent-preview-toggle"]').click()
      await sleep(200)
      assert((await page.locator('[data-testid="preview-banner"]').count()) === 0, '关掉预览后横条应消失')
      await gotoHome(page, base)
      const boxCount = (await page.locator('[data-testid="magic-box-count"]').innerText()).trim()
      assert(boxCount === '0', `预览通关后宝盒仍应为 0，实际 ${boxCount}`)
      const after = await snapshot()
      for (const k of SNAP_KEYS) {
        if (k === PREVIEW_KEY) continue
        assert(after[k] === before[k], `预览操作后 ${k} 不应变化`)
      }
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑦ 390px 与 1280px 下魔法场景无溢出、无遮挡
  await check('390px 与 1280px 下魔法场景无溢出、无遮挡', async () => {
    for (const vp of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      const { ctx, page } = await newPage({ [LADDER_KEY]: milestoneSeed('M-MS1', 'M-MS2', 'M-MS3') }, vp)
      try {
        await gotoHome(page, base)
        await assertNoOverflow(page, `${vp.width}px 首页`)
        await page.locator('[data-testid="magic-entry-go"][data-magic="magic1"]').click()
        await page.waitForSelector('[data-testid="magic-intro"]', { timeout: 5000 })
        await assertNoOverflow(page, `${vp.width}px 魔法任务语`)
        await page.locator('[data-testid="magic-start"]').click()
        await page.waitForSelector('[data-testid="magic-quiz"]', { timeout: 5000 })
        await assertNoOverflow(page, `${vp.width}px 魔法做题`)
        const q = await currentQuestion(page)
        await clickOptionText(page, q.options[q.answer])
        await page.waitForSelector('.magic-card .correct-box', { timeout: 5000 })
        await assertNoOverflow(page, `${vp.width}px 魔法反馈`)
        await clickPrimary(page, '下一题')
        await sleep(150)
        for (let qi = 1; qi < 3; qi++) {
          const qq = await currentQuestion(page)
          await clickOptionText(page, qq.options[qq.answer])
          await page.waitForSelector('.magic-card .correct-box', { timeout: 5000 })
          if (qi < 2) {
            await clickPrimary(page, '下一题')
            await sleep(150)
          } else {
            await clickPrimary(page, '看庆祝')
          }
        }
        await page.waitForSelector('[data-testid="magic-celebrate"]', { timeout: 5000 })
        await assertNoOverflow(page, `${vp.width}px 魔法庆祝`)
        assert((await pageErrors(page)).length === 0, `${vp.width}px 页面报错：${(await pageErrors(page)).join('; ')}`)
      } finally { await ctx.close() }
    }
  })

  // ⑧ magic-copy.json 与 App 内实际文案逐字一致
  await check('magic-copy.json 与 App 内实际文案逐字一致', async () => {
    assert(existsSync(MAGIC_COPY_PATH), `清单文件不存在：${MAGIC_COPY_PATH}`)
    const list = JSON.parse(readFileSync(MAGIC_COPY_PATH, 'utf8'))
    assert(Array.isArray(list), '清单应为数组')
    const ids = list.map((x) => x.id)
    assert(new Set(ids).size === ids.length, '清单 id 应唯一')
    assert(list.length === Object.keys(MAGIC_COPY).length, `清单应为 ${Object.keys(MAGIC_COPY).length} 条，实际 ${list.length}`)
    for (const item of list) {
      assert(typeof item.text === 'string' && item.text.length > 0, `清单 ${item.id} 文本不应为空`)
      assert(!item.text.includes('{') && !item.text.includes('}'), `清单 ${item.id} 不应含占位符`)
      assert(MAGIC_COPY[item.id] !== undefined, `清单 ${item.id} 在 App 的 MAGIC_COPY 里不存在`)
      assert(MAGIC_COPY[item.id] === item.text, `清单 ${item.id} 与 App 文案不一致：${item.text} vs ${MAGIC_COPY[item.id]}`)
    }
    for (const id of Object.keys(MAGIC_COPY)) {
      assert(ids.includes(id), `App 文案 ${id} 在清单里缺失`)
    }
    // 渲染层抽查：任务语、答错提示、庆祝语、奖励语、宝盒文案逐字出现在页面上
    const { ctx, page } = await newPage({ [LADDER_KEY]: milestoneSeed('M-MS1') })
    try {
      await gotoHome(page, base)
      const boxText = await page.locator('[data-testid="magic-box"]').innerText()
      assert(boxText.includes(MAGIC_COPY['magic-box-title']), '首页宝盒标题应与清单一致')
      const celebrateText = await playMagicLevel(page, 'magic1', { wrongFirst: true })
      assert(celebrateText.includes(MAGIC_COPY['magic1-celebrate']), '庆祝页庆祝语应与清单一致')
      assert(celebrateText.includes(MAGIC_COPY['magic1-reward']), '庆祝页奖励语应与清单一致')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑨ 结果弹框（2026-12-10）：答对弹框、答错不弹框；圆点答错标 wrong、答对变 on
  await check('结果弹框：答对弹框、答错不弹框、圆点 wrong/on', async () => {
    const { ctx, page } = await newPage({ [LADDER_KEY]: milestoneSeed('M-MS1') })
    try {
      await gotoHome(page, base)
      await page.locator('[data-testid="magic-entry-go"][data-magic="magic1"]').click()
      await page.waitForSelector('[data-testid="magic-intro"]', { timeout: 5000 })
      await page.locator('[data-testid="magic-start"]').click()
      await page.waitForSelector('[data-testid="magic-quiz"]', { timeout: 5000 })
      const q = await currentQuestion(page)
      // 答错：不弹框，inline 提示在；第 1 个圆点标 wrong
      await clickOptionText(page, q.options[(q.answer + 1) % q.options.length])
      await sleep(400)
      assert((await page.locator('[data-testid="result-dialog"]').count()) === 0, '魔法答错不应弹框')
      assert((await page.locator('[data-testid="magic-hint"]').count()) === 1, '魔法答错应显示 inline 提示')
      let dotCls = await page.locator('.magic-dot').nth(0).evaluate((el) => el.className)
      assert(dotCls.includes('wrong'), `魔法答错题圆点应为 wrong，实际：${dotCls}`)
      // 答对：弹框，标题/讲解/下一题/回首页
      await clickOptionText(page, q.options[q.answer])
      await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
      const title = (await page.locator('[data-testid="result-dialog-title"]').innerText()).trim()
      assert(title.includes('对了'), `魔法答对框标题应含“对了”，实际：${title}`)
      const body = await page.locator('[data-testid="result-dialog-body"]').innerText()
      assert(body.includes(q.explain), '魔法答对框应含讲解全文')
      const nextText = (await page.locator('[data-testid="result-dialog-next"]').innerText()).trim()
      assert(nextText.includes('下一题'), `魔法答对框主按钮应为下一题，实际：${nextText}`)
      assert((await page.locator('[data-testid="result-dialog-back"]').count()) === 1, '魔法答对框应有“回首页”次按钮')
      dotCls = await page.locator('.magic-dot').nth(0).evaluate((el) => el.className)
      assert(dotCls.includes('on') && !dotCls.includes('wrong'), `魔法答对后圆点应为 on，实际：${dotCls}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return '魔法 MS1 答错圆点 wrong、答对弹框'
    } finally { await ctx.close() }
  })

  await browser.close()
  server.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} 通过`)
  if (failed.length) {
    console.log('失败项:')
    failed.forEach((r) => console.log(` - ${r.name}: ${r.detail}`))
    process.exit(1)
  }
  console.log('✅ 数字魔法关卡检查全部通过')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
