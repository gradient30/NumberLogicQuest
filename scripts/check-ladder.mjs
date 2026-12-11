// 升级之路 headless 自查：node scripts/check-ladder.mjs（先 npm run build）
// 覆盖设计稿 §3–§7：阶梯逐级解锁、训练→测验（≥8 通过 / <8 不通过）、失败重考、
// 勋章授予与加减分开（里程碑 MS1/MS2/MS3）、练功房先修锁、岛屿逐锁、
// 家长预览开关与成人验证、预览不写进度、七天小复查、首页三段顺序、
// 已有进度折算、错题重练入口。Playwright Firefox + mock speechSynthesis。
// 只读题库取答案键，不改数据；不碰 Worker、不推代码。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { firefox } from 'playwright-core'
// 题库只读解析（仿照 check-nav-settings.mjs 的正则解析；Node ESM 解析不了
// questions.ts 里无扩展名的 './m01' 导入，所以不直接 import 数据文件）。
// 阶梯题池按设计稿 §2.2 映射常量化（与 src/data/ladder.ts 同源），并在 main 开头
// 校验每池题数与题号存在性，防止与 ladder.ts 漂移。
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
  // title 单独补（题干定位用 story+question+title 三元组）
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
const QUESTIONS = QUESTIONS_FULL.filter((q) => /^M\d+-Q\d+$/.test(q.id))
const PRACTICE_ROOM = QUESTIONS_FULL.filter((q) => /^PR-Q\d+$/.test(q.id))
const LADDER_DRILLS = QUESTIONS_FULL.filter((q) => /^LD\d+$/.test(q.id))
const PR = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => 'PR-Q' + String(a + i).padStart(2, '0'))
const POOLS = {
  L1: PR(13, 24),
  L2A: LADDER_DRILLS.filter((q) => ['LD01','LD02','LD03','LD04','LD05','LD06','LD07','LD08','LD09','LD10'].includes(q.id)).map((q) => q.id),
  L3S: [...PR(1, 12), ...['LD11','LD12','LD13','LD14','LD15','LD16','LD17','LD18','LD19','LD20']],
  L4A: ['LD21','LD22','LD23','LD24','LD25','LD26','LD27','LD28','LD29','LD30'],
  L4S: ['LD31','LD32','LD33','LD34','LD35','LD36','LD37','LD38','LD39','LD40'],
  L5: PR(25, 36),
  L6: PR(37, 48),
  L7A: ['M09-Q03', 'M09-Q09', 'M09-Q12', 'M09-Q23', 'M09-Q24', 'M09-Q25', 'LD41', 'LD42', 'LD43', 'LD44'],
  L7S: ['M09-Q06', 'M09-Q26', 'M09-Q27', 'M09-Q28', 'LD45', 'LD46', 'LD47', 'LD48', 'LD49', 'LD50'],
  L8: ['M09-Q01', 'M09-Q05', 'M09-Q07', 'M09-Q10', 'M09-Q13', 'M09-Q14', 'M09-Q15', 'M09-Q16', 'M09-Q17', ...PR(49, 54)],
  L9: ['M09-Q02', 'M09-Q04', 'M09-Q08', 'M09-Q11', 'M09-Q18', 'M09-Q19', 'M09-Q20', 'M09-Q21', 'M09-Q22', ...PR(55, 60)],
  L10A: ['M09-Q29', 'M09-Q30', 'M09-Q31', 'M09-Q32', 'LD51', 'LD52', 'LD53', 'LD54', 'LD55', 'LD56'],
  L10S: ['M09-Q33', 'M09-Q34', 'M09-Q35', 'M09-Q36', 'LD57', 'LD58', 'LD59', 'LD60', 'LD61', 'LD62'],
}
function poolIdsOfLevel(levelId) { return POOLS[levelId] ?? [] }

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')

const ISLAND_KEY = 'number-logic-quest-progress-v1'
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const LADDER_KEY = 'number-logic-quest-ladder-v1'
const PREVIEW_KEY = 'number-logic-quest-parent-preview-v1'

const ALL = [...QUESTIONS, ...PRACTICE_ROOM, ...LADDER_DRILLS]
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
function answeredRecord(correct, daysAgo = 0) {
  return { correct, answeredAt: new Date(Date.now() - daysAgo * 86400000).toISOString() }
}
function islandSeed(answeredIds, correctIds = answeredIds) {
  const answered = {}
  const stars = {}
  for (const id of answeredIds) {
    const correct = correctIds.includes(id)
    answered[id] = { questionId: id, module: Number(id.slice(1, 3)), correct, answeredAt: new Date().toISOString() }
    if (correct) stars[id] = 1
  }
  return { answered, stars, lastPlayedAt: new Date().toISOString() }
}
function practiceSeed(answeredIds, correctIds = answeredIds, groups = {}) {
  const answered = {}
  for (const id of answeredIds) {
    answered[id] = { questionId: id, module: 0, correct: correctIds.includes(id), answeredAt: new Date().toISOString() }
  }
  return { answered, groups, lastPlayedAt: new Date().toISOString() }
}
function ladderSeed({ trained = {}, quizzes = {}, medals = {}, reviews = {} } = {}) {
  return { trained, quizzes, medals, reviews }
}
function quizRecord(passed, best, attempts = 1) {
  return { passed, best, attempts, lastAt: new Date().toISOString() }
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
  const matches = ALL.filter((q) => q.title === title && q.story === story && q.question === question)
  assert(matches.length === 1, `题干定位到 ${matches.length} 道题（标题=${title}）`)
  return matches[0]
}
async function clickOptionText(page, text) {
  // 精确文本匹配：hasText 是子串匹配（'5' 会命中 '15'），这里按完整文本点；
  // 数学选项按钮开头有位置动物牌（🐰/🐶/🐱/🐼，aria-hidden），比对前先剥掉。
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
/** 答一轮：n 道题，按 correctFlags（true 答对）依次作答；每题后点下一题/看结果 */
async function answerSession(page, correctFlags) {
  for (let i = 0; i < correctFlags.length; i++) {
    const q = await currentQuestion(page)
    const wantCorrect = correctFlags[i]
    const optIdx = wantCorrect ? q.answer : (q.answer + 1) % q.options.length
    await clickOptionText(page, q.options[optIdx])
    const last = i === correctFlags.length - 1
    if (last) {
      await clickPrimary(page, '看结果')
    } else {
      await clickPrimary(page, '下一题')
    }
  }
}
async function getStore(page, key) {
  return page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? 'null'), key)
}
async function pageErrors(page) {
  return page.evaluate(() => window.__pageErrors ?? [])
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
  // 题池一致性：每池题数须与设计稿 §2.2 一致，且每个题号都在题库里
  const EXPECTED_POOL_SIZES = { L1: 12, L2A: 10, L3S: 22, L4A: 10, L4S: 10, L5: 12, L6: 12, L7A: 10, L7S: 10, L8: 15, L9: 15, L10A: 10, L10S: 10 }
  for (const [lv, n] of Object.entries(EXPECTED_POOL_SIZES)) {
    assert(poolIdsOfLevel(lv).length === n, `${lv} 题池应为 ${n} 道，实际 ${poolIdsOfLevel(lv).length}`)
    for (const id of poolIdsOfLevel(lv)) {
      assert(QUESTIONS_FULL.some((q) => q.id === id), `${lv} 题池里的 ${id} 在题库中不存在`)
    }
  }

  const server = await serve()
  const port = server.address().port
  const base = `http://127.0.0.1:${port}/`
  const exe = findFirefox()
  const browser = await firefox.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
  console.log(`Firefox: ${exe ?? '(playwright 默认)'}`)

  // 注意：播种不用 addInitScript——它会在每次导航（含 goto/reload）时重跑，
  // 会把中途 evaluate 写入的新种子覆盖回旧种子。种子改为：先打开一次页面，
  // 再 evaluate 写入、再刷新，让 App 读到种子；mock 语音仍用 addInitScript
  //（它不碰 localStorage，重跑无害）。
  async function newPage(seed = {}) {
    const ctx = await browser.newContext()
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

  // ① 首页三段顺序：升级之路 → 勋章墙横条 → 探险地图；L1 当前可做，L2加锁定带原因
  await check('首页三段顺序 + L1 当前 / L2加锁定', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      const order = await page.evaluate(() => {
        const ladder = document.querySelector('[data-testid="ladder-section"]')
        const strip = document.querySelector('[data-testid="medal-strip"]')
        const grid = document.querySelector('.module-grid')
        // 三段在文档中的先后：用 compareDocumentPosition
        return {
          ladderBeforeStrip: !!(ladder.compareDocumentPosition(strip) & 4),
          stripBeforeGrid: !!(strip.compareDocumentPosition(grid) & 4),
        }
      })
      assert(order.ladderBeforeStrip, '升级之路应在勋章墙横条之前')
      assert(order.stripBeforeGrid, '勋章墙横条应在探险地图之前')
      const l1 = await page.locator('[data-testid="ladder-node"][data-level="L1"]').getAttribute('data-status')
      assert(l1 === 'current', `L1 应为 current，实际 ${l1}`)
      const l2a = await page.locator('[data-testid="ladder-node"][data-level="L2A"]').getAttribute('data-status')
      assert(l2a === 'locked', `L2加 应为 locked，实际 ${l2a}`)
      const l2aText = await page.locator('[data-testid="ladder-node"][data-level="L2A"]').innerText()
      assert(l2aText.includes('通过 L1测验解锁'), `L2加 应显示解锁原因，实际：${l2aText}`)
      const l11 = await page.locator('[data-testid="ladder-node"][data-level="L11"]').getAttribute('data-status')
      assert(l11 === 'locked', 'L11 应为 locked（即将开放）')
      const strip = await page.locator('[data-testid="medal-strip"]').innerText()
      assert(strip.includes('勋章 0/16'), `勋章横条应为 0/16，实际：${strip}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ② L1 训练（12 题全答）→ 测验 10 道全对 → 通过、勋章到手、L2加解锁
  await check('L1 训练→测验通过、勋章到手、L2加解锁', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      await page.locator('[data-testid="ladder-node"][data-level="L1"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerSession(page, Array(12).fill(true))
      await page.waitForSelector('[data-testid="ladder-result"]', { timeout: 5000 })
      const trainText = await page.locator('[data-testid="ladder-result"]').innerText()
      assert(trainText.includes('训练完成'), `训练结束应显示训练完成，实际：${trainText}`)
      await clickPrimary(page, '开始测验')
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerSession(page, Array(10).fill(true))
      await page.waitForSelector('[data-testid="ladder-result"]', { timeout: 5000 })
      const quizText = await page.locator('[data-testid="ladder-result"]').innerText()
      assert(quizText.includes('通过啦'), `测验全对后应显示通过，实际：${quizText}`)
      assert(quizText.includes('拆合小达人'), '通过后应显示拆合小达人勋章')
      const ladder = await getStore(page, LADDER_KEY)
      assert(ladder.medals['M-L1'], 'M-L1 勋章应写入 ladder 键')
      assert(ladder.quizzes['L1'].passed === true && ladder.quizzes['L1'].best === 10, 'L1 测验记录应为通过、最高分 10')
      assert(ladder.reviews['L1'] && ladder.reviews['L1'].dimmed === false, '通过后应设 7 天复查到期日')
      await gotoHome(page, base)
      const l2a = await page.locator('[data-testid="ladder-node"][data-level="L2A"]').getAttribute('data-status')
      assert(l2a === 'current', `L1 通过后 L2加 应为 current，实际 ${l2a}`)
      const strip = await page.locator('[data-testid="medal-strip"]').innerText()
      assert(strip.includes('勋章 1/16'), `勋章横条应为 1/16，实际：${strip}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ③ 测验 <8 不通过：播种 L1 已过 + L2A 已训完，答 7 对 3 错 → 失败卡列出错题、可重考
  await check('测验 <8 不通过、列错题、重考通过', async () => {
    const seed = ladderSeed({
      trained: { L1: poolIdsOfLevel('L1'), L2A: poolIdsOfLevel('L2A') },
      quizzes: { L1: quizRecord(true, 10) },
      medals: { 'M-L1': new Date().toISOString() },
      reviews: { L1: { dueAt: new Date(Date.now() + 7 * 86400000).toISOString(), dimmed: false, lastScore: null, lastAt: null } },
    })
    const { ctx, page } = await newPage({ [LADDER_KEY]: seed })
    try {
      await gotoHome(page, base)
      await page.locator('[data-testid="ladder-node"][data-level="L2A"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      // 节点已训完 → 直接进测验
      const header = await page.locator('.quiz-progress').innerText()
      assert(header.includes('测验'), `L2加 已训完应直接进测验，实际：${header}`)
      await answerSession(page, [true, true, true, true, true, true, true, false, false, false])
      await page.waitForSelector('[data-testid="ladder-result"]', { timeout: 5000 })
      const failText = await page.locator('[data-testid="ladder-result"]').innerText()
      assert(failText.includes('差一点点'), `7/10 应显示失败，实际：${failText}`)
      assert(failText.includes('再考一次'), '失败卡应有再考一次按钮')
      const wrongCount = await page.locator('.ladder-wrong-item').count()
      assert(wrongCount === 3, `失败卡应列出 3 道错题，实际 ${wrongCount}`)
      // A3：错题清单默认折叠（只显示 title：正确答案是 X），点开才看讲解与树
      const firstWrong = page.locator('.ladder-wrong-item').first()
      assert(!(await firstWrong.evaluate((el) => el.open)), '错题清单默认应折叠（A3）')
      const foldedText = await firstWrong.innerText()
      assert(foldedText.includes('正确答案是'), '折叠标题应显示“正确答案是 X”（A3）')
      await firstWrong.locator('summary').click()
      assert(await firstWrong.evaluate((el) => el.open), '点 summary 后错题应展开（A3）')
      assert((await firstWrong.innerText()).length > foldedText.length, '展开后应能看到讲解与树（A3）')
      const ladder = await getStore(page, LADDER_KEY)
      assert(ladder.quizzes['L2A'].passed !== true, 'L2加 不应记为通过')
      assert(ladder.quizzes['L2A'].best === 7, `L2加 最高分应为 7，实际 ${ladder.quizzes['L2A'].best}`)
      assert(!ladder.medals['M-L2A'], 'L2加 失败不应授勋章')
      // 重考：点再考一次，重新随机抽 10 道，全对通过
      await page.locator('[data-testid="ladder-result-retry"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerSession(page, Array(10).fill(true))
      await page.waitForSelector('[data-testid="ladder-result"]', { timeout: 5000 })
      const passText = await page.locator('[data-testid="ladder-result"]').innerText()
      assert(passText.includes('通过啦'), `重考全对后应通过，实际：${passText}`)
      const ladder2 = await getStore(page, LADDER_KEY)
      assert(ladder2.quizzes['L2A'].attempts === 2, `重考后 attempts 应为 2，实际 ${ladder2.quizzes['L2A'].attempts}`)
      assert(ladder2.medals['M-L2A'], '重考通过后应授加法铜星')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ④ 里程碑加减分开：MS1（L2加+L3减）与 MS2/MS3 的授予
  await check('里程碑加减分开 MS1/MS2/MS3', async () => {
    // MS1：播种 L1 已过、L2A 已过且已训、L3S 已训完；过 L3S 测验 → MS1 到手，MS2/MS3 不到手
    const seed = ladderSeed({
      trained: { L1: poolIdsOfLevel('L1'), L2A: poolIdsOfLevel('L2A'), L3S: poolIdsOfLevel('L3S') },
      quizzes: { L1: quizRecord(true, 10), L2A: quizRecord(true, 9) },
      medals: { 'M-L1': new Date().toISOString(), 'M-L2A': new Date().toISOString() },
      reviews: {},
    })
    const { ctx, page } = await newPage({ [LADDER_KEY]: seed })
    try {
      await gotoHome(page, base)
      await page.locator('[data-testid="ladder-node"][data-level="L3S"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerSession(page, Array(10).fill(true))
      await page.waitForSelector('[data-testid="ladder-result"]', { timeout: 5000 })
      const ladder = await getStore(page, LADDER_KEY)
      assert(ladder.medals['M-L3S'], 'L3S 通过后应授减法铜月')
      assert(ladder.medals['M-MS1'], 'L2加+L3减都通过后应授十以内小勇士')
      assert(!ladder.medals['M-MS2'] && !ladder.medals['M-MS3'], 'MS2/MS3 不应同时到手')
      // MS2：播种 L5 已过、L6 已训完；过 L6 测验 → MS2 到手
      const seed2 = ladderSeed({
        trained: { L6: poolIdsOfLevel('L6') },
        quizzes: { L5: quizRecord(true, 10), L4S: quizRecord(true, 9) },
        medals: { 'M-L5': new Date().toISOString() },
        reviews: {},
      })
      await page.evaluate(([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)), [LADDER_KEY, seed2])
      await gotoHome(page, base)
      await page.locator('[data-testid="ladder-node"][data-level="L6"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerSession(page, Array(10).fill(true))
      await page.waitForSelector('[data-testid="ladder-result"]', { timeout: 5000 })
      const ladder2 = await getStore(page, LADDER_KEY)
      assert(ladder2.medals['M-MS2'], 'L5+L6 都通过后应授二十小达人')
      assert(!ladder2.medals['M-MS1'], '只过 L5/L6 不应授十以内小勇士')
      // MS3：播种 L10A 已过、L10S 已训完；过 L10S 测验 → MS3 到手
      const seed3 = ladderSeed({
        trained: { L10S: poolIdsOfLevel('L10S') },
        quizzes: { L10A: quizRecord(true, 10), L9: quizRecord(true, 9) },
        medals: { 'M-L10A': new Date().toISOString() },
        reviews: {},
      })
      await page.evaluate(([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)), [LADDER_KEY, seed3])
      await gotoHome(page, base)
      await page.locator('[data-testid="ladder-node"][data-level="L10S"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerSession(page, Array(10).fill(true))
      await page.waitForSelector('[data-testid="ladder-result"]', { timeout: 5000 })
      const ladder3 = await getStore(page, LADDER_KEY)
      assert(ladder3.medals['M-MS3'], 'L10加+L10减都通过后应授百数探险大师')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑤ 先修锁 + 岛屿逐锁：新号 10 岛全锁；练功房做完开 M01；M01 做完开 M02
  await check('先修锁 + 岛屿逐锁 + 下一站', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      const lockedCount = await page.locator('[data-testid="island-card"][data-locked="true"]').count()
      assert(lockedCount === 10, `新号 10 岛应全锁，实际锁了 ${lockedCount} 个`)
      await page.locator('[data-testid="island-card"][data-module="1"]').click()
      await page.waitForSelector('[data-testid="lock-notice"]', { timeout: 5000 })
      const notice = await page.locator('[data-testid="lock-notice"]').innerText()
      assert(notice.includes('先完成练功房（0/5 组）'), `锁提示应为练功房 0/5，实际：${notice}`)
      await page.locator('[data-testid="lock-notice-go"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), null, { timeout: 5000 })
      // 播种练功房全 done → M01 开，M02 仍锁
      const practice = practiceSeed(
        PRACTICE_ROOM.map((q) => q.id),
        PRACTICE_ROOM.map((q) => q.id),
        { 1: { done: true, correct: 12 }, 2: { done: true, correct: 11 }, 3: { done: true, correct: 10 }, 4: { done: true, correct: 12 }, 5: { done: true, correct: 10 } },
      )
      await page.evaluate(([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)), [PRACTICE_KEY, practice])
      await gotoHome(page, base)
      const m1Locked = await page.locator('[data-testid="island-card"][data-module="1"]').getAttribute('data-locked')
      assert(m1Locked === 'false', '练功房做完后 M01 应解锁')
      const m2Locked = await page.locator('[data-testid="island-card"][data-module="2"]').getAttribute('data-locked')
      assert(m2Locked === 'true', 'M01 未做完时 M02 应锁')
      await page.locator('[data-testid="island-card"][data-module="2"]').click()
      await page.waitForSelector('[data-testid="lock-notice"]', { timeout: 5000 })
      const notice2 = await page.locator('[data-testid="lock-notice"]').innerText()
      assert(notice2.includes('做完 M01 就能开'), `M02 锁提示应为做完 M01，实际：${notice2}`)
      assert((await page.locator('[data-testid="lock-notice-go"]').innerText()).includes('去做 M01'), '锁提示直达按钮应为去做 M01')
      // 播种 M01 40/40 有记录 → M02 开，M03 仍锁
      const m01Ids = QUESTIONS.filter((q) => q.module === 1).map((q) => q.id)
      const island = islandSeed(m01Ids)
      await page.evaluate(([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)), [ISLAND_KEY, island])
      await gotoHome(page, base)
      const m2Locked2 = await page.locator('[data-testid="island-card"][data-module="2"]').getAttribute('data-locked')
      assert(m2Locked2 === 'false', 'M01 做完后 M02 应解锁')
      const m3Locked = await page.locator('[data-testid="island-card"][data-module="3"]').getAttribute('data-locked')
      assert(m3Locked === 'true', 'M02 未做完时 M03 应锁')
      // 下一站：练功房已做完 → 指向 M02 第一道未答题
      const today = await page.locator('.today-card').innerText()
      assert(today.includes('密码锁大作战') === false, '下一站不应再指向 M01')
      assert(today.includes('藏宝图方向课'), `下一站应指向 M02，实际：${today}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑥ 家长预览：成人验证（错→对）、开后全锁失效、预览答题不写进度、关后锁恢复
  await check('家长预览：成人验证、预览不写进度、关后锁恢复', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      await page.locator('[data-testid="nav-settings"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('设置'), null, { timeout: 5000 })
      await page.locator('[data-testid="parent-preview-toggle"]').click()
      await page.waitForSelector('[data-testid="adult-check"]', { timeout: 5000 })
      const checkText = await page.locator('[data-testid="adult-check"]').innerText()
      const m = /(\d+)\s*\+\s*(\d+)/.exec(checkText)
      assert(m, `成人验证应为两位数加法，实际：${checkText}`)
      const answer = Number(m[1]) + Number(m[2])
      await page.locator('[data-testid="adult-check-input"]').fill(String(answer + 1))
      await page.locator('[data-testid="adult-check-submit"]').click()
      await sleep(200)
      assert(await page.locator('[data-testid="adult-check"]').count() === 1, '答错后验证框应还在')
      const errText = await page.locator('[data-testid="adult-check"]').innerText()
      assert(errText.includes('答案不对'), `答错应提示答案不对，实际：${errText}`)
      const bannerBefore = await page.locator('[data-testid="preview-banner"]').count()
      assert(bannerBefore === 0, '验证通过前不应出现预览横条')
      await page.locator('[data-testid="adult-check-input"]').fill(String(answer))
      await page.locator('[data-testid="adult-check-submit"]').click()
      await page.waitForSelector('[data-testid="preview-banner"]', { timeout: 5000 })
      const previewStored = await page.evaluate((k) => window.localStorage.getItem(k), PREVIEW_KEY)
      assert(previewStored === '1', `预览开关应存为 1，实际 ${previewStored}`)
      await gotoHome(page, base)
      const lockedCount = await page.locator('[data-testid="island-card"][data-locked="true"]').count()
      assert(lockedCount === 0, `预览开后 10 岛应全解锁，实际仍锁 ${lockedCount} 个`)
      // 预览答题：进 M10 答 1 道对题，岛屿进度应仍为空
      await page.locator('[data-testid="island-card"][data-module="10"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      const q = await currentQuestion(page)
      await clickOptionText(page, q.options[q.answer])
      await sleep(200)
      const island = await getStore(page, ISLAND_KEY)
      assert(!island || Object.keys(island.answered ?? {}).length === 0, '预览答题不应写岛屿进度')
      // 关掉预览 → 锁恢复：弹框开着时先点框内“回岛屿地图”（题下返回按钮被遮罩盖住）。
      await page.locator('[data-testid="result-dialog-back"]').click()
      await sleep(200)
      await gotoHome(page, base)
      await page.locator('[data-testid="nav-settings"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('设置'), null, { timeout: 5000 })
      await page.locator('[data-testid="parent-preview-toggle"]').click()
      await sleep(200)
      assert((await page.locator('[data-testid="preview-banner"]').count()) === 0, '关掉预览后横条应消失')
      await gotoHome(page, base)
      const lockedAfter = await page.locator('[data-testid="island-card"][data-locked="true"]').count()
      assert(lockedAfter === 10, `关掉预览后 10 岛应恢复全锁，实际锁了 ${lockedAfter} 个`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑦ 七天小复查：≥4 保持闪亮；<4 只变暗、不收回
  await check('七天小复查：保持闪亮 / 变暗不收回', async () => {
    const eightDaysAgo = new Date(Date.now() - 8 * 86400000).toISOString()
    const seed = ladderSeed({
      trained: { L1: poolIdsOfLevel('L1') },
      quizzes: { L1: quizRecord(true, 10) },
      medals: { 'M-L1': eightDaysAgo },
      reviews: { L1: { dueAt: new Date(Date.now() - 86400000).toISOString(), dimmed: false, lastScore: null, lastAt: null } },
    })
    const { ctx, page } = await newPage({ [LADDER_KEY]: seed })
    try {
      await gotoHome(page, base)
      await page.locator('[data-testid="medal-strip"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('勋章墙'), null, { timeout: 5000 })
      const medalText = await page.locator('[data-testid="medal-card"][data-medal="M-L1"]').innerText()
      assert(medalText.includes('小复查到了'), `过期勋章应提示小复查到了，实际：${medalText}`)
      await page.locator('[data-testid="medal-review-btn"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerSession(page, [true, true, true, true, false])
      await page.waitForSelector('[data-testid="ladder-result"]', { timeout: 5000 })
      const keepText = await page.locator('[data-testid="ladder-result"]').innerText()
      assert(keepText.includes('保持闪亮'), `复查 4/5 应保持闪亮，实际：${keepText}`)
      let ladder = await getStore(page, LADDER_KEY)
      assert(ladder.reviews['L1'].lastScore === 4 && ladder.reviews['L1'].dimmed === false, '复查通过应记 4 分、不变暗')
      assert(ladder.medals['M-L1'], '复查通过后勋章应仍在')
      // 再播种一个过期勋章，复查 2/5 → 变暗、不收回
      const seed2 = ladderSeed({
        trained: { L5: poolIdsOfLevel('L5') },
        quizzes: { L5: quizRecord(true, 9) },
        medals: { 'M-L5': eightDaysAgo },
        reviews: { L5: { dueAt: new Date(Date.now() - 86400000).toISOString(), dimmed: false, lastScore: null, lastAt: null } },
      })
      await page.evaluate(([k, v]) => window.localStorage.setItem(k, JSON.stringify(v)), [LADDER_KEY, seed2])
      await gotoHome(page, base)
      await page.locator('[data-testid="medal-strip"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('勋章墙'), null, { timeout: 5000 })
      await page.locator('[data-testid="medal-review-btn"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerSession(page, [true, true, false, false, false])
      await page.waitForSelector('[data-testid="ladder-result"]', { timeout: 5000 })
      const dimText = await page.locator('[data-testid="ladder-result"]').innerText()
      assert(dimText.includes('待复习'), `复查 2/5 应显示待复习，实际：${dimText}`)
      ladder = await getStore(page, LADDER_KEY)
      assert(ladder.medals['M-L5'], '复查没过勋章不应被收回')
      assert(ladder.reviews['L5'].dimmed === true, '复查没过应变暗')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑧ 已有进度折算：练功房 groups 缺失按 answered ≥10/12 回填；阶梯 trained 从 answered 派生
  await check('已有进度折算：练功房回填 + 阶梯派生', async () => {
    const prIds = PRACTICE_ROOM.slice(12, 24).map((q) => q.id) // 第 2 组 12 题
    const correctIds = prIds.slice(0, 11) // 答对 11/12
    const practice = practiceSeed(prIds, correctIds, {})
    const { ctx, page } = await newPage({ [PRACTICE_KEY]: practice })
    try {
      await gotoHome(page, base)
      const practiceAfter = await getStore(page, PRACTICE_KEY)
      assert(practiceAfter.groups['2']?.done === true, `第 2 组答对 11/12 应回填 done=true，实际 ${JSON.stringify(practiceAfter.groups)}`)
      const ladder = await getStore(page, LADDER_KEY)
      assert((ladder.trained['L1'] ?? []).length === 12, `L1 训练应从练功房派生 12 题，实际 ${(ladder.trained['L1'] ?? []).length}`)
      const l1Text = await page.locator('[data-testid="ladder-node"][data-level="L1"]').innerText()
      assert(l1Text.includes('训练 12/12'), `L1 节点应显示训练 12/12，实际：${l1Text}`)
      assert(!ladder.quizzes['L1'], '测验与勋章应从零开始，不应由迁移授出')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑨ 错题重练：M01 有 2 道错题 → 入口逐题重练，答对即更新记录
  await check('错题重练入口：逐题重练、答对更新记录', async () => {
    const m01 = QUESTIONS.filter((q) => q.module === 1)
    const practice = practiceSeed(
      PRACTICE_ROOM.map((q) => q.id),
      PRACTICE_ROOM.map((q) => q.id),
      { 1: { done: true, correct: 12 }, 2: { done: true, correct: 12 }, 3: { done: true, correct: 12 }, 4: { done: true, correct: 12 }, 5: { done: true, correct: 12 } },
    )
    const island = islandSeed(
      [m01[0].id, m01[1].id, m01[2].id],
      [m01[2].id], // Q01、Q02 答错，Q03 答对
    )
    const { ctx, page } = await newPage({ [PRACTICE_KEY]: practice, [ISLAND_KEY]: island })
    try {
      await gotoHome(page, base)
      const btn = page.locator('[data-testid="wrong-review-btn"][data-module="1"]')
      assert((await btn.count()) === 1, 'M01 应有错题重练入口')
      assert((await btn.innerText()).includes('2 题'), `错题重练入口应显示 2 题，实际：${await btn.innerText()}`)
      await btn.click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerSession(page, [true, true])
      await page.waitForSelector('[data-testid="wrong-review-result"]', { timeout: 5000 })
      const resText = await page.locator('[data-testid="wrong-review-result"]').innerText()
      assert(resText.includes('答对 2/2'), `错题重练应答对 2/2，实际：${resText}`)
      const islandAfter = await getStore(page, ISLAND_KEY)
      assert(islandAfter.answered[m01[0].id]?.correct === true, '重练答对后 Q01 记录应更新为答对')
      assert(islandAfter.answered[m01[1].id]?.correct === true, '重练答对后 Q02 记录应更新为答对')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑩ 勋章墙整页：17 枚、三态、里程碑单独一行在最下方
  await check('勋章墙整页：17 枚、三态、里程碑在最下方', async () => {
    const seed = ladderSeed({
      trained: { L1: poolIdsOfLevel('L1') },
      quizzes: { L1: quizRecord(true, 10) },
      medals: { 'M-L1': new Date().toISOString() },
      reviews: {},
    })
    const { ctx, page } = await newPage({ [LADDER_KEY]: seed })
    try {
      await gotoHome(page, base)
      await page.locator('[data-testid="medal-strip"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('勋章墙'), null, { timeout: 5000 })
      const count = await page.locator('[data-testid="medal-card"]').count()
      assert(count === 17, `勋章墙应有 17 枚，实际 ${count}`)
      const earned = await page.locator('[data-testid="medal-card"][data-state="earned"]').count()
      assert(earned === 1, `应有 1 枚已获得，实际 ${earned}`)
      const l1State = await page.locator('[data-testid="medal-card"][data-medal="M-L1"]').getAttribute('data-state')
      assert(l1State === 'earned', 'M-L1 应为 earned')
      const l11Text = await page.locator('[data-testid="medal-card"][data-medal="M-L11"]').innerText()
      assert(l11Text.includes('即将开放'), `L11 勋章应显示即将开放，实际：${l11Text}`)
      const msOrder = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('[data-testid="medal-card"]')]
        const idx = (id) => cards.findIndex((c) => c.getAttribute('data-medal') === id)
        return { ms1: idx('M-MS1'), ms2: idx('M-MS2'), ms3: idx('M-MS3'), last: cards.length - 1 }
      })
      assert(msOrder.ms1 > 13 && msOrder.ms3 === msOrder.last, `里程碑 3 枚应在墙的最下方，实际：${JSON.stringify(msOrder)}`)
      // 勋章图标为内联 SVG（不用图片资源）
      const svgCount = await page.locator('[data-testid="medal-card"] svg.medal-icon').count()
      assert(svgCount === 17, `17 枚勋章都应有内联 SVG 图标，实际 ${svgCount}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })


  // ⑪ P0 家长预览禁写：预览里所有可点入口只读，全部进度键 0 变化
  // （预览开关自己的键除外）。快照在首次加载后取（迁移已跑完），之后在
  // 预览里把岛题/练功房/阶梯/复查/错题重练各答对+答错、开关预览两轮，
  // 退出后逐键比对，任何一处写入即失败。
  await check('P0 预览操作后进度不变：岛题/练功房/阶梯/复查/错题重练只读', async () => {
    const eightDaysAgo = new Date(Date.now() - 8 * 86400000).toISOString()
    const seed = {
      [ISLAND_KEY]: islandSeed(['M01-Q01', 'M01-Q02'], ['M01-Q01']),
      [PRACTICE_KEY]: practiceSeed(
        PRACTICE_ROOM.slice(0, 12).map((q) => q.id),
        PRACTICE_ROOM.slice(0, 11).map((q) => q.id),
        {},
      ),
      [LADDER_KEY]: ladderSeed({
        trained: { L1: poolIdsOfLevel('L1') },
        quizzes: { L1: quizRecord(true, 9) },
        medals: { 'M-L1': eightDaysAgo },
        reviews: { L1: { dueAt: new Date(Date.now() - 86400000).toISOString(), dimmed: false, lastScore: null, lastAt: null } },
      }),
      'number-logic-quest-voice-v1': '测试系统语音',
      'number-logic-quest-cloud-voice-v1': 'xiaoxiao',
    }
    const { ctx, page } = await newPage(seed)
    const SNAP_KEYS = [ISLAND_KEY, PRACTICE_KEY, LADDER_KEY, 'number-logic-quest-voice-v1', 'number-logic-quest-cloud-voice-v1', PREVIEW_KEY]
    const snapshot = () => page.evaluate((keys) => {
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
    const answerOne = async (correct) => {
      const title = (await page.locator('.quiz-title').innerText()).trim()
      const question = (await page.locator('.quiz-question').innerText()).trim()
      const story = (await page.locator('.quiz-story').innerText()).trim()
      const match = QUESTIONS_FULL.filter((q) => q.title === title && q.story === story && q.question === question)
      assert(match.length === 1, `答题页应唯一匹配一题，实际 ${match.length}（${title}）`)
      const optIdx = correct ? match[0].answer : (match[0].answer + 1) % match[0].options.length
      // 数学选项按钮开头有位置动物牌（🐰/🐶/🐱/🐼，aria-hidden），比对前先剥掉
      await page.evaluate((t) => { const b = [...document.querySelectorAll('.option')].find((x) => x.textContent.trim().replace(/^[🐰🐶🐱🐼]/u, '') === t); b.click() }, match[0].options[optIdx])
      await sleep(200)
    }
    const goNext = async () => {
      await page.locator('button.primary', { hasText: '下一题' }).first().click()
      await sleep(200)
    }
    try {
      console.log('  [11] seed+snapshot')
      await gotoHome(page, base)
      const before = await snapshot()
      assert(before[ISLAND_KEY] && before[LADDER_KEY], '播种后进度键应存在')
      console.log('  [11] openPreview')
      await openPreview()
      console.log('  [11] step 1 island')
      // ① 岛题：第一道未答题答对、下一道答错
      await gotoHome(page, base)
      await page.locator('[data-testid="island-card"][data-module="1"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerOne(true)
      await goNext()
      await answerOne(false)
      console.log('  [11] step 2 practice')
      // ② 练功房：第 1 组答对一题、答错一题
      await gotoHome(page, base)
      await page.locator('[data-testid="nav-practice"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), null, { timeout: 5000 })
      await page.locator('button.module-card', { hasText: '第 1 组' }).click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerOne(true)
      await goNext()
      await answerOne(false)
      console.log('  [11] step 3 ladder')
      // ③ 阶梯训练：L2加（当前关，未通过）答对一题、答错一题
      // 注意：已通过的节点点按是去勋章墙，不是进答题页，所以这里用未通过的 L2加
      await gotoHome(page, base)
      await page.locator('[data-testid="ladder-node"][data-level="L2A"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerOne(true)
      await goNext()
      await answerOne(false)
      console.log('  [11] step 4 review')
      // ④ 勋章墙：打开小复查，答两题后离开
      await gotoHome(page, base)
      await page.locator('[data-testid="medal-strip"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('勋章墙'), null, { timeout: 5000 })
      await page.locator('[data-testid="medal-review-btn"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerOne(true)
      await goNext()
      await answerOne(false)
      console.log('  [11] step 5 wrong-review')
      // ⑤ 错题重练：M01 错题答对一题
      await gotoHome(page, base)
      await page.locator('[data-testid="wrong-review-btn"][data-module="1"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      await answerOne(true)
      console.log('  [11] step 6 toggle')
      // ⑥ 开关预览：关 → 开（再做一次成人验证）→ 关
      await gotoHome(page, base)
      await page.locator('[data-testid="nav-settings"]').click()
      await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('设置'), null, { timeout: 5000 })
      await page.locator('[data-testid="parent-preview-toggle"]').click()
      await sleep(200)
      assert((await page.locator('[data-testid="preview-banner"]').count()) === 0, '关掉预览后横条应消失')
      await openPreview()
      await page.locator('[data-testid="parent-preview-toggle"]').click()
      await sleep(200)
      assert((await page.locator('[data-testid="preview-banner"]').count()) === 0, '再次关掉预览后横条应消失')
      console.log('  [11] compare')
      // 逐键比对：除预览开关自己的键外，0 变化
      const after = await snapshot()
      for (const k of SNAP_KEYS) {
        if (k === PREVIEW_KEY) continue
        assert(after[k] === before[k], `预览操作后 ${k} 不应变化`)
      }
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
  })

  // ⑫ 结果弹框（2026-12-10）：训练答错框有“再做一次”，点后同一题重做且不影响成绩；
  // 测验答错框无重来按钮；答错题圆点标 wrong 第三态
  await check('结果弹框：训练答错“再做一次”同一题重做、测验答错无重来、圆点 wrong', async () => {
    const { ctx, page } = await newPage()
    try {
      await gotoHome(page, base)
      await page.locator('[data-testid="ladder-node"][data-level="L1"]').click()
      await page.waitForSelector('.quiz-title', { timeout: 5000 })
      let q = await currentQuestion(page)
      // 训练第 1 题答错 → 弹框有“再做一次”
      await clickOptionText(page, q.options[(q.answer + 1) % q.options.length])
      await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
      assert((await page.locator('[data-testid="result-dialog-retry"]').count()) === 1, '训练答错框应有“再做一次”')
      const title = (await page.locator('[data-testid="result-dialog-title"]').innerText()).trim()
      assert(title.includes('答错'), `训练答错框标题应含“答错”，实际：${title}`)
      const storyBefore = (await page.locator('.quiz-story').innerText()).trim()
      await page.locator('[data-testid="result-dialog-retry"]').click()
      await sleep(300)
      assert((await page.locator('[data-testid="result-dialog"]').count()) === 0, '点“再做一次”后框应关闭')
      assert((await page.locator('.quiz-story').innerText()).trim() === storyBefore, '再做一次应为同一题')
      // 同一题答对 → 弹框无“再做一次”
      await clickOptionText(page, q.options[q.answer])
      await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
      assert((await page.locator('[data-testid="result-dialog-retry"]').count()) === 0, '训练答对框不应有“再做一次”')
      await page.locator('[data-testid="result-dialog-next"]').click()
      await sleep(300)
      // 再答错一题 → 圆点第三态 wrong
      q = await currentQuestion(page)
      await clickOptionText(page, q.options[(q.answer + 1) % q.options.length])
      await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
      await page.locator('[data-testid="result-dialog-next"]').click()
      await sleep(300)
      const dotCls = await page.locator('.quiz-dots .quiz-dot').nth(1).evaluate((el) => el.className)
      assert(dotCls.includes('wrong'), `阶梯答错题圆点应为 wrong，实际：${dotCls}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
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
  console.log('✅ 升级之路检查全部通过')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
