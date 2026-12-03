import { useEffect, useMemo, useState } from 'react'
import { MODULES, moduleOf } from './data/types'
import type { Question } from './data/types'
import { QUESTIONS, questionsOfModule } from './data/questions'
import { loadProgress, recordAnswer, trySyncFromCloud } from './api'
import type { Progress } from './api'
import { isSpeechSupported, speakText, stopSpeaking } from './speech'

type View =
  | { name: 'home' }
  | { name: 'quiz'; module: number; index: number }
  | { name: 'parent' }
  | { name: 'print' }

const PRAISES = ['太棒了！🎉', '答对啦，真聪明！⭐', '哇，你真厉害！🌟', '完全正确！👏', '小小数学家！🏅']

// 反馈朗读只读屏幕上已显示的反馈文字；emoji 合成器会读得很怪，先去掉再读。
function stripEmoji(s: string): string {
  return s
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripDaduiPrefix(explain: string): string {
  return explain.replace(/^答对[啦了]！/, '')
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function todayStr(): string {
  const d = new Date()
  const week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()]
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · ${week}`
}

// ---------- 图示渲染：全部用代码渲染的 emoji / 数字卡片，无外网图片 ----------
function Visual({ q }: { q: Question }) {
  const v = q.visual
  if (v.type === 'text') {
    return <div className="visual-text">{v.text}</div>
  }
  if (v.type === 'grid') {
    const nCols = Math.max(...v.rows.map((r) => r.length))
    return (
      <div className="visual-grid">
        <div className="grid-note">{v.start !== null ? '第1行在最上面，起点是 🧑‍🚀' : '第1行在最上面'}</div>
        <table>
          <thead>
            <tr>
              <th aria-label="行列" />
              {Array.from({ length: nCols }, (_, ci) => (
                <th key={ci}>{ci + 1}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {v.rows.map((row, ri) => (
              <tr key={ri}>
                <th>{ri + 1}</th>
                {row.map((cell, ci) => {
                  const isStart = v.start !== null && v.start[0] === ri && v.start[1] === ci
                  return (
                    <td key={ci} className={isStart ? 'start' : ''}>
                      <span className="grid-cell-emoji">{cell}</span>
                      {isStart && <span className="grid-astronaut">🧑‍🚀</span>}
                      {isStart && <span className="grid-start-tag">起点</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  if (v.type === 'items') {
    return (
      <div className="visual-items">
        {v.items.map((it, i) => (
          <span key={i} className="visual-item">
            {it}
          </span>
        ))}
      </div>
    )
  }
  if (v.type === 'numbers') {
    return (
      <div className="visual-numbers">
        {v.items.map((n, i) => (
          <span key={i} className="num-card">
            {n}
          </span>
        ))}
      </div>
    )
  }
  // sequence
  return (
    <div className="visual-numbers">
      {v.items.map((n, i) => (
        <span key={i} className={n === '？' ? 'num-card num-ask' : 'num-card'}>
          {n}
        </span>
      ))}
    </div>
  )
}

// ---------- Web 端顶部导航（宽屏显示，手机隐藏） ----------
function TopNav({
  onNav,
  stars,
  correct,
}: {
  onNav: (v: View) => void
  stars: number
  correct: number
}) {
  return (
    <nav className="topnav">
      <button className="topnav-logo" onClick={() => onNav({ name: 'home' })}>
        🏝️ 数字探险岛
      </button>
      <div className="topnav-links">
        <button onClick={() => onNav({ name: 'home' })}>🏠 首页</button>
        <button onClick={() => onNav({ name: 'parent' })}>👨‍👩‍👧 家长报告</button>
        <button onClick={() => onNav({ name: 'print' })}>🖨️ 打印练习卷</button>
      </div>
      <span className="topnav-stats">
        ⭐ {stars} · ✅ {correct}/400
      </span>
    </nav>
  )
}

// ---------- 总进度环 ----------
function ProgressRing({ done, total }: { done: number; total: number }) {
  const r = 52
  const c = 2 * Math.PI * r
  const pct = total === 0 ? 0 : done / total
  return (
    <div className="ring-wrap">
      <svg width="132" height="132" viewBox="0 0 132 132">
        <circle cx="66" cy="66" r={r} fill="none" stroke="#e9f2fb" strokeWidth="12" />
        <circle
          cx="66"
          cy="66"
          r={r}
          fill="none"
          stroke="#4dabf7"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          transform="rotate(-90 66 66)"
        />
      </svg>
      <div className="ring-center">
        <div className="ring-num">
          {done}
          <small>/{total}</small>
        </div>
        <div className="ring-label">已完成</div>
      </div>
    </div>
  )
}

export default function App() {
  const [view, setView] = useState<View>({ name: 'home' })
  const [progress, setProgress] = useState<Progress>(() => loadProgress())
  // 打印练习状态
  const [printModules, setPrintModules] = useState<number[]>(MODULES.map((m) => m.id))
  const [printMode, setPrintMode] = useState<'practice' | 'answer'>('practice')
  // 做题页状态
  const [picked, setPicked] = useState<number | null>(null)
  const [solved, setSolved] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const [praise, setPraise] = useState(PRAISES[0])
  const [optionOrder, setOptionOrder] = useState<number[]>([])
  // 朗读：浏览器不支持语音合成时不显示按钮
  const [speechSupported] = useState(() => isSpeechSupported())
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => {
    void trySyncFromCloud().then(() => setProgress(loadProgress()))
  }, [])

  const totalStars = useMemo(
    () => Object.values(progress.stars).reduce((a, b) => a + b, 0),
    [progress],
  )
  const answeredCount = Object.keys(progress.answered).length
  const correctCount = Object.values(progress.answered).filter((r) => r.correct).length

  function openQuiz(module: number, index: number) {
    const qs = questionsOfModule(module)
    setView({ name: 'quiz', module, index: Math.min(index, qs.length - 1) })
    setPicked(null)
    setSolved(false)
    setShowHint(false)
    setOptionOrder(shuffle(qs[Math.min(index, qs.length - 1)].options.map((_, i) => i)))
  }

  function nextUnanswered(): { module: number; index: number } | null {
    for (const m of MODULES) {
      const qs = questionsOfModule(m.id)
      const idx = qs.findIndex((q) => !progress.answered[q.id])
      if (idx >= 0) return { module: m.id, index: idx }
    }
    return null
  }

  const today = nextUnanswered()

  // ---------- 做题页共享逻辑（放顶层，供键盘操作复用） ----------
  const quizQ: Question | null =
    view.name === 'quiz'
      ? questionsOfModule(view.module)[Math.min(view.index, questionsOfModule(view.module).length - 1)]
      : null

  function pickOption(i: number) {
    if (!quizQ || solved || view.name !== 'quiz') return
    setPicked(i)
    if (i === quizQ.answer) {
      // 64 道题的讲解以“答对”开头（如“答对啦！因为…”），为避免朗读里“答对”重复，
      // 这种情况下表扬语不再抽“答对啦，真聪明！”，后缀也不再重复“答对啦”。
      const explainStartsWithDadui = quizQ.explain.startsWith('答对')
      const praisePool = explainStartsWithDadui
        ? PRAISES.filter((p) => p !== '答对啦，真聪明！⭐')
        : PRAISES
      const newPraise = praisePool[Math.floor(Math.random() * praisePool.length)]
      setSolved(true)
      setPraise(newPraise)
      setProgress(recordAnswer(quizQ.id, quizQ.module, true))
      // 反馈自动朗读：与题目朗读共用 speaking 状态与 speakText（同一语速音调）；
      // speakText 开头先 cancel，正在读的题目会被先停掉，不重叠。
      // 读的就是屏幕反馈区文字：表扬语 + 讲解 + “答对啦，加 1 颗星星”
      // （讲解以“答对”开头时后缀只读“加 1 颗星星”，“答对”只出现一次）。
      if (speechSupported) {
        setSpeaking(true)
        void speakText(
          `${stripEmoji(newPraise)} ${quizQ.explain} ${explainStartsWithDadui ? '加 1 颗星星' : '答对啦，加 1 颗星星'}`,
          () => setSpeaking(false),
        )
      }
    } else {
      // 答错即揭示答案：该题结束（solved=true），不再重试；反馈区显示正确答案与讲解，
      // hint 是为重试服务的，揭示后不再显示。
      setSolved(true)
      setProgress(recordAnswer(quizQ.id, quizQ.module, false))
      // 读的就是屏幕反馈区文字：答错了 + 正确答案 + 去前缀后的讲解（显示与朗读同一份文本）。
      // 注意：这里不套 stripEmoji——正确答案本身可能是 emoji（如 ⭕），去掉它会把答案读空；
      // 讲解经核对不含 emoji（400 题 0 处），所以整句直接读。
      if (speechSupported) {
        setSpeaking(true)
        void speakText(
          `答错了，正确答案是 ${quizQ.options[quizQ.answer]}。${stripDaduiPrefix(quizQ.explain)}`,
          () => setSpeaking(false),
        )
      }
    }
  }

  function goNextQuiz() {
    if (view.name !== 'quiz') return
    const qs = questionsOfModule(view.module)
    if (view.index + 1 < qs.length) {
      openQuiz(view.module, view.index + 1)
    } else {
      setView({ name: 'home' })
    }
  }

  // ---------- 朗读题干：先读故事，再读问题；再点一次停止 ----------
  function toggleSpeak() {
    if (!quizQ || view.name !== 'quiz') return
    if (speaking) {
      stopSpeaking()
      setSpeaking(false)
      return
    }
    setSpeaking(true)
    void speakText(`${quizQ.story} ${quizQ.question}`, () => setSpeaking(false))
  }

  // 朗读自动停止：换题、离开做题页时都停；组件卸载时也停
  useEffect(() => {
    stopSpeaking()
    setSpeaking(false)
  }, [view.name, quizQ?.id])
  useEffect(() => () => stopSpeaking(), [])

  // Web 端键盘操作：1–4 / A–D 选答案，Enter 下一题，H 看提示，← → 换题
  useEffect(() => {
    if (view.name !== 'quiz' || !quizQ) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      const order =
        optionOrder.length === quizQ.options.length
          ? optionOrder
          : quizQ.options.map((_, i) => i)
      if (!solved && ['1', '2', '3', '4'].includes(k)) {
        const pos = Number(k) - 1
        if (pos < order.length) pickOption(order[pos])
      } else if (!solved && ['a', 'b', 'c', 'd'].includes(k)) {
        const pos = k.charCodeAt(0) - 97
        if (pos < order.length) pickOption(order[pos])
      } else if (k === 'enter' && solved) {
        goNextQuiz()
      } else if (k === 'h' && !solved) {
        setShowHint(true)
      } else if (k === 'arrowright') {
        const qs = questionsOfModule(view.module)
        if (view.index + 1 < qs.length) openQuiz(view.module, view.index + 1)
      } else if (k === 'arrowleft') {
        if (view.index > 0) openQuiz(view.module, view.index - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, quizQ, optionOrder, solved, showHint])

  // ---------- 首页 ----------
  if (view.name === 'home') {
    return (
      <div className="app">
        <TopNav onNav={setView} stars={totalStars} correct={correctCount} />
        <header className="hero">
          <div className="hero-emoji">🏝️🔢</div>
          <h1>数字探险岛</h1>
          <p className="hero-sub">5–7 岁小小数学家的 400 道探险任务</p>
          <p className="hero-date">{todayStr()}</p>
        </header>

        <div className="card hero-progress">
          <ProgressRing done={answeredCount} total={QUESTIONS.length} />
          <div className="hero-stats">
            <div className="stat">
              <span className="stat-num">⭐ {totalStars}</span>
              <span className="stat-label">星星</span>
            </div>
            <div className="stat">
              <span className="stat-num">✅ {correctCount}</span>
              <span className="stat-label">答对</span>
            </div>
            <div className="stat">
              <span className="stat-num">🎯 {QUESTIONS.length}</span>
              <span className="stat-label">一共 400 题</span>
            </div>
          </div>
        </div>

        <div className="card today-card">
          <h2>📌 今日任务</h2>
          {today ? (
            <>
              <p className="muted">
                下一站：{MODULES[today.module - 1].emoji} {MODULES[today.module - 1].name} · 第{' '}
                {today.index + 1} 题
              </p>
              <button className="primary" onClick={() => openQuiz(today.module, today.index)}>
                开始探险 ▶
              </button>
            </>
          ) : (
            <p className="muted">🎉 400 道题全部完成啦！你是真正的数字探险家！可以再玩一遍，集满星星哦。</p>
          )}
        </div>

        <h2 className="section-title">🗺️ 探险地图 · 10 个岛屿</h2>
        <div className="module-grid">
          {MODULES.map((m) => {
            const qs = questionsOfModule(m.id)
            const done = qs.filter((q) => progress.answered[q.id]).length
            const stars = qs.reduce((s, q) => s + (progress.stars[q.id] ?? 0), 0)
            return (
              <button
                key={m.id}
                className="module-card"
                style={{ borderTopColor: m.color }}
                onClick={() => openQuiz(m.id, qs.findIndex((q) => !progress.answered[q.id]) === -1 ? 0 : qs.findIndex((q) => !progress.answered[q.id]))}
              >
                <div className="module-emoji">{m.emoji}</div>
                <div className="module-name">{m.name}</div>
                <div className="module-desc">{m.desc}</div>
                <div className="module-progress">
                  <span>
                    {done}/{qs.length} 题
                  </span>
                  <span>⭐ {stars}</span>
                </div>
                <div className="mini-bar">
                  <div style={{ width: `${(done / qs.length) * 100}%`, background: m.color }} />
                </div>
              </button>
            )
          })}
        </div>

        <button className="parent-link" onClick={() => setView({ name: 'parent' })}>
          👨‍👩‍👧 家长看这里：学习报告 →
        </button>
        <button className="parent-link" onClick={() => setView({ name: 'print' })}>
          🖨️ 打印练习卷（A4）：纸上圈答案、写答案 →
        </button>
      </div>
    )
  }

  // ---------- 家长页 ----------
  if (view.name === 'parent') {
    const perModule = MODULES.map((m) => {
      const qs = questionsOfModule(m.id)
      const answered = qs.filter((q) => progress.answered[q.id])
      const correct = answered.filter((q) => progress.answered[q.id]?.correct).length
      const rate = answered.length === 0 ? null : Math.round((correct / answered.length) * 100)
      return { m, total: qs.length, answered: answered.length, correct, rate }
    })
    const tried = perModule.filter((x) => x.answered > 0)
    const weakest = tried.length > 0 ? [...tried].sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0))[0] : null
    const strongest = tried.length > 0 ? [...tried].sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0))[0] : null
    return (
      <div className="app">
        <TopNav onNav={setView} stars={totalStars} correct={correctCount} />
        <header className="page-header">
          <button className="back" onClick={() => setView({ name: 'home' })}>
            ← 回首页
          </button>
          <h1>👨‍👩‍👧 家长报告</h1>
          <p className="muted">数据只保存在本机（localStorage），不上传姓名、照片等个人信息。</p>
        </header>

        <div className="card">
          <h2>📊 总体情况</h2>
          <p className="big-line">
            已做 <b>{answeredCount}</b> / 400 题 · 答对 <b>{correctCount}</b> 题 · 集星 <b>{totalStars}</b> ⭐
          </p>
          {weakest && (
            <p className="advice">
              💡 建议：孩子在「{weakest.m.name}」正确率最低（{weakest.rate}%），可以每天陪他玩 2–3 道这个岛的题，
              先从 1 星题开始，答对了再挑战 2 星。
            </p>
          )}
          {strongest && weakest && strongest.m.id !== weakest.m.id && (
            <p className="advice">
              🌟 最擅长「{strongest.m.name}」（{strongest.rate}%），可以适当挑战 3 星题，保持成就感。
            </p>
          )}
          {!weakest && <p className="muted">还没有做题记录，先陪孩子玩几道题吧。</p>}
        </div>

        <div className="card">
          <h2>📈 各岛正确率</h2>
          {perModule.map(({ m, answered, correct, rate }) => (
            <div key={m.id} className="rate-row">
              <span className="rate-name">
                {m.emoji} {m.name}
              </span>
              <div className="rate-bar">
                <div style={{ width: `${rate ?? 0}%`, background: m.color }} />
              </div>
              <span className="rate-num">{rate === null ? '未做' : `${rate}%（${correct}/${answered}）`}</span>
            </div>
          ))}
        </div>

        <div className="card">
          <h2>📝 400 题清单</h2>
          <p className="muted">✅=答对过 · ❌=答错过 · ○=还没做 · ⭐=星星数</p>
          <div className="q-list-grid">
          {MODULES.map((m) => (
            <div key={m.id} className="q-list-module">
              <h3>
                {m.emoji} {m.name}
              </h3>
              {questionsOfModule(m.id).map((q) => {
                const rec = progress.answered[q.id]
                const st = progress.stars[q.id] ?? 0
                return (
                  <button
                    key={q.id}
                    className="q-list-item"
                    onClick={() => openQuiz(m.id, questionsOfModule(m.id).findIndex((x) => x.id === q.id))}
                  >
                    <span className="q-list-id">{q.id}</span>
                    <span className="q-list-title">
                      {'⭐'.repeat(q.level)} {q.title}
                    </span>
                    <span className="q-list-status">
                      {rec ? (rec.correct ? '✅' : '❌') : '○'} {st > 0 ? `⭐${st}` : ''}
                    </span>
                  </button>
                )
              })}
            </div>
          ))}
          </div>
        </div>

        <div className="card">
          <h2>📚 教育依据</h2>
          <p className="muted">
            本平台题目设计参考五个真实通用框架，不虚构学校或课程名：
            <br />· 蒙台梭利：具体操作、感官体验，先摆实物再认数字
            <br />· 瑞吉欧：用情景故事提问，鼓励孩子说出“为什么”
            <br />· HighScope 主动学习：孩子通过选择、操作、复述主动建构
            <br />· 新加坡数学 CPA：具体（实物）→ 图示（图画）→ 抽象（算式）三步
            <br />· 中国《3-6岁儿童学习与发展指南》数学认知目标
          </p>
        </div>
      </div>
    )
  }

  // ---------- 打印练习页（A4 纸上做题） ----------
  if (view.name === 'print') {
    const selectedModules = MODULES.filter((m) => printModules.includes(m.id))
    const printQs = selectedModules.flatMap((m) => questionsOfModule(m.id))
    function toggleModule(id: number) {
      setPrintModules((cur) =>
        cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].sort((a, b) => a - b),
      )
    }
    return (
      <div className="app print-app">
        <TopNav onNav={setView} stars={totalStars} correct={correctCount} />
        <div className="print-toolbar no-print">
          <button className="back" onClick={() => setView({ name: 'home' })}>
            ← 回首页
          </button>
          <h1>🖨️ 打印练习卷</h1>
          <p className="muted">
            选好岛屿和模式，点“打印”即可用 A4 纸打出来。练习卷不含答案，孩子在纸上圈选项、写答案；
            答案卷含答案和一句话推理，家长用来对答案。
          </p>
          <div className="print-pick">
            <button
              className="chip-btn"
              onClick={() => setPrintModules(MODULES.map((m) => m.id))}
            >
              全选 10 个岛
            </button>
            <button className="chip-btn" onClick={() => setPrintModules([])}>
              全不选
            </button>
          </div>
          <div className="print-pick">
            {MODULES.map((m) => (
              <button
                key={m.id}
                className={'chip-btn' + (printModules.includes(m.id) ? ' on' : '')}
                onClick={() => toggleModule(m.id)}
              >
                {m.emoji} {m.name}（{questionsOfModule(m.id).length} 题）
              </button>
            ))}
          </div>
          <div className="print-pick">
            <button
              className={'chip-btn' + (printMode === 'practice' ? ' on' : '')}
              onClick={() => setPrintMode('practice')}
            >
              📝 练习卷（不含答案）
            </button>
            <button
              className={'chip-btn' + (printMode === 'answer' ? ' on' : '')}
              onClick={() => setPrintMode('answer')}
            >
              ✅ 答案卷（含答案+推理）
            </button>
          </div>
          <button
            className="primary"
            disabled={printQs.length === 0}
            onClick={() => window.print()}
          >
            🖨️ 打印（{printQs.length} 题，{printMode === 'practice' ? '练习卷' : '答案卷'}）
          </button>
          {printQs.length === 0 && <p className="muted">请至少选一个岛屿。</p>}
        </div>

        <div className="print-sheet">
          <div className="print-head">
            <h1>🏝️ 数字探险岛 · {printMode === 'practice' ? '练习卷' : '答案卷'}</h1>
            <p>
              姓名：______________ &nbsp; 日期：____年____月____日 &nbsp; 得分：______ / {printQs.length}
            </p>
            <p className="muted">
              {selectedModules.map((m) => `${m.emoji}${m.name}`).join(' · ') || '未选岛屿'}
            </p>
          </div>
          {selectedModules.map((m) => (
            <div key={m.id} className="print-module">
              <h2>
                {m.emoji} 模块{m.id} · {m.name}
              </h2>
              {questionsOfModule(m.id).map((q, qi) => (
                <div key={q.id} className="print-q">
                  <div className="print-qh">
                    <b>
                      {qi + 1}. {q.title}
                    </b>
                    <span> {'⭐'.repeat(q.level)}</span>
                    <span className="print-qid"> {q.id}</span>
                  </div>
                  <p className="print-story">{q.story}</p>
                  <Visual q={q} />
                  <p className="print-ques">{q.question}</p>
                  <div className="print-opts">
                    {q.options.map((o, i) => (
                      <div key={i} className="print-opt">
                        ☐ {String.fromCharCode(65 + i)}. {o}
                        {printMode === 'answer' && i === q.answer ? ' ✅' : ''}
                      </div>
                    ))}
                  </div>
                  {printMode === 'practice' ? (
                    <p className="print-line">我的答案：________________</p>
                  ) : (
                    <p className="print-explain">💡 {q.explain}</p>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    )
  }

  // ---------- 做题页 ----------
  // 前面 home / parent 已 early return；这里显式收窄，满足 TS。
  if (view.name !== 'quiz') return null
  const quizModule = view.module
  const quizIndex = view.index
  const qs = questionsOfModule(quizModule)
  const q = qs[quizIndex]
  const meta = moduleOf(q)
  const order = optionOrder.length === q.options.length ? optionOrder : q.options.map((_, i) => i)

  return (
    <div className="app">
      <TopNav onNav={setView} stars={totalStars} correct={correctCount} />
      <header className="quiz-header">
        <button className="back" onClick={() => setView({ name: 'home' })}>
          ← 岛屿地图
        </button>
        <span className="quiz-progress">
          {meta.emoji} {meta.name} · 第 {quizIndex + 1}/{qs.length} 题
        </span>
      </header>

      <div className="quiz-dots">
        {qs.map((item, i) => (
          <span
            key={item.id}
            className={
              'quiz-dot' +
              (i === quizIndex ? ' current' : '') +
              (progress.answered[item.id]?.correct ? ' done' : '')
            }
          />
        ))}
      </div>

      <p className="kbd-hint">⌨️ 键盘操作：按 1–4 或 A–D 选答案 · Enter 下一题 · H 看提示 · ← → 换题</p>

      <div className="card quiz-card">
        <div className="quiz-layout">
          <div className="quiz-main">
            <div className="level-stars">
              {'⭐'.repeat(q.level)}
              <span className="level-text">{q.level === 1 ? '入门' : q.level === 2 ? '进阶' : '挑战'}</span>
            </div>
            <h2 className="quiz-title">{q.title}</h2>
            {speechSupported && (
              <button
                type="button"
                className={'speak-btn' + (speaking ? ' speaking' : '')}
                onClick={toggleSpeak}
                aria-label={speaking ? '停止朗读' : '朗读题目'}
                aria-pressed={speaking}
              >
                {speaking ? '⏹️ 停一停' : '🔊 听一听'}
              </button>
            )}
            <p className="quiz-story">{q.story}</p>
            <Visual q={q} />
            <p className="quiz-question">{q.question}</p>
          </div>

          <div className="quiz-side">
            <div className="options">
              {order.map((optIdx) => {
                const isAnswer = optIdx === q.answer
                const isPicked = picked === optIdx
                let cls = 'option'
                if (solved && isAnswer) cls += ' correct'
                else if (picked !== null && isPicked && !isAnswer) cls += ' wrong'
                else if (picked !== null && !solved) cls += ' dim'
                return (
                  <button
                    key={optIdx}
                    className={cls}
                    disabled={solved}
                    onClick={() => pickOption(optIdx)}
                  >
                    {q.options[optIdx]}
                  </button>
                )
              })}
            </div>

            {solved && picked !== null && picked !== q.answer && (
              <div className="feedback wrong-box">
                <div>❌ 答错了，正确答案是 {q.options[q.answer]}</div>
                <div className="explain">{stripDaduiPrefix(q.explain)}</div>
              </div>
            )}

            {solved && picked === q.answer && (
              <div className="feedback correct-box pop">
                <div className="praise">{praise}</div>
                <div className="explain">{q.explain}</div>
                <div className="stars-earned">⭐ 答对啦！+1 颗星星</div>
              </div>
            )}

            {!showHint && !solved && (
              <button className="hint-btn" onClick={() => setShowHint(true)}>
                💡 家长提示
              </button>
            )}
            {showHint && !solved && <div className="hint-box">💡 {q.hint}</div>}

            {solved && (
              <button className="primary" onClick={goNextQuiz}>
                {quizIndex + 1 < qs.length ? '下一题 ▶' : '回到岛屿地图 🏝️'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
