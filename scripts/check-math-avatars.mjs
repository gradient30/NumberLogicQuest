// 数学侧人名选项头像自查：node scripts/check-math-avatars.mjs（先 npm run build）
// 2026-12-10 三件显示决策（John 选方案 A：头像 56px 圆形，选项卡片内、名字上方，动物位置牌留左边）：
//   15 张头像接进选项卡片，141 个人名选项槽位、37 道题受益；M10-Q38 复合选项除外；魔法题池无人名选项。
// 2026-12-10 M10-Q38 复合选项配图（John 选方案 C：头像+地点小图标）：Q38 的 4 个“人名+地点”
//   复合选项各配 1 张头像（56×56）+ 1 个地点 emoji（椰子岛 🥥、宝藏洞 🕳️）；地点图标复用空间版
//   MATH_PLACES 映射；匹配须精确相等，绝不配错脸；语音不读图、无新朗读文本。
// 静态：映射与 R2 清单逐字一致（名字、文件名、sha256 全量核对）；avatarUrlFor 对 15 个人名全命中，
//   对复合文本/emoji/数字/空串返回 null；全库精确相等匹配重算 141 槽位/37 道题；魔法 9 道题无人名选项。
//   地点表恰好 2 条；parseCompoundOption 单测 10 类用例；全库复合重算恰好 4 个（全是 Q38）、人已知地点未知 0 个。
// 线上：15 个头像 URL 逐一 200（Worker /images/ 路由）。
// 浏览器（Playwright Firefox，本地服务 dist + /images/ 映射到 visual-batch 真实文件）：
//   M10-Q01 渲染 4 张（阿宝/小月/乐乐/豆豆）、M04-Q12 渲染 3 张（小虎/小花/小刚）、
//   M10-Q38 每选项 1 张头像 + 1 个地点 emoji（两个“乐乐”头像同、地点 emoji 不同）、
//   魔法三题 0 张；加载失败回退（拦截一张头像 404）只剩名字、卡片不空白；头像 56×56、不挤占名字；
//   390/1280px 无横向溢出；家长预览 P0：预览下看头像、答题，前后全部进度键 0 变化；
//   语音：Q38 点选后朗读段与改前一致（无地点 emoji 段、无新段落）。
// 只读题库与 dist，不改数据；不碰 Worker 写操作、不推代码。
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync, writeFileSync, unlinkSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { firefox } from 'playwright-core'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const APP_SRC = readFileSync(path.join(ROOT, 'src', 'App.tsx'), 'utf8')
const CSS_SRC = readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8')
const VISUAL_BATCH = path.join(ROOT, '..', '..', 'research_notes', 'number-logic-quest', 'visual-batch')
const MANIFEST = JSON.parse(readFileSync(path.join(VISUAL_BATCH, 'math-avatars-images-manifest.json'), 'utf8'))

const ISLAND_KEY = 'number-logic-quest-progress-v1'
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const LADDER_KEY = 'number-logic-quest-ladder-v1'
const PREVIEW_KEY = 'number-logic-quest-parent-preview-v1'
const CLOUD_VOICE_KEY = 'number-logic-quest-cloud-voice-v1'

const NAMES = {
  '阿宝': 'abao', '乐乐': 'lele', '小月': 'xiaoyue', '豆豆': 'doudou', '皮皮': 'pipi',
  '小明': 'xiaoming', '小红': 'xiaohong', '小刚': 'xiaogang', '小亮': 'xiaoliang', '小贝': 'xiaobei',
  '小虎': 'xiaohu', '小花': 'xiaohua', '小豆': 'xiaodou', '阿奇': 'aqi', '小乐': 'xiaole',
}
const WORKER = 'https://numberlogicquest.goodluck20100731.workers.dev'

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

// ---------- 题库 + avatarUrlFor 加载（esbuild 打包实读） ----------
async function loadBanks() {
  const entry = path.join(os.tmpdir(), `check-math-avatars-entry-${process.pid}.ts`)
  const out = path.join(os.tmpdir(), `check-math-avatars-entry-${process.pid}.mjs`)
  writeFileSync(
    entry,
    `import { QUESTIONS } from '${path.join(ROOT, 'src', 'data', 'questions.ts')}'\nimport { PRACTICE_ROOM } from '${path.join(ROOT, 'src', 'data', 'practiceRoom.ts')}'\nimport { LADDER_DRILLS } from '${path.join(ROOT, 'src', 'data', 'ladderDrills.ts')}'\nimport { MATH_AVATARS, avatarUrlFor } from '${path.join(ROOT, 'src', 'data', 'mathAvatars.ts')}'\nimport { MATH_PLACE_EMOJI, parseCompoundOption } from '${path.join(ROOT, 'src', 'data', 'mathPlaces.ts')}'\nimport { MAGIC_LEVELS } from '${path.join(ROOT, 'src', 'data', 'magic.ts')}'\nexport { QUESTIONS, PRACTICE_ROOM, LADDER_DRILLS, MATH_AVATARS, avatarUrlFor, MATH_PLACE_EMOJI, parseCompoundOption, MAGIC_LEVELS }\n`,
  )
  await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'silent' })
  const mod = await import(pathToFileURL(out).href)
  try { unlinkSync(entry); unlinkSync(out) } catch { /* 忽略 */ }
  return mod
}
const { QUESTIONS, PRACTICE_ROOM, LADDER_DRILLS, MATH_AVATARS, avatarUrlFor, MATH_PLACE_EMOJI, parseCompoundOption, MAGIC_LEVELS } = await loadBanks()
const ALL = [...QUESTIONS, ...PRACTICE_ROOM, ...LADDER_DRILLS]
const byId = new Map(ALL.map((q) => [q.id, q]))

await check('S1 映射与 R2 清单逐字一致，avatarUrlFor 命中/拒绝口径正确', async () => {
  assert(MANIFEST.count === 15, `R2 清单应为 15 个对象，实际 ${MANIFEST.count}`)
  assert(MANIFEST.total_bytes === 925494, `R2 清单总字节应为 925494，实际 ${MANIFEST.total_bytes}`)
  const manifestFiles = new Set(MANIFEST.objects.map((o) => o.key.replace(/^images\/math-avatar-/, '').replace(/\.webp$/, '')))
  assert(JSON.stringify(Object.keys(MATH_AVATARS).sort()) === JSON.stringify(Object.keys(NAMES).sort()),
    `MATH_AVATARS 人名集合与期望不一致：${Object.keys(MATH_AVATARS).sort().join(',')}`)
  for (const [name, file] of Object.entries(NAMES)) {
    assert(MATH_AVATARS[name] === file, `${name} 应映射 ${file}，实际 ${MATH_AVATARS[name]}`)
    assert(manifestFiles.has(file), `${name} 的文件 math-avatar-${file}.webp 不在 R2 清单里`)
    assert(avatarUrlFor(name) === `/images/math-avatar-${file}.webp`, `${name} 的 URL 不符：${avatarUrlFor(name)}`)
  }
  assert(Object.keys(MATH_AVATARS).length === 15, `映射应为 15 条，实际 ${Object.keys(MATH_AVATARS).length}`)
  // 拒绝口径：复合文本、emoji、数字、带单位、空串、前后空格一律 null（精确相等匹配，绝不串脸）
  for (const bad of ['阿宝，椰子岛', '小月，宝藏洞', '乐乐，椰子岛', '😀', '14', '14 个', '', '小明 ', ' 阿宝', '阿宝乐乐']) {
    assert(avatarUrlFor(bad) === null, `avatarUrlFor(${JSON.stringify(bad)}) 应返回 null，实际 ${avatarUrlFor(bad)}`)
  }
  // 本地文件 sha256 与 R2 清单全量核对
  for (const o of MANIFEST.objects) {
    const local = path.join(VISUAL_BATCH, o.key.replace(/^images\//, ''))
    assert(existsSync(local), `本地缺文件：${o.key}`)
    const sha = createHash('sha256').update(readFileSync(local)).digest('hex')
    assert(sha === o.sha256, `${o.key} sha256 不符：本地 ${sha} ≠ 清单 ${o.sha256}`)
  }
  assert(APP_SRC.includes("import { avatarUrlFor } from './data/mathAvatars'"), 'App.tsx 未引入 avatarUrlFor')
  assert(APP_SRC.includes('const avatar = avatarUrlFor(stripped)'), 'OptionArt 未接 avatarUrlFor')
  assert(APP_SRC.includes('className="option-avatar"'), 'OptionArt 未渲染 option-avatar')
  assert(CSS_SRC.includes('.option-avatar {'), 'index.css 缺 .option-avatar')
  assert(/\.option-avatar \{[^}]*width: 56px; height: 56px; border-radius: 50%/.test(CSS_SRC), '头像应为 56px 圆形')
  // 方案 C：地点表恰好 2 条 + parseCompoundOption 单测 10 类用例 + 接线静态断言
  assert(Object.keys(MATH_PLACE_EMOJI).length === 2, `地点表应恰好 2 条，实际 ${Object.keys(MATH_PLACE_EMOJI).length}`)
  assert(MATH_PLACE_EMOJI['椰子岛'] === '🥥' && MATH_PLACE_EMOJI['宝藏洞'] === '🕳️',
    `地点映射应为 椰子岛🥥、宝藏洞🕳️，实际 ${JSON.stringify(MATH_PLACE_EMOJI)}`)
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const compoundCases = [
    ['阿宝，椰子岛', { person: '阿宝', place: '🥥' }],
    ['乐乐，宝藏洞', { person: '乐乐', place: '🕳️' }],
    ['乐乐，椰子岛', { person: '乐乐', place: '🥥' }],
    ['小月，宝藏洞', { person: '小月', place: '🕳️' }],
    ['乐乐', null], ['椰子岛', null], ['', null],
    ['乐乐，火星', { person: '乐乐', place: null }],
    ['阿宝，椰子岛里', { person: '阿宝', place: null }],
    ['火星，椰子岛', null],
    ['乐乐，宝藏洞，椰子岛', null],
    ['小明 34 颗，小红 33 颗，小刚 33 颗', null],
    ['每人 21 颗，还剩 2 颗', null],
  ]
  for (const [input, want] of compoundCases) {
    const got = parseCompoundOption(input)
    assert(eq(got, want), `parseCompoundOption(${JSON.stringify(input)}) 应为 ${JSON.stringify(want)}，实际 ${JSON.stringify(got)}`)
  }
  assert(APP_SRC.includes("import { parseCompoundOption } from './data/mathPlaces'"), 'App.tsx 未引入 parseCompoundOption')
  assert(APP_SRC.includes('const compound = parseCompoundOption(stripped)'), 'OptionArt 未接 parseCompoundOption')
  assert(CSS_SRC.includes('.option-place-emoji {'), 'index.css 缺 .option-place-emoji')
  assert(/\.option-place-emoji \{[^}]*font-size: 30px/.test(CSS_SRC), '地点小图标应为 30px')
  // 复合分支内无新增朗读调用（地点 emoji 不读）
  const compoundStart = APP_SRC.indexOf('const compound = parseCompoundOption(stripped)')
  const avatarAfter = APP_SRC.indexOf('const avatar = avatarUrlFor(stripped)', compoundStart)
  assert(compoundStart > 0 && avatarAfter > compoundStart, 'OptionArt 复合分支位置不对（应在 emoji 守门之后、头像分支之前）')
  assert(!/speak/i.test(APP_SRC.slice(compoundStart, avatarAfter)), '复合分支内不应有朗读调用')
  return '15 条映射与 R2 清单逐字一致（sha256 全量核对），avatarUrlFor 15 命中、10 类拒绝全 null；地点表 2 条、解析器 13 类用例全过'
})

await check('S2 全库精确匹配重算：141 槽位 / 37 道题；魔法题池无人名选项', async () => {
  const slots = []
  for (const q of ALL) {
    q.options.forEach((opt) => { if (opt in NAMES) slots.push({ id: q.id, opt }) })
  }
  const qids = [...new Set(slots.map((s) => s.id))]
  assert(slots.length === 141, `人名选项槽位应为 141 个，实际 ${slots.length}`)
  assert(qids.length === 37, `受益题应为 37 道，实际 ${qids.length}`)
  const byMod = {}
  for (const s of slots) byMod[s.id.split('-')[0]] = (byMod[s.id.split('-')[0]] ?? 0) + 1
  assert(byMod.M10 === 78 && byMod.M04 === 57 && byMod.M02 === 3 && byMod.M05 === 3,
    `按模块应为 M10 78 / M04 57 / M02 3 / M05 3，实际 ${JSON.stringify(byMod)}`)
  const magicIds = MAGIC_LEVELS.flatMap((lv) => lv.questionIds)
  assert(magicIds.length === 9, `魔法复用题应为 9 道，实际 ${magicIds.length}`)
  for (const id of magicIds) {
    const q = byId.get(id)
    assert(q, `魔法题 ${id} 在题库里找不到`)
    const hit = q.options.filter((o) => o in NAMES)
    assert(hit.length === 0, `魔法题 ${id} 含人名选项：${hit.join(',')}`)
  }
  const q38 = byId.get('M10-Q38')
  assert(q38.options.filter((o) => o in NAMES).length === 0, `M10-Q38 不应精确命中人名，实际 ${q38.options.join(',')}`)
  // 方案 C：全库复合重算——两段都已知恰好 4 个（全是 Q38）、人已知地点未知 0 个（fail-closed）
  const both = []
  const personOnly = []
  for (const q of ALL) {
    for (const opt of q.options) {
      const c = parseCompoundOption(opt)
      if (c && c.place) both.push(`${q.id}:${opt}`)
      else if (c) personOnly.push(`${q.id}:${opt}`)
    }
  }
  assert(both.length === 4 && both.every((s) => s.startsWith('M10-Q38:')), `复合匹配应恰好 4 个且全是 Q38，实际 ${JSON.stringify(both)}`)
  assert(personOnly.length === 0, `人已知地点未知应为 0 个，实际 ${JSON.stringify(personOnly)}`)
  return '141 槽位 / 37 道题（M10 78、M04 57、M02 3、M05 3）；魔法 9 道题无人名选项；M10-Q38 复合选项 0 命中；复合重算恰好 4 个（全 Q38）、人已知地点未知 0 个'
})

await check('S3 线上 15 个头像 URL 逐一 200（Worker /images/ 路由）', async () => {
  const bad = []
  for (const [name, file] of Object.entries(NAMES)) {
    const url = `${WORKER}/images/math-avatar-${file}.webp`
    let res
    try {
      res = await fetch(url)
    } catch (e) {
      bad.push(`${name} 请求失败：${e.message}`)
      continue
    }
    if (res.status !== 200) bad.push(`${name} 应为 200，实际 ${res.status}`)
    else {
      const ct = res.headers.get('content-type') ?? ''
      if (!ct.includes('image/webp')) bad.push(`${name} content-type 应为 image/webp，实际 ${ct}`)
      await res.arrayBuffer()
    }
  }
  assert(bad.length === 0, bad.join('；'))
  return '15/15 返回 200 image/webp'
})

// ================= 浏览器 =================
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
function islandSeedFor(qid) {
  const q = byId.get(qid)
  const module = q.module
  const modQs = QUESTIONS.filter((x) => x.module === module)
  const idx = modQs.findIndex((x) => x.id === qid)
  const answered = {}
  for (const x of QUESTIONS) {
    if (x.module < module || (x.module === module && modQs.findIndex((y) => y.id === x.id) < idx)) {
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
function milestoneSeed(...msIds) {
  const medals = {}
  for (const id of msIds) medals[id] = new Date().toISOString()
  return { [LADDER_KEY]: { trained: {}, quizzes: {}, medals, reviews: {}, magic: {} } }
}
function serve() {
  return new Promise((resolve) => {
    const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp' }
    const server = createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]).replace(/^\/NumberLogicQuest\//, '/').replace(/^\/+/, '')
      // /images/ 映射到 visual-batch 真实文件（与 R2 同文件、sha 已核对）
      if (urlPath.startsWith('images/')) {
        const p = path.join(VISUAL_BATCH, urlPath.replace(/^images\//, ''))
        if (!p.startsWith(VISUAL_BATCH) || !existsSync(p) || !statSync(p).isFile()) {
          res.writeHead(404).end('not found')
          return
        }
        res.writeHead(200, { 'content-type': 'image/webp' })
        res.end(readFileSync(p))
        return
      }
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
  console.log(`Firefox: ${exe ?? '(playwright 默认)'}`)

  async function newPage(seed = {}, viewport = { width: 390, height: 844 }) {
    const ctx = await browser.newContext({ viewport })
    const page = await ctx.newPage()
    await page.addInitScript(mockInitScript())
    page.on('pageerror', (e) => console.log('  [pageerror]', e.message))
    if (Object.keys(seed).length > 0) {
      await page.goto(base, { waitUntil: 'domcontentloaded' })
      for (const [key, value] of Object.entries(seed)) {
        const raw = key === PREVIEW_KEY || key === CLOUD_VOICE_KEY
        await page.evaluate(([k, v, r]) => window.localStorage.setItem(k, r ? v : JSON.stringify(v)), [key, value, raw])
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
  async function openIslandQuestion(page, qid) {
    await gotoHome(page)
    const q = byId.get(qid)
    await page.locator(`[data-testid="island-card"][data-module="${q.module}"]`).click()
    await page.waitForSelector('.quiz-title', { timeout: 5000 })
    const cur = await currentQuestion(page)
    assert(cur.id === qid, `应打开 ${qid}，实际 ${cur.id}`)
    return cur
  }
  async function avatarInfo(page) {
    return page.evaluate(() => [...document.querySelectorAll('.option')].map((b) => {
      const label = b.querySelector('.option-art-label')?.textContent.trim() ?? ''
      const place = b.querySelector('.option-place-emoji')?.textContent ?? null
      const img = b.querySelector('img.option-avatar')
      if (!img) return { label, img: false, place }
      const r = img.getBoundingClientRect()
      const cs = getComputedStyle(img)
      const lr = b.querySelector('.option-art-label')?.getBoundingClientRect()
      const br = b.getBoundingClientRect()
      return {
        label, img: true, src: img.getAttribute('src'), place,
        visible: cs.display !== 'none' && r.width > 0, w: Math.round(r.width), h: Math.round(r.height),
        natural: img.naturalWidth, labelInside: lr ? (lr.left >= br.left - 1 && lr.right <= br.right + 1) : false,
      }
    }))
  }
  async function noOverflow(page, where) {
    const m = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, iw: window.innerWidth }))
    assert(m.doc <= m.iw + 1, `${where} 横向溢出：scrollWidth=${m.doc} > innerWidth=${m.iw}`)
  }
  async function pageErrors(page) {
    return page.evaluate(() => window.__pageErrors ?? [])
  }
  async function snapshotStorage(page) {
    return page.evaluate(() => {
      const out = {}
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i)
        out[k] = window.localStorage.getItem(k)
      }
      return out
    })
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

  await check('B1 M10-Q01 渲染 4 张头像（阿宝/小月/乐乐/豆豆），56×56、已加载、390px 无溢出', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M10-Q01'))
    try {
      await openIslandQuestion(page, 'M10-Q01')
      await page.waitForFunction(() => [...document.querySelectorAll('img.option-avatar')].every((im) => im.complete), null, { timeout: 5000 })
      const infos = await avatarInfo(page)
      const withImg = infos.filter((x) => x.img)
      assert(withImg.length === 4, `M10-Q01 应渲染 4 张头像，实际 ${withImg.length} 张：${JSON.stringify(infos)}`)
      const labels = withImg.map((x) => x.label).sort()
      assert(JSON.stringify(labels) === JSON.stringify(['乐乐', '小月', '豆豆', '阿宝']), `4 张头像的名字应为 阿宝/小月/乐乐/豆豆，实际 ${labels.join(',')}`)
      for (const x of withImg) {
        assert(x.visible, `${x.label} 的头像应可见`)
        assert(x.w === 56 && x.h === 56, `${x.label} 的头像应为 56×56，实际 ${x.w}×${x.h}`)
        assert(x.natural > 0, `${x.label} 的头像应已加载（naturalWidth=${x.natural}）`)
        assert(x.src === `/images/math-avatar-${NAMES[x.label]}.webp`, `${x.label} 的 src 应为 math-avatar-${NAMES[x.label]}.webp，实际 ${x.src}`)
        assert(x.labelInside, `${x.label} 的名字文字应完整在卡片内`)
      }
      // 头像不读：img 应 alt="" + aria-hidden
      const attrs = await page.evaluate(() => [...document.querySelectorAll('img.option-avatar')].map((im) => ({ alt: im.getAttribute('alt'), hidden: im.getAttribute('aria-hidden') })))
      assert(attrs.every((a) => a.alt === '' && a.hidden === 'true'), `头像 img 应 alt="" + aria-hidden，实际 ${JSON.stringify(attrs)}`)
      await noOverflow(page, 'M10-Q01 390px')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'M10-Q01 4 张头像 56×56 已加载、src 与名字一一对应、名字在卡片内、390px 无溢出'
    } finally { await ctx.close() }
  })

  await check('B2 M04-Q12 渲染 3 张头像；M10-Q38 每选项 1 张头像 + 1 个地点 emoji', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M04-Q12'))
    try {
      await openIslandQuestion(page, 'M04-Q12')
      await page.waitForFunction(() => [...document.querySelectorAll('img.option-avatar')].every((im) => im.complete), null, { timeout: 5000 })
      let infos = await avatarInfo(page)
      const withImg = infos.filter((x) => x.img)
      assert(withImg.length === 3, `M04-Q12 应渲染 3 张头像，实际 ${withImg.length} 张`)
      const labels = withImg.map((x) => x.label).sort()
      assert(JSON.stringify(labels) === JSON.stringify(['小刚', '小花', '小虎']), `M04-Q12 头像名字应为 小虎/小花/小刚，实际 ${labels.join(',')}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
    const { ctx: ctx2, page: page2 } = await newPage(islandSeedFor('M10-Q38'))
    try {
      await openIslandQuestion(page2, 'M10-Q38')
      await page2.waitForFunction(() => [...document.querySelectorAll('img.option-avatar')].every((im) => im.complete), null, { timeout: 5000 })
      const infos = await avatarInfo(page2)
      assert(infos.length === 4, `M10-Q38 应有 4 个选项，实际 ${infos.length}`)
      const expected = {
        '小月，宝藏洞': { file: 'xiaoyue', place: '🕳️' },
        '乐乐，宝藏洞': { file: 'lele', place: '🕳️' },
        '阿宝，椰子岛': { file: 'abao', place: '🥥' },
        '乐乐，椰子岛': { file: 'lele', place: '🥥' },
      }
      for (const x of infos) {
        const want = expected[x.label]
        assert(want, `M10-Q38 出现意外选项：${x.label}`)
        assert(x.img && x.visible, `${x.label} 应渲染头像且可见`)
        assert(x.w === 56 && x.h === 56, `${x.label} 的头像应为 56×56，实际 ${x.w}×${x.h}`)
        assert(x.natural > 0, `${x.label} 的头像应已加载（naturalWidth=${x.natural}）`)
        assert(x.src === `/images/math-avatar-${want.file}.webp`, `${x.label} 的头像 src 应为 math-avatar-${want.file}.webp，实际 ${x.src}`)
        assert(x.place === want.place, `${x.label} 的地点 emoji 应为 ${want.place}，实际 ${x.place}`)
        assert(x.labelInside, `${x.label} 的选项文字应完整在卡片内`)
      }
      // 两个“乐乐”头像相同、地点 emoji 不同（本题考点：人名与地点必须同时答对）
      const leles = infos.filter((x) => x.label.startsWith('乐乐，'))
      assert(leles.length === 2 && leles[0].src === leles[1].src, '两个乐乐选项头像应相同')
      assert(leles[0].place !== leles[1].place, '两个乐乐选项地点 emoji 应不同')
      // 地点小图标不读：aria-hidden
      const placeAttrs = await page2.evaluate(() => [...document.querySelectorAll('.option-place-emoji')].map((el) => el.getAttribute('aria-hidden')))
      assert(placeAttrs.length === 4 && placeAttrs.every((a) => a === 'true'), `4 个地点小图标应 aria-hidden，实际 ${JSON.stringify(placeAttrs)}`)
      await noOverflow(page2, 'M10-Q38 390px')
      assert((await pageErrors(page2)).length === 0, `页面报错：${(await pageErrors(page2)).join('; ')}`)
      return 'M04-Q12 3 张（小虎/小花/小刚）；M10-Q38 每选项 1 张头像 56×56 + 1 个地点 emoji，配对正确、两乐乐头像同而 emoji 不同'
    } finally { await ctx2.close() }
  })

  await check('B3 加载失败回退：拦截一张头像 404，只剩名字、卡片不空白', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M10-Q01'))
    try {
      await page.route('**/math-avatar-lele.webp', (route) => route.abort())
      await openIslandQuestion(page, 'M10-Q01')
      await sleep(500)
      const infos = await avatarInfo(page)
      const lele = infos.find((x) => x.label === '乐乐')
      assert(lele && lele.img, '乐乐选项应仍有 img 节点（onError 只隐藏，不删节点）')
      assert(!lele.visible, '乐乐头像加载失败后 img 应隐藏（display:none）')
      assert(lele.labelInside, '乐乐的名字文字应仍完整在卡片内（不空白）')
      const others = infos.filter((x) => x.img && x.label !== '乐乐')
      assert(others.length === 3 && others.every((x) => x.visible && x.natural > 0), `其余 3 张头像应正常显示，实际 ${JSON.stringify(others)}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
    // 方案 C：Q38 拦截乐乐头像 404——地点 emoji + 文字仍在，卡片不空白
    const { ctx: ctx2, page: page2 } = await newPage(islandSeedFor('M10-Q38'))
    try {
      await page2.route('**/math-avatar-lele.webp', (route) => route.abort())
      await openIslandQuestion(page2, 'M10-Q38')
      await sleep(500)
      const infos = await avatarInfo(page2)
      const leles = infos.filter((x) => x.label.startsWith('乐乐，'))
      assert(leles.length === 2, `Q38 应有 2 个乐乐选项，实际 ${JSON.stringify(infos)}`)
      for (const x of leles) {
        assert(x.img && !x.visible, `${x.label} 头像加载失败后 img 应隐藏`)
        assert(x.place === (x.label.endsWith('椰子岛') ? '🥥' : '🕳️'), `${x.label} 地点 emoji 应仍在，实际 ${x.place}`)
        assert(x.labelInside, `${x.label} 的选项文字应仍完整在卡片内（不空白）`)
      }
      const others = infos.filter((x) => !x.label.startsWith('乐乐，'))
      assert(others.length === 2 && others.every((x) => x.visible && x.natural > 0 && x.place), `其余 2 个选项应正常显示头像+地点 emoji，实际 ${JSON.stringify(others)}`)
      assert((await pageErrors(page2)).length === 0, `页面报错：${(await pageErrors(page2)).join('; ')}`)
      return '拦截乐乐头像 404 后 img 隐藏、名字仍在、其余 3 张正常；Q38 两乐乐头像隐藏但地点 emoji+文字仍在'
    } finally { await ctx2.close() }
  })

  await check('B4 魔法三题渲染 0 张头像', async () => {
    const { ctx, page } = await newPage(milestoneSeed('M-MS1'))
    try {
      await gotoHome(page)
      await page.locator('[data-testid="magic-entry-go"][data-magic="magic1"]').click()
      await page.waitForSelector('[data-testid="magic-intro"]', { timeout: 5000 })
      await page.locator('[data-testid="magic-start"]').click()
      await page.waitForSelector('[data-testid="magic-quiz"]', { timeout: 5000 })
      for (let qi = 0; qi < 3; qi++) {
        const q = await currentQuestion(page)
        assert(['LD03', 'LD11', 'PR-Q05'][qi] === q.id, `魔法一第 ${qi + 1} 道应为 ${['LD03', 'LD11', 'PR-Q05'][qi]}，实际 ${q.id}`)
        const n = await page.evaluate(() => document.querySelectorAll('.magic-card img.option-avatar').length)
        assert(n === 0, `${q.id} 魔法题应渲染 0 张头像，实际 ${n} 张`)
        if (qi < 2) {
          await clickOptionText(page, q.options[q.answer])
          await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
          await page.locator('[data-testid="result-dialog-next"]').click()
          await page.waitForSelector('[data-testid="magic-quiz"]', { timeout: 5000 })
          await sleep(150)
        }
      }
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return '魔法一 LD03/LD11/PR-Q05 三题 0 张头像'
    } finally { await ctx.close() }
  })

  await check('B5 1280px 无溢出；家长预览 P0：预览下看头像、答题，全部进度键 0 变化', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M10-Q01'), { width: 1280, height: 800 })
    try {
      await openIslandQuestion(page, 'M10-Q01')
      await page.waitForFunction(() => [...document.querySelectorAll('img.option-avatar')].every((im) => im.complete), null, { timeout: 5000 })
      const n = (await avatarInfo(page)).filter((x) => x.img).length
      assert(n === 4, `1280px 下 M10-Q01 应渲染 4 张头像，实际 ${n} 张`)
      await noOverflow(page, 'M10-Q01 1280px')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
    } finally { await ctx.close() }
    const { ctx: ctx2, page: page2 } = await newPage({ ...islandSeedFor('M10-Q01'), [PREVIEW_KEY]: '1' })
    try {
      await gotoHome(page2)
      assert((await page2.locator('[data-testid="preview-banner"]').count()) === 1, '预览横幅应在')
      const before = await snapshotStorage(page2)
      await openIslandQuestion(page2, 'M10-Q01')
      await page2.waitForFunction(() => [...document.querySelectorAll('img.option-avatar')].every((im) => im.complete), null, { timeout: 5000 })
      const n = (await avatarInfo(page2)).filter((x) => x.img && x.visible).length
      assert(n === 4, `预览下 M10-Q01 应渲染 4 张头像，实际 ${n} 张`)
      const q = await currentQuestion(page2)
      await clickOptionText(page2, q.options[q.answer])
      await page2.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
      const after = await snapshotStorage(page2)
      const keys = new Set([...Object.keys(before), ...Object.keys(after)])
      const diffs = []
      for (const k of keys) {
        if (before[k] !== after[k]) diffs.push(`${k}: ${before[k]} → ${after[k]}`)
      }
      assert(diffs.length === 0, `预览下看头像、答题进度键发生变化：${diffs.join('；')}`)
      assert((await pageErrors(page2)).length === 0, `页面报错：${(await pageErrors(page2)).join('; ')}`)
    } finally { await ctx2.close() }
    // 方案 C：预览 P0 扩展到 Q38（1280px）：4 张头像 + 4 个地点 emoji，答题后进度键 0 变化
    const { ctx: ctx3, page: page3 } = await newPage({ ...islandSeedFor('M10-Q38'), [PREVIEW_KEY]: '1' }, { width: 1280, height: 800 })
    try {
      await gotoHome(page3)
      assert((await page3.locator('[data-testid="preview-banner"]').count()) === 1, '预览横幅应在')
      const before = await snapshotStorage(page3)
      await openIslandQuestion(page3, 'M10-Q38')
      await page3.waitForFunction(() => [...document.querySelectorAll('img.option-avatar')].every((im) => im.complete), null, { timeout: 5000 })
      const infos = await avatarInfo(page3)
      assert(infos.filter((x) => x.img && x.visible).length === 4, `预览下 M10-Q38 应渲染 4 张头像，实际 ${JSON.stringify(infos)}`)
      assert(infos.filter((x) => x.place === '🥥').length === 2 && infos.filter((x) => x.place === '🕳️').length === 2,
        `预览下 M10-Q38 应渲染 2 个 🥥 + 2 个 🕳️，实际 ${JSON.stringify(infos.map((x) => x.place))}`)
      const q = await currentQuestion(page3)
      await clickOptionText(page3, q.options[q.answer])
      await page3.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
      const after = await snapshotStorage(page3)
      const keys = new Set([...Object.keys(before), ...Object.keys(after)])
      const diffs = []
      for (const k of keys) {
        if (before[k] !== after[k]) diffs.push(`${k}: ${before[k]} → ${after[k]}`)
      }
      assert(diffs.length === 0, `预览下 Q38 看头像+地点 emoji、答题进度键发生变化：${diffs.join('；')}`)
      await noOverflow(page3, 'M10-Q38 预览 1280px')
      assert((await pageErrors(page3)).length === 0, `页面报错：${(await pageErrors(page3)).join('; ')}`)
      return `1280px 无溢出；预览下 4 张头像可见、答题后 ${keys.size} 个 localStorage 键 0 变化；预览下 Q38 4 张头像 + 2🥥2🕳️、答题后进度键 0 变化`
    } finally { await ctx3.close() }
  })

  await check('B6 语音：Q38 点选后朗读段与改前一致（无地点 emoji 段、无新段落）', async () => {
    const { ctx, page } = await newPage({ ...islandSeedFor('M10-Q38'), [CLOUD_VOICE_KEY]: 'system' })
    try {
      await openIslandQuestion(page, 'M10-Q38')
      const q = byId.get('M10-Q38')
      await page.evaluate(() => { window.__spoken = [] })
      await clickOptionText(page, q.options[q.answer])
      await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
      await sleep(1200)
      const spoken = await page.evaluate(() => (window.__spoken ?? []).map((u) => u.text))
      // 点选反馈与弹框自动读可能各播一轮（后一轮会停掉前一轮）：允许重复，
      // 但内容集合必须恰好是改前反馈段（首段“选择了X”+ 表扬语 + 讲解 + 星星后缀）
      const allowed = new Set(['选择了乐乐，宝藏洞', q.explain, '加 1 颗星星', '答对了。', '正确。', '算对了。', '对了。'])
      assert(spoken.length > 0, 'Q38 答对后应有朗读段')
      for (const t of spoken) {
        assert(!t.includes('🥥') && !t.includes('🕳️'), `朗读段不应含地点 emoji：${t}`)
        assert(allowed.has(t), `朗读段超出改前反馈段集合：${t}`)
      }
      assert(spoken.includes('选择了乐乐，宝藏洞'), '应读出“选择了乐乐，宝藏洞”')
      assert(spoken.includes(q.explain), '应读出讲解')
      assert(spoken.includes('加 1 颗星星'), '岛题答对应读出“加 1 颗星星”')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return `Q38 答对朗读 ${spoken.length} 段，均在改前反馈段集合内、无地点 emoji`
    } finally { await ctx.close() }
  })

  await browser.close()
  server.close()
}

await main()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} 通过${failed.length ? `，失败：${failed.map((r) => r.name).join('；')}` : '，全部通过'}`)
if (failed.length) process.exit(1)
