//
// 题目列表沉底 + 结果弹框自查：node scripts/check-list-dialog.mjs（先 npm run build）
// 依据：list-dialog-design-2026-12-10.md §2/§3/§5/§6（John 2026-12-10 11:23 批准全部 10 项建议）。
// 2026-12-10 网页版实施后启用：S1–S3 + B1–B13 全过。
// 已复核的草稿薄弱点：B9 的 history.back() 改为返回按钮 + 模块卡重进（SPA 无 history 记录）；
// B6 阶梯测验种子与 check-ladder.mjs:336-341 一致；B3 圆点选择器改为 .quiz-dots .quiz-dot；
// 题库改 esbuild 打包加载（Node ESM 解析不了无扩展名导入）；岛题用例默认播种练功房全练完
// （否则 M01 上锁）；ALL_MATH 补 LADDER_DRILLS（魔法/测验题在补题池里）；
// 习惯选项一律按 data-option-index 点（显示顺序已洗牌，nth() 会点错）。
// 只读题库，不改数据；不碰 Worker、不推代码。
// 覆盖：
// 静态 S1–S3：弹框 CSS（.result-dialog + 遮罩 z-index ≥ 100）与圆点第三态样式；
// App.tsx 含 7 个 result-dialog testid + ResultDialog；圆点渲染含 wrong 分支。
// 浏览器 B1：习惯岛模块页题 chips 沉底（未答在前原序、已答在后原序、每题恰好一次、
// 第一项带 ▶ 下一道标记、已答题弱色）。
// B2：岛题答对弹框（标题/讲解/⭐/下一题；题下无 inline 反馈残留；语音含讲解；
// 点下一题进下一题、框关闭、0 报错）。
// B3：岛题答错弹框（A1：首行只留“❌ 答错了”，答案由讲解尾句揭示 + 错题本小字；无“重来一次”按钮；下一题后该题圆点
// 为第三态 wrong；岛屿记录 correct=false）。
// B4：练功房答错弹框（“这道题会回到组末再练一次”小字；无重来按钮）。
// B5：阶梯训练弹框出现、含讲解、主按钮下一题。
// B6：阶梯测验答错弹框无“重来一次”按钮（播种 L1/L2A 已训完 + L1 测验已过，进 L2A 测验）。
// B7：魔法答对弹框；答错不弹框（inline 提示仍在、选项可点）。
// B8：习惯 choice 答错弹框只有“再选一次”（无“下一题”）；再选一次关框回选项；答对
// 弹框点“下一题”跳到下一道未答题（H1-03 → H1-04）。
// B9：习惯 match 单对配错、sort 选错顺序均不弹框（match 红线消失可重选；sort 仍有
// “再试一次”清空重排）。
// B10：弹框行为——点遮罩不关；Esc = 主按钮；打开时焦点在框内；390px 与 1280px 无横向溢出。
// B11：家长预览 P0——预览下走岛题/练功房/习惯岛弹框全流程，前后全部进度键 0 变化。
// B12：语音——框打开自动读结论（含讲解）；“再听一遍”重读；点主按钮先停读（旧讲解
// 不再出现）；全程 0 页面报错。
// B13：无残留——弹框关闭后做题页无.feedback inline 块；习惯 chips 每题恰好一次（B1 已断言）。
// 失败快照（2026-12-10 残留清理）：任一项 FAIL 写 /tmp/list-dialog-fail-<项>-<pid>.json
// （浏览器用例另有 .page.json 页面状态 + .png 截图），见 check() 上方注释。
import { createServer} from 'node:http'
import { readFileSync, existsSync, readdirSync, statSync, writeFileSync} from 'node:fs'
import { execSync} from 'node:child_process'
import path from 'node:path'
import { fileURLToPath} from 'node:url'
import { firefox} from 'playwright-core'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')

// ---------- 题库只读加载（esbuild 打包，与 check-habits.mjs 同口径：
// Node ESM 解析不了 questions.ts 里无扩展名的 './m01' 导入，故不直接 import 数据文件） ----------
const _entry = path.join('/tmp', `list-dialog-check-entry-${process.pid}.ts`)
writeFileSync(_entry, [
`export { QUESTIONS, questionsOfModule, questionById } from ${JSON.stringify(path.join(ROOT, 'src', 'data', 'questions.ts'))}`,
`export { PRACTICE_ROOM } from ${JSON.stringify(path.join(ROOT, 'src', 'data', 'practiceRoom.ts'))}`,
`export { LADDER_DRILLS } from ${JSON.stringify(path.join(ROOT, 'src', 'data', 'ladderDrills.ts'))}`,
`export { HABIT_ITEMS, itemsOfModule } from ${JSON.stringify(path.join(ROOT, 'src', 'data', 'habits.ts'))}`,
`export { poolIdsOfLevel } from ${JSON.stringify(path.join(ROOT, 'src', 'data', 'ladder.ts'))}`,
].join('\n'))
const _bundle = path.join('/tmp', `list-dialog-check-bundle-${process.pid}.mjs`)
execSync(`"${path.join(ROOT, 'node_modules', '.bin', 'esbuild')}" "${_entry}" --bundle --format=esm --outfile="${_bundle}"`, { stdio: 'inherit' })
const { QUESTIONS, questionsOfModule, questionById, PRACTICE_ROOM, LADDER_DRILLS, HABIT_ITEMS, itemsOfModule, poolIdsOfLevel } = await import(_bundle)
const APP_SRC = readFileSync(path.join(ROOT, 'src', 'App.tsx'), 'utf8')
const CSS_SRC = readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8')

const ISLAND_KEY = 'number-logic-quest-progress-v1'
const PRACTICE_KEY = 'number-logic-quest-practice-v1'
const LADDER_KEY = 'number-logic-quest-ladder-v1'
const HABITS_KEY = 'number-logic-quest-habits-v1'
const PREVIEW_KEY = 'number-logic-quest-parent-preview-v1'
const CLOUD_VOICE_KEY = 'number-logic-quest-cloud-voice-v1'
const ALL_MATH = [...QUESTIONS, ...PRACTICE_ROOM, ...LADDER_DRILLS]

// 岛屿需练功房 5 组全练完才解锁（islandUnlocked）：岛题用例默认播种全练完
// （与 check-voice-system.mjs 的 PRACTICE_ALL_DONE 同形），否则点岛卡只出锁提示。
const PRACTICE_ALL_DONE = { answered: {}, groups: { 1: { done: true, correct: 12 }, 2: { done: true, correct: 12 }, 3: { done: true, correct: 12 }, 4: { done: true, correct: 12 }, 5: { done: true, correct: 12 } }, lastPlayedAt: null }

const MOCK_VOICES = [
{ name: 'Microsoft Xiaoxiao Online (Natural) - Chinese (Simplified, PRC)', lang: 'zh-CN'},
{ name: 'Google 普通话（中国大陆）', lang: 'zh_CN'},
{ name: 'Microsoft Yunyang Online', lang: 'zh-TW'},
{ name: 'Google US English', lang: 'en-US'},
]

const results = []
// ---------- 失败项快照（2026-12-10 残留清理 P1-4）：任一项 FAIL 时写出快照到 /tmp，
// 含哪一项、报错、页面状态（URL/标题/可见文本摘要/弹框是否打开/溢出尺寸）与截图，
// 供下次定位抖动（如曾出现一次未复现的 16/17）。断言失败由 assert() 登记，浏览器用例
// 的 finally 关页前（页面仍活着）由 newPage 包裝的 ctx.close() 先拍快照；静态用例与
// 非断言异常（超时等）只有 check() catch 里的 JSON 摘要，无截图。
let currentCheck = ''
let lastCheckError = null
let lastPageSnapshot = ''
function failSlug(name) { return name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) }
function failBase(name) { return path.join('/tmp', `list-dialog-fail-${failSlug(name)}-${process.pid}`) }
async function writePageSnapshot(page, err) {
const base = failBase(err.check)
try {
const state = await page.evaluate(() => ({
url: location.href,
title: document.title,
bodyText: document.body ? document.body.innerText.slice(0, 2000) : '',
dialogOpen: !!document.querySelector('[data-testid="result-dialog"]'),
scrollWidth: document.documentElement.scrollWidth,
innerWidth: window.innerWidth,
}))
try { await page.screenshot({ path: `${base}.png` }) } catch {}
writeFileSync(`${base}.page.json`, JSON.stringify({ check: err.check, message: err.message, time: new Date().toISOString(), state, screenshot: `${base}.png` }, null, 2))
lastPageSnapshot = base
console.log(` [snapshot] ${base}.page.json + ${base}.png`)
} catch (e) { console.log(` [snapshot failed] ${e.message}`) }
}
async function check(name, fn) {
currentCheck = name
lastCheckError = null
lastPageSnapshot = ''
try {
const detail = await fn()
results.push({ name, ok: true, detail})
console.log(`PASS ${name}${detail? ' — ' + detail: ''}`)
} catch (e) {
const snap = { check: name, message: e.message, time: new Date().toISOString(), pageSnapshot: lastPageSnapshot || null }
try { writeFileSync(`${failBase(name)}.json`, JSON.stringify(snap, null, 2)) } catch {}
results.push({ name, ok: false, detail: e.message})
console.log(`FAIL ${name} — ${e.message} [snapshot ${failBase(name)}.json${lastPageSnapshot ? ' + ' + lastPageSnapshot + '.page.json/.png' : ''}]`)
}
}
function assert(cond, msg) {
if (!cond) { lastCheckError = { check: currentCheck, message: msg }; throw new Error(msg) }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------- 播种 helpers（形状照抄 check-habits.mjs / check-ladder.mjs / check-magic.mjs） ----------
function habitsSeed(answeredIds = [], medalIds = []) {
const answered = {}
for (const id of answeredIds) answered[id] = { correct: true, answeredAt: new Date().toISOString()}
const medals = {}
for (const id of medalIds) medals[id] = new Date().toISOString()
return { answered, medals}
}
function islandSeed(answeredIds, correctIds = answeredIds) {
const answered = {}
const stars = {}
for (const id of answeredIds) {
const correct = correctIds.includes(id)
answered[id] = { questionId: id, module: Number(id.slice(1, 3)), correct, answeredAt: new Date().toISOString()}
if (correct) stars[id] = 1
}
return { answered, stars, lastPlayedAt: new Date().toISOString()}
}
function ladderSeed({ trained = {}, quizzes = {}, medals = {}, reviews = {}, magic = {}} = {}) {
return { trained, quizzes, medals, reviews, magic}
}
function quizRecord(passed, best, attempts = 1) {
return { passed, best, attempts, lastAt: new Date().toISOString()}
}
function milestoneSeed(...msIds) {
const medals = {}
for (const id of msIds) medals[id] = new Date().toISOString()
return ladderSeed({ medals})
}

// ---------- harness（与 check-practice-three-step.mjs 同款） ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json'}
function serve() {
return new Promise((resolve) => {
const server = createServer((req, res) => {
const urlPath = decodeURIComponent(req.url.split('?')[0]).replace(/^\/NumberLogicQuest\//, '/').replace(/^\/+/, '')
const p = path.join(DIST, urlPath || 'index.html')
if (!p.startsWith(DIST) ||!existsSync(p) ||!statSync(p).isFile()) {
res.writeHead(404).end('not found')
return
}
res.writeHead(200, { 'content-type': MIME[path.extname(p)]?? 'application/octet-stream'})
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
constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; this.onend = null; this.onerror = null;}
}
const listeners = new Set();
const mock = {
getVoices() { return voices.map((v) => ({...v}));},
speak(u) {
window.__spoken.push({ text: u.text, voice: u.voice? u.voice.name: null, lang: u.lang, rate: u.rate, pitch: u.pitch});
setTimeout(() => { try { u.onend && u.onend();} catch (e) {}}, 10);
},
cancel() {},
pause() {},
resume() {},
addEventListener(t, fn) { if (t === 'voiceschanged') listeners.add(fn);},
removeEventListener(t, fn) { listeners.delete(fn);},
dispatchEvent() { return true;},
};
Object.defineProperty(window, 'speechSynthesis', { value: mock, configurable: true});
Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: MockUtterance, configurable: true});
})();`
}
function findFirefox() {
const base = path.join(process.env.HOME?? '', '.cache', 'ms-playwright')
if (!existsSync(base)) return undefined
const cands = readdirSync(base)
.filter((d) => d.startsWith('firefox-'))
.map((d) => path.join(base, d, 'firefox', 'firefox'))
.filter((p) => existsSync(p))
if (cands.length === 0) return undefined
cands.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
return cands[0]
}

// ================= 静态核对 S1–S3 =================
await check('S1 弹框与圆点第三态 CSS 就位', async () => {
assert(CSS_SRC.includes('.result-dialog'), 'index.css 缺.result-dialog')
const z = CSS_SRC.match(/\.result-dialog[^{]*\{[^}]*z-index:\s*(\d+)/)
assert(z && Number(z[1]) >= 100, `弹框遮罩 z-index 应 ≥100，实际：${z? z[1]: '未找到'}`)
assert(CSS_SRC.includes('.quiz-dot.wrong') || CSS_SRC.includes('.quiz-dot--wrong'), 'index.css 缺圆点第三态样式（.quiz-dot.wrong）')
return '弹框 + wrong 圆点样式就位'
})
await check('S2 弹框 testid 与 ResultDialog 就位', async () => {
for (const t of ['result-dialog', 'result-dialog-title', 'result-dialog-body', 'result-dialog-next', 'result-dialog-retry', 'result-dialog-back', 'result-dialog-listen']) {
assert(APP_SRC.includes(`data-testid="${t}"`), `App.tsx 缺 testid ${t}`)
}
assert(APP_SRC.includes('ResultDialog'), 'App.tsx 缺 ResultDialog 组件')
return '7 个 testid + 组件就位'
})
await check('S3 圆点渲染含 wrong 分支', async () => {
  // quiz-dots 在 App.tsx 里出现多处（习惯岛/数学做题页）：逐块扫描，
  // 至少一处含 wrong 分支（数学做题页；习惯岛已答即绿、无 wrong 口径）。
  const blocks = []
  let from = 0
  for (;;) {
    const i = APP_SRC.indexOf('quiz-dots', from)
    if (i < 0) break
    blocks.push(APP_SRC.slice(i, i + 1500))
    from = i + 1
  }
  assert(blocks.length > 0, 'App.tsx 缺 quiz-dots')
  assert(blocks.some((b) => b.includes('wrong')), '圆点渲染块里没有 wrong 分支（答错题应标第三态）')
  assert(APP_SRC.includes('magicWrongDone'), '魔法圆点缺 wrong 状态（magicWrongDone）')
  return `quiz-dots 共 ${blocks.length} 处，wrong 分支就位`
})

async function main() {
if (!existsSync(path.join(DIST, 'index.html'))) {
console.error('dist/index.html 不存在：请先 npm run build（浏览器部分未跑）')
const failed = results.filter((r) =>!r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过（仅静态）`)
process.exit(failed.length? 1: 2)
}
const server = await serve()
const port = server.address().port
const base = `http://127.0.0.1:${port}/`
const exe = findFirefox()
const browser = await firefox.launch({ headless: true,...(exe? { executablePath: exe}: {})})
console.log(`Firefox: ${exe?? '(playwright 默认)'}`)

async function newPage({ viewport, preset = {}} = {}) {
const ctx = await browser.newContext({...(viewport? { viewport}: {})})
const page = await ctx.newPage()
// 失败快照：用例 finally 调 ctx.close() 时页面仍活着；若本项已有断言失败，先拍
// 页面快照（状态 + 截图）再关页；成功用例不拍。
const origClose = ctx.close.bind(ctx)
ctx.close = async () => {
if (lastCheckError) { try { await writePageSnapshot(page, lastCheckError) } catch {} }
await origClose()
}
for (const [k, v] of Object.entries(preset)) {
await page.addInitScript(
`window.localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)});`,
)
}
await page.addInitScript(
`window.localStorage.setItem(${JSON.stringify(CLOUD_VOICE_KEY)}, 'system');`,
)
await page.addInitScript(
`if (!window.localStorage.getItem(${JSON.stringify(PRACTICE_KEY)})) window.localStorage.setItem(${JSON.stringify(PRACTICE_KEY)}, ${JSON.stringify(JSON.stringify(PRACTICE_ALL_DONE))});`,
)
await page.addInitScript(mockInitScript())
page.on('pageerror', (e) => console.log(' [pageerror]', e.message))
return { ctx, page}
}
async function gotoHome(page) {
await page.goto(base, { waitUntil: 'domcontentloaded'})
await page.waitForSelector('.hero', { timeout: 5000})
}
async function gotoHabits(page) {
await page.locator('[data-testid="nav-habits"]').click()
await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000})
}
async function gotoPractice(page) {
await page.locator('[data-testid="nav-practice"]').click()
await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), { timeout: 5000})
}
async function openGroup(page, groupName) {
await page.locator('.module-card', { hasText: groupName}).first().click()
await page.waitForSelector('.quiz-title', { timeout: 5000})
await sleep(100)
}
async function openIsland(page, moduleNum = 1) {
await page.locator('[data-testid="island-card"]').nth(moduleNum - 1).click()
await page.waitForSelector('.quiz-title', { timeout: 5000})
await sleep(100)
}
function stripIcon(t) {
return t.trim().replace(/^[🐰🐶🐱🐼]/u, '')
}
async function clickOptionText(page, text) {
await page.evaluate((t) => {
const b = [...document.querySelectorAll('.option')].find(
(x) => x.textContent.trim().replace(/^[🐰🐶🐱🐼]/u, '') === t,
)
if (!b) throw new Error('找不到选项: ' + t)
b.click()
}, text)
await sleep(200)
}
async function currentMathQuestion(page) {
const story = (await page.locator('.quiz-story').innerText()).trim()
const question = (await page.locator('.quiz-question').innerText()).trim()
const matches = ALL_MATH.filter((q) => q.story === story && q.question === question)
assert(matches.length === 1, `题干定位到 ${matches.length} 道题（story=${story}）`)
return matches[0]
}
async function dialogVisible(page) {
return (await page.locator('[data-testid="result-dialog"]').count()) > 0
}
async function dialogTitle(page) {
return (await page.locator('[data-testid="result-dialog-title"]').innerText()).trim()
}
async function dialogBody(page) {
return (await page.locator('[data-testid="result-dialog-body"]').innerText()).trim()
}
async function spokenTexts(page) {
return page.evaluate(() => (window.__spoken?? []).map((s) => s.text))
}
async function spokenCount(page) {
return page.evaluate(() => (window.__spoken?? []).length)
}
async function pageErrors(page) {
return page.evaluate(() => window.__pageErrors?? [])
}
async function snapshotKeys(page, keys) {
return page.evaluate((ks) => ks.map((k) => window.localStorage.getItem(k)), keys)
}
async function assertNoOverflow(page) {
const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
assert(over <= 1, `横向溢出 ${over}px`)
}

// B1 习惯岛题 chips 沉底
await check('B1 习惯岛模块页题 chips 沉底（未答在前、已答在后、每题一次）', async () => {
const { ctx, page} = await newPage({ preset: { [HABITS_KEY]: JSON.stringify(habitsSeed(['H1-02', 'H1-05']))}})
try {
await gotoHome(page)
await gotoHabits(page)
await page.locator('[data-testid="habit-module-card"][data-module="1"]').click()
await page.waitForSelector('[data-testid="habit-item-go"]', { timeout: 5000})
// 选择器限定在模块 1 卡片内：页上有 5 个模块共 50 个 chips，不限定会全取到。
const chipSel = '[data-testid="habit-module-card"][data-module="1"] [data-testid="habit-item-go"]'
const ids = await page.$$eval(chipSel, (els) => els.map((el) => el.getAttribute('data-item')))
const expected = ['H1-01', 'H1-03', 'H1-04', 'H1-06', 'H1-07', 'H1-08', 'H1-09', 'H1-10', 'H1-02', 'H1-05']
assert(JSON.stringify(ids) === JSON.stringify(expected), `chips 顺序应为 ${expected.join(',')}，实际：${ids.join(',')}`)
assert(new Set(ids).size === 10, '每题应恰好出现一次')
const firstText = (await page.locator(chipSel).first().innerText()).trim()
assert(firstText.includes('▶'), `第一项应带 ▶ 下一道标记，实际：${firstText}`)
const cls = await page.$$eval(chipSel, (els) => els.map((el) => el.className))
assert(cls[8]!== cls[0], '已答题 chips 应与未答题样式不同（弱色区分）')
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return `顺序 ${ids.join(',')}`
} finally { await ctx.close()}
})

// B2 岛题答对弹框
await check('B2 岛题答对弹框（结论+讲解+⭐+下一题，题下无残留）', async () => {
const { ctx, page} = await newPage()
try {
await gotoHome(page)
await openIsland(page, 1)
const q = await currentMathQuestion(page)
const before = await spokenCount(page)
await clickOptionText(page, q.options[q.answer])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
assert((await dialogTitle(page)).includes('对了'), `标题应含“对了”，实际：${await dialogTitle(page)}`)
const body = await dialogBody(page)
assert(body.includes(q.explain), '框内应含讲解全文')
assert(body.includes('⭐'), '答对框应含 ⭐ 加星')
const nextText = (await page.locator('[data-testid="result-dialog-next"]').innerText()).trim()
assert(nextText.includes('下一题'), `主按钮应为下一题，实际：${nextText}`)
assert((await page.locator('.quiz-card .feedback').count()) === 0, '题下不应残留 inline 反馈块')
await page.waitForFunction((exp) => (window.__spoken ?? []).some((s) => s.text.includes(exp)), q.explain, { timeout: 5000 })
const spoken = (await spokenTexts(page)).slice(before)
assert(spoken.some((t) => t.includes(q.explain)), `框打开应自动读讲解，实际最近朗读：${JSON.stringify(spoken.slice(-4))}`)
await page.locator('[data-testid="result-dialog-next"]').click()
await sleep(300)
assert(!(await dialogVisible(page)), '点下一题后框应关闭')
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return `M01 ${q.id} 答对弹框 → 下一题`
} finally { await ctx.close()}
})

// B3 岛题答错弹框 + 圆点第三态
await check('B3 岛题答错弹框（正确答案+错题本小字，无重来按钮；圆点变 wrong）', async () => {
const { ctx, page} = await newPage()
try {
await gotoHome(page)
await openIsland(page, 1)
const q = await currentMathQuestion(page)
const wrongIdx = (q.answer + 1) % q.options.length
await clickOptionText(page, q.options[wrongIdx])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
assert((await dialogTitle(page)).includes('答错'), `标题应含“答错”，实际：${await dialogTitle(page)}`)
const body = await dialogBody(page)
assert(body.includes('❌ 答错了'), '答错框首行应为“❌ 答错了”（A1）')
assert(!body.includes('正确答案是'), '答错框不应再写“正确答案是 X”（A1 去重）')
assert(body.includes(q.options[q.answer]), '框内正确答案应由讲解尾句揭示（A1）')
assert(body.includes('错题本'), '框内应有错题本小字')
assert((await page.locator('[data-testid="result-dialog-retry"]').count()) === 0, '岛题答错框不应有“重来一次”按钮（设计 §3-1）')
await page.locator('[data-testid="result-dialog-next"]').click()
await sleep(300)
const dotCls = await page.locator('.quiz-dots .quiz-dot').first().evaluate((el) => el.className)
assert(dotCls.includes('wrong'), `答错题圆点应为第三态 wrong，实际 class：${dotCls}`)
const store = await page.evaluate((k) => JSON.parse(window.localStorage.getItem(k)?? 'null'), ISLAND_KEY)
assert(store?.answered?.[q.id]?.correct === false, '岛屿记录应记该题 correct=false')
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return `${q.id} 答错 → 圆点 wrong`
} finally { await ctx.close()}
})

// B4 练功房答错弹框
await check('B4 练功房答错弹框（队尾重练小字，无重来按钮）', async () => {
const { ctx, page} = await newPage()
try {
await gotoHome(page)
await gotoPractice(page)
await openGroup(page, '补数')
const q = await currentMathQuestion(page)
const wrongIdx = (q.answer + 1) % q.options.length
await clickOptionText(page, q.options[wrongIdx])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
const body = await dialogBody(page)
assert(body.includes('回到组末再练一次'), '框内应写明“这道题会回到组末再练一次”')
assert((await page.locator('[data-testid="result-dialog-retry"]').count()) === 0, '练功房答错框不应有重来按钮（设计 §3-2）')
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return `${q.id} 答错 → 队尾重练说明`
} finally { await ctx.close()}
})

// B5 阶梯训练弹框 + 训练答错“再做一次”同一题重做
await check('B5 阶梯训练弹框出现、含讲解、主按钮下一题；答错有“再做一次”且同一题重做', async () => {
const { ctx, page} = await newPage()
try {
await gotoHome(page)
await page.locator('[data-testid="ladder-node"][data-level="L1"]').click()
await page.waitForSelector('.quiz-title', { timeout: 5000})
let q = await currentMathQuestion(page)
await clickOptionText(page, q.options[q.answer])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
let body = await dialogBody(page)
assert(body.includes(q.explain), '训练弹框应含讲解全文')
assert((await page.locator('[data-testid="result-dialog-next"]').count()) === 1, '训练弹框应有主按钮')
assert((await page.locator('[data-testid="result-dialog-retry"]').count()) === 0, '训练答对框不应有“再做一次”')
await page.locator('[data-testid="result-dialog-next"]').click()
await sleep(300)
q = await currentMathQuestion(page)
const wrongIdx = (q.answer + 1) % q.options.length
await clickOptionText(page, q.options[wrongIdx])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
assert((await page.locator('[data-testid="result-dialog-retry"]').count()) === 1, '训练答错框应有“再做一次”（设计 §3-3）')
const retryText = (await page.locator('[data-testid="result-dialog-retry"]').innerText()).trim()
assert(retryText.includes('再做一次'), `重做按钮文案应为“再做一次”，实际：${retryText}`)
const storyBefore = (await page.locator('.quiz-story').innerText()).trim()
const questionBefore = (await page.locator('.quiz-question').innerText()).trim()
await page.locator('[data-testid="result-dialog-retry"]').click()
await sleep(300)
assert(!(await dialogVisible(page)), '点“再做一次”后框应关闭')
const storyAfter = (await page.locator('.quiz-story').innerText()).trim()
const questionAfter = (await page.locator('.quiz-question').innerText()).trim()
assert(storyAfter === storyBefore && questionAfter === questionBefore, `再做一次应为同一题，实际题干变了：${questionAfter}`)
assert((await page.locator('.quiz-card .options .option:not([disabled])').count()) > 0, '再做一次后选项应可点')
await clickOptionText(page, q.options[q.answer])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return `L1 训练 ${q.id} 答错 → 再做一次 → 同一题重做 → 答对弹框`
} finally { await ctx.close()}
})

// B6 阶梯测验答错无重来按钮
await check('B6 阶梯测验答错弹框无“重来一次”按钮', async () => {
const seed = ladderSeed({
trained: { L1: poolIdsOfLevel('L1'), L2A: poolIdsOfLevel('L2A')},
quizzes: { L1: quizRecord(true, 10)},
medals: { 'M-L1': new Date().toISOString()},
reviews: { L1: { dueAt: new Date(Date.now() + 7 * 86400000).toISOString(), dimmed: false, lastScore: null, lastAt: null}},
})
const { ctx, page} = await newPage({ preset: { [LADDER_KEY]: JSON.stringify(seed)}})
try {
await gotoHome(page)
await page.locator('[data-testid="ladder-node"][data-level="L2A"]').click()
await page.waitForSelector('.quiz-title', { timeout: 5000})
const header = await page.locator('.quiz-progress').innerText()
assert(header.includes('测验'), `L2加 已训完应直接进测验，实际：${header}`)
const q = await currentMathQuestion(page)
const wrongIdx = (q.answer + 1) % q.options.length
await clickOptionText(page, q.options[wrongIdx])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
assert((await page.locator('[data-testid="result-dialog-retry"]').count()) === 0, '测验答错框不应有重来按钮（设计 §3-3，重做会改成绩）')
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return 'L2A 测验答错无重来按钮'
} finally { await ctx.close()}
})

// B7 魔法：答对弹框，答错不弹框
await check('B7 魔法答对弹框、答错不弹框（inline 提示+可重选）', async () => {
const { ctx, page} = await newPage({ preset: { [LADDER_KEY]: JSON.stringify(milestoneSeed('M-MS1'))}})
try {
await gotoHome(page)
await page.locator('[data-testid="magic-entry-go"][data-magic="magic1"]').click()
await page.waitForSelector('[data-testid="magic-intro"]', { timeout: 5000})
await page.locator('[data-testid="magic-start"]').click()
await page.waitForSelector('[data-testid="magic-quiz"]', { timeout: 5000})
const q = await currentMathQuestion(page)
const wrongIdx = (q.answer + 1) % q.options.length
await clickOptionText(page, q.options[wrongIdx])
await sleep(600)
assert(!(await dialogVisible(page)), '魔法答错不应弹框（设计 §3-5）')
assert((await page.locator('[data-testid="magic-hint"]').count()) === 1, '魔法答错应显示 inline 提示')
await clickOptionText(page, q.options[q.answer])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
assert((await dialogTitle(page)).includes('对了'), '魔法答对框标题应含“对了”')
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return '魔法 MS1 答错不弹框、答对弹框'
} finally { await ctx.close()}
})

// B8 习惯 choice 弹框：答错只有再选一次；答对下一题跳未答题
await check('B8 习惯 choice 答错只有“再选一次”、答对下一题跳未答题', async () => {
const { ctx, page} = await newPage()
try {
await gotoHome(page)
await gotoHabits(page)
await page.locator('[data-testid="habit-module-card"][data-module="1"]').click()
await page.waitForSelector('[data-testid="habit-item-go"]', { timeout: 5000})
await page.locator('[data-testid="habit-item-go"][data-item="H1-03"]').click()
await page.waitForSelector('[data-testid="habit-quiz"]', { timeout: 5000})
const item = HABIT_ITEMS.find((x) => x.id === 'H1-03')
const step = item.steps[0]
// 选项按钮按显示顺序洗牌：必须按 data-option-index（原题下标）点，不能按显示位置 nth()。
const wrongOrig = (step.answer + 1) % step.options.length
await page.locator(`[data-testid="habit-option"][data-option-index="${wrongOrig}"]`).click()
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
assert((await dialogTitle(page)).includes('再想一想'), `习惯答错框标题应含“再想一想”，实际：${await dialogTitle(page)}`)
assert((await page.locator('[data-testid="result-dialog-next"]').count()) === 0, '习惯答错框不应有“下一题”（设计 §3-6）')
assert((await page.locator('[data-testid="result-dialog-retry"]').count()) === 1, '习惯答错框应有“再选一次”')
await page.locator('[data-testid="result-dialog-retry"]').click()
await sleep(300)
assert(!(await dialogVisible(page)), '点再选一次后框应关闭')
assert((await page.locator('[data-testid="habit-option"]:not([disabled])').count()) > 0, '再选一次后选项应可点')
await page.locator(`[data-testid="habit-option"][data-option-index="${step.answer}"]`).click()
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
assert((await dialogTitle(page)).includes('做对'), `习惯答对框标题应含“做对”，实际：${await dialogTitle(page)}`)
await page.locator('[data-testid="result-dialog-next"]').click()
await page.waitForSelector('[data-testid="habit-quiz"]', { timeout: 5000})
const nextId = await page.locator('[data-testid="habit-quiz"]').getAttribute('data-item')
assert(nextId === 'H1-04', `答对后下一题应跳到下一道未答题 H1-04，实际：${nextId}`)
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return 'H1-03 答错再选 → 答对 → H1-04'
} finally { await ctx.close()}
})

// B9 match 单对配错、sort 选错顺序不弹框
await check('B9 习惯 match 配错、sort 排错不弹框', async () => {
const { ctx, page} = await newPage()
try {
await gotoHome(page)
await gotoHabits(page)
await page.locator('[data-testid="habit-module-card"][data-module="1"]').click()
await page.waitForSelector('[data-testid="habit-item-go"]', { timeout: 5000})
await page.locator('[data-testid="habit-item-go"][data-item="H1-01"]').click()
await page.waitForSelector('[data-testid="habit-quiz"]', { timeout: 5000})
// 真配错一对：左列第 0 张 + 右列一张非配对卡（answer[0] 是正确配对）。
const matchItem = HABIT_ITEMS.find((x) => x.id === 'H1-01')
const matchStep = matchItem.steps[0]
const wrongRight = [3, 4, 5].find((r) => r !== matchStep.answer[0])
await page.locator('[data-testid="habit-match-card"][data-side="left"][data-card="0"]').click()
await sleep(150)
await page.locator(`[data-testid="habit-match-card"][data-side="right"][data-card="${wrongRight}"]`).click()
await sleep(1500)
assert(!(await dialogVisible(page)), 'match 单对配错不应弹框（设计 §2.6）')
assert((await page.locator('[data-testid="habit-hint"]').count()) === 1, 'match 配错应显示 inline 提示（红线消失后可重选）')
// 回模块页：SPA 视图状态下 window.history.back() 不可靠（无 history 记录），
// 走做题页左上返回按钮 + 模块卡重新进入（与 check-habits.mjs 的 openHabitItem 同款）。
await page.locator('.quiz-header .back').click()
await page.waitForSelector('[data-testid="habit-box"]', { timeout: 5000})
await page.locator('[data-testid="habit-module-card"][data-module="3"]').click()
await page.waitForSelector('[data-testid="habit-item-go"]', { timeout: 5000})
await page.locator('[data-testid="habit-item-go"][data-item="H3-01"]').click()
await page.waitForSelector('[data-testid="habit-quiz"]', { timeout: 5000})
// 真排错一次：按卡片文字算出正确点选顺序，交换前两步得到必错的完整顺序。
const sortItem = HABIT_ITEMS.find((x) => x.id === 'H3-01')
const sortStep = sortItem.steps[0]
const labels = await page.$$eval('[data-testid="habit-sort-card"] .habit-option-label', (els) => els.map((el) => el.textContent.trim()))
const correctSeq = sortStep.answer.map((orig) => labels.indexOf(sortStep.options[orig]))
assert(correctSeq.every((p) => p >= 0), `sort 卡片文字定位失败：${JSON.stringify(labels)}`)
const wrongSeq = [...correctSeq]
;[wrongSeq[0], wrongSeq[1]] = [wrongSeq[1], wrongSeq[0]]
const sortCards = page.locator('[data-testid="habit-sort-card"]')
for (const p of wrongSeq) {
await sortCards.nth(p).click()
await sleep(150)
}
await sleep(600)
assert(!(await dialogVisible(page)), 'sort 选错顺序不应弹框（设计 §2.6）')
assert((await page.locator('[data-testid="habit-hint"]').count()) === 1, 'sort 排错应显示 inline 提示')
assert((await page.locator('[data-testid="habit-sort-retry"]').count()) === 1, 'sort 排错应保留“再试一次”清空重排')
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return 'match/sort 错选不弹框'
} finally { await ctx.close()}
})

// B10 弹框行为：遮罩不关、Esc=主按钮、焦点在框内、两端无溢出
await check('B10 弹框遮罩不关、Esc 走主按钮、焦点进框、390/1280 无溢出', async () => {
const { ctx, page} = await newPage({ viewport: { width: 390, height: 844}})
try {
await gotoHome(page)
await openIsland(page, 1)
const q = await currentMathQuestion(page)
await clickOptionText(page, q.options[q.answer])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
const focused = await page.evaluate(() => {
const ae = document.activeElement
return ae? ae.closest('[data-testid="result-dialog"]')!== null: false
})
assert(focused, '框打开时焦点应在框内')
// 框打开时键盘 1 失效：按 1 不应选任何选项、框仍在
const titleBefore = await page.locator('.quiz-title').innerText()
await page.keyboard.press('1')
await sleep(200)
assert(await dialogVisible(page), '按 1 不应关闭弹框')
assert((await page.locator('.quiz-title').innerText()) === titleBefore, '按 1 不应换题')
await page.mouse.click(20, 20)
await sleep(300)
assert(await dialogVisible(page), '点遮罩不应关闭弹框')
await assertNoOverflow(page)
await page.keyboard.press('Escape')
await sleep(300)
assert(!(await dialogVisible(page)), 'Esc 应等同主按钮、关闭弹框进下一题')
// 关框后焦点回到做题页卡片
const focusBack = await page.evaluate(() => {
  const ae = document.activeElement
  return ae ? ae.closest('.quiz-card') !== null : false
})
assert(focusBack, '关框后焦点应回到做题页 .quiz-card')
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return '390px 遮罩/Esc/焦点/键盘失效/无溢出'
} finally { await ctx.close()}
})
await check('B10b 1280px 弹框无溢出', async () => {
const { ctx, page} = await newPage({ viewport: { width: 1280, height: 800}})
try {
await gotoHome(page)
await openIsland(page, 1)
const q = await currentMathQuestion(page)
await clickOptionText(page, q.options[q.answer])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
await assertNoOverflow(page)
return '1280px 无溢出'
} finally { await ctx.close()}
})

// B11 家长预览 P0
await check('B11 家长预览 P0：弹框全流程前后进度键 0 变化', async () => {
const keys = [ISLAND_KEY, PRACTICE_KEY, LADDER_KEY, HABITS_KEY]
const { ctx, page} = await newPage({ preset: { [PREVIEW_KEY]: '1'}})
try {
await gotoHome(page)
const before = await snapshotKeys(page, keys)
await openIsland(page, 1)
let q = await currentMathQuestion(page)
const sp0 = await spokenCount(page)
await clickOptionText(page, q.options[q.answer])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
// 预览下答对框不显示、不读“⭐ 加 1 颗星星”（2026-12-10 残留清理对齐空间版；
// 非预览仍显示/读，由 B2 断言 body 含 ⭐）。
assert((await page.locator('[data-testid="result-dialog"] .stars-earned').count()) === 0, '预览下答对框不应显示“⭐ 加 1 颗星星”行')
await page.waitForFunction((n) => (window.__spoken?? []).length > n, sp0, { timeout: 5000})
const spokenPv = (await spokenTexts(page)).slice(sp0)
assert(!spokenPv.some((t) => t.includes('加 1 颗星星')), `预览下答对框不应朗读“加 1 颗星星”，实际：${JSON.stringify(spokenPv)}`)
await page.locator('[data-testid="result-dialog-next"]').click()
await sleep(300)
// 做题页无顶部导航：先点左上返回回首页，再走导航（直接点 nav 会超时）。
await page.locator('.quiz-header .back').click()
await page.waitForSelector('.hero', { timeout: 5000})
await gotoPractice(page)
await openGroup(page, '补数')
q = await currentMathQuestion(page)
await clickOptionText(page, q.options[(q.answer + 1) % q.options.length])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
await page.locator('[data-testid="result-dialog-next"]').click()
await sleep(300)
await page.locator('.quiz-header .back').click()
await page.waitForFunction(() => document.querySelector('h1')?.textContent.includes('练功房'), { timeout: 5000})
await gotoHabits(page)
await page.locator('[data-testid="habit-module-card"][data-module="1"]').click()
await page.waitForSelector('[data-testid="habit-item-go"]', { timeout: 5000})
await page.locator('[data-testid="habit-item-go"][data-item="H1-03"]').click()
await page.waitForSelector('[data-testid="habit-quiz"]', { timeout: 5000})
const item = HABIT_ITEMS.find((x) => x.id === 'H1-03')
await page.locator(`[data-testid="habit-option"][data-option-index="${item.steps[0].answer}"]`).click()
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
await page.locator('[data-testid="result-dialog-next"]').click()
await sleep(300)
const after = await snapshotKeys(page, keys)
assert(JSON.stringify(before) === JSON.stringify(after), `预览下进度键应 0 变化，前：${JSON.stringify(before)}，后：${JSON.stringify(after)}`)
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return '岛/练功房/习惯岛预览弹框 0 写入'
} finally { await ctx.close()}
})

// B12 语音：框自动读结论；再听一遍重读；点主按钮先停读
await check('B12 语音：框自动读结论、再听一遍重读、主按钮先停读', async () => {
const { ctx, page} = await newPage()
try {
await gotoHome(page)
await openIsland(page, 1)
const q = await currentMathQuestion(page)
const before = await spokenCount(page)
await clickOptionText(page, q.options[q.answer])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
await page.waitForFunction((n) => (window.__spoken?? []).length > n, before, { timeout: 5000})
let spoken = (await spokenTexts(page)).slice(before)
assert(spoken.some((t) => t.includes(q.explain)), `框打开应自动读讲解，实际：${JSON.stringify(spoken)}`)
const mid = await spokenCount(page)
await page.locator('[data-testid="result-dialog-listen"]').click()
await sleep(500)
spoken = (await spokenTexts(page)).slice(mid)
assert(spoken.some((t) => t.includes(q.explain)), `再听一遍应重读讲解，实际：${JSON.stringify(spoken)}`)
const tail = await spokenCount(page)
await page.locator('[data-testid="result-dialog-next"]').click()
await sleep(500)
const after = (await spokenTexts(page)).slice(tail)
assert(!after.some((t) => t.includes(q.explain)), `点主按钮后旧讲解不应再出现，实际新增：${JSON.stringify(after)}`)
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return '自动读/再听/停读均符合设计 §4'
} finally { await ctx.close()}
})

// B13 无残留
await check('B13 无残留：弹框关闭后做题页无 inline 反馈块', async () => {
const { ctx, page} = await newPage()
try {
await gotoHome(page)
await openIsland(page, 1)
const q = await currentMathQuestion(page)
await clickOptionText(page, q.options[q.answer])
await page.waitForSelector('[data-testid="result-dialog"]', { timeout: 5000})
await page.locator('[data-testid="result-dialog-next"]').click()
await sleep(300)
assert((await page.locator('.quiz-card .feedback').count()) === 0, '弹框关闭后不应残留 inline 反馈块')
assert((await pageErrors(page)).length === 0, `页面报错：${(await pageErrors(page)).join('; ')}`)
return '无 inline 反馈残留'
} finally { await ctx.close()}
})

await browser.close()
server.close()
const failed = results.filter((r) =>!r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
process.exit(failed.length? 1: 0)
}

main().catch((e) => {
console.error(e)
process.exit(1)
})
