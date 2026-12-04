import { useEffect, useMemo, useState } from 'react'
import { MODULES, moduleOf } from './data/types'
import type { Question } from './data/types'
import { QUESTIONS, questionsOfModule } from './data/questions'
import { PRACTICE_ROOM } from './data/practiceRoom'
import { BondDiagram } from './components/BondDiagram'
import { deriveBondDiagram } from './components/bondDiagram'
import { loadProgress, recordAnswer, trySyncFromCloud } from './api'
import type { Progress } from './api'
import {
  loadPracticeProgress,
  recordPracticeAnswer,
  recordPracticeGroup,
} from './api'
import type { PracticeProgress } from './api'
import {
  isSpeechSupported,
  speakText,
  listChineseVoices,
  getSavedVoiceName,
  saveVoiceName,
  previewVoice,
  stripWrongPrefix,
  PREVIEW_TEXT,
} from './speech'
import {
  CLOUD_VOICES,
  getPreferredCloudVoice,
  previewCloudVoice,
  setPreferredCloudVoice,
  speakSegments,
  speakVoiceText,
  stopVoice,
} from './voice'
import type { CloudVoiceId } from './voice'

type View =
  | { name: 'home' }
  | { name: 'quiz'; module: number; index: number }
  | { name: 'practice' }
  | { name: 'practice-quiz'; group: number }
  | { name: 'parent' }
  | { name: 'print' }
  | { name: 'settings' }

// ---------- 练功房：五组各 12 题（PRACTICE_ROOM 顺序切片），不计入 400 题 ----------
const PRACTICE_GROUPS = [
  { group: 1, name: '补数对', emoji: '🧩', color: '#9775fa', method: '凑成 10', doneText: '补数对练熟了，接着练拆数。' },
  { group: 2, name: '拆数', emoji: '✂️', color: '#4dabf7', method: '为凑十、破十拆数', doneText: '拆数会了，凑十法和破十法就顺了。' },
  { group: 3, name: '凑十口算', emoji: '➕', color: '#ff922b', method: '凑十法', doneText: '凑十法练熟了，加法进岛更顺。' },
  { group: 4, name: '破十口算', emoji: '➖', color: '#f783ac', method: '破十法', doneText: '破十法练熟了，接着练两位数进位退位。' },
  { group: 5, name: '两位数进位/退位过渡', emoji: '🔢', color: '#ff6b6b', method: '凑十法 / 破十法', doneText: '两位数进位退位也练熟了，可以去第 9 岛了。' },
]

function practiceQuestionsOfGroup(group: number): Question[] {
  return PRACTICE_ROOM.slice((group - 1) * 12, group * 12)
}

const PRAISES = ['答对了。', '正确。', '算对了。', '对了。']

// 反馈朗读只读屏幕上已显示的反馈文字；emoji 合成器会读得很怪，先去掉再读。
function stripEmoji(s: string): string {
  return s
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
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

// ---------- 顶部导航（所有宽度都显示；答题页与打印页不渲染） ----------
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
    <nav className="topnav" data-testid="topnav">
      <button className="topnav-logo" onClick={() => onNav({ name: 'home' })}>
        🏝️ 数字探险岛
      </button>
      <div className="topnav-links">
        <button data-testid="nav-home" onClick={() => onNav({ name: 'home' })}>🏠 首页</button>
        <button data-testid="nav-practice" onClick={() => onNav({ name: 'practice' })}>🔧 练功房</button>
        <button data-testid="nav-parent" onClick={() => onNav({ name: 'parent' })}>👨‍👩‍👧 家长报告</button>
        <button data-testid="nav-settings" onClick={() => onNav({ name: 'settings' })}>⚙️ 设置</button>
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

// ---------- 朗读声音选择器（设置页“语音”节） ----------
// 上半区云端声音不依赖 speechSynthesis：无系统语音的设备也照常显示可用；
// 下半区系统语音列表只在 supported 时渲染（不支持时显示提示，不阻塞云声音）。
// 上半区：云端声音（晓晓 / 云扬 / marin，缓存音频优先，取不到时按链自动兜底，
// 最后用系统语音）+“跟随系统默认”一行；选后立即存本机 localStorage
// （number-logic-quest-cloud-voice-v1，与系统语音键分开存，互不干扰）。
// 下半区：只列浏览器本机提供的中文语音（免费系统语音）；选后立即存本机
// localStorage（number-logic-quest-voice-v1，只存 name 字符串，每台设备各存
// 各的，不走 D1 同步），以后所有系统语音朗读都用该语音；未选定前默认行为不变；
// 列表后台加载，不阻塞做题。
function VoicePicker({ supported }: { supported: boolean }) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[] | null>(null)
  const [saved, setSaved] = useState<string | null>(() => getSavedVoiceName())
  const [previewing, setPreviewing] = useState<string | null>(null)
  const [cloudVoice, setCloudVoice] = useState<CloudVoiceId>(() => getPreferredCloudVoice())
  const [previewingCloud, setPreviewingCloud] = useState<string | null>(null)

  useEffect(() => {
    if (!supported) return
    let alive = true
    const refresh = () => {
      void listChineseVoices().then((vs) => {
        if (alive) setVoices(vs)
      })
    }
    refresh()
    window.speechSynthesis.addEventListener('voiceschanged', refresh)
    return () => {
      alive = false
      window.speechSynthesis.removeEventListener('voiceschanged', refresh)
    }
  }, [supported])

  function select(name: string) {
    saveVoiceName(name)
    setSaved(name)
  }
  function reset() {
    saveVoiceName(null)
    setSaved(null)
  }
  function preview(v: SpeechSynthesisVoice) {
    setPreviewing(v.name)
    previewVoice(v, () => setPreviewing((cur) => (cur === v.name ? null : cur)))
  }

  function selectCloud(id: CloudVoiceId) {
    setPreferredCloudVoice(id)
    setCloudVoice(id)
  }
  function previewCloud(id: Exclude<CloudVoiceId, 'system'>) {
    setPreviewingCloud(id)
    void previewCloudVoice(id, {
      onEnd: () => setPreviewingCloud((cur) => (cur === id ? null : cur)),
    })
  }
  // “跟随系统默认”行试听走现有 previewVoice：用已选的本机语音，
  // 未选则用 zh-CN 优先的默认语音；本机中文语音列表还没加载出来时用 speakText
  //（它内部同样走 pickVoice，不改保存的选择）。
  function previewSystemRow() {
    // 无系统语音的设备上不启动试听（speakText 会静默返回，回调不触发，按钮会卡住）。
    if (!supported) return
    setPreviewingCloud('system')
    const done = () => setPreviewingCloud((cur) => (cur === 'system' ? null : cur))
    const v =
      voices?.find((x) => x.name === saved) ??
      voices?.find((x) => x.lang.replace('_', '-').toLowerCase() === 'zh-cn') ??
      voices?.[0]
    if (v) previewVoice(v, done)
    else void speakText(PREVIEW_TEXT, done)
  }

  const savedMissing =
    voices !== null && saved !== null && !voices.some((v) => v.name === saved)

  return (
    <div className="card" data-testid="voice-picker">
      <h2>🔊 朗读声音</h2>
      <p className="muted">
        先选云端声音：晓晓、云扬、marin，缓存音频优先，取不到时自动换下一个，最后用系统语音。
        选“跟随系统默认”则只用本设备自带的中文声音，不走云端。
      </p>
      {CLOUD_VOICES.map((v) => (
        <div
          key={v.id}
          className={'voice-row' + (cloudVoice === v.id ? ' selected' : '')}
          data-testid="cloud-voice-row"
          data-cloud-voice={v.id}
        >
          <button
            type="button"
            className="voice-select"
            data-testid="cloud-voice-select"
            aria-pressed={cloudVoice === v.id}
            onClick={() => selectCloud(v.id)}
          >
            <span className="voice-name">{v.label}</span>
            <span className="voice-lang">{v.provider === 'edge-tts' ? 'Edge-TTS' : 'OpenAI'} · {v.tag}</span>
            {cloudVoice === v.id && <span className="voice-selected-tag">✓ 已选</span>}
          </button>
          <button
            type="button"
            className="voice-preview"
            data-testid="cloud-voice-preview"
            disabled={previewingCloud === v.id}
            onClick={() => previewCloud(v.id)}
          >
            {previewingCloud === v.id ? '🔊 试听中…' : '试听'}
          </button>
        </div>
      ))}
      <div
        className={'voice-row' + (cloudVoice === 'system' ? ' selected' : '')}
        data-testid="cloud-voice-row"
        data-cloud-voice="system"
      >
        <button
          type="button"
          className="voice-select"
          data-testid="cloud-voice-select"
          aria-pressed={cloudVoice === 'system'}
          onClick={() => selectCloud('system')}
        >
          <span className="voice-name">跟随系统默认</span>
          <span className="voice-lang">只用本设备自带的中文声音</span>
          {cloudVoice === 'system' && <span className="voice-selected-tag">✓ 已选</span>}
        </button>
        <button
          type="button"
          className="voice-preview"
          data-testid="cloud-voice-preview"
          disabled={previewingCloud === 'system'}
          onClick={previewSystemRow}
        >
          {previewingCloud === 'system' ? '🔊 试听中…' : '试听'}
        </button>
      </div>
      {supported ? (
        <>
      <p className="muted">
        本设备自带的中文声音（只在选“跟随系统默认”时用；不选就用系统默认声音）：
      </p>
      {voices === null ? (
        <p className="muted">正在加载本设备语音…</p>
      ) : voices.length === 0 ? (
        <p className="muted">本设备没有中文语音，将使用系统默认朗读。</p>
      ) : (
        <>
          {savedMissing && (
            <p className="muted">之前选的声音在这台设备上找不到了，已自动用系统默认朗读。</p>
          )}
          {voices.map((v) => (
            <div
              key={v.name}
              className={'voice-row' + (saved === v.name ? ' selected' : '')}
              data-testid="voice-row"
              data-voice-name={v.name}
            >
              <button
                type="button"
                className="voice-select"
                data-testid="voice-select"
                aria-pressed={saved === v.name}
                onClick={() => select(v.name)}
              >
                <span className="voice-name">{v.name}</span>
                <span className="voice-lang">{v.lang.replace('_', '-')}</span>
                {saved === v.name && <span className="voice-selected-tag">✓ 已选</span>}
              </button>
              <button
                type="button"
                className="voice-preview"
                data-testid="voice-preview"
                disabled={previewing === v.name}
                onClick={() => preview(v)}
              >
                {previewing === v.name ? '🔊 试听中…' : '试听'}
              </button>
            </div>
          ))}
          {saved !== null && (
            <button type="button" className="voice-reset" data-testid="voice-reset" onClick={reset}>
              恢复系统默认
            </button>
          )}
        </>
      )}
        </>
      ) : (
        <p className="muted">本设备不支持系统语音，云端声音仍可正常使用。</p>
      )}
    </div>
  )
}

export default function App() {
  const [view, setView] = useState<View>({ name: 'home' })
  const [progress, setProgress] = useState<Progress>(() => loadProgress())
  // 练功房进度：单独的 localStorage 键，只存本地，不走 D1 同步（见 api.ts 注释）。
  const [practiceProgress, setPracticeProgress] = useState<PracticeProgress>(() =>
    loadPracticeProgress(),
  )
  // 练功房做题轮次状态（只在内存里：一轮 12 道首答 + 答错题回末尾重练一次）。
  const [practiceQueue, setPracticeQueue] = useState<string[]>([])
  const [practicePos, setPracticePos] = useState(0)
  const [practiceRound, setPracticeRound] = useState<Record<string, boolean>>({})
  const [practiceRetried, setPracticeRetried] = useState<Set<string>>(new Set())
  const [practiceResult, setPracticeResult] = useState<{ group: number; correct: number } | null>(
    null,
  )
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

  // 练功房汇总：已练完组数（各组一轮 ≥10/12）与 60 题答对数（按最新记录计）。
  const practiceDoneCount = PRACTICE_GROUPS.filter(
    (g) => practiceProgress.groups[g.group]?.done,
  ).length
  const practiceCorrectTotal = PRACTICE_ROOM.filter(
    (q) => practiceProgress.answered[q.id]?.correct,
  ).length
  const practiceAllDone = practiceDoneCount === PRACTICE_GROUPS.length
  function practiceGroupCorrect(group: number): number {
    return practiceQuestionsOfGroup(group).filter(
      (q) => practiceProgress.answered[q.id]?.correct,
    ).length
  }

  function openPracticeGroup(group: number) {
    const qs = practiceQuestionsOfGroup(group)
    setPracticeQueue(qs.map((q) => q.id))
    setPracticePos(0)
    setPracticeRound({})
    setPracticeRetried(new Set())
    setPracticeResult(null)
    setPicked(null)
    setSolved(false)
    setShowHint(false)
    setOptionOrder(shuffle(qs[0].options.map((_, i) => i)))
    setView({ name: 'practice-quiz', group })
  }

  function openM09() {
    const qs = questionsOfModule(9)
    const idx = qs.findIndex((q) => !progress.answered[q.id])
    openQuiz(9, idx === -1 ? 0 : idx)
  }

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
  // 岛内题与练功房题共用同一套做题页：quizQ 按视图取题，语音/提示/反馈逻辑相同，
  // 区别只在记录去向（岛：recordAnswer，含星星与云端同步；练功房：只写本地，无星星）。
  const quizQ: Question | null =
    view.name === 'quiz'
      ? questionsOfModule(view.module)[Math.min(view.index, questionsOfModule(view.module).length - 1)]
      : view.name === 'practice-quiz'
        ? (PRACTICE_ROOM.find((q) => q.id === practiceQueue[practicePos]) ?? null)
        : null

  function pickOption(i: number) {
    if (!quizQ || solved || (view.name !== 'quiz' && view.name !== 'practice-quiz')) return
    const isPractice = view.name === 'practice-quiz'
    setPicked(i)
    if (i === quizQ.answer) {
      // 新版讲解不以“答对”开头，表扬语直接从中性 PRAISES 里抽，不再过滤；
      // 朗读后缀与显示行统一为中性“加 1 颗星星”（练功房不设星星，不读不显示后缀）。
      const newPraise = PRAISES[Math.floor(Math.random() * PRAISES.length)]
      setSolved(true)
      setPraise(newPraise)
      if (isPractice) {
        setPracticeRound((prev) => ({ ...prev, [quizQ.id]: true }))
        setPracticeProgress(recordPracticeAnswer(quizQ.id, true))
      } else {
        setProgress(recordAnswer(quizQ.id, quizQ.module, true))
      }
      // 反馈自动朗读：走新语音模块（云音频优先、系统语音兜底），与题目朗读
      // 共用 speaking 状态；speakSegments 开头先停掉正在读的题目，不重叠。
      // 读的就是屏幕反馈区文字，分段顺序播：表扬语 → 讲解（+ 岛内“加 1 颗星星”）；
      // 任一段全链失败则该段跳过、继续下一段，不整段静默。
      if (speechSupported) {
        setSpeaking(true)
        void speakSegments(
          isPractice
            ? [stripEmoji(newPraise), quizQ.explain]
            : [stripEmoji(newPraise), quizQ.explain, '加 1 颗星星'],
          { onEnd: () => setSpeaking(false) },
        )
      }
    } else {
      // 答错即揭示答案：该题结束（solved=true），不再重试；反馈区显示正确答案与讲解，
      // hint 是为重试服务的，揭示后不再显示。
      // 练功房例外：答错的题自动回到组内末尾重练一次（只重练一次），重练答对即计为该题答对。
      setSolved(true)
      if (isPractice) {
        setPracticeRound((prev) => ({ ...prev, [quizQ.id]: false }))
        setPracticeProgress(recordPracticeAnswer(quizQ.id, false))
        if (!practiceRetried.has(quizQ.id)) {
          setPracticeRetried((prev) => new Set(prev).add(quizQ.id))
          setPracticeQueue((prev) => [...prev, quizQ.id])
        }
      } else {
        setProgress(recordAnswer(quizQ.id, quizQ.module, false))
      }
      // 读的就是屏幕反馈区文字，分两段顺序播：答错前缀 → 讲解。
      // 注意：这里不套 stripEmoji——正确答案本身可能是 emoji（如 ⭕），去掉它会把答案读空；
      // 讲解经核对不含 emoji（400 题 0 处），所以整句直接读。
      // 音频用原始 explain 的 hash（显示仍用 stripWrongPrefix 处理，两者正常情况下相同，
      // stripWrongPrefix 只是安全兜底：新版讲解不以“答对/太棒了”开头）。
      if (speechSupported) {
        setSpeaking(true)
        void speakSegments(
          [`答错了，正确答案是 ${quizQ.options[quizQ.answer]}。`, quizQ.explain],
          { onEnd: () => setSpeaking(false) },
        )
      }
    }
  }

  function goNextQuiz() {
    if (view.name === 'quiz') {
      const qs = questionsOfModule(view.module)
      if (view.index + 1 < qs.length) {
        openQuiz(view.module, view.index + 1)
      } else {
        setView({ name: 'home' })
      }
      return
    }
    if (view.name !== 'practice-quiz' || practiceResult) return
    if (practicePos + 1 < practiceQueue.length) {
      const nextQ = PRACTICE_ROOM.find((q) => q.id === practiceQueue[practicePos + 1])
      if (!nextQ) return
      setPracticePos(practicePos + 1)
      setPicked(null)
      setSolved(false)
      setShowHint(false)
      setOptionOrder(shuffle(nextQ.options.map((_, i) => i)))
      return
    }
    // 一轮结束：按 12 题计答对数（重练答对即计为该题答对），≥10/12 为练完。
    const groupQs = practiceQuestionsOfGroup(view.group)
    const correct = groupQs.filter((q) => practiceRound[q.id]).length
    setPracticeProgress(recordPracticeGroup(view.group, correct))
    setPracticeResult({ group: view.group, correct })
  }

  // ---------- 朗读题干：先读故事，再读问题；再点一次停止 ----------
  // 走新语音模块（云音频优先、系统语音兜底）；文本与原来一致：story + " " + question。
  function toggleSpeak() {
    if (!quizQ || (view.name !== 'quiz' && view.name !== 'practice-quiz')) return
    if (speaking) {
      stopVoice()
      setSpeaking(false)
      return
    }
    setSpeaking(true)
    void speakVoiceText(`${quizQ.story} ${quizQ.question}`, {
      onEnd: () => setSpeaking(false),
    })
  }

  // 朗读自动停止：换题、离开做题页时都停；组件卸载时也停
  useEffect(() => {
    stopVoice()
    setSpeaking(false)
  }, [view.name, quizQ?.id])
  useEffect(() => () => stopVoice(), [])

  // Web 端键盘操作：1–4 / A–D 选答案，Enter 下一题，H 看提示，← → 换题（仅岛内；练功房按队列顺序练，不跳题）
  useEffect(() => {
    if ((view.name !== 'quiz' && view.name !== 'practice-quiz') || !quizQ) return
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
      } else if (k === 'arrowright' && view.name === 'quiz') {
        const qs = questionsOfModule(view.module)
        if (view.index + 1 < qs.length) openQuiz(view.module, view.index + 1)
      } else if (k === 'arrowleft' && view.name === 'quiz') {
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
          <p className="hero-sub">5–7 岁孩子的 400 道探险任务</p>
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
                {m.id === 9 && (
                  <span
                    className="module-hint"
                    onClick={
                      practiceAllDone
                        ? undefined
                        : (e) => {
                            e.stopPropagation()
                            setView({ name: 'practice' })
                          }
                    }
                  >
                    {practiceAllDone ? '✅ 方法已练，直接进岛。' : '进岛前建议先练方法：凑十法、破十法'}
                  </span>
                )}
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

  // ---------- 练功房：五组列表（可任意点选、跳组） ----------
  if (view.name === 'practice') {
    return (
      <div className="app">
        <TopNav onNav={setView} stars={totalStars} correct={correctCount} />
        <header className="page-header">
          <button className="back" onClick={() => setView({ name: 'home' })}>
            ← 回首页
          </button>
          <h1>🔧 练功房 · 先练方法</h1>
          <p className="muted">
            凑十法和破十法，先练熟再进岛。建议顺序：补数 → 拆数 → 凑十 → 破十 → 两位数进位退位；
            五组可以任意点选、跳组练。每组一轮 12 题，答对 10 题以上算练完，答错的题会回到组内末尾重练一次。
          </p>
        </header>

        {practiceAllDone && (
          <div className="card">
            <p className="big-line">🎉 方法练完了，去第 9 岛试试。</p>
            <button className="primary" onClick={openM09}>
              去第 9 岛试试 ▶
            </button>
          </div>
        )}

        <div className="module-grid">
          {PRACTICE_GROUPS.map((g) => {
            const correct = practiceGroupCorrect(g.group)
            const done = practiceProgress.groups[g.group]?.done
            // 示范分解图：该组第 1 题做标准例题；推导失败则不渲染、不报错。
            const demoQ = practiceQuestionsOfGroup(g.group)[0]
            const demoDiagram = deriveBondDiagram(demoQ, g.group)
            return (
              <button
                key={g.group}
                className="module-card"
                style={{ borderTopColor: g.color }}
                onClick={() => openPracticeGroup(g.group)}
              >
                <div className="module-emoji">{g.emoji}</div>
                <div className="module-name">
                  第 {g.group} 组 · {g.name}
                </div>
                <div className="module-desc">{g.method} · 12 题</div>
                <div className="module-progress">
                  <span>{done ? '✅ 已练完' : `答对 ${correct}/12 题`}</span>
                  <span>{done ? '▶ 再练一遍' : '▶ 开始练'}</span>
                </div>
                <div className="mini-bar">
                  <div style={{ width: `${(correct / 12) * 100}%`, background: g.color }} />
                </div>
                {demoDiagram && (
                  <div className="bond-demo">
                    <BondDiagram data={demoDiagram} color={g.color} label={`示范：${demoQ.title}`} />
                  </div>
                )}
              </button>
            )
          })}
        </div>

        <div className="card">
          <h2>📊 练功房进度</h2>
          <p className="big-line">
            练功房：已练完 <b>{practiceDoneCount}</b>/5 组（答对 <b>{practiceCorrectTotal}</b>/60 题）
          </p>
          <p className="muted">练功房进度只保存在本机，不计入 400 题，也不上传云端。</p>
        </div>
      </div>
    )
  }

  // ---------- 设置 ----------
  if (view.name === 'settings') {
    return (
      <div className="app">
        <TopNav onNav={setView} stars={totalStars} correct={correctCount} />
        <header className="page-header">
          <button className="back" onClick={() => setView({ name: 'home' })}>
            ← 回首页
          </button>
          <h1>⚙️ 设置</h1>
        </header>

        <section>
          <h2 className="section-title">语音</h2>
          <VoicePicker supported={speechSupported} />
        </section>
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
          <h2>🔧 练功房</h2>
          <p className="big-line">
            练功房：已练完 <b>{practiceDoneCount}</b>/5 组（答对 <b>{practiceCorrectTotal}</b>/60 题）
          </p>
          {PRACTICE_GROUPS.map((g) => {
            const correct = practiceGroupCorrect(g.group)
            const done = practiceProgress.groups[g.group]?.done
            return (
              <div key={g.group} className="rate-row">
                <span className="rate-name">
                  {g.emoji} {g.name}
                </span>
                <div className="rate-bar">
                  <div style={{ width: `${(correct / 12) * 100}%`, background: g.color }} />
                </div>
                <span className="rate-num">{done ? '已练完' : `${correct}/12`}</span>
              </div>
            )
          })}
          <p className="muted">练功房进度只保存在本机，不计入 400 题。</p>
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

  // ---------- 做题页（岛内与练功房共用同一套组件与语音） ----------
  // 前面 home / practice / parent 已 early return；这里显式收窄，满足 TS。
  if (view.name !== 'quiz' && view.name !== 'practice-quiz') return null
  const isPracticeQuiz = view.name === 'practice-quiz'
  const quizModule = view.name === 'quiz' ? view.module : 0
  const quizIndex = view.name === 'quiz' ? view.index : practicePos
  const qs = view.name === 'quiz'
    ? questionsOfModule(quizModule)
    : practiceQueue.map((id) => PRACTICE_ROOM.find((x) => x.id === id)!)
  const q = qs[quizIndex]
  const meta = view.name === 'quiz' ? moduleOf(q) : null
  const order = optionOrder.length === q.options.length ? optionOrder : q.options.map((_, i) => i)
  const practiceGroupMeta = isPracticeQuiz
    ? PRACTICE_GROUPS[(view.name === 'practice-quiz' ? view.group : 1) - 1]
    : null
  // 练功房反馈分解图：仅 isPracticeQuiz；推导失败则不渲染、不报错、不画错图。
  // 岛屿答题绝不加图。图示不另加语音（反馈朗读只读显式传入的字符串，不读 DOM）。
  const bondDiagram = isPracticeQuiz
    ? deriveBondDiagram(q, view.name === 'practice-quiz' ? view.group : 0)
    : null
  const isLastPractice = isPracticeQuiz && practicePos + 1 >= practiceQueue.length

  return (
    <div className="app">
      <header className="quiz-header">
        <button className="back" onClick={() => setView(isPracticeQuiz ? { name: 'practice' } : { name: 'home' })}>
          ← {isPracticeQuiz ? '练功房' : '岛屿地图'}
        </button>
        <span className="quiz-progress">
          {isPracticeQuiz && practiceGroupMeta
            ? `🔧 练功房 · 第 ${practiceGroupMeta.group} 组 ${practiceGroupMeta.name} · 第 ${practicePos + 1}/${practiceQueue.length} 题`
            : `${meta?.emoji} ${meta?.name} · 第 ${quizIndex + 1}/${qs.length} 题`}
        </span>
      </header>

      <div className="quiz-dots">
        {qs.map((item, i) => (
          <span
            key={item.id}
            className={
              'quiz-dot' +
              (i === quizIndex ? ' current' : '') +
              ((isPracticeQuiz ? practiceRound[item.id] : progress.answered[item.id]?.correct)
                ? ' done'
                : '')
            }
          />
        ))}
      </div>

      {!isPracticeQuiz && (
        <p className="kbd-hint">⌨️ 键盘操作：按 1–4 或 A–D 选答案 · Enter 下一题 · H 看提示 · ← → 换题</p>
      )}

      {isPracticeQuiz && practiceResult ? (
        <div className="card quiz-card">
          <h2 className="quiz-title">
            {practiceResult.correct >= 10
              ? `🎉 第 ${practiceResult.group} 组练完啦！`
              : `第 ${practiceResult.group} 组还没练完`}
          </h2>
          <p className="quiz-story">
            答对 {practiceResult.correct}/12 题
            {practiceResult.correct >= 10 ? '，达到练完标准（10 题以上）。' : '，还差一点，答对 10 题以上才算练完。'}
          </p>
          {practiceResult.correct >= 10 && practiceGroupMeta && (
            <p className="quiz-question">{practiceGroupMeta.doneText}</p>
          )}
          {practiceResult.correct < 10 && <p className="quiz-question">再练一遍吧。</p>}
          {practiceResult.correct >= 10 && (
            <button className="primary" onClick={openM09}>
              去第 9 岛试试 ▶
            </button>
          )}
          <button className="primary" onClick={() => openPracticeGroup(practiceResult.group)} style={{ marginTop: 12 }}>
            再练一遍
          </button>
          <button className="parent-link" onClick={() => setView({ name: 'practice' })}>
            回练功房 →
          </button>
        </div>
      ) : (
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
                <div className="explain">{stripWrongPrefix(q.explain)}</div>
                {bondDiagram && (
                  <BondDiagram data={bondDiagram} color={practiceGroupMeta?.color ?? '#ff922b'} label="分解图" />
                )}
              </div>
            )}

            {solved && picked === q.answer && (
              <div className="feedback correct-box pop">
                <div className="praise">{praise}</div>
                <div className="explain">{q.explain}</div>
                {bondDiagram && (
                  <BondDiagram data={bondDiagram} color={practiceGroupMeta?.color ?? '#ff922b'} label="分解图" />
                )}
                {!isPracticeQuiz && <div className="stars-earned">⭐ 加 1 颗星星</div>}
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
                {isPracticeQuiz
                  ? isLastPractice
                    ? '完成本组 ▶'
                    : '下一题 ▶'
                  : quizIndex + 1 < qs.length
                    ? '下一题 ▶'
                    : '回到岛屿地图 🏝️'}
              </button>
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  )
}
