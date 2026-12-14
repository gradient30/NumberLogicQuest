// 数学侧地点/活动场景图自查（第 4 批）：node scripts/check-math-scenes.mjs（先 npm run build）
// 2026-12-11 第 4 批（John 批准样品后批量生成）：45 张新画（地点 25 + 活动 20，含 2026-12-14 补图 11 张）
//   + 3 种活动复用习惯岛图（刷牙/睡觉/穿鞋，评估 §4.2）；接进数学选项配图，
//   网页版 OptionArt 场景分支在 emoji 守门之前（这类选项都带 emoji 前缀），
//   图在卡片内、文字上方（同头像方案 A 结构），文字保留原文，场景图不读。
//   匹配：选项文字去掉 emoji 前缀后精确相等才配图，绝不子串匹配、绝不配错图；
//   M10-Q38 复合选项整句不在表中，方案 C 不受影响。
// 静态：表 49 键 → 48 张图与期望逐字一致；sceneUrlFor 命中/拒绝口径；本地文件齐全；
//   全库重算 92 槽 / 26 题（地点 61 + 活动 31），部分配图题恰好 2 道
//   （M04-Q31 小河无图 3/4、M07-Q30 一样长抽象无图；无只有正确答案有图的题）；
//   Q38 0 命中；魔法 9 题 0 命中；人名头像重算仍 141 槽（互不干扰）。
// 线上：48 个图片 URL 逐一 200（Worker /images/ 路由）。
// 浏览器（Playwright Firefox，本地服务 dist + /images/ 映射到 visual-batch 真实文件）：
//   M10-Q07 四地点配对、M07-Q01 三活动（含复用穿鞋图）、M04-Q30 四活动、
//   M02-Q33 三选项全配图、M02-Q04 四目的地全配图、M10-Q19 蜘蛛岛上补齐、M04-Q31 部分配图（小河无图）；加载失败回退只剩文字、卡片不空白；
//   390/1280px 无横向溢出；家长预览 P0；语音点选朗读段与改前一致（无新段落）。
// 只读题库与 dist，不改数据；不碰 Worker 写操作、不推代码。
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
const VISUAL_BATCH = path.join(ROOT, '..', '..', 'research_notes', 'number-logic-quest', 'visual-batch')
const IMAGE_DIRS = [
  path.join(VISUAL_BATCH, 'batch4-complete'),
  path.join(VISUAL_BATCH, 'batch4'),
  path.join(VISUAL_BATCH, 'batch4-samples'),
  path.join(VISUAL_BATCH, 'final'),
  VISUAL_BATCH,
]
function findLocalImage(file) {
  for (const d of IMAGE_DIRS) {
    const p = path.join(d, file)
    if (existsSync(p) && statSync(p).isFile()) return p
  }
  return null
}

const ISLAND_KEY = 'number-logic-quest-progress-v1'
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const PREVIEW_KEY = 'number-logic-quest-parent-preview-v1'
const CLOUD_VOICE_KEY = 'number-logic-quest-cloud-voice-v1'

const EXPECTED = {
  '大树下': 'math-place-big-tree.webp', '小桥边': 'math-place-bridge.webp',
  '小木屋': 'math-place-cabin.webp', '小木屋里': 'math-place-cabin.webp',
  '宝藏洞里': 'math-place-treasure-cave.webp', '蜘蛛洞里': 'math-place-spider-cave.webp',
  '鳄鱼潭边': 'math-place-crocodile-pond.webp', '椰子岛': 'math-place-coconut-island.webp',
  '宝藏岛': 'math-place-treasure-island.webp', '小河边': 'math-place-riverbank.webp',
  '小桥上': 'math-place-on-bridge.webp', '大树上': 'math-place-in-tree.webp',
  '帐篷旁': 'math-place-beside-tent.webp', '山洞口': 'math-place-cave-entrance.webp',
  '花丛边': 'math-place-flower-bush.webp',
  '宝石堆': 'math-place-gem-pile.webp', '花丛里': 'math-place-in-flower-bush.webp',
  '蜘蛛岛上': 'math-place-spider-island.webp', '小花旁': 'math-place-beside-small-flower.webp',
  '大山顶': 'math-place-mountain-top.webp', '三叶草旁': 'math-place-beside-clover.webp',
  '大石头': 'math-place-big-rock.webp', '向日葵旁': 'math-place-beside-sunflower.webp',
  '蘑菇下': 'math-place-under-mushroom.webp', '宝藏': 'math-place-treasure.webp',
  '星星石头': 'math-place-star-stone.webp',
  '穿鞋': 'act-ok-sport-shoes.webp', '背包': 'math-act-backpack.webp',
  '戴帽子': 'math-act-wear-hat.webp', '洗澡': 'math-act-bath.webp',
  '睡觉': 'act-ok-sleep-early.webp', '刷牙': 'act-ok-brush-teeth.webp',
  '整理背包': 'math-act-pack-bag.webp', '搭帐篷': 'math-act-pitch-tent.webp',
  '生火': 'math-act-campfire.webp', '做饭': 'math-act-cooking.webp',
  '洗碗': 'math-act-wash-dishes.webp', '讲故事': 'math-act-storytelling.webp',
  '看星星': 'math-act-stargazing.webp', '画画': 'math-act-drawing.webp',
  '游泳': 'math-act-swimming.webp', '挖宝藏': 'math-act-dig-treasure.webp',
  '看藏宝图': 'math-act-treasure-map.webp', '爬小山': 'math-act-climb-hill.webp',
  '出门': 'math-act-go-out.webp', '起床': 'math-act-get-up.webp',
  '吃早饭': 'math-act-breakfast.webp', '吃午饭': 'math-act-lunch.webp',
  '玩游戏': 'math-act-play-game.webp',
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

async function loadBanks() {
  const entry = path.join(os.tmpdir(), `check-math-scenes-entry-${process.pid}.ts`)
  const out = path.join(os.tmpdir(), `check-math-scenes-entry-${process.pid}.mjs`)
  writeFileSync(
    entry,
    `import { QUESTIONS } from '${path.join(ROOT, 'src', 'data', 'questions.ts')}'\nimport { PRACTICE_ROOM } from '${path.join(ROOT, 'src', 'data', 'practiceRoom.ts')}'\nimport { LADDER_DRILLS } from '${path.join(ROOT, 'src', 'data', 'ladderDrills.ts')}'\nimport { MATH_SCENE_IMAGES, sceneUrlFor } from '${path.join(ROOT, 'src', 'data', 'mathScenes.ts')}'\nimport { MAGIC_LEVELS } from '${path.join(ROOT, 'src', 'data', 'magic.ts')}'\nexport { QUESTIONS, PRACTICE_ROOM, LADDER_DRILLS, MATH_SCENE_IMAGES, sceneUrlFor, MAGIC_LEVELS }\n`,
  )
  await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'silent' })
  const mod = await import(pathToFileURL(out).href)
  try { unlinkSync(entry); unlinkSync(out) } catch { /* 忽略 */ }
  return mod
}
const { QUESTIONS, PRACTICE_ROOM, LADDER_DRILLS, MATH_SCENE_IMAGES, sceneUrlFor, MAGIC_LEVELS } = await loadBanks()
const ALL = [...QUESTIONS, ...PRACTICE_ROOM, ...LADDER_DRILLS]
const byId = new Map(ALL.map((q) => [q.id, q]))

await check('S1 场景表 49 键 → 48 张图与期望逐字一致，sceneUrlFor 命中/拒绝口径正确', async () => {
  assert(Object.keys(MATH_SCENE_IMAGES).length === 49, `场景表应为 49 键，实际 ${Object.keys(MATH_SCENE_IMAGES).length}`)
  assert(new Set(Object.values(MATH_SCENE_IMAGES)).size === 48, `应为 48 张不同图，实际 ${new Set(Object.values(MATH_SCENE_IMAGES)).size}`)
  for (const [key, file] of Object.entries(EXPECTED)) {
    assert(MATH_SCENE_IMAGES[key] === file, `${key} 应映射 ${file}，实际 ${MATH_SCENE_IMAGES[key]}`)
    assert(findLocalImage(file), `${key} 的本地文件 ${file} 不存在`)
  }
  // 命中口径：带 emoji 前缀（有无空格、含变体选择符）与裸文字都命中同一张图
  const hits = [
    ['🌳 大树下', 'math-place-big-tree.webp'], ['🌳大树下', 'math-place-big-tree.webp'],
    ['🕳️宝藏洞里', 'math-place-treasure-cave.webp'], ['🏞️ 小河边', 'math-place-riverbank.webp'],
    ['💧小河边', 'math-place-riverbank.webp'], ['👟穿鞋', 'act-ok-sport-shoes.webp'],
    ['⭐ 看星星', 'math-act-stargazing.webp'], ['大树下', 'math-place-big-tree.webp'],
    ['💎宝石堆', 'math-place-gem-pile.webp'], ['🌸花丛里', 'math-place-in-flower-bush.webp'],
    ['🕷️蜘蛛岛上', 'math-place-spider-island.webp'], ['🪨 大石头', 'math-place-big-rock.webp'],
    ['⭐ 星星石头', 'math-place-star-stone.webp'], ['💎 宝藏', 'math-place-treasure.webp'],
  ]
  for (const [input, file] of hits) {
    assert(sceneUrlFor(input) === `/images/${file}`, `sceneUrlFor(${JSON.stringify(input)}) 应为 /images/${file}，实际 ${sceneUrlFor(input)}`)
  }
  // 拒绝口径：复合选项、近似词、长句、纯 emoji、数字、空串一律 null（精确相等，绝不配错图）
  for (const bad of ['乐乐，椰子岛', '阿宝，椰子岛', '小月，宝藏洞', '🌊 小河', '🕳️ 山洞', '⭐ 星星',
    '🌿 草丛', '宝藏洞', '蜘蛛洞', '鳄鱼潭', '花丛', '蜘蛛岛', '宝石', '大山', '小花', '三叶草',
    '向日葵', '蘑菇', '石头', '一样长', '😀', '14', '14 个', '', '每人 21 颗，还剩 2 颗']) {
    assert(sceneUrlFor(bad) === null, `sceneUrlFor(${JSON.stringify(bad)}) 应返回 null，实际 ${sceneUrlFor(bad)}`)
  }
  assert(APP_SRC.includes("import { sceneUrlFor } from './data/mathScenes'"), 'App.tsx 未引入 sceneUrlFor')
  const sceneAt = APP_SRC.indexOf('const scene = sceneUrlFor(text)')
  const gateAt = APP_SRC.indexOf('const stripped = stripEmoji(text)')
  assert(sceneAt > 0 && gateAt > sceneAt, 'OptionArt 场景分支应在 emoji 守门之前')
  assert(!/speak/i.test(APP_SRC.slice(sceneAt, gateAt)), '场景分支内不应有朗读调用')
  assert(APP_SRC.includes('className="option-scene"'), 'OptionArt 未渲染 option-scene')
  assert(/\.option-scene \{[^}]*width: 96px/.test(CSS_SRC), 'index.css 场景图应为 96px 宽')
  return '49 键 → 48 张图逐字一致、本地文件齐全；命中 14 类、拒绝 25 类全 null；分支在守门之前且无朗读调用'
})

await check('S2 全库重算：92 槽 / 26 题；部分配图恰好 2 道；无只有正确答案有图的题；Q38 与魔法 0 命中', async () => {
  const slots = []
  const partial = []
  for (const q of ALL) {
    const matched = q.options.filter((o) => sceneUrlFor(o))
    if (matched.length > 0) {
      slots.push(...matched.map((o) => ({ id: q.id, opt: o })))
      if (matched.length < q.options.length) partial.push(q.id)
    }
  }
  const qids = [...new Set(slots.map((s) => s.id))]
  assert(slots.length === 92, `场景槽位应为 92 个，实际 ${slots.length}`)
  assert(qids.length === 26, `受益题应为 26 道，实际 ${qids.length}：${qids.join(',')}`)
  assert(JSON.stringify(partial.sort()) === JSON.stringify(['M04-Q31', 'M07-Q30']),
    `部分配图题应恰好为 M04-Q31/M07-Q30，实际 ${partial.join(',')}`)
  const onlyCorrect = ALL.filter((q) => {
    const m = q.options.map((o) => !!sceneUrlFor(o))
    return m.filter(Boolean).length === 1 && m[q.answer]
  }).map((q) => q.id)
  assert(onlyCorrect.length === 0, `不得有只有正确答案有图的题，实际 ${onlyCorrect.join(',')}`)
  const q38 = byId.get('M10-Q38')
  assert(q38.options.every((o) => !sceneUrlFor(o)), `M10-Q38 不应命中场景图，实际 ${q38.options.join(',')}`)
  const magicIds = MAGIC_LEVELS.flatMap((lv) => lv.questionIds)
  assert(magicIds.length === 9, `魔法复用题应为 9 道，实际 ${magicIds.length}`)
  for (const id of magicIds) {
    const q = byId.get(id)
    assert(q && q.options.every((o) => !sceneUrlFor(o)), `魔法题 ${id} 不应命中场景图`)
  }
  return '92 槽 / 26 题；部分配图恰好 2 道（M04-Q31/M07-Q30）；无只有正确答案有图的题；Q38 与魔法 9 题 0 命中'
})

await check('S3 线上 48 个场景图 URL 逐一 200（Worker /images/ 路由）', async () => {
  const bad = []
  for (const file of [...new Set(Object.values(EXPECTED))]) {
    const url = `${WORKER}/images/${file}`
    let res
    try {
      res = await fetch(url)
    } catch (e) {
      bad.push(`${file} 请求失败：${e.message}`)
      continue
    }
    if (res.status !== 200) bad.push(`${file} 应为 200，实际 ${res.status}`)
    else {
      const ct = res.headers.get('content-type') ?? ''
      if (!ct.includes('image/webp')) bad.push(`${file} content-type 应为 image/webp，实际 ${ct}`)
      await res.arrayBuffer()
    }
  }
  assert(bad.length === 0, bad.join('；'))
  return '48/48 返回 200 image/webp'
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
function serve() {
  return new Promise((resolve) => {
    const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp' }
    const server = createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]).replace(/^\/NumberLogicQuest\//, '/').replace(/^\/+/, '')
      if (urlPath.startsWith('images/')) {
        const file = urlPath.replace(/^images\//, '')
        const p = /^[a-z0-9-]+\.webp$/.test(file) ? findLocalImage(file) : null
        if (!p) {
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
  async function sceneInfo(page) {
    return page.evaluate(() => [...document.querySelectorAll('.option')].map((b) => {
      const label = b.querySelector('.option-art-label')?.textContent.trim() ?? ''
      const img = b.querySelector('img.option-scene')
      if (!img) return { label, img: false }
      const r = img.getBoundingClientRect()
      const cs = getComputedStyle(img)
      const lr = b.querySelector('.option-art-label')?.getBoundingClientRect()
      const br = b.getBoundingClientRect()
      return {
        label, img: true, src: img.getAttribute('src'),
        visible: cs.display !== 'none' && r.width > 0, w: Math.round(r.width), h: Math.round(r.height),
        natural: img.naturalWidth, labelInside: lr ? (lr.left >= br.left - 1 && lr.right <= br.right + 1) : false,
      }
    }))
  }
  async function waitScenes(page) {
    await page.waitForFunction(() => [...document.querySelectorAll('img.option-scene')].every((im) => im.complete), null, { timeout: 5000 })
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
  function assertPairing(infos, qid) {
    const q = byId.get(qid)
    assert(infos.length === q.options.length, `${qid} 应有 ${q.options.length} 个选项，实际 ${infos.length}`)
    for (const x of infos) {
      const want = sceneUrlFor(x.label)
      if (!want) {
        assert(!x.img, `${qid} 选项 ${x.label} 不应有场景图`)
        continue
      }
      assert(x.img && x.visible, `${qid} 选项 ${x.label} 应渲染场景图且可见`)
      assert(x.src === want, `${qid} 选项 ${x.label} 的 src 应为 ${want}，实际 ${x.src}`)
      assert(x.natural > 0, `${qid} 选项 ${x.label} 的场景图应已加载（naturalWidth=${x.natural}）`)
      assert(x.w === 96, `${qid} 选项 ${x.label} 的场景图应为 96px 宽，实际 ${x.w}`)
      assert(x.labelInside, `${qid} 选项 ${x.label} 的文字应完整在卡片内`)
    }
  }

  await check('B1 M10-Q07 四地点场景图配对正确，390px 无溢出', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M10-Q07'))
    try {
      await openIslandQuestion(page, 'M10-Q07')
      await waitScenes(page)
      const infos = await sceneInfo(page)
      assert(infos.filter((x) => x.img).length === 4, `M10-Q07 应渲染 4 张场景图，实际 ${JSON.stringify(infos)}`)
      assertPairing(infos, 'M10-Q07')
      const attrs = await page.evaluate(() => [...document.querySelectorAll('img.option-scene')].map((im) => ({ alt: im.getAttribute('alt'), hidden: im.getAttribute('aria-hidden') })))
      assert(attrs.every((a) => a.alt === '' && a.hidden === 'true'), `场景图 img 应 alt="" + aria-hidden，实际 ${JSON.stringify(attrs)}`)
      await noOverflow(page, 'M10-Q07 390px')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'M10-Q07 4 张地点图 96px 已加载、src 与选项一一对应、文字在卡片内、390px 无溢出'
    } finally { await ctx.close() }
  })

  await check('B2 M07-Q01 三活动（含复用穿鞋图）、M04-Q30 四活动、M02-Q33/M02-Q04/M10-Q19 补图全配图、M04-Q31 部分配图', async () => {
    for (const qid of ['M07-Q01', 'M04-Q30', 'M02-Q33', 'M02-Q04', 'M10-Q19', 'M04-Q31']) {
      const { ctx, page } = await newPage(islandSeedFor(qid))
      try {
        await openIslandQuestion(page, qid)
        await waitScenes(page)
        const infos = await sceneInfo(page)
        assertPairing(infos, qid)
        await noOverflow(page, `${qid} 390px`)
        assert((await pageErrors(page)).length === 0, `${qid} 页面报错：${(await pageErrors(page)).join('; ')}`)
      } finally { await ctx.close() }
    }
    return 'M07-Q01/M04-Q30 活动图配对正确（穿鞋复用 act-ok-sport-shoes）；M02-Q33/M02-Q04/M10-Q19 补图后全选项配图；M04-Q31 仅小河无图'
  })

  await check('B3 加载失败回退：拦截一张场景图 404，只剩文字、卡片不空白', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M10-Q07'))
    try {
      await page.route('**/math-place-bridge.webp', (route) => route.abort())
      await openIslandQuestion(page, 'M10-Q07')
      await sleep(500)
      const infos = await sceneInfo(page)
      const bridge = infos.find((x) => x.label.includes('小桥边'))
      assert(bridge && bridge.img, '小桥边选项应仍有 img 节点（onError 只隐藏，不删节点）')
      assert(!bridge.visible, '小桥边场景图加载失败后 img 应隐藏（display:none）')
      assert(bridge.labelInside, '小桥边的文字应仍完整在卡片内（不空白）')
      const others = infos.filter((x) => x.img && !x.label.includes('小桥边'))
      assert(others.length === 3 && others.every((x) => x.visible && x.natural > 0), `其余 3 张场景图应正常显示，实际 ${JSON.stringify(others)}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return '拦截小桥边图 404 后 img 隐藏、文字仍在、其余 3 张正常'
    } finally { await ctx.close() }
  })

  await check('B4 1280px 无溢出（M10-Q16 四地点）', async () => {
    const { ctx, page } = await newPage(islandSeedFor('M10-Q16'), { width: 1280, height: 800 })
    try {
      await openIslandQuestion(page, 'M10-Q16')
      await waitScenes(page)
      const infos = await sceneInfo(page)
      assert(infos.filter((x) => x.img).length === 4, `1280px 下 M10-Q16 应渲染 4 张场景图，实际 ${JSON.stringify(infos)}`)
      assertPairing(infos, 'M10-Q16')
      await noOverflow(page, 'M10-Q16 1280px')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return 'M10-Q16 1280px 4 张地点图配对正确、无溢出'
    } finally { await ctx.close() }
  })

  await check('B5 家长预览 P0：预览下看场景图、答题，全部进度键 0 变化', async () => {
    const { ctx, page } = await newPage({ ...islandSeedFor('M10-Q07'), [PREVIEW_KEY]: '1' })
    try {
      await gotoHome(page)
      assert((await page.locator('[data-testid="preview-banner"]').count()) === 1, '预览横幅应在')
      const before = await snapshotStorage(page)
      await openIslandQuestion(page, 'M10-Q07')
      await waitScenes(page)
      const infos = await sceneInfo(page)
      assert(infos.filter((x) => x.img && x.visible).length === 4, `预览下 M10-Q07 应渲染 4 张场景图，实际 ${JSON.stringify(infos)}`)
      const q = await currentQuestion(page)
      await clickOptionText(page, q.options[q.answer])
      await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
      const after = await snapshotStorage(page)
      const keys = new Set([...Object.keys(before), ...Object.keys(after)])
      const diffs = []
      for (const k of keys) {
        if (before[k] !== after[k]) diffs.push(`${k}: ${before[k]} → ${after[k]}`)
      }
      assert(diffs.length === 0, `预览下看场景图、答题进度键发生变化：${diffs.join('；')}`)
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return `预览下 4 张场景图可见、答题后 ${keys.size} 个 localStorage 键 0 变化`
    } finally { await ctx.close() }
  })

  await check('B6 语音：M07-Q01 点选后朗读段与改前一致（无新段落）', async () => {
    const { ctx, page } = await newPage({ ...islandSeedFor('M07-Q01'), [CLOUD_VOICE_KEY]: 'system' })
    try {
      await openIslandQuestion(page, 'M07-Q01')
      const q = byId.get('M07-Q01')
      await page.evaluate(() => { window.__spoken = [] })
      await clickOptionText(page, q.options[q.answer])
      await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000 })
      await sleep(1200)
      const spoken = await page.evaluate(() => (window.__spoken ?? []).map((u) => u.text))
      // 点选朗读读去 emoji 的选项文字（如“👟穿鞋”读“选择了穿鞋”），与改前一致
      const pickedText = q.options[q.answer].replace(/^[^一-鿿]+/, '').trim()
      const allowed = new Set([`选择了${pickedText}`, q.explain, '加 1 颗星星', '答对了。', '正确。', '算对了。', '对了。'])
      assert(spoken.length > 0, 'M07-Q01 答对后应有朗读段')
      for (const t of spoken) {
        assert(allowed.has(t), `朗读段超出改前反馈段集合：${t}`)
      }
      assert(spoken.includes(`选择了${pickedText}`), '应读出选择段')
      assert(spoken.includes(q.explain), '应读出讲解')
      assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
      return `M07-Q01 答对朗读 ${spoken.length} 段，均在改前反馈段集合内`
    } finally { await ctx.close() }
  })

  await browser.close()
  server.close()
}

await main()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} 通过${failed.length ? `，失败：${failed.map((r) => r.name).join('；')}` : '，全部通过'}`)
if (failed.length) process.exit(1)
