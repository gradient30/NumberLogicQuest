// 无头自查：新语音模块 voice.ts + 选择器扩展 + 兜底链
// 用法：先 npm run build，再 node scripts/check-voice-system.mjs
// Playwright Firefox + mock speechSynthesis（不真发声，只记录 utterance）
// + mock Audio（不真解码，只记录播放顺序）+ route 拦截 /audio/**（模拟缓存命中/缺失）。
// 不碰 Worker、不碰题库。
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { firefox } from 'playwright-core'
import { stripWrongPrefix, VOICE_STORAGE_KEY, PREVIEW_TEXT } from '../src/speech.ts'
import {
  CLOUD_VOICES,
  CLOUD_VOICE_STORAGE_KEY,
  cacheUrlFor,
  cacheUrlsFor,
  canonicalKeyText,
  fallbackChain,
  sha256Hex,
} from '../src/voice.ts'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const DATA_DIR = path.join(ROOT, 'src', 'data')

const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const ISLAND_PROGRESS_KEY = 'number-logic-quest-progress-v1'
const PRACTICE_ALL_DONE = { answered: {}, groups: { 1: { done: true, correct: 12 }, 2: { done: true, correct: 12 }, 3: { done: true, correct: 12 }, 4: { done: true, correct: 12 }, 5: { done: true, correct: 12 } }, lastPlayedAt: null }

const MOCK_VOICES = [
  { name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN' },
  { name: 'Google 普通话（中国大陆）', lang: 'zh_CN' },
  { name: 'Microsoft Yunyang Online', lang: 'zh-TW' },
  { name: 'Google US English', lang: 'en-US' },
  { name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN' },
]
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
const DEFAULT_VOICE = MOCK_VOICES[0].name // zh-CN 优先
const PREVIEW_SENTENCE = PREVIEW_TEXT
const PRAISES = ['答对了。', '正确。', '算对了。', '对了。']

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

// ---------- 静态服务器（只 serving dist/；/audio/** 由 page.route 拦截，不走这里） ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }
function serve() {
  return new Promise((resolve) => {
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

// ---------- mock speechSynthesis + mock Audio（页面脚本运行前注入） ----------
function mockInitScript() {
  return `(() => {
    const voices = ${JSON.stringify(MOCK_VOICES)};
    window.__spoken = [];
    window.__audioPlayed = [];
    window.__audioInstances = [];
    window.__pageErrors = [];
    window.addEventListener('error', (e) => window.__pageErrors.push(String(e.message)));
    class MockUtterance {
      constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; this.onend = null; this.onerror = null; }
    }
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
    // Mock Audio：不真解码，只记录 src 与播放顺序；play 后 20ms 触发 ended。
    class MockAudio {
      constructor() {
        this._src = '';
        this._listeners = {};
        this.onended = null;
        this.onerror = null;
        this.paused = true;
        window.__audioInstances.push(this);
      }
      set src(v) { this._src = v; }
      get src() { return this._src; }
      addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); }
      removeEventListener(t, fn) { this._listeners[t] = (this._listeners[t] || []).filter((f) => f !== fn); }
      _fire(t) {
        (this._listeners[t] || []).slice().forEach((f) => { try { f(); } catch (e) {} });
        if (t === 'ended' && typeof this.onended === 'function') { try { this.onended(); } catch (e) {} }
        if (t === 'error' && typeof this.onerror === 'function') { try { this.onerror(); } catch (e) {} }
      }
      play() {
        this.paused = false;
        window.__audioPlayed.push({ src: this._src });
        const self = this;
        setTimeout(() => { if (!self.paused) self._fire('ended'); }, 20);
        return Promise.resolve();
      }
      pause() { this.paused = true; }
      removeAttribute() { this._src = ''; }
      load() {}
    }
    Object.defineProperty(window, 'Audio', { value: MockAudio, configurable: true });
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
function skip(name, reason) {
  results.push({ name, ok: true, skipped: true, detail: reason })
  console.log(`SKIP  ${name} — ${reason}`)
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
async function audioPlayedCount(page) {
  return page.evaluate(() => window.__audioPlayed.length)
}
async function waitAudioPlayed(page, n, timeout = 5000) {
  await page.waitForFunction((n) => window.__audioPlayed.length >= n, n, { timeout })
}
async function pageErrors(page) {
  return page.evaluate(() => window.__pageErrors)
}
async function audioPaths(log) {
  return log.filter((u) => u.includes('/audio/')).map((u) => new URL(u).pathname)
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
  await page.waitForSelector('[data-testid="cloud-voice-row"]', { timeout: 5000 })
}
async function openFirstQuiz(page) {
  await page.locator('button', { hasText: '开始探险' }).first().click()
  await page.waitForSelector('.quiz-title', { timeout: 5000 })
  await sleep(100)
}
async function quizQuestion(page) {
  const question = (await page.locator('.quiz-question').innerText()).trim()
  const story = (await page.locator('.quiz-story').innerText()).trim()
  const matches = QUESTIONS_FULL.filter((q) => q.story === story && q.question === question)
  assert(matches.length === 1, `题干定位到 ${matches.length} 道题`)
  return matches[0]
}
async function clickOption(page, text) {
  await page.locator('.option', { hasText: text }).first().click()
  await sleep(150)
}
// “再读选项”期望段表：按屏幕显示顺序（.option-art-label），去 emoji 后非空读原样，
// 纯 emoji 读位置序号（与 App.tsx readOptionSegments 同口径）。
const ORDINALS = ['第一个', '第二个', '第三个', '第四个', '第五个', '第六个']
const expectedReadOptionSegments = (labels) =>
  labels.map((t, i) => {
    const s = stripEmoji(t)
    return s !== '' ? s : (ORDINALS[i] ?? `第${i + 1}个`)
  })
async function displayedOptionLabels(page) {
  return (await page.locator('.quiz-card .options .option .option-art-label').allInnerTexts()).map((t) => t.trim())
}
async function waitForFetch(log, urlPart, timeout = 5000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (log.some((u) => u.includes(urlPart))) return
    await sleep(50)
  }
  throw new Error(`超时未请求 ${urlPart}：${JSON.stringify(log)}`)
}
async function spokenTail(page, n) {
  return page.evaluate((n) => window.__spoken.slice(-n).map((u) => u.text), n)
}
// 岛屿进度播种：M01/M02 全部答对（解锁 M03 用）。
function islandProgressSeed(modules) {
  const answered = {}
  for (const q of QUESTIONS_FULL) {
    const m = Number(q.id.slice(1, 3))
    if (!modules.includes(m)) continue
    answered[q.id] = { questionId: q.id, module: m, correct: true, answeredAt: new Date().toISOString() }
  }
  return { answered, stars: {}, lastPlayedAt: null }
}
const audioBody = (type) => ({ status: 200, contentType: type, body: 'fake-audio-bytes' })

// ---------- 主流程 ----------
async function main() {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/index.html 不存在：请先 npm run build')
    process.exit(2)
  }
  assert(QUESTIONS_FULL.length === 460, `题库解析出 ${QUESTIONS_FULL.length} 道，期望 460`)

  // ⓪a 缓存 key：规范文本（固定键顺序）+ sha256，与预生成线逐字对账
  await check('⓪a 缓存 key 与预生成规范一致（Edge/mp3、marin/mp3）', async () => {
    const [x, y, m] = CLOUD_VOICES
    assert(x.id === 'xiaoxiao' && y.id === 'yunyang' && m.id === 'marin', '注册表顺序不符')
    const xKey = canonicalKeyText(x, PREVIEW_SENTENCE)
    assert(
      xKey ===
        '{"provider":"edge-tts","voice":"zh-CN-XiaoxiaoNeural","rate":"-10%","schema":"v1","text":"阿宝在宝石洞清点宝石，红箱有 43 颗。"}',
      `晓晓规范文本不符：${xKey}`,
    )
    const mKey = canonicalKeyText(m, PREVIEW_SENTENCE)
    assert(
      mKey ===
        '{"provider":"openai-realtime","voice":"marin","model":"gpt-realtime-2.1-mini","schema":"v1","text":"阿宝在宝石洞清点宝石，红箱有 43 颗。"}',
      `marin 规范文本不符：${mKey}`,
    )
    for (const [def, wantExt] of [[x, 'mp3'], [y, 'mp3'], [m, 'mp3']]) {
      const key = canonicalKeyText(def, PREVIEW_SENTENCE)
      const wantHash = createHash('sha256').update(key, 'utf8').digest('hex')
      const url = await cacheUrlFor(def, PREVIEW_SENTENCE)
      assert(url === `/audio/${wantHash}.${wantExt}`, `${def.id} 缓存地址不符：${url}`)
    }
    return '3 个声音的规范文本与 sha256 均与 node:crypto 对账一致'
  })

  // ⓪b 兜底链顺序
  await check('⓪b 兜底链顺序（首选在前、其余按注册表、最后系统）', async () => {
    const cases = [
      ['xiaoxiao', ['xiaoxiao', 'yunyang', 'marin', 'system']],
      ['yunyang', ['yunyang', 'xiaoxiao', 'marin', 'system']],
      ['marin', ['marin', 'xiaoxiao', 'yunyang', 'system']],
      ['system', ['system']],
    ]
    for (const [pref, want] of cases) {
      const got = fallbackChain(pref)
      assert(JSON.stringify(got) === JSON.stringify(want), `fallbackChain(${pref}) = ${JSON.stringify(got)}，期望 ${JSON.stringify(want)}`)
    }
    return '4 种首选的链顺序均正确'
  })

  // ⓪c crypto.subtle 不可用时 sha256Hex 返回 null（不自己写 hash）
  await check('⓪c crypto.subtle 不可用时 sha256Hex 返回 null', async () => {
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
    let stubbed = false
    try {
      Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true })
      stubbed = globalThis.crypto === undefined
    } catch {
      stubbed = false
    }
    if (!stubbed) {
      if (desc) Object.defineProperty(globalThis, 'crypto', desc)
      skip('⓪c crypto.subtle 不可用时 sha256Hex 返回 null', 'Node 侧无法覆盖 globalThis.crypto，见浏览器侧 ⑪')
      return
    }
    try {
      const got = await sha256Hex('test')
      assert(got === null, `sha256Hex 应返回 null，实际 ${got}`)
    } finally {
      if (desc) Object.defineProperty(globalThis, 'crypto', desc)
    }
    const ok = await sha256Hex('test')
    assert(ok !== null && /^[0-9a-f]{64}$/.test(ok), '恢复 crypto 后 sha256Hex 应正常返回')
    return 'subtle 缺失时返回 null，恢复后正常'
  })

  const server = await serve()
  const port = server.address().port
  const base = `http://127.0.0.1:${port}/`
  const exe = findFirefox()
  const browser = await firefox.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) })
  console.log(`Firefox: ${exe ?? '(playwright 默认)'}`)

  async function newPage({ presetCloud, presetPractice, presetProgress, extraInit } = {}) {
    const ctx = await browser.newContext()
    const page = await ctx.newPage()
    const routes = new Map()
    const fetchLog = []
    if (presetPractice !== undefined) {
      await page.addInitScript(
        `window.localStorage.setItem(${JSON.stringify(PRACTICE_KEY)}, ${JSON.stringify(JSON.stringify(presetPractice))});`,
      )
    }
    if (presetProgress !== undefined) {
      await page.addInitScript(
        `window.localStorage.setItem(${JSON.stringify(ISLAND_PROGRESS_KEY)}, ${JSON.stringify(JSON.stringify(presetProgress))});`,
      )
    }
    if (presetCloud !== undefined) {
      await page.addInitScript(
        `window.localStorage.setItem(${JSON.stringify(CLOUD_VOICE_STORAGE_KEY)}, ${JSON.stringify(presetCloud)});`,
      )
    }
    if (extraInit) await page.addInitScript(extraInit)
    await page.addInitScript(mockInitScript())
    await page.route('**/audio/*', async (route) => {
      const u = route.request().url()
      fetchLog.push(u)
      const hit = routes.get(new URL(u).pathname)
      if (!hit) return route.fulfill({ status: 404, body: 'not found' })
      // delayMs：模拟慢缓存，供“播报中再点停止”用（停掉后不再请求后续段）。
      if (hit.delayMs) await sleep(hit.delayMs)
      return route.fulfill({ status: hit.status, contentType: hit.contentType, body: hit.body })
    })
    page.on('pageerror', (e) => console.log('  [pageerror]', e.message))
    return { ctx, page, routes, fetchLog }
  }

  // ① 默认选中晓晓 + 云试听命中缓存
  {
    const { ctx, page, routes, fetchLog } = await newPage()
    try {
      await check('① 默认选中晓晓，云试听命中缓存（不走系统语音）', async () => {
        await gotoSettings(page, base)
        const rows = await page.$$eval('[data-testid="cloud-voice-row"]', (els) =>
          els.map((el) => ({
            id: el.getAttribute('data-cloud-voice'),
            selected: el.classList.contains('selected'),
            tag: el.textContent?.includes('✓ 已选'),
          })),
        )
        assert(rows.length === 4, `云声音行 ${rows.length} 行，期望 4 行：${JSON.stringify(rows)}`)
        assert(rows[0].id === 'xiaoxiao' && rows[0].selected && rows[0].tag, '默认应选中晓晓')
        assert(rows.slice(1).every((r) => !r.selected), '默认只应选中晓晓')
        const saved = await page.evaluate((k) => window.localStorage.getItem(k), CLOUD_VOICE_STORAGE_KEY)
        assert(saved === null, `默认选择不应提前写 localStorage，实际 ${saved}`)
        const previewUrl = await cacheUrlFor(CLOUD_VOICES[0], PREVIEW_SENTENCE)
        routes.set(previewUrl, audioBody('audio/mpeg'))
        const before = await audioPlayedCount(page)
        await page
          .locator('[data-testid="cloud-voice-row"][data-cloud-voice="xiaoxiao"] [data-testid="cloud-voice-preview"]')
          .click()
        await waitAudioPlayed(page, before + 1)
        await sleep(150)
        assert((await audioPaths(fetchLog)).includes(previewUrl), `试听未请求预期缓存地址：${JSON.stringify(await audioPaths(fetchLog))}`)
        const played = await page.evaluate(() => window.__audioPlayed)
        assert(played.length === before + 1 && played[played.length - 1].src.startsWith('blob:'), '试听应播 blob 音频')
        assert((await spokenCount(page)) === 0, '缓存命中时不应回落系统语音')
        const btnText = await page
          .locator('[data-testid="cloud-voice-row"][data-cloud-voice="xiaoxiao"] [data-testid="cloud-voice-preview"]')
          .innerText()
        assert(btnText.trim() === '试听', `试听结束后按钮应恢复“试听”，实际 ${btnText}`)
        return `试听命中 ${previewUrl}`
      })
    } finally {
      await ctx.close()
    }
  }

  // ② 缓存缺失逐级兜底：marin → 晓晓 → 云扬（题目朗读）
  {
    const { ctx, page, routes, fetchLog } = await newPage({ presetCloud: 'marin' })
    try {
      await check('② 缓存缺失逐级兜底（marin→晓晓→云扬，题目朗读）', async () => {
        await gotoHome(page, base)
        await openFirstQuiz(page)
        const q = await quizQuestion(page)
        const text = `${q.story} ${q.question}`
        const [xUrl, yUrl, mUrls] = await Promise.all([
          cacheUrlFor(CLOUD_VOICES[0], text),
          cacheUrlFor(CLOUD_VOICES[1], text),
          cacheUrlsFor(CLOUD_VOICES[2], text),
        ])
        routes.set(yUrl, audioBody('audio/mpeg'))
        const before = await audioPlayedCount(page)
        await page.locator('[data-testid="speak-question"]').click()
        await waitAudioPlayed(page, before + 1)
        assert(
          JSON.stringify(await audioPaths(fetchLog)) ===
            JSON.stringify([mUrls[0], mUrls[1], xUrl, yUrl]),
          `兜底请求顺序不符：${JSON.stringify(await audioPaths(fetchLog))}，期望 [${mUrls[0]}, ${mUrls[1]}, ${xUrl}, ${yUrl}]`,
        )
        assert((await spokenCount(page)) === 0, '云扬命中后不应再回落系统语音')
        return `${q.id} 题目朗读：marin mp3 404 → marin wav 404 → 晓晓 404 → 云扬命中`
      })
    } finally {
      await ctx.close()
    }
  }

  // ③ Content-Type 非音频按缺失处理
  {
    const { ctx, page, routes, fetchLog } = await newPage({ presetCloud: 'xiaoxiao' })
    try {
      await check('③ Content-Type 非音频按缺失处理（继续兜底）', async () => {
        await gotoHome(page, base)
        await openFirstQuiz(page)
        const q = await quizQuestion(page)
        const text = `${q.story} ${q.question}`
        const xUrl = await cacheUrlFor(CLOUD_VOICES[0], text)
        const yUrl = await cacheUrlFor(CLOUD_VOICES[1], text)
        routes.set(xUrl, { status: 200, contentType: 'text/html', body: '<html>假音频</html>' })
        routes.set(yUrl, audioBody('audio/mpeg'))
        const before = await audioPlayedCount(page)
        await page.locator('[data-testid="speak-question"]').click()
        await waitAudioPlayed(page, before + 1)
        assert(
          JSON.stringify(await audioPaths(fetchLog)) === JSON.stringify([xUrl, yUrl]),
          `请求顺序不符：${JSON.stringify(await audioPaths(fetchLog))}`,
        )
        assert((await spokenCount(page)) === 0, '云扬命中后不应回落系统语音')
        return `${q.id} 晓晓 200 text/html 被判缺失 → 云扬命中`
      })
    } finally {
      await ctx.close()
    }
  }

  // ④ 全部缺失 → 系统语音读原题
  {
    const { ctx, page, routes, fetchLog } = await newPage({ presetCloud: 'xiaoxiao' })
    try {
      await check('④ 全部缺失 → 系统语音读原题（不静默）', async () => {
        await gotoHome(page, base)
        await openFirstQuiz(page)
        const q = await quizQuestion(page)
        const text = `${q.story} ${q.question}`
        const urls = await Promise.all(CLOUD_VOICES.map((v) => cacheUrlFor(v, text)))
        // marin 一个声音试两个后缀（预生成 mp3 → 按需 wav 缓存），故链上共 4 次请求。
        const mWavUrls = await cacheUrlsFor(CLOUD_VOICES[2], text)
        const want = [...urls.slice(0, 2), mWavUrls[0], mWavUrls[1]]
        const before = await spokenCount(page)
        await page.locator('[data-testid="speak-question"]').click()
        const u = await lastSpoken(page, before)
        assert(u.text === text, `系统语音文本不符：${JSON.stringify(u.text)}`)
        assert(u.voice === DEFAULT_VOICE, `系统语音不符：${u.voice}`)
        assert(
          JSON.stringify(await audioPaths(fetchLog)) === JSON.stringify(want),
          `应按链试遍三个云声音：${JSON.stringify(await audioPaths(fetchLog))}`,
        )
        assert((await audioPlayedCount(page)) === 0, '无缓存时不应播音频')
        return `${q.id} 三云全 404 → 系统语音读出`
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑤ 切换声音后刷新仍选中
  {
    const { ctx, page } = await newPage()
    try {
      await check('⑤ 切换声音后刷新仍选中（系统语音键不受影响）', async () => {
        await gotoSettings(page, base)
        await page
          .locator('[data-testid="cloud-voice-row"][data-cloud-voice="marin"] [data-testid="cloud-voice-select"]')
          .click()
        await sleep(100)
        let saved = await page.evaluate((k) => window.localStorage.getItem(k), CLOUD_VOICE_STORAGE_KEY)
        assert(saved === 'marin', `保存的云声音不符：${saved}`)
        await page.reload({ waitUntil: 'domcontentloaded' })
        // 刷新后视图回到首页，需重新点导航进设置
        await page.locator('[data-testid="nav-settings"]').click()
        await page.waitForSelector('[data-testid="cloud-voice-row"].selected', { timeout: 5000 })
        const sel = await page.$eval('[data-testid="cloud-voice-row"].selected', (el) =>
          el.getAttribute('data-cloud-voice'),
        )
        assert(sel === 'marin', `刷新后选中项不符：${sel}`)
        const sysSaved = await page.evaluate((k) => window.localStorage.getItem(k), VOICE_STORAGE_KEY)
        assert(sysSaved === null, `云选择不应动系统语音键，实际 ${sysSaved}`)
        return '刷新后仍选 marin，系统语音键未动'
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑥ 跟随系统默认：不走云链
  {
    const { ctx, page, fetchLog } = await newPage()
    try {
      await check('⑥ 跟随系统默认：不走云链、直接系统语音', async () => {
        await gotoSettings(page, base)
        await page
          .locator('[data-testid="cloud-voice-row"][data-cloud-voice="system"] [data-testid="cloud-voice-select"]')
          .click()
        await sleep(100)
        const saved = await page.evaluate((k) => window.localStorage.getItem(k), CLOUD_VOICE_STORAGE_KEY)
        assert(saved === 'system', `保存的云声音不符：${saved}`)
        // 做题在首页：先点导航回首页
        await page.locator('[data-testid="nav-home"]').click()
        await page.locator('button', { hasText: '开始探险' }).first().waitFor({ timeout: 5000 })
        await openFirstQuiz(page)
        const q = await quizQuestion(page)
        const before = await spokenCount(page)
        await page.locator('[data-testid="speak-question"]').click()
        const u = await lastSpoken(page, before)
        assert(u.text === `${q.story} ${q.question}`, '系统语音文本不符')
        assert((await audioPaths(fetchLog)).length === 0, `跟随系统默认时不应请求 /audio/：${JSON.stringify(await audioPaths(fetchLog))}`)
        return `${q.id} 选 system 后题目直读系统语音，零 /audio/ 请求`
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑦⑧ 答对反馈三段顺序播 + 中间段缺失跳过继续
  // 今日站按设计 §7 先指练功房：⑦⑧ 要进岛题（答对三段反馈+星星），播种练功房全 done
  {
    const { ctx, page, routes, fetchLog } = await newPage({ presetCloud: 'xiaoxiao', presetPractice: PRACTICE_ALL_DONE })
    try {
      await check('⑦ 答对反馈四段顺序播（选择了→表扬→讲解→加 1 颗星星）', async () => {
        await gotoHome(page, base)
        await openFirstQuiz(page)
        const q = await quizQuestion(page)
        const pickedUrl = await cacheUrlFor(CLOUD_VOICES[0], pickedMathText(q.options[q.answer]))
        const praiseUrls = await Promise.all(PRAISES.map((p) => cacheUrlFor(CLOUD_VOICES[0], p)))
        const explainUrl = await cacheUrlFor(CLOUD_VOICES[0], q.explain)
        const starUrl = await cacheUrlFor(CLOUD_VOICES[0], '加 1 颗星星')
        for (const u of [pickedUrl, ...praiseUrls, explainUrl, starUrl]) routes.set(u, audioBody('audio/mpeg'))
        const beforeAudio = await audioPlayedCount(page)
        await clickOption(page, q.options[q.answer])
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        // 答对反馈已搬进结果弹框（2026-12-10）：correct-box 在框内
        assert((await page.locator('[data-testid="result-dialog"]').count()) === 1, '答对反馈应在结果弹框里')
        await waitAudioPlayed(page, beforeAudio + 4)
        const paths = await audioPaths(fetchLog)
        assert(paths.length === 4, `应请求 4 段音频，实际 ${paths.length}：${JSON.stringify(paths)}`)
        assert(paths[0] === pickedUrl, `第 1 段应为选择了，实际 ${paths[0]}`)
        assert(praiseUrls.includes(paths[1]), `第 2 段应为表扬语，实际 ${paths[1]}`)
        assert(paths[2] === explainUrl, `第 3 段应为讲解，实际 ${paths[2]}`)
        assert(paths[3] === starUrl, `第 4 段应为星星后缀，实际 ${paths[3]}`)
        assert((await spokenCount(page)) === 0, '四段命中时不应回落系统语音')
        assert(await page.locator('.stars-earned').isVisible(), '答对反馈应显示加星星')
        return `${q.id} 四段按序播完`
      })
      await check('⑧ 中间段云音频缺失 → 该段走系统语音读出、继续下一段（不整段静默）', async () => {
        routes.clear()
        fetchLog.length = 0
        await page.locator('button.primary', { hasText: '下一题' }).click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        const q = await quizQuestion(page)
        const pickedUrl = await cacheUrlFor(CLOUD_VOICES[0], pickedMathText(q.options[q.answer]))
        const praiseUrls = await Promise.all(PRAISES.map((p) => cacheUrlFor(CLOUD_VOICES[0], p)))
        // 讲解段：marin 一个声音试两个后缀（mp3 → wav），故三云共 4 次请求。
        const explainUrlLists = await Promise.all(CLOUD_VOICES.map((v) => cacheUrlsFor(v, q.explain)))
        const explainUrls = explainUrlLists.flat()
        const starUrl = await cacheUrlFor(CLOUD_VOICES[0], '加 1 颗星星')
        for (const u of [pickedUrl, ...praiseUrls, starUrl]) routes.set(u, audioBody('audio/mpeg'))
        const beforeAudio = await audioPlayedCount(page)
        const beforeSpoken = await spokenCount(page)
        await clickOption(page, q.options[q.answer])
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        await waitAudioPlayed(page, beforeAudio + 3)
        // 讲解段：三云全 404 后按链走系统语音读出，再播星星段。
        const paths = await audioPaths(fetchLog)
        assert(paths.length === 7, `应请求 7 次（选择了 + 表扬 + 讲解×4 候选 + 星星），实际 ${paths.length}：${JSON.stringify(paths)}`)
        assert(paths[0] === pickedUrl, `第 1 次应为选择了，实际 ${paths[0]}`)
        assert(praiseUrls.includes(paths[1]), `第 2 次应为表扬语，实际 ${paths[1]}`)
        assert(
          JSON.stringify(paths.slice(2, 6)) === JSON.stringify(explainUrls),
          `讲解段应按链试遍三云：${JSON.stringify(paths.slice(2, 6))}，期望 ${JSON.stringify(explainUrls)}`,
        )
        assert(paths[6] === starUrl, `最后应为星星后缀，实际 ${paths[6]}`)
        const u = await lastSpoken(page, beforeSpoken)
        assert(u.text === q.explain, `讲解段应由系统语音读出，实际 ${JSON.stringify(u.text)}`)
        return `${q.id} 讲解三云缺失 → 系统语音读出，星星后缀仍播出`
      })
      await check('⑧a 无页面报错', async () => {
        const errs = await pageErrors(page)
        assert(errs.length === 0, `页面报错：${errs.join('; ')}`)
        return '无 pageerror'
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑨ 答错揭示 + 两段顺序播
  {
    const { ctx, page, routes, fetchLog } = await newPage({ presetCloud: 'xiaoxiao' })
    try {
      await check('⑨ 答错揭示：显示去前缀、四段顺序播（选择了→再想一想→答错前缀→讲解）', async () => {
        await gotoHome(page, base)
        await openFirstQuiz(page)
        const q = await quizQuestion(page)
        const prefixText = `答错了，正确答案是 ${q.options[q.answer]}。`
        const prefixUrl = await cacheUrlFor(CLOUD_VOICES[0], prefixText)
        const explainUrl = await cacheUrlFor(CLOUD_VOICES[0], q.explain)
        const wrongText = q.options.find((o, i) => i !== q.answer)
        const pickedUrl = await cacheUrlFor(CLOUD_VOICES[0], pickedMathText(wrongText))
        const thinkUrl = await cacheUrlFor(CLOUD_VOICES[0], '再想一想。')
        routes.set(pickedUrl, audioBody('audio/mpeg'))
        routes.set(thinkUrl, audioBody('audio/mpeg'))
        routes.set(prefixUrl, audioBody('audio/mpeg'))
        routes.set(explainUrl, audioBody('audio/mpeg'))
        const beforeAudio = await audioPlayedCount(page)
        await clickOption(page, wrongText)
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        assert((await page.locator('[data-testid="result-dialog"]').count()) === 1, '答错反馈应在结果弹框里')
        const shown = (await page.locator('.wrong-box .explain').innerText()).trim()
        assert(shown === stripWrongPrefix(q.explain), `显示讲解不符：${JSON.stringify(shown)}`)
        assert(!shown.startsWith('太棒了') && !shown.startsWith('答对'), `显示讲解仍带前缀：${shown}`)
        await waitAudioPlayed(page, beforeAudio + 4)
        const paths = await audioPaths(fetchLog)
        assert(
          JSON.stringify(paths) === JSON.stringify([pickedUrl, thinkUrl, prefixUrl, explainUrl]),
          `四段顺序不符：${JSON.stringify(paths)}`,
        )
        assert((await spokenCount(page)) === 0, '四段命中时不应回落系统语音')
        return `${q.id} 答错揭示正常，四段按序播完`
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑩ 练功房回归（系统语音路径：题目 + 答错两段 + 答对无星星）
  {
    const { ctx, page } = await newPage({ presetCloud: 'xiaoxiao' })
    try {
      await check('⑩ 练功房回归（题目/答错/答对均走同一套朗读逻辑）', async () => {
        await gotoHome(page, base)
        await page.locator('[data-testid="nav-practice"]').click()
        await page.waitForSelector('.module-grid', { timeout: 5000 })
        await page.locator('.module-card', { hasText: '补数对' }).first().click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        // 题目朗读（全缓存缺失 → 系统语音）
        let q = await quizQuestion(page)
        let before = await spokenCount(page)
        await page.locator('[data-testid="speak-question"]').click()
        let u = await lastSpoken(page, before)
        assert(u.text === `${q.story} ${q.question}`, `练功房题目朗读文本不符：${u.text}`)
        // 第 1 题答错：四段系统语音（选择了 → 再想一想 → 答错前缀 → 原始讲解）
        const wrongText = q.options.find((o, i) => i !== q.answer)
        before = await spokenCount(page)
        await clickOption(page, wrongText)
        await page.waitForSelector('.wrong-box', { timeout: 5000 })
        await page.waitForFunction((n) => window.__spoken.length >= n + 4, before, { timeout: 5000 })
        const spoken = await page.evaluate(() => window.__spoken.slice(-4))
        assert(spoken[0].text === pickedMathText(wrongText), `练功房答错第 1 段应为选择了：${spoken[0].text}`)
        assert(spoken[1].text === '再想一想。', `练功房答错第 2 段应为再想一想：${spoken[1].text}`)
        assert(spoken[2].text === `答错了，正确答案是 ${q.options[q.answer]}。`, `练功房答错第 3 段不符：${spoken[2].text}`)
        assert(spoken[3].text === q.explain, `练功房答错第 4 段应用原始讲解：${spoken[3].text}`)
        assert(!spoken[3].text.includes('太棒了'), '练功房答错朗读含太棒了')
        const shownWrong = (await page.locator('.wrong-box .explain').innerText()).trim()
        assert(shownWrong === stripWrongPrefix(q.explain), '练功房答错显示讲解不符')
        // 第 2 题答对：三段系统语音（选择了 → 表扬 → 讲解），无星星后缀
        await page.locator('button.primary', { hasText: '下一题' }).click()
        await sleep(200)
        q = await quizQuestion(page)
        before = await spokenCount(page)
        await clickOption(page, q.options[q.answer])
        await page.waitForSelector('.correct-box', { timeout: 5000 })
        await page.waitForFunction((n) => window.__spoken.length >= n + 3, before, { timeout: 5000 })
        const spokenOk = await page.evaluate(() => window.__spoken.slice(-3))
        assert(spokenOk[0].text === pickedMathText(q.options[q.answer]), `练功房答对第 1 段应为选择了：${spokenOk[0].text}`)
        assert(PRAISES.includes(spokenOk[1].text), `练功房答对第 2 段应为表扬语：${spokenOk[1].text}`)
        assert(spokenOk[2].text === q.explain, `练功房答对第 3 段应为讲解：${spokenOk[2].text}`)
        assert(!spokenOk.some((s) => s.text.includes('加 1 颗星星')), '练功房不应读星星后缀')
        const errs = await pageErrors(page)
        assert(errs.length === 0, `页面报错：${errs.join('; ')}`)
        return `${q.id} 练功房题目/答错/答对均正常`
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑪ crypto.subtle 不可用 → 直接系统语音（浏览器侧覆盖 crypto）
  {
    const { ctx, page, fetchLog } = await newPage({
      presetCloud: 'xiaoxiao',
      extraInit: `(() => {
        window.__cryptoStubbed = false;
        try {
          Object.defineProperty(window, 'crypto', { value: undefined, configurable: true });
          window.__cryptoStubbed = window.crypto === undefined;
        } catch (e) { window.__cryptoStubError = String(e); }
      })();`,
    })
    try {
      const stubbed = await page.evaluate(() => window.__cryptoStubbed)
      if (!stubbed) {
        const err = await page.evaluate(() => window.__cryptoStubError ?? '未知原因')
        skip('⑪ crypto.subtle 不可用 → 直接系统语音', `浏览器侧无法覆盖 window.crypto（${err}），Node 侧 ⓪c 已覆盖同一分支`)
      } else {
        await check('⑪ crypto.subtle 不可用 → 直接系统语音', async () => {
          await gotoHome(page, base)
          await openFirstQuiz(page)
          const q = await quizQuestion(page)
          const before = await spokenCount(page)
          await page.locator('[data-testid="speak-question"]').click()
          const u = await lastSpoken(page, before)
          assert(u.text === `${q.story} ${q.question}`, `系统语音文本不符：${u.text}`)
          assert((await audioPaths(fetchLog)).length === 0, `subtle 不可用时不应请求 /audio/：${JSON.stringify(await audioPaths(fetchLog))}`)
          return 'crypto 被覆盖后题目直读系统语音，零 /audio/ 请求'
        })
      }
    } finally {
      await ctx.close()
    }
  }

  // ⑫ “再读选项”按钮（设计 §3）：按显示顺序读全部选项、纯 emoji 读序号、播报中可停
  {
    const { ctx, page } = await newPage()
    try {
      await check('⑫a 再读选项：按显示顺序读全部选项（系统语音兜底路径）', async () => {
        await gotoHome(page, base)
        await openFirstQuiz(page)
        const q = await quizQuestion(page)
        const labels = await displayedOptionLabels(page)
        assert(labels.length === q.options.length, `显示选项 ${labels.length} 个，期望 ${q.options.length} 个`)
        const want = expectedReadOptionSegments(labels)
        const before = await spokenCount(page)
        await page.locator('[data-testid="read-options"]').click()
        await page.waitForFunction((n) => window.__spoken.length >= n, before + want.length, { timeout: 5000 })
        const got = await spokenTail(page, want.length)
        assert(JSON.stringify(got) === JSON.stringify(want), `再读选项段表不符：${JSON.stringify(got)}，期望 ${JSON.stringify(want)}`)
        await sleep(100)
        const btnText = await page.locator('[data-testid="read-options"]').innerText()
        assert(btnText.trim() === '🔊 再读选项', `播完后按钮应恢复“🔊 再读选项”，实际 ${btnText}`)
        return `${q.id} 读完 ${want.length} 个选项：${want.join(' / ')}`
      })
    } finally {
      await ctx.close()
    }
  }
  {
    const { ctx, page } = await newPage({
      presetPractice: PRACTICE_ALL_DONE,
      presetProgress: islandProgressSeed([1, 2]),
    })
    try {
      await check('⑫b 再读选项：纯 emoji 选项读位置序号（M03-Q02，全 emoji 选项）', async () => {
        await gotoHome(page, base)
        await page.locator('[data-testid="island-card"][data-module="3"]').click()
        await page.waitForSelector('.quiz-title', { timeout: 5000 })
        await sleep(100)
        await page.keyboard.press('ArrowRight')
        await sleep(200)
        const q = await quizQuestion(page)
        assert(q.id === 'M03-Q02', `应定位到 M03-Q02，实际 ${q.id}`)
        const labels = await displayedOptionLabels(page)
        assert(labels.length === 4 && labels.every((t) => stripEmoji(t) === ''), `M03-Q02 应为 4 个纯 emoji 选项，实际 ${JSON.stringify(labels)}`)
        const want = ['第一个', '第二个', '第三个', '第四个']
        assert(JSON.stringify(expectedReadOptionSegments(labels)) === JSON.stringify(want), '期望段表应为四个序号')
        const before = await spokenCount(page)
        await page.locator('[data-testid="read-options"]').click()
        await page.waitForFunction((n) => window.__spoken.length >= n, before + 4, { timeout: 5000 })
        const got = await spokenTail(page, 4)
        assert(JSON.stringify(got) === JSON.stringify(want), `纯 emoji 应读序号：${JSON.stringify(got)}，期望 ${JSON.stringify(want)}`)
        return 'M03-Q02 四个纯 emoji 选项读出 第一个/第二个/第三个/第四个'
      })
    } finally {
      await ctx.close()
    }
  }
  {
    const { ctx, page, routes, fetchLog } = await newPage({ presetCloud: 'xiaoxiao' })
    try {
      await check('⑫c 再读选项：播报中再点即停（慢缓存取流中途停止，不续播、不落系统语音）', async () => {
        await gotoHome(page, base)
        await openFirstQuiz(page)
        const labels = await displayedOptionLabels(page)
        const want = expectedReadOptionSegments(labels)
        const firstUrl = await cacheUrlFor(CLOUD_VOICES[0], want[0])
        routes.set(firstUrl, { ...audioBody('audio/mpeg'), delayMs: 3000 })
        const beforeAudio = await audioPlayedCount(page)
        const beforeSpoken = await spokenCount(page)
        await page.locator('[data-testid="read-options"]').click()
        await waitForFetch(fetchLog, firstUrl)
        // 播报中的按钮带无限脉冲动画（.speaking），Playwright 稳定性检查会等很久，
        // 用 force 点按才是“孩子点停”的真实时序。
        await page.locator('[data-testid="read-options"]').click({ force: true })
        await sleep(600)
        assert((await audioPlayedCount(page)) === beforeAudio, '停掉后不应播出任何音频')
        assert((await spokenCount(page)) === beforeSpoken, '停掉后不应落到系统语音续播')
        assert(
          (await audioPaths(fetchLog)).length === 1,
          `停掉后不应再请求后续段，实际请求：${JSON.stringify(await audioPaths(fetchLog))}`,
        )
        const btnText = await page.locator('[data-testid="read-options"]').innerText()
        assert(btnText.trim() === '🔊 再读选项', `停掉后按钮应恢复“🔊 再读选项”，实际 ${btnText}`)
        return '取流中途点停：仅请求第 1 段、无音频、无系统语音续播'
      })
    } finally {
      await ctx.close()
    }
  }

  // ⑫d “再读选项”交叉切换（设计 §3.2：点另一个按钮 = 停当前、起新的，不并行）
  {
    const { ctx, page, routes, fetchLog } = await newPage({ presetCloud: 'xiaoxiao' })
    try {
      await check('⑫d1 选项播报中点“听一听”：停选项、改读题干', async () => {
        await gotoHome(page, base)
        await openFirstQuiz(page)
        const q = await quizQuestion(page)
        const labels = await displayedOptionLabels(page)
        const want = expectedReadOptionSegments(labels)
        const firstUrl = await cacheUrlFor(CLOUD_VOICES[0], want[0])
        routes.set(firstUrl, { ...audioBody('audio/mpeg'), delayMs: 3000 })
        const before = await spokenCount(page)
        await page.locator('[data-testid="read-options"]').click()
        await waitForFetch(fetchLog, firstUrl)
        // 播报中的按钮带无限脉冲动画（.speaking），用 force 点按才是真实时序。
        await page.locator('[data-testid="speak-question"]').click({ force: true })
        await page.waitForFunction((n) => window.__spoken.length >= n, before + 1, { timeout: 5000 })
        const got = await spokenTail(page, 1)
        assert(
          got[0] === `${q.story} ${q.question}`,
          `切换后应读题干，实际 ${JSON.stringify(got)}`,
        )
        // 题干一段走兜底链会产生多个 /audio/ 请求（各声音 mp3/wav），只断言：
        // 首选项 URL 只出现一次，且第 2 个及之后的选项段一个都没被请求。
        const paths = await audioPaths(fetchLog)
        assert(
          paths.filter((p) => p === firstUrl).length === 1,
          `首选项 URL 只应请求一次，实际请求：${JSON.stringify(paths)}`,
        )
        const laterUrls = await Promise.all(want.slice(1).map((t) => cacheUrlFor(CLOUD_VOICES[0], t)))
        assert(
          laterUrls.every((u) => !paths.includes(u)),
          `切换后不应再请求后续选项段，实际请求：${JSON.stringify(paths)}`,
        )
        return '选项取流中途点“听一听”：停选项、读出题干'
      })
    } finally {
      await ctx.close()
    }
  }
  {
    const { ctx, page, routes, fetchLog } = await newPage({ presetCloud: 'xiaoxiao' })
    try {
      await check('⑫d2 题干播报中点“再读选项”：停题干、改读选项', async () => {
        await gotoHome(page, base)
        await openFirstQuiz(page)
        const q = await quizQuestion(page)
        const labels = await displayedOptionLabels(page)
        const want = expectedReadOptionSegments(labels)
        const qUrl = await cacheUrlFor(CLOUD_VOICES[0], `${q.story} ${q.question}`)
        routes.set(qUrl, { ...audioBody('audio/mpeg'), delayMs: 3000 })
        const before = await spokenCount(page)
        await page.locator('[data-testid="speak-question"]').click()
        await waitForFetch(fetchLog, qUrl)
        await page.locator('[data-testid="read-options"]').click({ force: true })
        await page.waitForFunction((n) => window.__spoken.length >= n, before + want.length, { timeout: 5000 })
        const got = await spokenTail(page, want.length)
        assert(JSON.stringify(got) === JSON.stringify(want), `切换后应读选项，实际 ${JSON.stringify(got)}，期望 ${JSON.stringify(want)}`)
        const paths = await audioPaths(fetchLog)
        assert(
          paths.filter((p) => p === qUrl).length === 1,
          `题干只应请求一次，实际请求：${JSON.stringify(paths)}`,
        )
        return '题干取流中途点“再读选项”：停题干、读出全部选项'
      })
    } finally {
      await ctx.close()
    }
  }
  {
    const { ctx, page, routes, fetchLog } = await newPage({ presetCloud: 'xiaoxiao' })
    try {
      // 2026-12-10 弹框后改写：反馈播报中题面“再读选项”被遮罩挡住（设计 §4：
      // 框打开时题面按钮不可点，框内自带“再听一遍”）；等价动作是框内“再听一遍”重读反馈。
      await check('⑫d3 反馈播报中题面“再读选项”被遮罩挡住、框内“再听一遍”重读反馈', async () => {
        routes.clear()
        fetchLog.length = 0
        await gotoHome(page, base)
        await openFirstQuiz(page)
        const q = await quizQuestion(page)
        const wrongText = q.options.find((o) => o !== q.options[q.answer])
        const prefixText = `答错了，正确答案是 ${q.options[q.answer]}。`
        const pickedUrl = await cacheUrlFor(CLOUD_VOICES[0], pickedMathText(wrongText))
        const thinkUrl = await cacheUrlFor(CLOUD_VOICES[0], '再想一想。')
        const prefixUrl = await cacheUrlFor(CLOUD_VOICES[0], prefixText)
        const explainUrl = await cacheUrlFor(CLOUD_VOICES[0], q.explain)
        const segUrls = [pickedUrl, thinkUrl, prefixUrl, explainUrl]
        for (const u of segUrls) routes.set(u, audioBody('audio/mpeg'))
        const beforeAudio = await audioPlayedCount(page)
        await clickOption(page, wrongText)
        await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
        // 题面“再读选项”被遮罩盖住：其中心点的最上层元素应在弹框内
        const covered = await page.evaluate(() => {
          const btn = document.querySelector('[data-testid="read-options"]')
          if (!btn) return false
          const r = btn.getBoundingClientRect()
          const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          return !!at?.closest('[data-testid="result-dialog"]')
        })
        assert(covered, '弹框打开时题面“再读选项”应被遮罩挡住（点不到）')
        // 原反馈四段播完（同 ⑨ 的观测方式：音频播放计数 + fetchLog 地址）
        await waitAudioPlayed(page, beforeAudio + 4)
        // cacheUrlFor 返回的已是相对路径 /audio/<hash>.mp3，与 audioPaths 的 pathname 口径一致
        const segPaths = segUrls
        const firstPaths = (await audioPaths(fetchLog)).slice(-4)
        assert(
          JSON.stringify(firstPaths) === JSON.stringify(segPaths),
          `原反馈四段地址不符：${JSON.stringify(firstPaths)}`,
        )
        // 框内“再听一遍”：重读同一四段（再取 4 段、地址相同），框保持打开
        await page.locator('[data-testid="result-dialog-listen"]').click()
        await waitAudioPlayed(page, beforeAudio + 8, 15000)
        const secondPaths = (await audioPaths(fetchLog)).slice(-4)
        assert(
          JSON.stringify(secondPaths) === JSON.stringify(segPaths),
          `再听一遍四段地址不符：${JSON.stringify(secondPaths)}`,
        )
        assert((await page.locator('[data-testid="result-dialog"]').count()) === 1, '点“再听一遍”后框应仍开着')
        return `${q.id} 遮罩盖住题面再读选项；框内再听一遍重读反馈四段`
      })
    } finally {
      await ctx.close()
    }
  }

  await browser.close()
  server.close()
  const failed = results.filter((r) => !r.ok)
  const skipped = results.filter((r) => r.skipped)
  const passed = results.filter((r) => r.ok && !r.skipped)
  console.log(`\n${passed.length} 通过 / ${skipped.length} 跳过 / ${failed.length} 失败，共 ${results.length} 项`)
  if (failed.length > 0) {
    console.log('失败：' + failed.map((r) => r.name).join('；'))
    process.exit(1)
  }
}

main().catch((e) => {
  console.error('自查脚本异常：', e)
  process.exit(2)
})
