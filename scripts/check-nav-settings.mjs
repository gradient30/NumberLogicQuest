// 无头自查：导航与设置重构（TopNav 四项 + 设置页 + 首页清理 + 窄屏不溢出）
// 用法：先 npm run build，再 node scripts/check-nav-settings.mjs
// Playwright Firefox + mock speechSynthesis（不真发声，只记录 utterance 的文本与语音）。
// 只读题库（取答案键），不改数据；不碰 Worker、不推代码。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { firefox } from 'playwright-core'
import { stripWrongPrefix } from '../src/speech.ts'
import { CLOUD_VOICE_STORAGE_KEY } from '../src/voice.ts'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const DATA_DIR = path.join(ROOT, 'src', 'data')

const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const PRACTICE_ALL_DONE = { answered: {}, groups: { 1: { done: true, correct: 12 }, 2: { done: true, correct: 12 }, 3: { done: true, correct: 12 }, 4: { done: true, correct: 12 }, 5: { done: true, correct: 12 } }, lastPlayedAt: null }
const ISLAND_KEY = 'number-logic-quest-progress-v1'

const MOCK_VOICES = [
  { name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN' },
  { name: 'Google 普通话（中国大陆）', lang: 'zh_CN' },
  { name: 'Microsoft Yunyang Online', lang: 'zh-TW' },
  { name: 'Google US English', lang: 'en-US' },
  // 同名重复项：选择器应去重，只列一次
  { name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN' },
]

// ---------- 题库解析（只读，用于取答案键；不改数据） ----------
function loadQuestionsFull() {
  const files = readdirSync(DATA_DIR).filter((f) => /^m\d+\.ts$/.test(f) || f === 'practiceRoom.ts')
  const qs = []
  const re =
    /\bid: '(M\d+-Q\d+|PR-Q\d+)',[\s\S]*?story: '([^']*)',[\s\S]*?question: '([^']*)',[\s\S]*?options: \[([^\]]*)\],\s*answer: (\d+),[\s\S]*?explain: '([^']*)',/g
  for (const f of files) {
    const src = readFileSync(path.join(DATA_DIR, f), 'utf8')
    for (const m of src.matchAll(re)) {
      const options = [...m[4].matchAll(/'([^']*)'/g)].map((x) => x[1])
      qs.push({ id: m[1], story: m[2], question: m[3], options, answer: Number(m[5]), explain: m[6] })
    }
  }
  return qs
}
const QUESTIONS_FULL = loadQuestionsFull()

// ---------- 静态服务器（只 serving dist/） ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }
function serve() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      // 构建产物 base 为 /NumberLogicQuest/（见 vite.config.ts），去掉该前缀再映射到 dist/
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

// ---------- mock speechSynthesis（页面脚本运行前注入） ----------
function mockInitScript() {
  return `(() => {
    const voices = ${JSON.stringify(MOCK_VOICES)};
    window.__spoken = [];
    window.__pageErrors = [];
    window.addEventListener('error', (e) => window.__pageErrors.push(String(e.message)));
    class MockUtterance {
      constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; this.onend = null; this.onerror = null; }
    }
    // Firefox 的 window.speechSynthesis 是只有 getter 的自有属性，直接赋值会被静默忽略，
    // 必须用 defineProperty 覆盖；SpeechSynthesisUtterance 同理。
    const listeners = new Set();
    const mock = {
      getVoices() { return voices.map((v) => ({ ...v })); },
      speak(u) {
        window.__spoken.push({ text: u.text, voice: u.voice ? u.voice.name : null, lang: u.lang, rate: u.rate, pitch: u.pitch });
        setTimeout(() => { try { u.onend && u.onend(); } catch (e) {} }, 10);
      },
      cancel() {},
      pause() {},
      resume() {},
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

// ---------- 测试小工具 ----------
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

async function viewName(page) {
  return page.evaluate(() => {
    if (document.querySelector('.hero')) return 'home'
    if (document.querySelector('.quiz-title')) return 'quiz'
    if (document.querySelector('.print-toolbar')) return 'print'
    const h1 = document.querySelector('h1')?.textContent ?? ''
    if (h1.includes('练功房')) return 'practice'
    if (h1.includes('家长报告')) return 'parent'
    if (h1.includes('设置')) return 'settings'
    return 'unknown:' + h1
  })
}
async function topnavCount(page) {
  return page.locator('[data-testid="topnav"]').count()
}
async function gotoHome(page, base) {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.hero', { timeout: 5000 })
}
async function navTo(page, testid, expectView) {
  await page.locator(`[data-testid="${testid}"]`).click()
  await page.waitForFunction(
    (v) => {
      if (v === 'home') return !!document.querySelector('.hero')
      if (v === 'quiz') return !!document.querySelector('.quiz-title')
      const h1 = document.querySelector('h1')?.textContent ?? ''
      if (v === 'practice') return h1.includes('练功房')
      if (v === 'parent') return h1.includes('家长报告')
      if (v === 'settings') return h1.includes('设置')
      return false
    },
    expectView,
    { timeout: 5000 },
  )
  const got = await viewName(page)
  assert(got === expectView, `点 ${testid} 后视图为 ${got}，期望 ${expectView}`)
  assert((await topnavCount(page)) === 1, `${expectView} 视图应显示顶部导航`)
}
async function quizQuestion(page) {
  const title = (await page.locator('.quiz-title').innerText()).trim()
  const question = (await page.locator('.quiz-question').innerText()).trim()
  const story = (await page.locator('.quiz-story').innerText()).trim()
  const matches = QUESTIONS_FULL.filter((q) => q.story === story && q.question === question)
  assert(matches.length === 1, `题干定位到 ${matches.length} 道题（标题=${title}）`)
  return matches[0]
}
async function clickOption(page, text) {
  await page.locator('.option', { hasText: text }).first().click()
  await sleep(150)
}
async function noHorizontalOverflow(page) {
  return page.evaluate(() => {
    const doc = document.documentElement
    const nav = document.querySelector('[data-testid="topnav"]')
    const navRect = nav ? nav.getBoundingClientRect() : null
    return {
      scrollWidth: doc.scrollWidth,
      innerWidth: window.innerWidth,
      navRight: navRect ? Math.round(navRect.right) : null,
      navScrollWidth: nav ? nav.scrollWidth : null,
      navClientWidth: nav ? nav.clientWidth : null,
    }
  })
}
function assertNoOverflow(m, where) {
  assert(
    m.scrollWidth <= m.innerWidth,
    `${where} 横向溢出：scrollWidth=${m.scrollWidth} > innerWidth=${m.innerWidth}`,
  )
  if (m.navRight !== null) {
    assert(
      m.navRight <= m.innerWidth + 1,
      `${where} 导航右缘超出视口：right=${m.navRight}，innerWidth=${m.innerWidth}`,
    )
  }
}

// ---------- 主流程 ----------
async function main() {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/index.html 不存在：请先 npm run build')
    process.exit(2)
  }
  assert(QUESTIONS_FULL.length === 460, `题库全文解析出 ${QUESTIONS_FULL.length} 道，期望 460`)

  const server = await serve()
  const port = server.address().port
  const base = `http://127.0.0.1:${port}/`
  const exe = findFirefox()
  const browser = await firefox.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
  console.log(`Firefox: ${exe ?? '(playwright 默认)'}`)

  async function newPage({ viewport, presetPractice, presetCloud } = {}) {
    const ctx = await browser.newContext({ ...(viewport ? { viewport } : {}) })
    const page = await ctx.newPage()
    if (presetPractice !== undefined) {
      await page.addInitScript(
        `window.localStorage.setItem(${JSON.stringify(PRACTICE_KEY)}, ${JSON.stringify(
          JSON.stringify(presetPractice),
        )});`,
      )
    }
    if (presetCloud !== undefined) {
      await page.addInitScript(
        `window.localStorage.setItem(${JSON.stringify(CLOUD_VOICE_STORAGE_KEY)}, ${JSON.stringify(presetCloud)});`,
      )
    }
    await page.addInitScript(mockInitScript())
    page.on('pageerror', (e) => console.log('  [pageerror]', e.message))
    return { ctx, page }
  }

  // ① 导航四项互相切换到正确视图，且导航始终显示
  {
    const { ctx, page } = await newPage()
    try {
      await check('① 导航四项互相切换到正确视图', async () => {
        await gotoHome(page, base)
        assert((await viewName(page)) === 'home', '初始应为首页')
        assert((await topnavCount(page)) === 1, '首页应显示顶部导航')
        await navTo(page, 'nav-practice', 'practice')
        await navTo(page, 'nav-parent', 'parent')
        await navTo(page, 'nav-settings', 'settings')
        await navTo(page, 'nav-home', 'home')
        await navTo(page, 'nav-parent', 'parent')
        await navTo(page, 'nav-practice', 'practice')
        return '首页 ⇄ 练功房 ⇄ 家长报告 ⇄ 设置，6 次切换均到正确视图，导航始终显示'
      })

      // ② 首页不再有 practice-card 与 voice-picker
      await check('② 首页不再有 practice-card 与 voice-picker', async () => {
        await navTo(page, 'nav-home', 'home')
        assert((await page.locator('.practice-card').count()) === 0, '首页仍有 .practice-card')
        assert(
          (await page.locator('[data-testid="voice-picker"]').count()) === 0,
          '首页仍有 data-testid="voice-picker"',
        )
        assert(
          (await page.locator('.parent-link', { hasText: '打印练习卷' }).count()) === 1,
          '首页底部的打印练习卷按钮应保留',
        )
        return 'practice-card=0，voice-picker=0，打印入口按钮仍在'
      })

      // ③ M09 岛卡提示：练功房未完成时建议先练方法，点击进练功房
      await check('③a M09 岛卡提示（未完成）：建议先练方法，点击进练功房', async () => {
        await navTo(page, 'nav-home', 'home')
        const hint = await page.locator('.module-hint').innerText()
        assert(
          hint.includes('进岛前建议先练方法'),
          `未完成时 M09 提示不符：${JSON.stringify(hint)}`,
        )
        await page.locator('.module-hint').click()
        await page.waitForFunction(
          () => document.querySelector('h1')?.textContent.includes('练功房'),
          { timeout: 5000 },
        )
        assert((await viewName(page)) === 'practice', '点 M09 提示后应进练功房视图')
        return `提示=${JSON.stringify(hint.trim())}，点击进练功房`
      })
    } finally {
      await ctx.close()
    }
  }

  // ③b M09 岛卡提示：练功房全部完成时切换为“方法已练，直接进岛”
  {
    const allDone = {
      answered: {},
      groups: {
        1: { done: true, correct: 12 },
        2: { done: true, correct: 12 },
        3: { done: true, correct: 12 },
        4: { done: true, correct: 12 },
        5: { done: true, correct: 12 },
      },
      lastPlayedAt: null,
    }
    const { ctx, page } = await newPage({ presetPractice: allDone })
    try {
      await check('③b M09 岛卡提示（已完成）：方法已练，直接进岛', async () => {
        await gotoHome(page, base)
        const hint = await page.locator('.module-hint').innerText()
        assert(
          hint.includes('方法已练，直接进岛'),
          `全部完成时 M09 提示不符：${JSON.stringify(hint)}`,
        )
        return `提示=${JSON.stringify(hint.trim())}`
      })
    } finally {
      await ctx.close()
    }
  }

  // ④ 练功房：从导航进，答错回队尾，进度写练功房键，岛进度不受影响
  {
    const { ctx, page } = await newPage()
    try {
      await check('④ 练功房做一题：答错回队尾 + 练功房键写入 + 岛进度不受影响', async () => {
        await gotoHome(page, base)
        await navTo(page, 'nav-practice', 'practice')
        await page.locator('.module-card', { hasText: '补数对' }).first().click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        // 第 1 题答错
        const q1 = await quizQuestion(page)
        const wrongText = q1.options.find((o, i) => i !== q1.answer)
        await clickOption(page, wrongText)
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        const shownWrong = (await page.locator('.wrong-box .explain').innerText()).trim()
        assert(shownWrong === stripWrongPrefix(q1.explain), '练功房答错显示讲解不符')
        assert(!shownWrong.startsWith('太棒了'), `答错反馈仍带太棒了前缀：${shownWrong}`)
        assert(await page.locator('button.primary', { hasText: '下一题' }).isEnabled(), '答错后下一题按钮应可用')
        // 其余 11 题答对
        for (let n = 0; n < 11; n++) {
          await page.locator('button.primary', { hasText: '下一题' }).click()
          await sleep(200)
          const q = await quizQuestion(page)
          await clickOption(page, q.options[q.answer])
          await page.waitForSelector('.correct-box', { timeout: 5000 })
        }
        // 下一题应回到队尾重练的第 1 题
        await page.locator('button.primary', { hasText: '下一题' }).click()
        await sleep(200)
        const qBack = await quizQuestion(page)
        assert(qBack.id === q1.id, `队尾重练的题不是第 1 题：${qBack.id}，期望 ${q1.id}`)
        // 重练答对，完成本组
        await clickOption(page, qBack.options[qBack.answer])
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        await page.locator('button.primary', { hasText: '完成本组' }).click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        const result = (await page.locator('.quiz-story').innerText()).trim()
        assert(result.includes('12/12'), `本组结果不符：${result}`)
        // 进度校验：练功房键写了第 1 组 done，岛进度键无答题记录
        const practice = await page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? 'null'), PRACTICE_KEY)
        assert(practice && practice.groups['1']?.done === true, `练功房键未记第 1 组 done：${JSON.stringify(practice?.groups)}`)
        const answeredIds = Object.keys(practice?.answered ?? {}).filter((id) => id.startsWith('PR-Q'))
        assert(answeredIds.length === 12, `练功房键应记 12 道 PR 题，实际 ${answeredIds.length} 道`)
        const island = await page.evaluate((k) => window.localStorage.getItem(k), ISLAND_KEY)
        const islandAnswered = island ? Object.keys(JSON.parse(island).answered ?? {}) : []
        assert(islandAnswered.length === 0, `岛进度被污染：${islandAnswered.join(',')}`)
        return `${q1.id} 答错回队尾重练答对，本组 12/12；练功房键 groups[1].done=true，岛进度 0 条`
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑤ 设置：切云声音，刷新后仍选中；设置页本身含语音选择器
  {
    const { ctx, page } = await newPage()
    try {
      await check('⑤ 设置里切云声音，刷新后仍选中', async () => {
        await gotoHome(page, base)
        await navTo(page, 'nav-settings', 'settings')
        assert((await page.locator('[data-testid="voice-picker"]').count()) === 1, '设置页应有 voice-picker')
        const sectionH2 = await page.locator('section h2').first().innerText()
        assert(sectionH2.includes('语音'), `设置页语音节标题不符：${sectionH2}`)
        const rows = await page.locator('[data-testid="cloud-voice-row"]').count()
        assert(rows === 4, `云声音应有 4 行（含跟随系统默认），实际 ${rows} 行`)
        await page
          .locator('[data-testid="cloud-voice-row"][data-cloud-voice="yunyang"] [data-testid="cloud-voice-select"]')
          .click()
        await sleep(100)
        const saved = await page.evaluate((k) => window.localStorage.getItem(k), CLOUD_VOICE_STORAGE_KEY)
        assert(saved === 'yunyang', `云声音保存值不符：${saved}`)
        await page.reload({ waitUntil: 'domcontentloaded' })
        await page.waitForSelector('.hero', { timeout: 5000 })
        await navTo(page, 'nav-settings', 'settings')
        const sel = await page.$eval(
          '[data-testid="cloud-voice-row"].selected',
          (el) => el.getAttribute('data-cloud-voice'),
        )
        assert(sel === 'yunyang', `刷新后选中项不符：${sel}`)
        return `切到云扬，localStorage ${CLOUD_VOICE_STORAGE_KEY}=yunyang，刷新后仍选云扬`
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑥ 答题页与打印页不显示顶部导航；岛内答错反馈仍无“太棒了”前缀
  // 今日站按设计 §7 先指练功房：本块要进岛题，播种练功房全 done
  {
    const { ctx, page } = await newPage({ presetPractice: PRACTICE_ALL_DONE })
    try {
      await check('⑥a 答题页不显示顶部导航，答错反馈无太棒了前缀', async () => {
        await gotoHome(page, base)
        await page.locator('button', { hasText: '开始探险' }).first().click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        assert((await topnavCount(page)) === 0, '答题页不应显示顶部导航')
        const q = await quizQuestion(page)
        const wrongText = q.options.find((o, i) => i !== q.answer)
        await clickOption(page, wrongText)
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        const shown = (await page.locator('.wrong-box .explain').innerText()).trim()
        assert(shown === stripWrongPrefix(q.explain), `岛内答错显示讲解不符：${JSON.stringify(shown)}`)
        assert(!shown.startsWith('太棒了') && !shown.startsWith('答对'), `岛内答错反馈仍带前缀：${shown}`)
        return `${q.id} 答错，导航为 0，讲解无前缀`
      })
      await check('⑥b 打印页不显示顶部导航，首页打印入口仍可进', async () => {
        // ⑥a 答错后弹框开着：框内“回岛屿地图”直接回首页（题下返回被遮罩盖住）
        if ((await page.locator('[data-testid="result-dialog"]').count()) > 0) {
          await page.locator('[data-testid="result-dialog-back"]').click()
        } else {
          await page.locator('button.back', { hasText: '岛屿地图' }).click()
        }
        await page.waitForSelector('.hero', { timeout: 5000 })
        await page.locator('.parent-link', { hasText: '打印练习卷' }).click()
        await page.waitForSelector('.print-toolbar', { timeout: 5000 })
        assert((await viewName(page)) === 'print', '应进打印视图')
        assert((await topnavCount(page)) === 0, '打印页不应显示顶部导航')
        return '打印页导航为 0'
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑦ 窄屏 390px：首页 / 练功房 / 家长报告 / 设置均不溢出、无横向滚动
  {
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 } })
    try {
      await check('⑦ 窄屏 390px 下导航不溢出、无横向滚动', async () => {
        await gotoHome(page, base)
        assertNoOverflow(await noHorizontalOverflow(page), '首页 390px')
        await navTo(page, 'nav-practice', 'practice')
        assertNoOverflow(await noHorizontalOverflow(page), '练功房 390px')
        await navTo(page, 'nav-parent', 'parent')
        assertNoOverflow(await noHorizontalOverflow(page), '家长报告 390px')
        await navTo(page, 'nav-settings', 'settings')
        assertNoOverflow(await noHorizontalOverflow(page), '设置 390px')
        return '390px 下四视图 scrollWidth 均 <= innerWidth，导航右缘在视口内'
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑧ 宽屏 1280px：导航一行显示，不换行
  {
    const { ctx, page } = await newPage({ viewport: { width: 1280, height: 800 } })
    try {
      await check('⑧ 宽屏 1280px 下导航一行显示', async () => {
        await gotoHome(page, base)
        const m = await page.evaluate(() => {
          const nav = document.querySelector('[data-testid="topnav"]')
          const cs = window.getComputedStyle(nav)
          return { display: cs.display, wrap: cs.flexWrap, height: Math.round(nav.getBoundingClientRect().height) }
        })
        assert(m.display === 'flex', `宽屏导航 display=${m.display}，期望 flex`)
        assert(m.wrap === 'nowrap', `宽屏导航 flex-wrap=${m.wrap}，期望 nowrap`)
        return `display=flex，flex-wrap=nowrap，导航高 ${m.height}px`
      })
    } finally {
      await ctx.close()
    }
  }

  await browser.close()
  server.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} 通过`)
  if (failed.length > 0) {
    console.log('失败：' + failed.map((r) => r.name).join('；'))
    process.exit(1)
  }
}

main().catch((e) => {
  console.error('自查脚本异常：', e)
  process.exit(2)
})
