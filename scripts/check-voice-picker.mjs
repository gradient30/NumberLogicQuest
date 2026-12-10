// 无头自查：语音选择器 + 答错去前缀 + 做题回归
// 用法：先 npm run build，再 node scripts/check-voice-picker.mjs
// Playwright Firefox + mock speechSynthesis（不真发声，只记录 utterance 的文本与语音）。
// mock 语音含 zh_CN 下划线写法、同名重复项与一个英文语音，用于校验归一化、去重与过滤。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { firefox } from 'playwright-core'
import { stripWrongPrefix, VOICE_STORAGE_KEY, PREVIEW_TEXT } from '../src/speech.ts'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const DATA_DIR = path.join(ROOT, 'src', 'data')

const MOCK_VOICES = [
  { name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN' },
  { name: 'Google 普通话（中国大陆）', lang: 'zh_CN' },
  { name: 'Microsoft Yunyang Online', lang: 'zh-TW' },
  { name: 'Google US English', lang: 'en-US' },
  // 同名重复项：选择器应去重，只列一次
  { name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN' },
]
const DEFAULT_VOICE = MOCK_VOICES[0].name // zh-CN 优先
const TAIWAN_VOICE = MOCK_VOICES[2].name // zh-TW，用于“选后生效”
const PREVIEW_SENTENCE = PREVIEW_TEXT

// 练功房全 done 播种：⑥⑦⑧ 要进岛题（答对反馈三段），否则“开始探险”先进练功房，
// PR 题答对反馈只有 2 段，脚本按岛题等 3 段会超时（测试脚本缺陷，非产品缺陷）。
// “选择了X”文本口径：与 App.tsx stripEmoji 同款（去全部 emoji、压空白、trim），
// 纯 emoji 选项 strip 后为空 → pickedText 为 ''、head 为空。
const stripEmoji = (s) =>
  s
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
const pickedMathText = (opt) => {
  const t = stripEmoji(opt)
  return t ? `选择了${t}` : ''
}
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const PRACTICE_ALL_DONE = { answered: {}, groups: { 1: { done: true, correct: 12 }, 2: { done: true, correct: 12 }, 3: { done: true, correct: 12 }, 4: { done: true, correct: 12 }, 5: { done: true, correct: 12 } }, lastPlayedAt: null }

// ---------- 题库解析（只读，用于取答案键；不改数据） ----------
function loadQuestions() {
  const files = readdirSync(DATA_DIR).filter((f) => /^m\d+\.ts$/.test(f) || f === 'practiceRoom.ts')
  const qs = []
  const re =
    /\bid: '(M\d+-Q\d+|PR-Q\d+)',[\s\S]*?options: \[([^\]]*)\],\s*answer: (\d+),[\s\S]*?explain: '([^']*)',/g
  for (const f of files) {
    const src = readFileSync(path.join(DATA_DIR, f), 'utf8')
    for (const m of src.matchAll(re)) {
      const options = [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1])
      qs.push({ id: m[1], options, answer: Number(m[3]), explain: m[4] })
    }
  }
  return qs
}
const QUESTIONS = loadQuestions()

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

async function lastSpoken(page, prevCount) {
  await page.waitForFunction((n) => window.__spoken.length > n, prevCount, { timeout: 5000 })
  return page.evaluate(() => window.__spoken[window.__spoken.length - 1])
}
async function spokenCount(page) {
  return page.evaluate(() => window.__spoken.length)
}
async function pageErrors(page) {
  return page.evaluate(() => window.__pageErrors)
}

async function gotoHome(page, base) {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  // 声音选择器已搬到设置页：首页只等导航出现
  await page.waitForSelector('[data-testid="topnav"]', { timeout: 5000 })
}
async function gotoSettings(page, base) {
  await gotoHome(page, base)
  await page.locator('[data-testid="nav-settings"]').click()
  await page.waitForSelector('[data-testid="voice-picker"]', { timeout: 5000 })
}
async function openFirstQuiz(page) {
  await page.locator('button', { hasText: '开始探险' }).first().click()
  await page.waitForSelector('.quiz-title', { timeout: 5000 })
  await sleep(100)
}
// 通过页面上的题干文字反查题库：题干在数据文件 story 字段里，解析时一并取出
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

// ---------- 主流程 ----------
async function main() {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/index.html 不存在：请先 npm run build')
    process.exit(2)
  }
  assert(QUESTIONS.length === 460, `题库解析出 ${QUESTIONS.length} 道，期望 460`)
  assert(QUESTIONS_FULL.length === 460, `题库全文解析出 ${QUESTIONS_FULL.length} 道，期望 460`)

  const server = await serve()
  const port = server.address().port
  const base = `http://127.0.0.1:${port}/`
  const exe = findFirefox()
  const browser = await firefox.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
  console.log(`Firefox: ${exe ?? '(playwright 默认)'}`)

  async function newPage(presetVoice, presetPractice) {
    if (presetVoice && typeof presetVoice === 'object') {
      presetPractice = presetVoice.presetPractice
      presetVoice = presetVoice.presetVoice
    }
    const ctx = await browser.newContext()
    const page = await ctx.newPage()
    if (presetPractice !== undefined) {
      await page.addInitScript(
        `window.localStorage.setItem(${JSON.stringify(PRACTICE_KEY)}, ${JSON.stringify(JSON.stringify(presetPractice))});`,
      )
    }
    if (presetVoice !== undefined) {
      await page.addInitScript(
        `window.localStorage.setItem(${JSON.stringify(VOICE_STORAGE_KEY)}, ${JSON.stringify(presetVoice)});`,
      )
    }
    await page.addInitScript(mockInitScript())
    page.on('pageerror', (e) => console.log('  [pageerror]', e.message))
    return { ctx, page }
  }

  // ⑥前置：stripWrongPrefix 单测 + 全库复核（不依赖浏览器）
  await check('⑥a stripWrongPrefix 单测（合成输入）', async () => {
    const cases = [
      ['太棒了！因为 1 加 2 等于 3，所以选 3。', '因为 1 加 2 等于 3，所以选 3。'],
      ['太棒啦！因为……', '因为……'],
      ['答对啦！因为……', '因为……'],
      ['答对了！因为……', '因为……'],
      ['因为 10 减 1 等于 9，所以选 9。', '因为 10 减 1 等于 9，所以选 9。'],
      ['小明说太棒了！真开心。', '小明说太棒了！真开心。'],
      ['', ''],
    ]
    for (const [input, want] of cases) {
      const got = stripWrongPrefix(input)
      assert(got === want, `stripWrongPrefix(${JSON.stringify(input)}) = ${JSON.stringify(got)}，期望 ${JSON.stringify(want)}`)
    }
    return '7 组用例通过'
  })
  await check('⑥b 全库讲解以“太棒了”开头仍为 0 道', async () => {
    const bad = QUESTIONS.filter((q) => q.explain.startsWith('太棒了') || q.explain.startsWith('太棒啦'))
    assert(bad.length === 0, `${bad.length} 道以太棒了开头：${bad.map((q) => q.id).join(',')}`)
    return `460 道讲解，0 道以太棒了/太棒啦开头`
  })

  // ① 选择器列出中文语音（含 zh_CN 归一化、同名去重、过滤英文）
  {
    const { ctx, page } = await newPage()
    try {
      await check('① 选择器列出中文语音（zh_CN 归一化、去重、过滤英文）', async () => {
        await gotoSettings(page, base)
        await page.waitForFunction(
          () => document.querySelectorAll('[data-testid="voice-row"]').length > 0,
          { timeout: 5000 },
        )
        const rows = await page.$$eval('[data-testid="voice-row"]', (els) =>
          els.map((el) => ({
            name: el.getAttribute('data-voice-name'),
            lang: el.querySelector('.voice-lang')?.textContent?.trim(),
          })),
        )
        assert(rows.length === 3, `列出 ${rows.length} 行，期望 3 行：${JSON.stringify(rows)}`)
        assert(rows[0].name === DEFAULT_VOICE, `第 1 行不是默认 zh-CN 语音：${rows[0].name}`)
        const google = rows.find((r) => r.name.includes('Google 普通话'))
        assert(google, '未列出 Google 普通话语音')
        assert(google.lang === 'zh-CN', `zh_CN 未归一化为 zh-CN，显示为 ${google.lang}`)
        assert(!rows.some((r) => r.name.includes('US English')), '英文语音不应列出')
        assert(new Set(rows.map((r) => r.name)).size === 3, '同名语音未去重')
        return rows.map((r) => `${r.name} (${r.lang})`).join('；')
      })

      // ② 试听调用指定语音读示例句，且不改保存的选择
      await check('② 试听用指定语音读示例句（不改保存）', async () => {
        const before = await spokenCount(page)
        await page
          .locator(`[data-testid="voice-row"][data-voice-name="${TAIWAN_VOICE}"] [data-testid="voice-preview"]`)
          .click()
        const u = await lastSpoken(page, before)
        assert(u.text === PREVIEW_SENTENCE, `试听文本不符：${JSON.stringify(u.text)}`)
        assert(u.voice === TAIWAN_VOICE, `试听语音不符：${u.voice}`)
        assert(u.rate === 0.9 && u.pitch === 1.05, `试听语速/音调不符：rate=${u.rate} pitch=${u.pitch}`)
        const saved = await page.evaluate((k) => window.localStorage.getItem(k), VOICE_STORAGE_KEY)
        assert(saved === null, `试听后不应写入保存，localStorage=${saved}`)
        return `voice=${u.voice}`
      })

      // ③ 选择后刷新仍选中，且后续朗读用该语音
      await check('③ 选择后刷新仍选中，后续朗读用该语音', async () => {
        await page
          .locator(`[data-testid="voice-row"][data-voice-name="${TAIWAN_VOICE}"] [data-testid="voice-select"]`)
          .click()
        await sleep(100)
        const saved = await page.evaluate((k) => window.localStorage.getItem(k), VOICE_STORAGE_KEY)
        assert(saved === TAIWAN_VOICE, `保存的语音名不符：${saved}`)
        await page.reload({ waitUntil: 'domcontentloaded' })
        // 刷新后视图回到首页，需重新点导航进设置
        await page.locator('[data-testid="nav-settings"]').click()
        await page.waitForSelector('[data-testid="voice-row"].selected', { timeout: 5000 })
        const sel = await page.$eval('[data-testid="voice-row"].selected', (el) =>
          el.getAttribute('data-voice-name'),
        )
        assert(sel === TAIWAN_VOICE, `刷新后选中项不符：${sel}`)
        // 做题在首页：先点导航回首页
        await page.locator('[data-testid="nav-home"]').click()
        await page.locator('button', { hasText: '开始探险' }).first().waitFor({ timeout: 5000 })
        await openFirstQuiz(page)
        const before = await spokenCount(page)
        await page.locator('[data-testid="speak-question"]').click()
        const u = await lastSpoken(page, before)
        assert(u.voice === TAIWAN_VOICE, `题目朗读语音不符：${u.voice}`)
        assert(u.text.includes('阿宝') || u.text.length > 5, '题目朗读文本为空')
        return `刷新后仍选 ${sel}，题目朗读 voice=${u.voice}`
      })
    } finally {
      await ctx.close()
    }
  }

  // ④ 未选定默认语音不变（仍优先 zh-CN）
  {
    const { ctx, page } = await newPage()
    try {
      await check('④ 未选定默认语音不变（优先 zh-CN）', async () => {
        await gotoHome(page, base)
        const saved = await page.evaluate((k) => window.localStorage.getItem(k), VOICE_STORAGE_KEY)
        assert(saved === null, `新会话应无保存语音，localStorage=${saved}`)
        await openFirstQuiz(page)
        const before = await spokenCount(page)
        await page.locator('[data-testid="speak-question"]').click()
        const u = await lastSpoken(page, before)
        assert(u.voice === DEFAULT_VOICE, `默认语音不符：${u.voice}，期望 ${DEFAULT_VOICE}`)
        return `voice=${u.voice}`
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑤ 保存的语音不存在时回落默认、不报错
  {
    const { ctx, page } = await newPage('不存在的语音')
    try {
      await check('⑤ 保存语音不存在时回落默认、不报错', async () => {
        await gotoSettings(page, base)
        const note = await page.locator('[data-testid="voice-picker"]').innerText()
        assert(note.includes('找不到了'), '应提示已选语音在本设备上找不到')
        // 做题在首页：先点导航回首页
        await page.locator('[data-testid="nav-home"]').click()
        await page.locator('button', { hasText: '开始探险' }).first().waitFor({ timeout: 5000 })
        await openFirstQuiz(page)
        const before = await spokenCount(page)
        await page.locator('[data-testid="speak-question"]').click()
        const u = await lastSpoken(page, before)
        assert(u.voice === DEFAULT_VOICE, `回落语音不符：${u.voice}，期望 ${DEFAULT_VOICE}`)
        const errs = await pageErrors(page)
        assert(errs.length === 0, `页面报错：${errs.join('; ')}`)
        return `回落 voice=${u.voice}，无页面报错`
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑥⑦⑧ 岛内：答错分支无“太棒了”前缀、答对分支不变、下一题导航正常
  // 播种练功房全 done：“开始探险”直进岛题（否则先进练功房做 PR 题，答对反馈只有 2 段）。
  {
    const { ctx, page } = await newPage(undefined, PRACTICE_ALL_DONE)
    try {
      await check('⑥ 答错分支显示与朗读均无“太棒了”前缀', async () => {
        await gotoHome(page, base)
        await openFirstQuiz(page)
        const q = await quizQuestion(page)
        const wrongText = q.options.find((o, i) => i !== q.answer)
        const before = await spokenCount(page)
        await clickOption(page, wrongText)
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        const shown = (await page.locator('.wrong-box .explain').innerText()).trim()
        assert(shown === stripWrongPrefix(q.explain), `显示讲解不符：${JSON.stringify(shown)}`)
        assert(!shown.startsWith('太棒了') && !shown.startsWith('答对'), `显示讲解仍带前缀：${shown}`)
        // 新语音模块把答错反馈分四段读：选择了 → 再想一想 → 答错前缀 → 讲解（云音频缺失时四段都走系统语音）。
        await page.waitForFunction((n) => window.__spoken.length >= n + 4, before, { timeout: 5000 })
        const spoken = await page.evaluate(() => window.__spoken.slice(-4))
        assert(spoken[0].text === pickedMathText(wrongText), `答错朗读第 1 段应为选择了：${spoken[0].text}`)
        assert(spoken[1].text === '再想一想。', `答错朗读第 2 段应为再想一想：${spoken[1].text}`)
        assert(spoken[2].text.startsWith('答错了，正确答案是'), `答错朗读第 3 段开头不符：${spoken[2].text}`)
        assert(spoken[3].text === stripWrongPrefix(q.explain), `答错朗读第 4 段应为去前缀讲解：${spoken[3].text}`)
        for (const s of spoken) {
          assert(!s.text.includes('太棒了'), `答错朗读含太棒了：${s.text}`)
          assert(!s.text.includes('答对啦') && !s.text.includes('答对了'), `答错朗读含答对前缀：${s.text}`)
        }
        return `${q.id} 答错，显示与朗读均已去前缀`
      })
      await check('⑦ 答对分支显示与朗读不变', async () => {
        await page.locator('button.primary', { hasText: '下一题' }).click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        const q = await quizQuestion(page)
        const before = await spokenCount(page)
        await clickOption(page, q.options[q.answer])
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        const shown = (await page.locator('.correct-box .explain').innerText()).trim()
        assert(shown === q.explain, `答对显示讲解被改动：${JSON.stringify(shown)}`)
        // 新语音模块把答对反馈分四段读：选择了 → 表扬语 → 讲解 → 加 1 颗星星（云音频缺失时四段都走系统语音）。
        await page.waitForFunction((n) => window.__spoken.length >= n + 4, before, { timeout: 5000 })
        const spoken = await page.evaluate(() => window.__spoken.slice(-4))
        assert(spoken[0].text === pickedMathText(q.options[q.answer]), `答对朗读第 1 段应为选择了：${spoken[0].text}`)
        assert(['答对了。', '正确。', '算对了。', '对了。'].includes(spoken[1].text), `答对朗读第 2 段应为表扬语：${spoken[1].text}`)
        assert(spoken[2].text === q.explain, `答对朗读第 3 段应为原讲解：${spoken[2].text}`)
        assert(spoken[3].text === '加 1 颗星星', `答对朗读第 4 段应为星星后缀：${spoken[3].text}`)
        return `${q.id} 答对，讲解原文不变`
      })
      await check('⑧a 岛内做题流程回归（下一题导航）', async () => {
        const t1 = await page.locator('.quiz-title').innerText()
        await page.locator('button.primary', { hasText: '下一题' }).click()
        await sleep(200)
        const t2 = await page.locator('.quiz-title').innerText()
        assert(t1 !== t2, '点下一题后题目未变')
        const disabled = await page.locator('.option').first().isDisabled()
        assert(!disabled, '新题选项应可点')
        return `已从「${t1}」到「${t2}」`
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑧ 练功房：各做一题答错、答对各一次，反馈与按钮状态正常
  {
    const { ctx, page } = await newPage()
    try {
      await check('⑧b 练功房做题流程回归（答错、答对各一次）', async () => {
        await gotoHome(page, base)
        await page.locator('[data-testid="nav-practice"]').click()
        await page.waitForSelector('.module-grid', { timeout: 5000 })
        await page.locator('.module-card', { hasText: '补数对' }).first().click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        // 第 1 题答错：新语音模块分四段读（选择了 → 再想一想 → 答错前缀 → 讲解），等四段都读完再断言。
        let q = await quizQuestion(page)
        const wrongText = q.options.find((o, i) => i !== q.answer)
        let before = await spokenCount(page)
        await clickOption(page, wrongText)
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        await page.waitForFunction((n) => window.__spoken.length >= n + 4, before, { timeout: 5000 })
        let spoken = await page.evaluate(() => window.__spoken.slice(-4))
        assert(!spoken[3].text.includes('太棒了'), `练功房答错朗读含太棒了：${spoken[3].text}`)
        assert(spoken[0].text === pickedMathText(wrongText), `练功房答错朗读第 1 段应为选择了：${spoken[0].text}`)
        assert(spoken[1].text === '再想一想。', `练功房答错朗读第 2 段应为再想一想：${spoken[1].text}`)
        assert(spoken[2].text.startsWith('答错了，正确答案是'), `练功房答错朗读第 3 段不符：${spoken[2].text}`)
        const shownWrong = (await page.locator('.wrong-box .explain').innerText()).trim()
        assert(shownWrong === stripWrongPrefix(q.explain), '练功房答错显示讲解不符')
        const nextBtn = page.locator('button.primary', { hasText: '下一题' })
        assert(await nextBtn.isEnabled(), '练功房答错后下一题按钮应可用')
        await nextBtn.click()
        await sleep(200)
        // 第 2 题答对：新语音模块分三段读（选择了 → 表扬语 → 讲解），等三段都读完再断言。
        q = await quizQuestion(page)
        before = await spokenCount(page)
        await clickOption(page, q.options[q.answer])
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        const shownOk = (await page.locator('.correct-box .explain').innerText()).trim()
        assert(shownOk === q.explain, '练功房答对显示讲解被改动')
        await page.waitForFunction((n) => window.__spoken.length >= n + 3, before, { timeout: 5000 })
        spoken = await page.evaluate(() => window.__spoken.slice(-3))
        assert(spoken[0].text === pickedMathText(q.options[q.answer]), `练功房答对朗读第 1 段应为选择了：${spoken[0].text}`)
        assert(spoken[2].text === q.explain, `练功房答对朗读第 3 段应为讲解：${spoken[2].text}`)
        assert(!spoken.some((s) => s.text.includes('加 1 颗星星')), '练功房不应读星星后缀')
        assert(await page.locator('button.primary', { hasText: '下一题' }).isEnabled(), '练功房答对后下一题按钮应可用')
        return `${q.id} 练功房答错+答对均正常`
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
