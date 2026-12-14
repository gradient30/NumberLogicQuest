import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { MODULES, moduleOf } from './data/types'
import type { Question } from './data/types'
import { QUESTIONS, questionsOfModule, questionById } from './data/questions'
import { PRACTICE_ROOM } from './data/practiceRoom'
import { BondDiagram } from './components/BondDiagram'
import { deriveBondDiagram, deriveDrillDiagram } from './components/bondDiagram'
import type { DrillLevelId } from './components/bondDiagram'
import { loadProgress, recordAnswer, trySyncFromCloud } from './api'
import type { Progress } from './api'
import {
  loadPracticeProgress,
  recordPracticeAnswer,
  recordPracticeGroup,
} from './api'
import type { PracticeProgress } from './api'
// 升级之路（设计稿 §1–§7）：阶梯定义、勋章、存储、迁移、家长预览
import {
  ADD_LINE,
  LADDER_LEVEL_MAP,
  LADDER_LEVELS,
  MEDALS,
  QUIZ_SIZE,
  REVIEW_PASS_SCORE,
  REVIEW_SIZE,
  SUB_LINE,
  levelLockReason,
  levelPassed,
  levelTrainingCount,
  levelTrainingDone,
  levelUnlocked,
  medalCount,
  nextLadderLevel,
  nextMedal,
  poolIdsOfLevel,
  poolQuestionsOfLevel,
  ladderQuestionById,
  reviewDue,
} from './data/ladder'
import type { LadderState, MedalDef, MedalShape } from './data/ladder'
// 拆数/补数题列式显示（2026-12-07）：只读 explain + visual 推导列式，不改题库
import { equationFor } from './data/equation'
import type { EquationDisplay } from './data/equation'
// 数学侧人名选项头像（2026-12-10）：15 张头像接进选项卡片（方案 A：56px 圆形、名字上方），只动显示层
import { avatarUrlFor } from './data/mathAvatars'
// 数学侧复合选项地点（2026-12-10，方案 C：人名+地点复合选项配头像+地点小图标），只动显示层
import { parseCompoundOption } from './data/mathPlaces'
import { sceneUrlFor } from './data/mathScenes'
// 练功房三步引导（2026-12-08）：第 3 组凑十 / 第 4 组破十，只读推导，不改题库；
// 推导失败返回 error，调用方不显示引导、走原流程。
import { makeTenSongLine, tryDeriveThreeStep } from './data/threeStep'
import type { ThreeStepData } from './data/threeStep'
import {
  clearLocalLearningProgress,
  loadLadderState,
  loadParentPreview,
  makeAdultCheck,
  migrateLegacyProgress,
  recordLadderQuiz,
  recordLadderReview,
  recordLadderTrained,
  recordMagic,
  setParentPreview,
} from './ladderApi'
// 数字魔法关卡（3 个庆祝检查点，见 src/data/magic.ts）
import {
  MAGIC_COPY,
  MAGIC_DRILL_LEVEL,
  MAGIC_LEVELS,
  MAGIC_MAP,
  magicCount,
  magicEarned,
  magicUnlocked,
} from './data/magic'
// 生活习惯小岛（5 模块、50 道，见 src/data/habits.ts；存储见 habitsApi.ts）
import {
  HABIT_COPY,
  HABIT_MODULES,
  itemsOfModule,
} from './data/habits'
import type { HabitItem } from './data/habits'
import {
  habitCompletedModules,
  habitMedalCount,
  habitMedalEarned,
  habitModuleAnsweredCount,
  loadHabitsState,
  recordHabitAnswer,
  recordHabitMedal,
} from './habitsApi'
import type { HabitsState } from './habitsApi'
import { HabitArtStyles, HabitImage, HabitOptionImages, HabitPlateVisual, HabitSceneImage, HabitStepCarousel } from './components/habitArt'
import {
  habitModuleImage,
  habitMedalImage,
  habitOptionImages,
  HABIT_BOX_IMAGE,
  HABIT_CHEW_IMAGE,
  HABIT_STAR_IMAGE,
  HABIT_DRESS_STEPS,
} from './data/habitImages'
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
  | { name: 'ladder-quiz'; level: string; mode: 'train' | 'quiz' | 'review' }
  | { name: 'wrong-review'; module: number }
  | { name: 'magic'; magic: string }
  | { name: 'habits' }
  | { name: 'habit-quiz'; module: number; index: number }
  | { name: 'medals' }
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

// “再读选项”位置序号（设计 §3.3 写死）：纯 emoji 选项去 emoji 后为空时读位置序号，
// 第 1 个读“第一个”……第 6 个读“第六个”；不给 emoji 编中文名、不跳过。
const READ_OPTION_ORDINALS = ['第一个', '第二个', '第三个', '第四个', '第五个', '第六个']

// “再读选项”单段读法（设计 §3.3）：按显示顺序，每选项 1 段；
// 去 emoji 后非空读原样，纯 emoji 选项读该位置的序号；数字选项读原样。
function readOptionSegments(options: string[]): string[] {
  return options.map((opt, i) => {
    const t = stripEmoji(opt)
    return t !== '' ? t : (READ_OPTION_ORDINALS[i] ?? `第${i + 1}个`)
  })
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

function fmtDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

// ---------- 勋章图标：内联 SVG，不用图片资源（设计稿 §3.1） ----------
// 加法线用星形（铜→银→金→宝石→皇冠，颜色升级），减法线用月亮/宝石，
// 里程碑用奖牌/奖杯；未获得时灰色填充/描边，获得时彩色填充。
// 魔法百数皇冠（R-MAGIC3）与 L10 皇冠勋章区分：magic=true 时在皇冠带中央
// 加一颗白色小星星点缀（形状可重复、名目+颜色区分，见设计稿 §3.1）。
function MedalIcon({ shape, color, earned, dimmed, magic }: { shape: MedalShape; color: string; earned: boolean; dimmed?: boolean; magic?: boolean }) {
  const fill = earned ? (dimmed ? '#ced4da' : color) : '#e9ecef'
  const stroke = earned ? (dimmed ? '#adb5bd' : color) : '#adb5bd'
  const inner = earned && !dimmed ? '#ffffff' : '#adb5bd'
  return (
    <svg className="medal-icon" viewBox="0 0 100 100" aria-hidden="true" width="64" height="64">
      {shape === 'star' && (
        <polygon points="50,6 62,38 96,38 68,59 79,94 50,72 21,94 32,59 4,38 38,38" fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round" />
      )}
      {shape === 'moon' && (
        <path d="M62 6 A44 44 0 1 0 62 94 A35 35 0 1 1 62 6 Z" fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round" />
      )}
      {shape === 'gem' && (
        <g fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round">
          <polygon points="50,6 88,34 50,94 12,34" />
          <polyline points="12,34 88,34" fill="none" />
          <polyline points="50,6 38,34 50,94" fill="none" />
          <polyline points="50,6 62,34 50,94" fill="none" />
        </g>
      )}
      {shape === 'crown' && (
        <g fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round">
          <polygon points="12,78 12,38 32,56 50,20 68,56 88,38 88,78" />
          <circle cx="12" cy="32" r="6" />
          <circle cx="50" cy="14" r="6" />
          <circle cx="88" cy="32" r="6" />
          {magic && <path d="M50 46 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 Z" fill={inner} stroke="none" />}
        </g>
      )}
      {shape === 'puzzle' && (
        <g fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round">
          <path d="M20 20 h22 a9 9 0 1 1 16 0 h22 v22 a9 9 0 1 1 0 16 v22 h-22 a9 9 0 1 0 -16 0 h-22 v-22 a9 9 0 1 0 0 -16 Z" />
          <circle cx="50" cy="50" r="7" fill={inner} stroke="none" />
        </g>
      )}
      {shape === 'medal' && (
        <g>
          <polygon points="35,6 65,6 58,38 42,38" fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="50" cy="62" r="26" fill={fill} stroke={stroke} strokeWidth="3" />
          <text x="50" y="71" textAnchor="middle" fontSize="26" fill={inner} fontWeight="bold">★</text>
        </g>
      )}
      {shape === 'trophy' && (
        <g fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round">
          <path d="M30 8 h40 v22 a20 20 0 0 1 -40 0 Z" />
          <path d="M30 14 h-12 a14 14 0 0 0 14 16 M70 14 h12 a14 14 0 0 1 -14 16" fill="none" />
          <rect x="46" y="50" width="8" height="18" />
          <rect x="34" y="68" width="32" height="10" rx="4" />
        </g>
      )}
      {shape === 'target' && (
        <g fill="none" stroke={stroke} strokeWidth="5">
          <circle cx="50" cy="50" r="40" fill={fill} stroke={stroke} />
          <circle cx="50" cy="50" r="26" fill={inner} />
          <circle cx="50" cy="50" r="12" fill={fill} stroke={stroke} />
        </g>
      )}
      {shape === 'rainbow-star' && (
        <g>
          <defs>
            <linearGradient id="magic-rainbow-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ff6b6b" />
              <stop offset="25%" stopColor="#ffd43b" />
              <stop offset="50%" stopColor="#69db7c" />
              <stop offset="75%" stopColor="#4dabf7" />
              <stop offset="100%" stopColor="#9775fa" />
            </linearGradient>
          </defs>
          <polygon
            points="50,6 62,38 96,38 68,59 79,94 50,72 21,94 32,59 4,38 38,38"
            fill={earned && !dimmed ? 'url(#magic-rainbow-grad)' : fill}
            stroke={stroke}
            strokeWidth="3"
            strokeLinejoin="round"
          />
        </g>
      )}
      {shape === 'crystal-ball' && (
        <g>
          <circle cx="50" cy="48" r="32" fill={fill} stroke={stroke} strokeWidth="3" />
          <ellipse cx="38" cy="36" rx="10" ry="7" fill={inner} opacity="0.65" stroke="none" transform="rotate(-25 38 36)" />
          <path d="M50 26 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 Z" fill={inner} stroke="none" />
          <path d="M66 52 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 Z" fill={inner} stroke="none" />
          <rect x="36" y="80" width="28" height="9" rx="4" fill={fill} stroke={stroke} strokeWidth="3" />
        </g>
      )}
    </svg>
  )
}

function PreviewBanner({ preview }: { preview: boolean }) {
  if (!preview) return null
  return (
    <div className="preview-banner" data-testid="preview-banner">
      👨‍👩‍👧 家长预览中：只看不记分
    </div>
  )
}

// ---------- 练功房三步引导 · 十格阵（2026-12-08）：纯 CSS 圆点，无图片 ----------
// 第 3 组：2 行 × 5 格共 10 格；前 a 格实心圆点（组色），其余缺口格虚线边框；
//   旁边一行放 b 个圆点（“新来的”）。② 答对后（step>=2）：c 个点移进缺口格
//   （格阵满 10），剩下 r 个点留在外面，下方显示 a + c = 10 与还剩 r。
// 第 4 组：10 格满格 + 额外 u 个点（a = 10 + u）；② 答对后（step>=2）：
//   格阵与额外区之间出现拆分线（标注 10 和 u）；③ 时满格中前 b 个点打叉变淡
//   （表示拿走），剩下 m 个点 + u 个点可见，总数可数出来。
// 图示只显示不朗读（aria-hidden）：步骤提示与反馈朗读只读显式传入的字符串。
function TenFrame({ data, step, color }: { data: ThreeStepData; step: number; color: string }) {
  const moved = step >= 2
  if (data.group === 3) {
    const a = data.a
    const b = data.b
    const c = data.c ?? 0
    const r = data.r ?? 0
    const outside = moved ? r : b
    return (
      <div className="tenframe" data-testid="ten-frame" data-group="3" data-step={step} aria-hidden="true">
        <div className="tenframe-grid">
          {Array.from({ length: 10 }, (_, i) => {
            const filled = moved ? true : i < a
            const isMovedIn = moved && i >= a
            return (
              <div key={i} className={'tenframe-cell' + (!filled ? ' gap' : '') + (isMovedIn ? ' moved-in' : '')}>
                {filled && <span className="tenframe-dot" style={{ background: color }} />}
              </div>
            )
          })}
        </div>
        <div className="tenframe-outside">
          <span className="tenframe-label">{moved ? `还剩 ${r}：` : '新来的：'}</span>
          {Array.from({ length: outside }, (_, i) => (
            <span key={i} className="tenframe-dot" style={{ background: color }} />
          ))}
          {outside === 0 && <span className="tenframe-label">没有了</span>}
        </div>
        {moved && (
          <div className="tenframe-note">
            {a} + {c} = 10，还剩 {r}
          </div>
        )}
      </div>
    )
  }
  // 第 4 组
  const b = data.b
  const u = data.u ?? 0
  const split = step >= 2
  return (
    <div className="tenframe" data-testid="ten-frame" data-group="4" data-step={step} aria-hidden="true">
      <div className="tenframe-grid">
        {Array.from({ length: 10 }, (_, i) => {
          const taken = split && i < b
          return (
            <div key={i} className={'tenframe-cell' + (taken ? ' taken' : '')}>
              <span className="tenframe-dot" style={{ background: taken ? '#adb5bd' : color }}>
                {taken ? '✕' : ''}
              </span>
            </div>
          )
        })}
      </div>
      {split && (
        <div className="tenframe-split" data-testid="ten-frame-split">
          拆成 10 和 {u}
        </div>
      )}
      <div className="tenframe-outside">
        <span className="tenframe-label">{split ? `${u}：` : '多出来的：'}</span>
        {Array.from({ length: u }, (_, i) => (
          <span key={i} className="tenframe-dot" style={{ background: color }} />
        ))}
      </div>
    </div>
  )
}

// ---------- 拆数/补数题列式显示（2026-12-07）：explain 首句可推导且验算通过的
//   拆数/补数题，数字卡片改画成正常加减法列式（如 9 - 4 = ?）；推导不出或验算
//   失败的题 equationFor 返回 null，走原卡片。列式只显示不朗读：朗读只读
//   story + question（toggleSpeak），故此处 aria-hidden。
function EquationVisual({ eq, qid }: { eq: EquationDisplay; qid: string }) {
  return (
    <div className="visual-equation" data-testid="visual-equation" data-question={qid} aria-hidden="true">
      {eq.tokens.map((t, i) => (
        <span key={i} className={t === '?' ? 'eq-token eq-ask' : 'eq-token'}>
          {t}
        </span>
      ))}
    </div>
  )
}

// ---------- 图示渲染：全部用代码渲染的 emoji / 数字卡片，无外网图片 ----------
function VisualBody({ q }: { q: Question }) {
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
    const eq = equationFor(q)
    if (eq) return <EquationVisual eq={eq} qid={q.id} />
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
  const eq = equationFor(q)
  if (eq) return <EquationVisual eq={eq} qid={q.id} />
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

// ---------- 数学侧第 1 批配图（$0，SVG/代码画；评估报告 §3 第 1 批） ----------
// 只动显示层：不改 story/question/options/answer/explain/level。图形、彩色箱、
// 钟面、箭头、罗盘、路线图、影子、日历条、面额图一律代码精确画，不用 AI 生成
// （AI 画不准边数/颜色/指针/拓扑，画错即误导）；地点/活动靠数据里的 emoji 前缀。
// 选项文字本身不改（前缀已在数据里），“选择了”朗读仍走 stripEmoji 后的文本。
// 已带 emoji 前缀的选项（🔴 红箱子、💎宝石堆……）识别通道已有，纯 emoji 选项
// 本身就是图：OptionArt 对这两类只显示原文，不再叠加。

const MATH_SHAPE_FILL = '#74c0fc'
const MATH_SHAPE_STROKE = '#1971c2'

// P1-1 图形名（M08）：12 张 SVG；大三角形/大正方形/大圆形复用同一形、只放大。
// '变成三角形/变成正方形/还是长方形'（M08-Q17）同样指名图形，一并配图。
type MathShapeKind = 'triangle' | 'equilateral' | 'right' | 'tipUp' | 'tipDown' | 'tipRight' | 'square' | 'rectangle' | 'circle' | 'semicircle' | 'pentagon'
const MATH_SHAPE_KIND: Record<string, MathShapeKind> = {
  '三角形': 'triangle', '等边三角形': 'equilateral', '直角三角形': 'right',
  '尖尖朝上的三角形': 'tipUp', '尖尖朝下的三角形': 'tipDown', '尖尖朝右的三角形': 'tipRight',
  '正方形': 'square', '长方形': 'rectangle', '圆形': 'circle', '半圆形': 'semicircle', '五边形': 'pentagon',
  '变成三角形': 'triangle', '变成正方形': 'square', '还是长方形': 'rectangle',
  '大三角形': 'triangle', '大正方形': 'square', '大圆形': 'circle',
}
const MATH_SHAPE_BIG = new Set(['大三角形', '大正方形', '大圆形'])

function ShapeArt({ kind, big }: { kind: MathShapeKind; big?: boolean }) {
  const s = big ? 60 : 48
  return (
    <svg className="option-art-svg" data-testid="option-art-shape" data-kind={kind} width={s} height={s} viewBox="0 0 64 64" aria-hidden="true">
      {kind === 'triangle' && <polygon points="32,8 58,54 6,54" fill={MATH_SHAPE_FILL} stroke={MATH_SHAPE_STROKE} strokeWidth="3" strokeLinejoin="round" />}
      {kind === 'equilateral' && (
        <g>
          <polygon points="32,8 58,54 6,54" fill={MATH_SHAPE_FILL} stroke={MATH_SHAPE_STROKE} strokeWidth="3" strokeLinejoin="round" />
          {/* 等边记号：三边中点各一短划，三边等长 */}
          <line x1="42.4" y1="32.5" x2="47.6" y2="29.5" stroke={MATH_SHAPE_STROKE} strokeWidth="2" />
          <line x1="32" y1="51" x2="32" y2="57" stroke={MATH_SHAPE_STROKE} strokeWidth="2" />
          <line x1="21.6" y1="29.5" x2="16.4" y2="32.5" stroke={MATH_SHAPE_STROKE} strokeWidth="2" />
        </g>
      )}
      {kind === 'right' && (
        <g>
          <polygon points="14,12 14,52 54,52" fill={MATH_SHAPE_FILL} stroke={MATH_SHAPE_STROKE} strokeWidth="3" strokeLinejoin="round" />
          <path d="M14,44 L22,44 L22,52" fill="none" stroke={MATH_SHAPE_STROKE} strokeWidth="2" />
        </g>
      )}
      {kind === 'tipUp' && <polygon points="32,6 46,56 18,56" fill={MATH_SHAPE_FILL} stroke={MATH_SHAPE_STROKE} strokeWidth="3" strokeLinejoin="round" />}
      {kind === 'tipDown' && <polygon points="32,58 46,8 18,8" fill={MATH_SHAPE_FILL} stroke={MATH_SHAPE_STROKE} strokeWidth="3" strokeLinejoin="round" />}
      {kind === 'tipRight' && <polygon points="8,32 56,16 56,48" fill={MATH_SHAPE_FILL} stroke={MATH_SHAPE_STROKE} strokeWidth="3" strokeLinejoin="round" />}
      {kind === 'square' && <rect x="13" y="13" width="38" height="38" rx="3" fill={MATH_SHAPE_FILL} stroke={MATH_SHAPE_STROKE} strokeWidth="3" />}
      {kind === 'rectangle' && <rect x="7" y="19" width="50" height="26" rx="3" fill={MATH_SHAPE_FILL} stroke={MATH_SHAPE_STROKE} strokeWidth="3" />}
      {kind === 'circle' && <circle cx="32" cy="32" r="23" fill={MATH_SHAPE_FILL} stroke={MATH_SHAPE_STROKE} strokeWidth="3" />}
      {kind === 'semicircle' && <path d="M9,42 A23,23 0 0 1 55,42 Z" fill={MATH_SHAPE_FILL} stroke={MATH_SHAPE_STROKE} strokeWidth="3" strokeLinejoin="round" />}
      {kind === 'pentagon' && <polygon points="32,7 56,25 47,55 17,55 8,25" fill={MATH_SHAPE_FILL} stroke={MATH_SHAPE_STROKE} strokeWidth="3" strokeLinejoin="round" />}
    </svg>
  )
}

// P1-2 彩色箱子/盒子/山洞/袋子（M10 + M08-Q23/Q27/Q39）：24 个 SVG 变体，
// 参数化画——颜色（红/蓝/绿/黄）× 容器（箱/盒/山洞/袋）× 造型（圆/方/三角），
// 大/小只改尺寸；M04 同类选项已有 🔴🟢🔵🟡 emoji 前缀，不重复做（见 OptionArt 的守门）。
const MATH_CONTAINER_COLORS: Record<string, string> = { '红': '#e03131', '蓝': '#1971c2', '绿': '#2f9e44', '黄': '#fab005' }
interface ContainerSpec { colorName: string; color: string; kind: 'crate' | 'box' | 'cave' | 'bag' | 'disc'; shape: 'circle' | 'square' | 'triangle' | null; big: boolean }
function parseContainer(text: string): ContainerSpec | null {
  const bag = /^(红|蓝)袋子 \d+ 颗$/.exec(text)
  if (bag) return { colorName: bag[1], color: MATH_CONTAINER_COLORS[bag[1]], kind: 'bag', shape: null, big: false }
  const m = /^(大|小)?(红|蓝|绿|黄)(圆|圆形|方|正方形|三角)?(箱子|盒子|山洞)?$/.exec(text)
  if (!m) return null
  const [, size, colorName, shapeName, kindName] = m
  if (!kindName && !shapeName) return null
  const shape = shapeName === '圆' || shapeName === '圆形' ? 'circle' : shapeName === '方' || shapeName === '正方形' ? 'square' : shapeName === '三角' ? 'triangle' : null
  const kind = kindName === '山洞' ? 'cave' : kindName === '盒子' ? 'box' : kindName === '箱子' ? 'crate' : 'disc'
  return { colorName, color: MATH_CONTAINER_COLORS[colorName], kind, shape, big: size === '大' }
}
function ContainerArt({ spec }: { spec: ContainerSpec }) {
  const { color, kind, shape, big } = spec
  const s = big ? 60 : 48
  const emblem =
    shape === 'circle' ? <circle cx="32" cy="40" r="9" fill="#ffffff" opacity="0.9" />
    : shape === 'square' ? <rect x="24" y="32" width="16" height="16" rx="2" fill="#ffffff" opacity="0.9" />
    : shape === 'triangle' ? <polygon points="32,31 41,47 23,47" fill="#ffffff" opacity="0.9" />
    : null
  return (
    <svg className="option-art-svg" data-testid="option-art-container" data-kind={kind} data-color={spec.colorName} data-shape={shape ?? ''} width={s} height={s} viewBox="0 0 64 64" aria-hidden="true">
      {kind === 'crate' && (
        <g>
          <rect x="10" y="16" width="44" height="10" rx="2" fill={color} stroke="#343a40" strokeWidth="2" />
          <rect x="12" y="26" width="40" height="28" rx="2" fill={color} stroke="#343a40" strokeWidth="2" />
          {emblem}
        </g>
      )}
      {kind === 'box' && (
        <g>
          <rect x="12" y="16" width="40" height="8" rx="2" fill={color} stroke="#343a40" strokeWidth="2" />
          <rect x="14" y="24" width="36" height="30" rx="2" fill={color} stroke="#343a40" strokeWidth="2" />
          <rect x="29" y="16" width="6" height="38" fill="#ffffff" opacity="0.85" />
        </g>
      )}
      {kind === 'cave' && (
        <g>
          <path d="M6,56 L32,10 L58,56 Z" fill={color} stroke="#343a40" strokeWidth="2" strokeLinejoin="round" />
          <path d="M23,56 L23,38 A9,9 0 0 1 41,38 L41,56 Z" fill="#343a40" />
        </g>
      )}
      {kind === 'bag' && (
        <g>
          <rect x="27" y="8" width="10" height="6" rx="2" fill={color} stroke="#343a40" strokeWidth="2" />
          <path d="M25,14 L39,14 L45,28 L47,46 A6,6 0 0 1 41,52 L23,52 A6,6 0 0 1 17,46 L19,28 Z" fill={color} stroke="#343a40" strokeWidth="2" strokeLinejoin="round" />
        </g>
      )}
      {kind === 'disc' && (
        <g fill={color} stroke="#343a40" strokeWidth="2">
          {shape === 'circle' && <circle cx="32" cy="32" r={big ? 24 : 14} />}
          {shape === 'square' && <rect x={big ? 10 : 19} y={big ? 10 : 19} width={big ? 44 : 26} height={big ? 44 : 26} rx="2" />}
          {shape === 'triangle' && <polygon points={big ? '32,8 56,54 8,54' : '32,18 46,46 18,46'} />}
        </g>
      )}
    </svg>
  )
}

// P1-3 钟面（M07）：1 个组件，按选项时刻动态画指针，覆盖全部 26 种“X 点 Y 分”选项。
const TIME_RE = /^(?:上午|中午|下午|晚上)?\s*(\d+) 点(?:\s*(\d+) 分|半)?$/
function parseTimeOfDay(text: string): { hour: number; minute: number } | null {
  const m = TIME_RE.exec(text)
  if (!m) return null
  const minute = m[2] !== undefined ? Number(m[2]) : /半$/.test(text) ? 30 : 0
  if (minute >= 60) return null
  return { hour: Number(m[1]) % 12, minute }
}
function ClockArt({ hour, minute }: { hour: number; minute: number }) {
  const rad = (deg: number) => ((deg - 90) * Math.PI) / 180
  const minAngle = minute * 6
  const hourAngle = (hour + minute / 60) * 30
  const hx = 36 + 15 * Math.cos(rad(hourAngle))
  const hy = 36 + 15 * Math.sin(rad(hourAngle))
  const mx = 36 + 23 * Math.cos(rad(minAngle))
  const my = 36 + 23 * Math.sin(rad(minAngle))
  return (
    <svg className="option-art-svg" data-testid="option-art-clock" data-hour={hour} data-minute={minute} width={56} height={56} viewBox="0 0 72 72" aria-hidden="true">
      <circle cx="36" cy="36" r="32" fill="#ffffff" stroke="#1971c2" strokeWidth="3" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = rad(i * 30)
        return <line key={i} x1={36 + 27 * Math.cos(a)} y1={36 + 27 * Math.sin(a)} x2={36 + 30 * Math.cos(a)} y2={36 + 30 * Math.sin(a)} stroke="#1971c2" strokeWidth={i % 3 === 0 ? 3 : 1.5} />
      })}
      <text x="36" y="13" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1971c2">12</text>
      <text x="63" y="40" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1971c2">3</text>
      <text x="36" y="65" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1971c2">6</text>
      <text x="9" y="40" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1971c2">9</text>
      <line x1="36" y1="36" x2={hx} y2={hy} stroke="#1971c2" strokeWidth="4" strokeLinecap="round" />
      <line x1="36" y1="36" x2={mx} y2={my} stroke="#e67700" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="36" cy="36" r="3" fill="#1971c2" />
    </svg>
  )
}

// P1-4 方向箭头 + 罗盘（M02/M08）：方向词用现有 →↑←↓↖↗↙↘ 字形放大画；
// 东/南/西/北用 1 张共享罗盘 SVG（中文 北/东/南/西 + 指向针）。
const MATH_ARROW_GLYPHS: Record<string, string> = {
  '向左': '←', '朝左': '←', '左边': '←',
  '向右': '→', '朝右': '→', '右边': '→',
  '向上': '↑', '朝上': '↑', '上面': '↑',
  '向下': '↓', '朝下': '↓', '下面': '↓',
  '左上方': '↖', '右上方': '↗', '左下方': '↙', '右下方': '↘',
  '前面': '↑', '后面': '↓',
  '右上角': '↗', '右下角': '↘', '左下角': '↙',
}
const MATH_COMPASS_DIRS: Record<string, 'N' | 'E' | 'S' | 'W'> = { '北方': 'N', '东方': 'E', '南方': 'S', '西方': 'W' }
function CompassArt({ dir }: { dir: 'N' | 'E' | 'S' | 'W' }) {
  const angle = dir === 'N' ? 0 : dir === 'E' ? 90 : dir === 'S' ? 180 : 270
  return (
    <svg className="option-art-svg" data-testid="option-art-compass" data-dir={dir} width={56} height={56} viewBox="0 0 72 72" aria-hidden="true">
      <circle cx="36" cy="36" r="31" fill="#ffffff" stroke="#1971c2" strokeWidth="3" />
      <text x="36" y="13" textAnchor="middle" fontSize="11" fontWeight="800" fill="#1971c2">北</text>
      <text x="63" y="40" textAnchor="middle" fontSize="11" fontWeight="800" fill="#1971c2">东</text>
      <text x="36" y="65" textAnchor="middle" fontSize="11" fontWeight="800" fill="#1971c2">南</text>
      <text x="9" y="40" textAnchor="middle" fontSize="11" fontWeight="800" fill="#1971c2">西</text>
      <g transform={`rotate(${angle} 36 36)`}>
        <polygon points="36,14 41,36 36,32 31,36" fill="#e03131" />
        <polygon points="36,58 41,36 36,40 31,36" fill="#adb5bd" />
      </g>
      <circle cx="36" cy="36" r="3.5" fill="#1971c2" />
    </svg>
  )
}

// P1-5 分类标准图标（M08-Q02/Q05）：按颜色分（三个色块）、按大小分（大/小圆）、按形状分（三角/方/圆）。
const MATH_CLASS_KIND: Record<string, 'color' | 'size' | 'shape'> = { '按颜色分': 'color', '按大小分': 'size', '按形状分': 'shape' }
function ClassIconArt({ kind }: { kind: 'color' | 'size' | 'shape' }) {
  return (
    <svg className="option-art-svg" data-testid="option-art-class" data-kind={kind} width={64} height={32} viewBox="0 0 64 32" aria-hidden="true">
      {kind === 'color' && (
        <g>
          <rect x="5" y="6" width="15" height="20" rx="3" fill="#e03131" />
          <rect x="25" y="6" width="15" height="20" rx="3" fill="#1971c2" />
          <rect x="45" y="6" width="15" height="20" rx="3" fill="#2f9e44" />
        </g>
      )}
      {kind === 'size' && (
        <g fill="#9775fa">
          <circle cx="20" cy="16" r="11" />
          <circle cx="47" cy="20" r="6" />
        </g>
      )}
      {kind === 'shape' && (
        <g fill="#ffa94d" stroke="#e67700" strokeWidth="1.5" strokeLinejoin="round">
          <polygon points="4,26 14,8 24,26" />
          <rect x="28" y="10" width="15" height="15" rx="2" />
          <circle cx="53" cy="18" r="8" />
        </g>
      )}
    </svg>
  )
}

// P2-4 纸币/硬币组合（M06-Q03/Q07/Q19）：5 张共享面额图（20/10/5 元纸币、
// 1 元硬币、5 角硬币），按选项逐段解析拼成一摞钱；不是每选项一张图。
// 只认“全由面额段 + 加组成”的选项（结果句如“帽子 39 元加围巾 26 元”不含纸币/硬币，不匹配）。
const CN_NUM_MAP: Record<string, number> = { '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 }
interface MoneyDenom { label: string; kind: 'bill' | 'coin' }
function parseMoneyDenoms(text: string): MoneyDenom[] | null {
  if (!/纸币|硬币/.test(text)) return null
  const out: MoneyDenom[] = []
  for (const part of text.split('加')) {
    const p = part.trim()
    const arabic = /^(\d+)\s*(元|角)(纸币|硬币)$/.exec(p)
    if (arabic) {
      out.push({ label: `${arabic[1]}${arabic[2]}`, kind: arabic[3] === '纸币' ? 'bill' : 'coin' })
      continue
    }
    const cn = /^([一二两三四五六七八九十])(张|枚)\s*(\d+)\s*(元|角)(纸币|硬币)$/.exec(p)
    if (cn) {
      for (let k = 0; k < CN_NUM_MAP[cn[1]]; k++) out.push({ label: `${cn[3]}${cn[4]}`, kind: cn[5] === '纸币' ? 'bill' : 'coin' })
      continue
    }
    return null
  }
  return out.length > 0 ? out : null
}

// 选项位置牌（与空间版 OPT_ICONS 一致）：按显示位置固定的动物图标，
// 图标跟位置不跟内容（洗牌后第 1 个位置永远是 🐰，哪怕内容换了）；
// 是位置标记，不是选项内容的图示。网页版互动选项此前没有 A–D 字母牌
// （字母只在打印清单里），这里是新增位置牌。
const MATH_OPT_ICONS = ['🐰', '🐶', '🐱', '🐼']

// 选项配图总入口：地点/活动场景图（第 4 批）先行——这类选项都带 emoji 前缀，
// 须在 emoji 守门之前按归一化文字精确匹配；其余只给裸文字选项配图，
// 已带 emoji 前缀 / 纯 emoji 的只显示原文。
function OptionArt({ text }: { text: string }) {
  // 地点/活动场景图（第 4 批，2026-12-11）：图在选项卡片内、文字上方（同头像方案 A 结构），
  // 文字保留原文（含 emoji 前缀）；加载失败只剩文字、卡片不空白；场景图不读。
  // 复合选项（“乐乐，椰子岛”）整句不在场景表中，不会误配，方案 C 不受影响。
  const scene = sceneUrlFor(text)
  if (scene) {
    return (
      <span className="option-art">
        <img className="option-scene" src={scene} alt="" aria-hidden="true"
          onError={(e) => { e.currentTarget.style.display = 'none' }} />
        <span className="option-art-label">{text}</span>
      </span>
    )
  }
  const stripped = stripEmoji(text)
  if (stripped !== text || stripped === '') return <span className="option-art-label">{text}</span>
  // 复合选项（方案 C）：人名+地点，如“阿宝，椰子岛”——头像在上、文字在中、地点小图标在下；
  // 人已知、地点未知时只出头像；人未知时落回既有分支。地点 emoji 不读（aria-hidden）。
  const compound = parseCompoundOption(stripped)
  if (compound) {
    const compoundAvatar = avatarUrlFor(compound.person)
    if (compoundAvatar) {
      return (
        <span className="option-art">
          <img className="option-avatar" src={compoundAvatar} alt="" aria-hidden="true"
            onError={(e) => { e.currentTarget.style.display = 'none' }} />
          <span className="option-art-label">{text}</span>
          {compound.place ? (
            <span className="option-place-emoji" aria-hidden="true">{compound.place}</span>
          ) : null}
        </span>
      )
    }
  }
  // 人名头像（方案 A）：选项文字恰好等于一个人名时，头像放卡片内、名字上方；
  // 复合选项（如“阿宝，椰子岛”）无精确匹配，返回 null 保持纯文字；头像不读。
  const avatar = avatarUrlFor(stripped)
  if (avatar) {
    return (
      <span className="option-art">
        <img className="option-avatar" src={avatar} alt="" aria-hidden="true"
          onError={(e) => { e.currentTarget.style.display = 'none' }} />
        <span className="option-art-label">{text}</span>
      </span>
    )
  }
  const money = parseMoneyDenoms(stripped)
  if (money) {
    return (
      <span className="option-art">
        <span className="money-stack" data-testid="option-art-money" data-denoms={money.map((d) => d.label).join(',')}>
          {money.map((d, i) => (d.kind === 'bill' ? <span key={i} className="money-bill">{d.label}</span> : <span key={i} className="money-coin">{d.label}</span>))}
        </span>
        <span className="option-art-label">{text}</span>
      </span>
    )
  }
  const time = parseTimeOfDay(stripped)
  if (time) {
    return (
      <span className="option-art">
        <ClockArt hour={time.hour} minute={time.minute} />
        <span className="option-art-label">{text}</span>
      </span>
    )
  }
  const shapeKind = MATH_SHAPE_KIND[stripped]
  if (shapeKind) {
    return (
      <span className="option-art">
        <ShapeArt kind={shapeKind} big={MATH_SHAPE_BIG.has(stripped)} />
        <span className="option-art-label">{text}</span>
      </span>
    )
  }
  const container = parseContainer(stripped)
  if (container) {
    return (
      <span className="option-art">
        <ContainerArt spec={container} />
        <span className="option-art-label">{text}</span>
      </span>
    )
  }
  const arrow = MATH_ARROW_GLYPHS[stripped]
  if (arrow) {
    return (
      <span className="option-art">
        <span className="option-art-arrow" data-testid="option-art-arrow" aria-hidden="true">{arrow}</span>
        <span className="option-art-label">{text}</span>
      </span>
    )
  }
  const compass = MATH_COMPASS_DIRS[stripped]
  if (compass) {
    return (
      <span className="option-art">
        <CompassArt dir={compass} />
        <span className="option-art-label">{text}</span>
      </span>
    )
  }
  const cls = MATH_CLASS_KIND[stripped]
  if (cls) {
    return (
      <span className="option-art">
        <ClassIconArt kind={cls} />
        <span className="option-art-label">{text}</span>
      </span>
    )
  }
  return <span className="option-art-label">{text}</span>
}

// S-1 路线图（M02-Q05/Q09/Q16/Q18/Q30，5 张）：题干 visual.text 的路线清单
// 画成分叉地图——每条路线一行，起点 🧭 共用一列、节点连线；节点 emoji 与
// “死路”等后缀照原文显示，不编造拓扑（数据本身就是线性链）。M04-Q37 的
// 路线在格子图上（S-3 已有格子图，0 新增），不在此列。
const ROUTE_MAP_IDS = new Set(['M02-Q05', 'M02-Q09', 'M02-Q16', 'M02-Q18', 'M02-Q30'])
function RouteMap({ q }: { q: Question }) {
  const text = q.visual.type === 'text' ? q.visual.text : ''
  const routes = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const idx = line.indexOf('：')
      const label = idx >= 0 ? line.slice(0, idx).trim() : ''
      const rest = idx >= 0 ? line.slice(idx + 1) : line
      const nodes = rest
        .split('→')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => {
          const parts = s.split(/\s+/)
          return { emoji: parts[0], note: parts.slice(1).join(' ') }
        })
      return { label, nodes }
    })
    .filter((r) => r.nodes.length > 0)
  const maxNodes = Math.max(...routes.map((r) => r.nodes.length))
  const W = 64 + maxNodes * 58
  const H = routes.length * 62 + 16
  return (
    <div className="route-map" data-testid="route-map" data-question={q.id}>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="路线图">
        {routes.map((r, ri) => {
          const y = 40 + ri * 62
          return (
            <g key={ri}>
              <text x="8" y={y + 6} fontSize="16" fontWeight="800" fill="#1971c2">{r.label}</text>
              {r.nodes.map((n, ni) => {
                const x = 64 + ni * 58
                return (
                  <g key={ni}>
                    {ni > 0 && <line x1={x - 38} y1={y} x2={x - 20} y2={y} stroke="#adb5bd" strokeWidth="3" />}
                    <circle cx={x} cy={y} r="20" fill="#ffffff" stroke="#dbeafe" strokeWidth="2" />
                    <text x={x} y={y + 1} textAnchor="middle" dominantBaseline="central" fontSize="22">{n.emoji}</text>
                    {n.note && <text x={x} y={y + 30} textAnchor="middle" fontSize="12" fontWeight="700" fill="#e67700">{n.note}</text>}
                  </g>
                )
              })}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// S-2 影子轮廓（M08-Q03/Q07，6 个 SVG 剪影）：钥匙/雨伞/叉子、小船/小汽车/房子，
// 全部画成深灰剪影（不是 emoji 彩图），任务才是“找影子”；顺序与 visual.text 一致。
type ShadowKind = 'key' | 'umbrella' | 'fork' | 'car' | 'boat' | 'house'
const MATH_SHADOWS: Record<string, { target: string; targetName: string; shadows: ShadowKind[] }> = {
  'M08-Q03': { target: '🔑', targetName: '钥匙', shadows: ['key', 'umbrella', 'fork'] },
  'M08-Q07': { target: '⛵', targetName: '小船', shadows: ['car', 'boat', 'house'] },
}
function ShadowArt({ kind }: { kind: ShadowKind }) {
  const fill = '#495057'
  return (
    <svg className="shadow-svg" data-testid="shadow-art" data-kind={kind} width={64} height={64} viewBox="0 0 64 64" aria-hidden="true">
      {kind === 'key' && (
        <g fill={fill}>
          <circle cx="20" cy="20" r="11" fill="none" stroke={fill} strokeWidth="7" />
          <rect x="28" y="17" width="28" height="6" rx="2" />
          <rect x="42" y="23" width="4" height="9" />
          <rect x="50" y="23" width="4" height="7" />
        </g>
      )}
      {kind === 'umbrella' && (
        <g fill={fill}>
          <path d="M6,32 A26,22 0 0 1 58,32 Z" />
          <rect x="30" y="32" width="4" height="22" rx="2" />
          <path d="M32,50 L32,56 Q32,60 28,60" fill="none" stroke={fill} strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
      {kind === 'fork' && (
        <g fill={fill}>
          <rect x="16" y="8" width="5" height="16" rx="2" />
          <rect x="25" y="8" width="5" height="16" rx="2" />
          <rect x="34" y="8" width="5" height="16" rx="2" />
          <rect x="43" y="8" width="5" height="16" rx="2" />
          <rect x="16" y="22" width="32" height="8" rx="2" />
          <rect x="28" y="30" width="8" height="26" rx="3" />
        </g>
      )}
      {kind === 'car' && (
        <g fill={fill}>
          <path d="M20,30 L24,18 Q25,15 28,15 L42,15 Q45,15 46,18 L50,30 Z" />
          <rect x="8" y="30" width="48" height="13" rx="6" />
          <circle cx="20" cy="45" r="6" />
          <circle cx="44" cy="45" r="6" />
          <circle cx="20" cy="45" r="2" fill="#f8fbff" />
          <circle cx="44" cy="45" r="2" fill="#f8fbff" />
        </g>
      )}
      {kind === 'boat' && (
        <g fill={fill}>
          <polygon points="33,10 33,36 52,36" />
          <rect x="31" y="10" width="2" height="28" />
          <path d="M8,40 L56,40 L48,54 L16,54 Z" />
        </g>
      )}
      {kind === 'house' && (
        <g>
          <polygon points="8,30 32,10 56,30" fill={fill} />
          <rect x="14" y="30" width="36" height="24" rx="2" fill={fill} />
          <rect x="28" y="42" width="8" height="12" fill="#f8fbff" />
        </g>
      )}
    </svg>
  )
}
function ShadowVisual({ q }: { q: Question }) {
  const def = MATH_SHADOWS[q.id]
  if (!def) return null
  return (
    <div className="shadow-visual" data-testid="shadow-visual" data-question={q.id}>
      <div className="shadow-target">
        <span className="shadow-target-emoji">{def.target}</span>
        <span>{def.targetName}</span>
      </div>
      <div className="shadow-row">
        {def.shadows.map((s, i) => (
          <div key={s} className="shadow-cell" data-testid="shadow-cell" data-shadow={s}>
            <ShadowArt kind={s} />
            <div className="shadow-cell-label">第 {i + 1} 个影子</div>
          </div>
        ))}
      </div>
    </div>
  )
}

// S-4 日历条（M07 日期题，1 个组件）：从 story 解析参考日（今天/明天 X 号星期Y），
// 画 7 天“日期—星期”对照条；只标“今天/明天”，不标答案（标答案等于泄题）。
// 只有星期、无日期的题（M07-Q22）画一..日的星期条。
const MATH_WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
function CalendarStrip({ q }: { q: Question }) {
  let refDay: number | null = null
  let refWeekday: number | null = null
  let refLabel = '今天'
  const mToday = /今天是\s*(\d+)\s*号星期([日一二三四五六])/.exec(q.story)
  const mTomorrow = /明天是\s*(\d+)\s*号星期([日一二三四五六])/.exec(q.story)
  const mWeekdayOnly = /今天是星期([日一二三四五六])/.exec(q.story)
  if (mToday) {
    refDay = Number(mToday[1])
    refWeekday = MATH_WEEKDAYS.indexOf(mToday[2])
    refLabel = '今天'
  } else if (mTomorrow) {
    refDay = Number(mTomorrow[1])
    refWeekday = MATH_WEEKDAYS.indexOf(mTomorrow[2])
    refLabel = '明天'
  } else if (mWeekdayOnly) {
    refWeekday = MATH_WEEKDAYS.indexOf(mWeekdayOnly[1])
    refLabel = '今天'
  } else {
    return null
  }
  const cells: { day: number | null; weekday: number; mark: string | null }[] = []
  if (refDay !== null && refWeekday !== null) {
    const start = Math.max(1, refDay - 3)
    for (let d = start; d < start + 7; d++) {
      const wd = (((refWeekday + (d - refDay)) % 7) + 7) % 7
      cells.push({ day: d, weekday: wd, mark: d === refDay ? refLabel : null })
    }
  } else if (refWeekday !== null) {
    for (const wd of [1, 2, 3, 4, 5, 6, 0]) cells.push({ day: null, weekday: wd, mark: wd === refWeekday ? refLabel : null })
  }
  return (
    <div className="calendar-strip" data-testid="calendar-strip" data-question={q.id}>
      {cells.map((c, i) => (
        <div key={i} className={'cal-cell' + (c.mark ? ' today' : '')}>
          <div className="cal-day">{c.day !== null ? `${c.day}号` : '·'}</div>
          <div className="cal-week">星期{MATH_WEEKDAYS[c.weekday]}</div>
          {c.mark && <div className="cal-mark">{c.mark}</div>}
        </div>
      ))}
    </div>
  )
}
function isDateQuestion(q: Question): boolean {
  return q.options.some((o) => /号|星期/.test(stripEmoji(o)))
}

// ---------- 图示渲染入口：S-1/S-2/S-4 升级在原图示之上分流，其余走原 VisualBody ----------
function Visual({ q }: { q: Question }) {
  if (q.visual.type === 'text' && ROUTE_MAP_IDS.has(q.id)) return <RouteMap q={q} />
  if (q.visual.type === 'text' && MATH_SHADOWS[q.id]) return <ShadowVisual q={q} />
  if (q.module === 7 && isDateQuestion(q)) {
    return (
      <>
        <CalendarStrip q={q} />
        <VisualBody q={q} />
      </>
    )
  }
  return <VisualBody q={q} />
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
        <button data-testid="nav-habits" onClick={() => onNav({ name: 'habits' })}>🌱 生活习惯小岛</button>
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

// ---------- 设置页“家长”节：家长预览开关（成人算术验证）+ 清除本机学习进度 ----------
// 开关默认关；打开先做一道两位数加法手输答案，通过才开（防孩子自己拨开）。
// 预览期间答题不写任何进度；关闭即回孩子视图。清除进度需二次确认，由家长手动操作。
function ParentSettings({
  preview,
  onPreviewChange,
  onClear,
}: {
  preview: boolean
  onPreviewChange: (on: boolean) => void
  onClear: () => void
}) {
  const [check, setCheck] = useState<{ a: number; b: number; answer: number } | null>(null)
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)

  function startCheck() {
    setCheck(makeAdultCheck())
    setInput('')
    setError('')
  }
  function submitCheck() {
    if (!check) return
    if (Number(input) === check.answer) {
      setCheck(null)
      setInput('')
      setError('')
      onPreviewChange(true)
    } else {
      setError('答案不对，再算一算。')
    }
  }
  return (
    <div className="card" data-testid="parent-settings">
      <h2>👨‍👩‍👧 家长</h2>
      <p className="muted">
        家长预览：打开后所有锁失效，可以看任意岛、任意关卡；预览时答题只看不记分，不写任何进度、不加星星、不计勋章。
      </p>
      <label className="preview-toggle">
        <input
          type="checkbox"
          data-testid="parent-preview-toggle"
          checked={preview}
          onChange={() => {
            if (preview) {
              setCheck(null)
              onPreviewChange(false)
            } else {
              startCheck()
            }
          }}
        />
        家长预览全部内容（默认关）
      </label>
      {check && !preview && (
        <div className="adult-check" data-testid="adult-check">
          <p>请先做一道成人算术验证：{check.a} + {check.b} = ?</p>
          <input
            type="number"
            inputMode="numeric"
            data-testid="adult-check-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitCheck()
            }}
            placeholder="输入答案"
            aria-label="成人验证答案"
          />
          <button className="primary" data-testid="adult-check-submit" onClick={submitCheck}>
            确认打开
          </button>
          <button
            className="chip-btn"
            onClick={() => {
              setCheck(null)
              setInput('')
              setError('')
            }}
          >
            取消
          </button>
          {error && <p className="adult-check-error">{error}</p>}
        </div>
      )}
      {preview && <p className="muted">👨‍👩‍👧 家长预览中：只看不记分。关掉开关回到孩子视图。</p>}
      <hr />
      <h3>清除本机学习进度</h3>
      <p className="muted">清除本机的岛屿进度、练功房进度、升级之路进度与生活习惯小岛进度（勋章、测验、复查、习惯勋章一并清除），朗读声音设置不受影响。</p>
      {preview && (
        <p className="muted">家长预览打开时不能清除进度——这是进度写入操作；请先关掉家长预览再清除。</p>
      )}
      {!confirmClear ? (
        <button
          className="chip-btn danger"
          data-testid="clear-progress-btn"
          disabled={preview}
          onClick={() => setConfirmClear(true)}
        >
          清除本机学习进度
        </button>
      ) : (
        <div data-testid="clear-progress-confirm">
          <p>确定要清除全部学习进度吗？清除后无法恢复。</p>
          <button
            className="chip-btn danger"
            data-testid="clear-progress-confirm-btn"
            onClick={() => {
              setConfirmClear(false)
              onClear()
            }}
          >
            确认清除
          </button>
          <button className="chip-btn" onClick={() => setConfirmClear(false)}>
            取消
          </button>
        </div>
      )}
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
          <span className="voice-lang">系统 · 只用本设备自带的中文声音</span>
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

// ---------- 结果弹框（设计 §2：六种模式共用外壳，内容按模式配） ----------
// .result-dialog 本身就是遮罩：点遮罩不关，只有关框内按钮；Esc/Enter = 主按钮
// （无主按钮时 = 再选一次/再做一次）；焦点进框时移到标题，关框后回到做题页
// （.quiz-card/.magic-card 带 tabIndex={-1} 可聚焦）；框打开时键盘 1–4/A–D
// 由做题页键盘 effect 的 dialogOpen 守门失效。框内“再听一遍”重读框内结论。
function ResultDialog(props: {
  title: string
  children: ReactNode
  primaryLabel?: string
  onPrimary?: () => void
  retryLabel?: string
  onRetry?: () => void
  secondaryLabel?: string
  onSecondary?: () => void
  onListen: () => void
}) {
  const titleRef = useRef<HTMLHeadingElement | null>(null)
  const primaryRef = useRef<(() => void) | null>(null)
  primaryRef.current = props.onPrimary ?? props.onRetry ?? null
  useEffect(() => {
    titleRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        primaryRef.current?.()
      } else if (e.key === 'Enter') {
        // 焦点已在框内按钮上时交给按钮自己的 click，不双重触发。
        const t = e.target as HTMLElement | null
        if (t && (t.tagName === 'BUTTON' || t.tagName === 'A')) return
        e.preventDefault()
        primaryRef.current?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      // 关框后焦点回到做题页卡片（带 tabIndex={-1}）。
      document.querySelector<HTMLElement>('.quiz-card, .magic-card')?.focus()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="result-dialog" data-testid="result-dialog" role="dialog" aria-modal="true" aria-labelledby="result-dialog-title">
      <div className="result-dialog-card">
        <h2 id="result-dialog-title" className="result-dialog-title" data-testid="result-dialog-title" tabIndex={-1} ref={titleRef}>
          {props.title}
        </h2>
        <div className="result-dialog-body" data-testid="result-dialog-body">{props.children}</div>
        <div className="result-dialog-actions">
          {props.primaryLabel && props.onPrimary && (
            <button type="button" className="primary" data-testid="result-dialog-next" onClick={props.onPrimary}>
              {props.primaryLabel}
            </button>
          )}
          {props.retryLabel && props.onRetry && (
            <button type="button" className="result-dialog-secondary" data-testid="result-dialog-retry" onClick={props.onRetry}>
              {props.retryLabel}
            </button>
          )}
          {props.secondaryLabel && props.onSecondary && (
            <button type="button" className="result-dialog-secondary" data-testid="result-dialog-back" onClick={props.onSecondary}>
              {props.secondaryLabel}
            </button>
          )}
          <button type="button" className="result-dialog-listen" data-testid="result-dialog-listen" onClick={props.onListen}>
            🔊 再听一遍
          </button>
        </div>
      </div>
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
  // 练功房三步引导会话（只在内存里）：当前步骤 0/1/2、当前步骤选项洗牌、答错闪提示态；
  // 换题/重练重置；步骤答错不写任何进度、不进 practiceRound、不触发重练队列。
  const [threeStepIdx, setThreeStepIdx] = useState(0)
  const [threeStepOrder, setThreeStepOrder] = useState<number[]>([])
  const [threeStepWrong, setThreeStepWrong] = useState(false)
  const threeStepWrongTimer = useRef<number | null>(null)
  // 升级之路状态（本机键 number-logic-quest-ladder-v1）
  const [ladder, setLadder] = useState<LadderState>(() => loadLadderState())
  // 家长预览（本机键 number-logic-quest-parent-preview-v1，默认关）
  const [preview, setPreview] = useState<boolean>(() => loadParentPreview())
  // 生活习惯小岛状态（本机键 number-logic-quest-habits-v1，只存本机）
  const [habits, setHabits] = useState<HabitsState>(() => loadHabitsState())
  // 习惯做题会话（只在内存里）：本题步骤/配对/排序/餐盘/比赛状态；
  // habitSession 只记本轮已答（内存，不写 localStorage），预览下也只用它判断
  // “本轮做完一组”，绝不写任何进度键。
  const [habitStep, setHabitStep] = useState(0)
  const [habitPicked, setHabitPicked] = useState<number | null>(null)
  const [habitSolved, setHabitSolved] = useState(false)
  const [habitWrong, setHabitWrong] = useState(false)
  const [habitChoiceOrder, setHabitChoiceOrder] = useState<number[]>([])
  const [habitMatchLeftOrder, setHabitMatchLeftOrder] = useState<number[]>([])
  const [habitMatchRightOrder, setHabitMatchRightOrder] = useState<number[]>([])
  const [habitMatchSel, setHabitMatchSel] = useState<{ side: 'left' | 'right'; orig: number } | null>(null)
  const [habitMatchPairs, setHabitMatchPairs] = useState<{ left: number; right: number }[]>([])
  const [habitMatchBad, setHabitMatchBad] = useState<{ left: number; right: number } | null>(null)
  const [habitMatchLines, setHabitMatchLines] = useState<
    { x1: number; y1: number; x2: number; y2: number; ok: boolean }[]
  >([])
  const matchWrapRef = useRef<HTMLDivElement | null>(null)
  const matchCardRefs = useRef<Record<number, HTMLButtonElement | null>>({})
  const habitMatchBadTimer = useRef<number | null>(null)
  const habitMatchItemIdRef = useRef<string | null>(null)
  const [habitSortOrder, setHabitSortOrder] = useState<number[]>([])
  const [habitSortPicked, setHabitSortPicked] = useState<number[]>([])
  const [habitPlateChoices, setHabitPlateChoices] = useState<number[]>([])
  const [habitCelebrate, setHabitCelebrate] = useState<{ module: number } | null>(null)
  const [habitSession, setHabitSession] = useState<Record<string, boolean>>({})
  // 习惯岛框内结论的朗读段落（与 pick 时 habitSpeak 读的段落同一份）：
  // “再听一遍”重读它；match 答对的“选择了X”前缀无法从 pairs 反推，故在
  // 反馈朗读处记下来。只读不写进度。
  const lastHabitFeedback = useRef<string[]>([])
  const [raceRunning, setRaceRunning] = useState(false)
  const [raceEaten, setRaceEaten] = useState<string[]>([])
  const [raceChewing, setRaceChewing] = useState<string | null>(null)
  const [raceDone, setRaceDone] = useState(false)
  // 阶梯做题会话（训练/测验/小复查共用一套队列，与练功房队列同构）
  const [lqQueue, setLqQueue] = useState<string[]>([])
  const [lqPos, setLqPos] = useState(0)
  const [lqRound, setLqRound] = useState<Record<string, boolean>>({})
  const [lqResult, setLqResult] = useState<{
    level: string
    mode: 'train' | 'quiz' | 'review'
    correct: number
    total: number
    wrongIds: string[]
  } | null>(null)
  // 错题重练会话（每岛最新记录为答错的题）
  const [wrongQueue, setWrongQueue] = useState<string[]>([])
  const [wrongPos, setWrongPos] = useState(0)
  const [wrongRound, setWrongRound] = useState<Record<string, boolean>>({})
  const [wrongResult, setWrongResult] = useState<{ module: number; correct: number; total: number } | null>(null)
  // 数字魔法关卡会话（只在内存里）：3 道复用原题，答错给提示重做不罚；
  // 答题本身不写任何进度（不写岛屿/练功房/阶梯键、不加星星），
  // 只在 3 道全对后发奖励进宝盒（recordMagic，非预览且未收过才写）。
  const [magicStage, setMagicStage] = useState<'intro' | 'quiz' | 'done'>('intro')
  const [magicPos, setMagicPos] = useState(0)
  const [magicDone, setMagicDone] = useState<Record<string, boolean>>({})
  const [magicWrong, setMagicWrong] = useState(false)
  const [magicPicked, setMagicPicked] = useState<number | null>(null)
  const [magicSolved, setMagicSolved] = useState(false)
  const [magicOptionOrder, setMagicOptionOrder] = useState<number[]>([])
  const [magicPraise, setMagicPraise] = useState(PRAISES[0])
  // 魔法圆点第三态（§1.3）：本轮答错过的题标琥珀色；答对后变 on，不再标错。
  // 只在内存里；预览下不写（与 magicDone 的 P0 口径一致）。
  const [magicWrongDone, setMagicWrongDone] = useState<Record<string, boolean>>({})
  // 锁卡点按后的提示（原因 + 直达按钮，不报错）
  const [lockNotice, setLockNotice] = useState<{ text: string; actionLabel: string; action: () => void } | null>(null)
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
  // 朗读来源（设计 §3.2 切换语义）：记录当前播报流是谁发起的。
  // 同一按钮再点 = 停止（toggle）；点另一个按钮 = 停当前、起新的，不并行。
  // 只在 speaking 为 true 时查；播完/停掉后来源失效，下一次点按走起新路径。
  type SpeakSource = 'question' | 'options' | 'magic' | 'habit-question' | 'intro' | 'feedback' | 'auto'
  const speakSource = useRef<SpeakSource | null>(null)
  // 停掉当前播报：代际令牌（voice.ts generation）+ speaking 状态 + 来源复位，三者同改。
  function stopCurrentSpeech() {
    stopVoice()
    setSpeaking(false)
    speakSource.current = null
  }

  // P0（家长预览禁写）：预览打开时挂载，不从云端合并、也不做迁移折算——
  // 云端合并会把云端行写进本机岛屿进度键，迁移回填会写练功房/阶梯键；
  // 两者在预览里都是进度写入，必须短路。迁移是幂等的，预览关掉后下次
  // 非预览加载时再跑，数据不丢失。
  useEffect(() => {
    if (loadParentPreview()) return
    void trySyncFromCloud().then(() => setProgress(loadProgress()))
    const { practiceBackfilled, ladderDerived } = migrateLegacyProgress()
    if (practiceBackfilled.length > 0) setPracticeProgress(loadPracticeProgress())
    if (ladderDerived.length > 0) setLadder(loadLadderState())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 配对连线：左卡右缘中点 → 右卡左缘中点（相对 wrap 容器）；pairs/bad/当前题
  // 变化后用 rAF 重算，窗口尺寸变化也重算。
  function computeHabitMatchLines() {
    const wrap = matchWrapRef.current
    if (!wrap) {
      setHabitMatchLines([])
      return
    }
    const rect = wrap.getBoundingClientRect()
    const lineFor = (left: number, right: number, ok: boolean) => {
      const l = matchCardRefs.current[left]
      const r = matchCardRefs.current[right]
      if (!l || !r) return null
      const lr = l.getBoundingClientRect()
      const rr = r.getBoundingClientRect()
      return {
        x1: lr.right - rect.left,
        y1: lr.top + lr.height / 2 - rect.top,
        x2: rr.left - rect.left,
        y2: rr.top + rr.height / 2 - rect.top,
        ok,
      }
    }
    const lines: { x1: number; y1: number; x2: number; y2: number; ok: boolean }[] = []
    for (const p of habitMatchPairs) {
      const ln = lineFor(p.left, p.right, true)
      if (ln) lines.push(ln)
    }
    if (habitMatchBad) {
      const ln = lineFor(habitMatchBad.left, habitMatchBad.right, false)
      if (ln) lines.push(ln)
    }
    setHabitMatchLines(lines)
  }
  useEffect(() => {
    if (view.name !== 'habit-quiz') return
    const items = itemsOfModule(view.module)
    const item = items[Math.min(view.index, items.length - 1)]
    if (!item || item.kind !== 'match') return
    let raf = 0
    const schedule = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(computeHabitMatchLines)
    }
    schedule()
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', schedule)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [habitMatchPairs, habitMatchBad, view])
  // 错配红线计时器回调里校验当前题 id：换题后不写旧题状态。
  useEffect(() => {
    habitMatchItemIdRef.current =
      view.name === 'habit-quiz'
        ? itemsOfModule(view.module)[Math.min(view.index, itemsOfModule(view.module).length - 1)]?.id ?? null
        : null
  }, [view])
  // 错配红线计时器：组件卸载时清掉。
  useEffect(
    () => () => {
      if (habitMatchBadTimer.current !== null) window.clearTimeout(habitMatchBadTimer.current)
    },
    [],
  )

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

  // ---------- 上锁（设计稿 §4，精确定义） ----------
  // 先修锁：练功房 5 组全部 done 才开岛；岛屿逐锁：该岛 40 题全部有记录才开下一岛。
  function islandAnsweredCount(module: number): number {
    return questionsOfModule(module).filter((q) => progress.answered[q.id]).length
  }
  function islandComplete(module: number): boolean {
    return islandAnsweredCount(module) === questionsOfModule(module).length
  }
  function islandUnlocked(module: number): boolean {
    if (preview) return true
    if (!practiceAllDone) return false
    for (let m = 1; m < module; m++) if (!islandComplete(m)) return false
    return true
  }
  function islandLockReason(module: number): string {
    if (!practiceAllDone) return `先完成练功房（${practiceDoneCount}/5 组）`
    for (let m = module - 1; m >= 1; m--) {
      if (!islandComplete(m)) return `做完 M${String(m).padStart(2, '0')} 就能开`
    }
    return ''
  }
  function islandWrongIds(module: number): string[] {
    return questionsOfModule(module)
      .filter((q) => progress.answered[q.id] && !progress.answered[q.id].correct)
      .map((q) => q.id)
  }

  // 下一站（尊重锁顺序）：练功房未完成 → 练功房下一组；否则当前可做岛的第一道未答题。
  function nextStation():
    | { kind: 'practice'; group: number }
    | { kind: 'island'; module: number; index: number }
    | null {
    if (!practiceAllDone) {
      const g = PRACTICE_GROUPS.find((x) => !practiceProgress.groups[x.group]?.done)
      if (g) return { kind: 'practice', group: g.group }
    }
    for (const m of MODULES) {
      if (!islandUnlocked(m.id)) continue
      const qs = questionsOfModule(m.id)
      const idx = qs.findIndex((q) => !progress.answered[q.id])
      if (idx >= 0) return { kind: 'island', module: m.id, index: idx }
    }
    return null
  }

  function openLadder(levelId: string, mode: 'train' | 'quiz' | 'review', onlyIds?: string[]) {
    const pool = poolIdsOfLevel(levelId)
    if (pool.length === 0) return
    let queue: string[]
    if (mode === 'train') {
      if (onlyIds && onlyIds.length > 0) {
        queue = onlyIds
      } else {
        const trained = new Set(ladder.trained[levelId] ?? [])
        const remaining = pool.filter((id) => !trained.has(id))
        queue = remaining.length > 0 ? remaining : [...pool]
      }
    } else if (mode === 'review') {
      queue = shuffle(pool).slice(0, REVIEW_SIZE)
    } else {
      queue = shuffle(pool).slice(0, QUIZ_SIZE)
    }
    setLqQueue(queue)
    setLqPos(0)
    setLqRound({})
    setLqResult(null)
    setPicked(null)
    setSolved(false)
    setShowHint(false)
    const first = ladderQuestionById(queue[0])
    if (first) setOptionOrder(shuffle(first.options.map((_, i) => i)))
    setView({ name: 'ladder-quiz', level: levelId, mode })
  }

  function openWrongReview(module: number) {
    const ids = islandWrongIds(module)
    if (ids.length === 0) return
    setWrongQueue(ids)
    setWrongPos(0)
    setWrongRound({})
    setWrongResult(null)
    setPicked(null)
    setSolved(false)
    setShowHint(false)
    const first = questionById(ids[0])
    if (first) setOptionOrder(shuffle(first.options.map((_, i) => i)))
    setView({ name: 'wrong-review', module })
  }

  // ---------- 数字魔法关卡 ----------
  function openMagic(magicId: string) {
    const def = MAGIC_MAP[magicId]
    if (!def) return
    // 进魔法前停掉正在读的内容（如首页声音试听），与空间版 openMagic 的 stopSpeak 一致。
    stopVoice()
    setSpeaking(false)
    setMagicStage('intro')
    setMagicPos(0)
    setMagicDone({})
    setMagicWrongDone({})
    setMagicWrong(false)
    setMagicPicked(null)
    setMagicSolved(false)
    setMagicOptionOrder([])
    setMagicPraise(PRAISES[0])
    setView({ name: 'magic', magic: magicId })
  }

  function startMagicQuiz(magicId: string) {
    const def = MAGIC_MAP[magicId]
    if (!def) return
    // 再玩一次 / 开始挑战：停掉正在读的庆祝语或任务语，否则旧音频漏进第一题。
    stopVoice()
    setSpeaking(false)
    setMagicStage('quiz')
    setMagicPos(0)
    setMagicDone({})
    setMagicWrongDone({})
    setMagicWrong(false)
    setMagicPicked(null)
    setMagicSolved(false)
    setMagicPraise(PRAISES[0])
    const first = ladderQuestionById(def.questionIds[0])
    if (first) setMagicOptionOrder(shuffle(first.options.map((_, i) => i)))
  }

  // 魔法答题：答对才前进；答错不罚，只显示提示（原题 hint）再选一次，
  // 选项保持可点；全程不写任何进度（不调任何 record*）。
  function magicPick(i: number) {
    if (view.name !== 'magic' || magicStage !== 'quiz' || magicSolved) return
    const def = MAGIC_MAP[view.magic]
    const q = ladderQuestionById(def.questionIds[magicPos])
    if (!q) return
    setMagicPicked(i)
    // 魔法关卡点选也读“选择了X”（与空间版 builder 三点同步版一致，单次调用）：
    // 答对 [选择了X, 表扬语, 讲解]，答错 [选择了X, magic-wrong, hint]。
    // 魔法题全是纯数字选项，pickedText 恒非空，head 恒为 1 段，守门照写。
    const pickedWord = stripEmoji(q.options[i])
    const pickedText = pickedWord ? `选择了${pickedWord}` : ''
    const head = pickedText ? [pickedText] : []
    if (i === q.answer) {
      const newPraise = PRAISES[Math.floor(Math.random() * PRAISES.length)]
      setMagicSolved(true)
      setMagicPraise(newPraise)
      // P0：预览里魔法圆点也不点亮（只看不记分）；奖励写入本就只在非预览时调。
      if (!preview) setMagicDone((prev) => ({ ...prev, [q.id]: true }))
      if (speechSupported) {
        speakSource.current = 'feedback'
        setSpeaking(true)
        void speakSegments([...head, stripEmoji(newPraise), q.explain], {
          onEnd: () => setSpeaking(false),
        })
      }
    } else {
      setMagicWrong(true)
      // 圆点第三态：本轮答错过的题标琥珀色（预览下不写，与 magicDone 同口径）。
      if (!preview) setMagicWrongDone((prev) => ({ ...prev, [q.id]: true }))
      if (speechSupported) {
        speakSource.current = 'feedback'
        setSpeaking(true)
        void speakSegments([...head, MAGIC_COPY['magic-wrong'], q.hint], {
          onEnd: () => setSpeaking(false),
        })
      }
    }
  }

  function goNextMagic() {
    if (view.name !== 'magic') return
    // P1 残留：答对反馈自动朗读中点“下一题”，须先停掉反馈再切题。
    // 岛屿切题靠 [view.name, quizQ?.id] 的 effect 自动停，但魔法切题时两者都不变、
    // effect 不触发，旧讲解会在下一题界面继续播、下一题“听一听”首点只停不停播。
    stopVoice()
    setSpeaking(false)
    const def = MAGIC_MAP[view.magic]
    if (magicPos + 1 < def.questionIds.length) {
      const nextQ = ladderQuestionById(def.questionIds[magicPos + 1])
      if (!nextQ) return
      setMagicPos(magicPos + 1)
      setMagicPicked(null)
      setMagicSolved(false)
      setMagicWrong(false)
      setMagicOptionOrder(shuffle(nextQ.options.map((_, i) => i)))
      return
    }
    // 3 道全对才到这里：庆祝页；非预览且未收过才把奖励写进宝盒
    setMagicStage('done')
    if (!preview && !magicEarned(ladder, def.id)) setLadder(recordMagic(def.id))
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

  // ---------- 生活习惯小岛 ----------
  // 做题页会话只在内存里；答题记录只在非预览时调 recordHabitAnswer，
  // 授勋章只在非预览时调 recordHabitMedal。预览下只记内存 habitSession，
  // 绝不写任何进度键（P0 红线，见 check-habits.mjs ⑤）。
  function habitCurrentItem(): HabitItem | null {
    if (view.name !== 'habit-quiz') return null
    const items = itemsOfModule(view.module)
    return items[Math.min(view.index, items.length - 1)] ?? null
  }
  function habitAnsweredHere(itemId: string): boolean {
    return !!habits.answered[itemId] || !!habitSession[itemId]
  }
  // 习惯岛题 chips 沉底（§1.1.1，全站唯一落点）：稳定分区——未答在前（保持原序）、
  // 已答在后（保持原序），每题恰好一次；依赖 answered/session 变化才重算。
  // 预览下 habitSession 也算“已答”（现行 habitAnsweredHere 口径不变）。
  const habitOrderedItems = useMemo(() => {
    const out: Record<number, HabitItem[]> = {}
    for (const m of HABIT_MODULES) {
      const items = itemsOfModule(m.id)
      out[m.id] = [
        ...items.filter((it) => !habitAnsweredHere(it.id)),
        ...items.filter((it) => habitAnsweredHere(it.id)),
      ]
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [habits.answered, habitSession])
  function habitResetChoiceOrder(item: HabitItem, stepIdx: number) {
    const step = item.steps[stepIdx]
    if (step) setHabitChoiceOrder(shuffle(step.options.map((_, i) => i)))
  }
  function openHabitQuiz(module: number, index: number) {
    const items = itemsOfModule(module)
    const item = items[Math.min(index, items.length - 1)]
    if (!item) return
    stopVoice()
    setSpeaking(false)
    setHabitStep(0)
    setHabitPicked(null)
    setHabitSolved(false)
    setHabitWrong(false)
    setHabitCelebrate(null)
    habitResetChoiceOrder(item, 0)
    if (habitMatchBadTimer.current !== null) {
      window.clearTimeout(habitMatchBadTimer.current)
      habitMatchBadTimer.current = null
    }
    setHabitMatchLeftOrder(item.kind === 'match' ? shuffle([0, 1, 2]) : [])
    setHabitMatchRightOrder(item.kind === 'match' ? shuffle([3, 4, 5]) : [])
    setHabitMatchSel(null)
    setHabitMatchPairs([])
    setHabitMatchBad(null)
    setHabitSortOrder(item.kind === 'sort' ? shuffle(item.steps[0].options.map((_, i) => i)) : [])
    setHabitSortPicked([])
    setHabitPlateChoices([])
    setRaceRunning(false)
    setRaceEaten([])
    setRaceChewing(null)
    setRaceDone(false)
    setView({ name: 'habit-quiz', module, index: Math.min(index, items.length - 1) })
  }
  function openHabitModule(module: number) {
    const items = itemsOfModule(module)
    const idx = items.findIndex((it) => !habitAnsweredHere(it.id))
    openHabitQuiz(module, idx === -1 ? 0 : idx)
  }
  // 本题是否是该模块最后一道未答题（且勋章未授过）：庆祝语是否一起读。
  function habitWillComplete(item: HabitItem): boolean {
    if (preview) return false
    if (habitMedalEarned(habits, item.module)) return false
    return itemsOfModule(item.module).every((it) => it.id === item.id || !!habits.answered[it.id])
  }
  // 记一题：返回本次是否新授了模块勋章（庆祝块是否显示）。
  function finishHabitItem(item: HabitItem, correct: boolean): boolean {
    const willCelebrateStored = habitWillComplete(item)
    setHabitSession((prev) => ({ ...prev, [item.id]: true }))
    if (!preview) {
      let s = recordHabitAnswer(item.module, item.id, correct)
      if (willCelebrateStored) s = recordHabitMedal(item.module)
      setHabits(s)
      if (willCelebrateStored && s.medals[`H-M${item.module}`]) {
        setHabitCelebrate({ module: item.module })
        return true
      }
      return false
    }
    const doneInSession = itemsOfModule(item.module).every(
      (it) => it.id === item.id || !!habits.answered[it.id] || !!habitSession[it.id],
    )
    if (doneInSession) {
      setHabitCelebrate({ module: item.module })
      return true
    }
    return false
  }
  function habitSpeak(texts: string[], source: SpeakSource = 'feedback') {
    if (!speechSupported) return
    speakSource.current = source
    setSpeaking(true)
    void speakSegments(texts, { onEnd: () => setSpeaking(false) })
  }
  // 习惯岛反馈朗读（进弹框的结论段）：与 habitSpeak 同一调用，只多记一段，
  // 供框内“再听一遍”重读；不写任何进度。
  function habitSpeakFeedback(texts: string[]) {
    lastHabitFeedback.current = texts
    habitSpeak(texts)
  }
  // 习惯岛框内“再选一次”（§3-6）：关框回选项，原地重选，不罚；
  // 只重置内存状态（habitWrong/habitPicked），预览下同样不写进度。
  function habitReselect() {
    stopCurrentSpeech()
    setHabitWrong(false)
    setHabitPicked(null)
  }
  // 习惯岛框内“再听一遍”：停掉当前朗读、重读 pick 时记下的反馈段落（与自动读同一份）。
  function listenHabitFeedback() {
    if (!speechSupported) return
    stopCurrentSpeech()
    const segs = lastHabitFeedback.current
    if (segs.length === 0) return
    speakSource.current = 'feedback'
    setSpeaking(true)
    void speakSegments(segs, { onEnd: () => setSpeaking(false) })
  }
  function habitSpeakQuestion() {
    const item = habitCurrentItem()
    if (!item) return
    if (speaking) {
      // 同按钮再点 = 停；反馈播报中点按 = 停反馈、改读题干（设计 §3.2）。
      if (speakSource.current === 'habit-question') {
        stopCurrentSpeech()
        return
      }
      stopCurrentSpeech()
    }
    const step = item.steps[item.kind === 'plate' ? habitStep : 0]
    habitSpeak(
      item.kind === 'match'
        ? [item.scenario, step.question, HABIT_COPY['habit-match-how']]
        : [item.scenario, step.question],
      'habit-question',
    )
  }
  // choice / plate 共用：答对前进（plate 未到最后一步只进下一步），答错给提示重选，不罚。
  function habitPickChoice(i: number) {
    const item = habitCurrentItem()
    if (!item || habitSolved) return
    const stepIdx = item.kind === 'plate' ? habitStep : 0
    const step = item.steps[stepIdx]
    if (!step) return
    setHabitPicked(i)
    if (i === step.answer) {
      setHabitWrong(false)
      if (item.kind === 'plate' && stepIdx < item.steps.length - 1) {
        setHabitPlateChoices((prev) => {
          const next = [...prev]
          next[stepIdx] = i
          return next
        })
        habitSpeak([HABIT_COPY['habit-correct'], step.explain])
        setHabitStep(stepIdx + 1)
        setHabitPicked(null)
        habitResetChoiceOrder(item, stepIdx + 1)
        return
      }
      if (item.kind === 'plate') {
        setHabitPlateChoices((prev) => {
          const next = [...prev]
          next[stepIdx] = i
          return next
        })
      }
      setHabitSolved(true)
      const celebrated = finishHabitItem(item, true)
      habitSpeakFeedback(
        celebrated && !preview
          ? [HABIT_COPY['habit-correct'], step.explain, HABIT_COPY['habit-module-complete'], HABIT_COPY[`habit-m${item.module}-reward`]]
          : [HABIT_COPY['habit-correct'], step.explain],
      )
    } else {
      setHabitWrong(true)
      // choice / plate 答错也显示讲解并朗读（讲解含推理链，仍可重选，不罚）。
      habitSpeakFeedback([HABIT_COPY['habit-wrong'], step.hint, step.explain])
    }
  }
  // match：左右两列连线；先点一列一张，再点另一列一张判定；对了画绿线，
  // 错了画红 X 线（1.2 秒后消失），可重选不罚；3 对全配对完成出讲解。
  // 点选即读“选择了X”（只读文字，去掉开头的 emoji 与空格）：首次点选、
  // 同列切换各一次 habitSpeak；判定点选与反馈同一 habitSpeak 调用，
  // 答对 ["选择了Y", habit-correct, explain]、答错 ["选择了Y", habit-wrong, hint]；
  // 再点已选中的卡取消选中时不朗读。
  function habitPickMatch(side: 'left' | 'right', orig: number) {
    const item = habitCurrentItem()
    if (!item || habitSolved || item.kind !== 'match') return
    const step = item.steps[0]
    if (habitMatchPairs.some((p) => p.left === orig || p.right === orig)) return
    if (habitMatchSel && habitMatchSel.side === side && habitMatchSel.orig === orig) {
      setHabitMatchSel(null)
      return
    }
    // 刚点的卡的朗读文本（Y/X）：去掉选项开头的 emoji 与空格，只读文字。
    const pickedText = `选择了${stripEmoji(step.options[orig])}`
    if (habitMatchSel === null) {
      setHabitMatchSel({ side, orig })
      habitSpeak([pickedText])
      return
    }
    if (habitMatchSel.side === side) {
      setHabitMatchSel({ side, orig })
      habitSpeak([pickedText])
      return
    }
    const left = side === 'left' ? orig : habitMatchSel.orig
    const right = side === 'right' ? orig : habitMatchSel.orig
    if ((step.answer as number[])[left] === right) {
      const pairs2 = [...habitMatchPairs, { left, right }]
      setHabitMatchPairs(pairs2)
      setHabitMatchSel(null)
      setHabitWrong(false)
      if (pairs2.length === 3) {
        setHabitSolved(true)
        const celebrated = finishHabitItem(item, true)
        habitSpeakFeedback(
          celebrated && !preview
            ? [pickedText, HABIT_COPY['habit-correct'], step.explain, HABIT_COPY['habit-module-complete'], HABIT_COPY[`habit-m${item.module}-reward`]]
            : [pickedText, HABIT_COPY['habit-correct'], step.explain],
        )
      } else {
        habitSpeakFeedback([pickedText, HABIT_COPY['habit-correct'], step.explain])
      }
    } else {
      setHabitMatchBad({ left, right })
      setHabitMatchSel(null)
      setHabitWrong(true)
      habitSpeakFeedback([pickedText, HABIT_COPY['habit-wrong'], step.hint])
      const itemId = item.id
      if (habitMatchBadTimer.current !== null) window.clearTimeout(habitMatchBadTimer.current)
      habitMatchBadTimer.current = window.setTimeout(() => {
        habitMatchBadTimer.current = null
        setHabitMatchBad((cur) =>
          cur && cur.left === left && cur.right === right && habitMatchItemIdRef.current === itemId
            ? null
            : cur,
        )
      }, 1200)
    }
  }
  // sort：点选排序；排对出讲解，排错给提示、“再试一次”清空重排。
  function habitPickSort(displayPos: number) {
    const item = habitCurrentItem()
    if (!item || habitSolved || item.kind !== 'sort') return
    const step = item.steps[0]
    if (habitSortPicked.includes(displayPos)) return
    const picked2 = [...habitSortPicked, displayPos]
    setHabitSortPicked(picked2)
    if (picked2.length === step.options.length) {
      const origSeq = picked2.map((p) => habitSortOrder[p])
      if (JSON.stringify(origSeq) === JSON.stringify(step.answer)) {
        setHabitSolved(true)
        const celebrated = finishHabitItem(item, true)
        habitSpeakFeedback(
          celebrated && !preview
            ? [HABIT_COPY['habit-correct'], step.explain, HABIT_COPY['habit-module-complete'], HABIT_COPY[`habit-m${item.module}-reward`]]
            : [HABIT_COPY['habit-correct'], step.explain],
        )
      } else {
        setHabitWrong(true)
        habitSpeakFeedback([HABIT_COPY['habit-wrong'], step.hint])
      }
    }
  }
  // race（慢慢吃饭）结算：全部吃完才结算，星星完成即给（固定 3 颗，
  // 不按数量、不看快慢；2026-12-11 去倒计时与数量星）。
  function finishRace() {
    const item = habitCurrentItem()
    if (!item || !item.race || raceDone) return
    setRaceDone(true)
    setRaceRunning(false)
    const celebrated = finishHabitItem(item, true)
    habitSpeak(
      celebrated && !preview
        ? [HABIT_COPY['habit-race-done'], item.steps[0].explain, HABIT_COPY['habit-module-complete'], HABIT_COPY[`habit-m${item.module}-reward`]]
        : [HABIT_COPY['habit-race-done'], item.steps[0].explain],
    )
  }
  function startRace() {
    const item = habitCurrentItem()
    if (!item || !item.race || raceRunning || raceDone) return
    setRaceRunning(true)
    habitSpeak(
      item.kind === 'match'
        ? [item.scenario, item.steps[0].question, HABIT_COPY['habit-match-how']]
        : [item.scenario, item.steps[0].question],
    )
  }
  // race 点食物：先显示“嚼一嚼”瞬间（只显示、不朗读，600ms，两端一致），
  // 嚼的时候不能点下一样（细嚼慢咽），嚼完才算吃完这一样。
  function raceClickFood(food: string) {
    if (!raceRunning || raceDone || raceEaten.includes(food) || raceChewing !== null) return
    setRaceChewing(food)
    window.setTimeout(() => {
      setRaceEaten((prev) => (prev.includes(food) ? prev : [...prev, food]))
      setRaceChewing((cur) => (cur === food ? null : cur))
    }, 600)
  }
  // 习惯岛“下一题”向空间版对齐（§3-10）：跳到下一道未答题，到底后回第一道
  // 未答题，都没有则回模块页；与 chips 沉底同一方向（列表第一项 = 下一题去向）。
  function goNextHabit() {
    if (view.name !== 'habit-quiz') return
    stopVoice()
    setSpeaking(false)
    const items = itemsOfModule(view.module)
    const nextIdx = items.findIndex((it, i) => i > view.index && !habitAnsweredHere(it.id))
    if (nextIdx >= 0) {
      openHabitQuiz(view.module, nextIdx)
      return
    }
    const firstIdx = items.findIndex((it) => !habitAnsweredHere(it.id))
    if (firstIdx >= 0) {
      openHabitQuiz(view.module, firstIdx)
      return
    }
    setView({ name: 'habits' })
  }

  // ---------- 做题页共享逻辑（放顶层，供键盘操作复用） ----------
  // 岛内题、练功房题、阶梯题、错题重练共用同一套做题页：quizQ 按视图取题，语音/提示/反馈逻辑相同，
  // 区别只在记录去向（岛：recordAnswer，含星星与云端同步；练功房：只写本地，无星星；
  // 阶梯：只写阶梯键；错题重练：走岛的 recordAnswer，答对即更新记录）。
  // 家长预览模式下答题不写任何进度（不调任何 record*，不加星星、不计勋章、不动解锁）。
  const quizQ: Question | null =
    view.name === 'quiz'
      ? questionsOfModule(view.module)[Math.min(view.index, questionsOfModule(view.module).length - 1)]
      : view.name === 'practice-quiz'
        ? (PRACTICE_ROOM.find((q) => q.id === practiceQueue[practicePos]) ?? null)
        : view.name === 'ladder-quiz'
          ? (ladderQuestionById(lqQueue[lqPos]) ?? null)
          : view.name === 'wrong-review'
            ? (questionById(wrongQueue[wrongPos]) ?? null)
            : null

  const habitQuizKey = view.name === 'habit-quiz' ? `${view.module}-${view.index}` : ''

  // 练功房三步引导（仅 practice-quiz 第 3/4 组）：从题目独立推导；推导失败
  // （tryDeriveThreeStep 返回 error）则 threeStepData 为 null，不显示引导、走原流程。
  // guiding 在答总数后（solved）为 false，引导面板让位给正常反馈区。
  const threeStepResult =
    view.name === 'practice-quiz' && (view.group === 3 || view.group === 4) && quizQ && !practiceResult
      ? tryDeriveThreeStep(quizQ, view.group as 3 | 4)
      : null
  const threeStepData =
    threeStepResult && 'data' in threeStepResult ? threeStepResult.data : null
  const guiding = threeStepData !== null && !solved

  // ---------- 结果弹框派生状态（设计 §2：框只是反馈的容器，判定与记录逻辑不动） ----------
  // 数学侧弹框打开 ⟺ 本题已结算且未进结果卡；魔法只答对弹框；习惯岛 choice/plate
  // 答对弹框、答错（仅 choice 与 plate 最后一步）弹框，match/sort 单错与 race 不弹框。
  const habitDialogItem = view.name === 'habit-quiz' ? habitCurrentItem() : null
  const habitDialogWrong =
    !!habitDialogItem &&
    habitWrong &&
    !habitSolved &&
    (habitDialogItem.kind === 'choice' ||
      (habitDialogItem.kind === 'plate' && habitStep === habitDialogItem.steps.length - 1))
  const habitDialogOpen = view.name === 'habit-quiz' && (habitSolved || habitDialogWrong)
  const mathDialogOpen =
    (view.name === 'quiz' ||
      view.name === 'practice-quiz' ||
      view.name === 'ladder-quiz' ||
      view.name === 'wrong-review') &&
    solved &&
    !lqResult &&
    !wrongResult &&
    !practiceResult
  const magicDialogOpen = view.name === 'magic' && magicStage === 'quiz' && magicSolved
  const dialogOpen = mathDialogOpen || magicDialogOpen || habitDialogOpen

  // 数学侧框内结论的朗读段落 = pickOption 读过的反馈段落，一字不改（§4）：
  // 答对 [选择了X, 表扬语, 讲解]（岛题/错题重练追加“加 1 颗星星”；预览下不追加——
  // 只看不记分，不显示也不读），
  // 答错 [选择了X, 再想一想。, 答错了，正确答案是 X。, 讲解]。
  // 新增小字（错题本/组末重练）只显示、不朗读——不进这个段表。
  function mathFeedbackSegments(): string[] {
    if (!quizQ || picked === null) return []
    const pickedWord = stripEmoji(quizQ.options[picked])
    const head = pickedWord ? [`选择了${pickedWord}`] : []
    if (picked === quizQ.answer) {
      return [
        ...head,
        stripEmoji(praise),
        quizQ.explain,
        ...(preview || view.name === 'practice-quiz' || view.name === 'ladder-quiz' ? [] : ['加 1 颗星星']),
      ]
    }
    return [...head, '再想一想。', `答错了，正确答案是 ${quizQ.options[quizQ.answer]}。`, quizQ.explain]
  }

  // 框内“再听一遍”（数学侧）：停掉当前朗读、重读框内结论段落。
  function listenMathFeedback() {
    if (!speechSupported) return
    stopCurrentSpeech()
    const segs = mathFeedbackSegments()
    if (segs.length === 0) return
    speakSource.current = 'feedback'
    setSpeaking(true)
    void speakSegments(segs, { onEnd: () => setSpeaking(false) })
  }

  // 阶梯训练“再做一次”（§3-3）：训练只记覆盖、不记分，同一题立即重做；
  // 只重置内存做题状态（picked/solved/选项顺序），不碰 lqRound 与任何成绩、
  // 测验资格；题干重读一遍。预览下同样只走内存状态。
  function retryLadderTrain() {
    if (view.name !== 'ladder-quiz' || view.mode !== 'train' || !quizQ) return
    stopCurrentSpeech()
    setPicked(null)
    setSolved(false)
    setShowHint(false)
    setOptionOrder(shuffle(quizQ.options.map((_, i) => i)))
    if (speechSupported) {
      speakSource.current = 'question'
      setSpeaking(true)
      void speakVoiceText(`${quizQ.story} ${quizQ.question}`, { onEnd: () => setSpeaking(false) })
    }
  }

  function pickOption(i: number) {
    if (!quizQ || solved || (view.name !== 'quiz' && view.name !== 'practice-quiz' && view.name !== 'ladder-quiz' && view.name !== 'wrong-review')) return
    const isPractice = view.name === 'practice-quiz'
    const isLadder = view.name === 'ladder-quiz'
    const isWrongReview = view.name === 'wrong-review'
    setPicked(i)
    // 数学侧点选朗读（与空间版 builder 三点同步版一致，单次调用）：
    // 点选后判定反馈同一 speakSegments 调用，首段为“选择了X”
    // （X = stripEmoji(选项文字)）；答对 [选择了X, 表扬语, 讲解]
    // （岛题/错题重练追加“加 1 颗星星”），答错 [选择了X, 再想一想。,
    // 答错了，正确答案是 X。, 讲解]。纯 emoji 选项 strip 后为空字符串，
    // head 为空、跳过该段，只留视觉高亮，判定反馈照常读。
    // 单次调用而不是“先读一次、再读反馈”两次调用：speakSegments 开头
    // 会停掉上一轮朗读，两次同步调用会立刻打断前置段，前置段一句都
    // 播不出来——空间版实测序列也是首段一次“选择了X”。
    const pickedWord = stripEmoji(quizQ.options[i])
    const pickedText = pickedWord ? `选择了${pickedWord}` : ''
    const head = pickedText ? [pickedText] : []
    if (i === quizQ.answer) {
      // 新版讲解不以“答对”开头，表扬语直接从中性 PRAISES 里抽，不再过滤；
      // 朗读后缀与显示行统一为中性“加 1 颗星星”（练功房/阶梯不设星星，不读不显示后缀；
      // 预览下同样不读不显示——只看不记分）。
      const newPraise = PRAISES[Math.floor(Math.random() * PRAISES.length)]
      setSolved(true)
      setPraise(newPraise)
      if (isPractice) {
        // P0：预览里本轮内存计数也不写（圆点与本轮结束计数都读它），只看不记分。
        if (!preview) setPracticeRound((prev) => ({ ...prev, [quizQ.id]: true }))
        if (!preview) setPracticeProgress(recordPracticeAnswer(quizQ.id, true))
      } else if (isLadder) {
        if (!preview) setLqRound((prev) => ({ ...prev, [quizQ.id]: true }))
        if (!preview) setLadder(recordLadderTrained(view.level, quizQ.id))
      } else if (isWrongReview) {
        if (!preview) setWrongRound((prev) => ({ ...prev, [quizQ.id]: true }))
        if (!preview) setProgress(recordAnswer(quizQ.id, quizQ.module, true))
      } else {
        if (!preview) setProgress(recordAnswer(quizQ.id, quizQ.module, true))
      }
      // 反馈自动朗读：走新语音模块（云音频优先、系统语音兜底），与题目朗读
      // 共用 speaking 状态；speakSegments 开头先停掉正在读的题目，不重叠。
      // 读的就是屏幕反馈区文字，分段顺序播：选择了X → 表扬语 → 讲解
      // （+ 岛内/错题重练“加 1 颗星星”）；任一段全链失败则该段跳过、
      // 继续下一段，不整段静默。
      if (speechSupported) {
        speakSource.current = 'feedback'
        setSpeaking(true)
        void speakSegments(
          [
            ...head,
            stripEmoji(newPraise),
            quizQ.explain,
            ...(preview || isPractice || isLadder ? [] : ['加 1 颗星星']),
          ],
          { onEnd: () => setSpeaking(false) },
        )
      }
    } else {
      // 答错即揭示答案：该题结束（solved=true），不再重试；反馈区显示正确答案与讲解，
      // hint 是为重试服务的，揭示后不再显示。
      // 练功房例外：答错的题自动回到组内末尾重练一次（只重练一次），重练答对即计为该题答对。
      setSolved(true)
      if (isPractice) {
        // P0：预览里本轮内存计数与重练队列都不写（圆点与本轮结束计数都读它），只看不记分。
        if (!preview) setPracticeRound((prev) => ({ ...prev, [quizQ.id]: false }))
        if (!preview) setPracticeProgress(recordPracticeAnswer(quizQ.id, false))
        if (!preview && !practiceRetried.has(quizQ.id)) {
          setPracticeRetried((prev) => new Set(prev).add(quizQ.id))
          setPracticeQueue((prev) => [...prev, quizQ.id])
        }
      } else if (isLadder) {
        if (!preview) setLqRound((prev) => ({ ...prev, [quizQ.id]: false }))
        if (!preview) setLadder(recordLadderTrained(view.level, quizQ.id))
      } else if (isWrongReview) {
        if (!preview) setWrongRound((prev) => ({ ...prev, [quizQ.id]: false }))
        if (!preview) setProgress(recordAnswer(quizQ.id, quizQ.module, false))
      } else {
        if (!preview) setProgress(recordAnswer(quizQ.id, quizQ.module, false))
      }
      // 读的就是屏幕反馈区文字，分段顺序播：选择了X → 再想一想。→ 答错前缀 → 讲解。
      // “再想一想。”是口头缓和段（与空间版实测序列一致），不显示在反馈区；
      // 注意：正确答案段不套 stripEmoji——正确答案本身可能是 emoji（如 ⭕），去掉它会把答案读空；
      // 讲解经核对不含 emoji（400 题 0 处），所以整句直接读。
      // 音频用原始 explain 的 hash（显示仍用 stripWrongPrefix 处理，两者正常情况下相同，
      // stripWrongPrefix 只是安全兜底：新版讲解不以“答对/太棒了”开头）。
      // “选择了X”段只对所选选项去 emoji，正确答案段不动（见上）。
      if (speechSupported) {
        speakSource.current = 'feedback'
        setSpeaking(true)
        void speakSegments(
          [...head, '再想一想。', `答错了，正确答案是 ${quizQ.options[quizQ.answer]}。`, quizQ.explain],
          { onEnd: () => setSpeaking(false) },
        )
      }
    }
  }

  // ---------- 练功房三步引导 · 步骤点选（只在 practice-quiz 第 3/4 组、未答总数前） ----------
  // ①② 答对读“选择了X”+“对了。”+下一步提示（同一 speakSegments 调用，先停上一轮）；
  // 答错读“选择了X”+“再想一想。”，可重试，不罚分，不写进度，不动队列。
  // ③ 的选项就是本题原 options，不走这里，直接走 pickOption（计分/重练/预览门一律不变）。
  function pickStepOption(origIdx: number) {
    if (!threeStepData || !guiding || threeStepIdx >= 2) return
    const step = threeStepData.steps[threeStepIdx]
    if (origIdx < 0 || origIdx >= step.options.length) return
    const pickedText = step.options[origIdx]
    const head = pickedText ? [`选择了${pickedText}`] : []
    if (origIdx === step.answer) {
      const next = threeStepData.steps[threeStepIdx + 1]
      setThreeStepIdx(threeStepIdx + 1)
      setThreeStepOrder(shuffle(next.options.map((_, i) => i)))
      setThreeStepWrong(false)
      if (speechSupported) {
        speakSource.current = 'feedback'
        setSpeaking(true)
        void speakSegments([...head, '对了。', next.prompt], { onEnd: () => setSpeaking(false) })
      }
    } else {
      setThreeStepWrong(true)
      if (threeStepWrongTimer.current !== null) window.clearTimeout(threeStepWrongTimer.current)
      // 可见“再想一想”行与语音同窗出现：700ms 不够孩子读完四个字，延长到 1500ms
      // （2026-12-10 三件显示决策；只延长错态窗口，不改计分/重选逻辑）。
      threeStepWrongTimer.current = window.setTimeout(() => setThreeStepWrong(false), 1500)
      if (speechSupported) {
        speakSource.current = 'feedback'
        setSpeaking(true)
        void speakSegments([...head, '再想一想。'], { onEnd: () => setSpeaking(false) })
      }
    }
  }

  function goNextQuiz() {
    // 点框内“下一题”先停读再跳转（设计 §4：停读推广到全部模式；键盘 Enter 同走这里）。
    stopVoice()
    setSpeaking(false)
    if (view.name === 'ladder-quiz') {
      if (lqPos + 1 < lqQueue.length) {
        const nextQ = ladderQuestionById(lqQueue[lqPos + 1])
        if (!nextQ) return
        setLqPos(lqPos + 1)
        setPicked(null)
        setSolved(false)
        setShowHint(false)
        setOptionOrder(shuffle(nextQ.options.map((_, i) => i)))
        return
      }
      // 一轮结束：训练按题池覆盖计；测验 10 道 ≥8 通过；小复查 5 道 ≥4 保持闪亮。
      const correct = lqQueue.filter((id) => lqRound[id]).length
      const wrongIds = lqQueue.filter((id) => lqRound[id] === false)
      if (!preview) {
        if (view.mode === 'quiz') setLadder(recordLadderQuiz(view.level, correct))
        else if (view.mode === 'review') setLadder(recordLadderReview(view.level, correct))
      }
      setLqResult({ level: view.level, mode: view.mode, correct, total: lqQueue.length, wrongIds })
      return
    }
    if (view.name === 'wrong-review') {
      if (wrongPos + 1 < wrongQueue.length) {
        const nextQ = questionById(wrongQueue[wrongPos + 1])
        if (!nextQ) return
        setWrongPos(wrongPos + 1)
        setPicked(null)
        setSolved(false)
        setShowHint(false)
        setOptionOrder(shuffle(nextQ.options.map((_, i) => i)))
        return
      }
      const correct = wrongQueue.filter((id) => wrongRound[id]).length
      setWrongResult({ module: view.module, correct, total: wrongQueue.length })
      return
    }
    if (view.name === 'quiz') {
      const qs = questionsOfModule(view.module)
      if (view.index + 1 < qs.length) {
        openQuiz(view.module, view.index + 1)
      } else {
        // 岛内末题：找下一道未答题（与空间版 nextUndone 对齐，§7-3），没有则回首页/地图。
        // 本题排除在外（预览下本题未记 progress，避免原地循环）。
        const nextIdx = qs.findIndex((q, i) => i !== view.index && !progress.answered[q.id])
        if (nextIdx >= 0) openQuiz(view.module, nextIdx)
        else setView({ name: 'home' })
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
    // 家长预览模式下不写进度：只显示本次结果，不调 recordPracticeGroup。
    const groupQs = practiceQuestionsOfGroup(view.group)
    const correct = groupQs.filter((q) => practiceRound[q.id]).length
    if (!preview) setPracticeProgress(recordPracticeGroup(view.group, correct))
    setPracticeResult({ group: view.group, correct })
  }

  // ---------- 朗读题干：先读故事，再读问题；再点一次停止 ----------
  // 走新语音模块（云音频优先、系统语音兜底）；文本与原来一致：story + " " + question。
  function toggleSpeak() {
    if (!quizQ || (view.name !== 'quiz' && view.name !== 'practice-quiz' && view.name !== 'ladder-quiz' && view.name !== 'wrong-review')) return
    if (speaking) {
      // 同按钮再点 = 停；“再读选项”/反馈播报中点按 = 停当前、改读题干（设计 §3.2）。
      if (speakSource.current === 'question') {
        stopCurrentSpeech()
        return
      }
      stopCurrentSpeech()
    }
    speakSource.current = 'question'
    setSpeaking(true)
    // 三步引导题：“听一听”读 [story, question, 当前步骤提示]；
    // 答完总数后（solved）引导已收起，仍只读 story + question。
    if (threeStepData && !solved) {
      void speakSegments(
        [quizQ.story, quizQ.question, threeStepData.steps[threeStepIdx].prompt],
        { onEnd: () => setSpeaking(false) },
      )
      return
    }
    void speakVoiceText(`${quizQ.story} ${quizQ.question}`, {
      onEnd: () => setSpeaking(false),
    })
  }

  // 魔法文案朗读：读传入的整句（任务语/题干），再点一次停止；走同一语音链。
  function speakMagicText(text: string) {
    if (!speechSupported) return
    if (speaking) {
      // 同按钮再点 = 停；反馈播报中点按 = 停反馈、改读传入文本（设计 §3.2）。
      if (speakSource.current === 'magic') {
        stopCurrentSpeech()
        return
      }
      stopCurrentSpeech()
    }
    speakSource.current = 'magic'
    setSpeaking(true)
    void speakVoiceText(text, { onEnd: () => setSpeaking(false) })
  }

  // 习惯模块介绍语朗读：模块卡片页的 intro“听一听”按钮用；与“听一听”共享
  // speaking 状态与代际令牌（speakSegments 开头先停当前朗读），只读不写进度。
  function speakHabitIntro(text: string) {
    if (!speechSupported) return
    if (speaking) {
      if (speakSource.current === 'intro') {
        stopCurrentSpeech()
        return
      }
      stopCurrentSpeech()
    }
    speakSource.current = 'intro'
    setSpeaking(true)
    void speakVoiceText(text, { onEnd: () => setSpeaking(false) })
  }

  // “再读选项”（设计 §3）：与“听一听”共享 speaking 状态与代际令牌，同一时间
  // 只播一个流；播报中再点即停；点另一个按钮则停当前、起新的（speakSegments
  // 开头先停掉正在读的）；只读传入的选项段、不写任何进度，家长预览下可用。
  function toggleReadOptions(segments: string[]) {
    if (!speechSupported) return
    if (speaking) {
      // 同按钮再点 = 停；“听一听”/反馈播报中点按 = 停当前、改读选项（设计 §3.2）。
      if (speakSource.current === 'options') {
        stopCurrentSpeech()
        return
      }
      stopCurrentSpeech()
    }
    if (segments.length === 0) return
    speakSource.current = 'options'
    setSpeaking(true)
    void speakSegments(segments, { onEnd: () => setSpeaking(false) })
  }

  // 朗读自动停止：换题、离开做题页时都停；组件卸载时也停
  useEffect(() => {
    stopVoice()
    setSpeaking(false)
    speakSource.current = null
  }, [view.name, quizQ?.id, habitQuizKey])
  useEffect(() => () => stopVoice(), [])

  // 三步引导：换题重置步骤状态（本地 state，不写进度；重练回队尾再出现也重置）。
  useEffect(() => {
    if (view.name !== 'practice-quiz' || !quizQ) return
    const r =
      view.group === 3 || view.group === 4
        ? tryDeriveThreeStep(quizQ, view.group as 3 | 4)
        : null
    setThreeStepIdx(0)
    setThreeStepWrong(false)
    if (threeStepWrongTimer.current !== null) {
      window.clearTimeout(threeStepWrongTimer.current)
      threeStepWrongTimer.current = null
    }
    if (r && 'data' in r) setThreeStepOrder(shuffle(r.data.steps[0].options.map((_, i) => i)))
    else setThreeStepOrder([])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.name, quizQ?.id])

  // 三步引导：进入引导题自动读第 ① 步提示（设计 §5；答对步骤时下一步提示
  // 已在同一 speakSegments 调用里读，不重复）。声明在停读 effect 之后，
  // 同一 commit 里先停旧朗读、再起新朗读，不重叠。
  useEffect(() => {
    if (view.name !== 'practice-quiz' || !quizQ || !speechSupported) return
    const r =
      view.group === 3 || view.group === 4
        ? tryDeriveThreeStep(quizQ, view.group as 3 | 4)
        : null
    if (!r || !('data' in r)) return
    speakSource.current = 'auto'
    setSpeaking(true)
    void speakSegments([r.data.steps[0].prompt], { onEnd: () => setSpeaking(false) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.name, quizQ?.id])

  // 慢慢吃饭：全部食物都吃完才结算（无倒计时，不催快）。
  useEffect(() => {
    if (view.name !== 'habit-quiz' || !raceRunning || raceDone) return
    const item = habitCurrentItem()
    if (item?.race && raceEaten.length >= item.race.foods.length) finishRace()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.name, raceRunning, raceDone, raceEaten])

  // 结算出现时滚动到结算区（390px 下首屏能看到星星与讲解；
  // 结算块有 scroll-margin-top，吸顶进度行不会盖住星星）。
  useEffect(() => {
    if (!raceDone) return
    document.querySelector('[data-testid="habit-race-result"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [raceDone])

  // 魔法庆祝自动朗读：进入庆祝页时读庆祝语 + 奖励语（走现有语音链）；
  // 预览下也读（朗读不写进度）。
  useEffect(() => {
    if (view.name !== 'magic' || magicStage !== 'done' || !speechSupported) return
    const def = MAGIC_MAP[view.magic]
    speakSource.current = 'auto'
    setSpeaking(true)
    void speakSegments([def.celebrate, def.rewardText], { onEnd: () => setSpeaking(false) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.name, magicStage])

  // Web 端键盘操作：1–4 / A–D 选答案，Enter 下一题，H 看提示，← → 换题（仅岛内；练功房/阶梯/错题重练按队列顺序练，不跳题）
  useEffect(() => {
    if ((view.name !== 'quiz' && view.name !== 'practice-quiz' && view.name !== 'ladder-quiz' && view.name !== 'wrong-review') || !quizQ) return
    const onKey = (e: KeyboardEvent) => {
      // 弹框打开时键盘选答案/换题/Enter 全部失效，由弹框自己接管 Esc/Enter=主按钮。
      if (dialogOpen) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      const order =
        optionOrder.length === quizQ.options.length
          ? optionOrder
          : quizQ.options.map((_, i) => i)
      if (!solved && ['1', '2', '3', '4'].includes(k)) {
        const pos = Number(k) - 1
        // 三步引导 ①② 步：键盘选的是步骤选项（不是本题总数选项）
        if (guiding && threeStepData && threeStepIdx < 2) {
          const sopts = threeStepData.steps[threeStepIdx].options
          const sorder =
            threeStepOrder.length === sopts.length ? threeStepOrder : sopts.map((_, i) => i)
          if (pos < sorder.length) pickStepOption(sorder[pos])
        } else if (pos < order.length) pickOption(order[pos])
      } else if (!solved && ['a', 'b', 'c', 'd'].includes(k)) {
        const pos = k.charCodeAt(0) - 97
        if (guiding && threeStepData && threeStepIdx < 2) {
          const sopts = threeStepData.steps[threeStepIdx].options
          const sorder =
            threeStepOrder.length === sopts.length ? threeStepOrder : sopts.map((_, i) => i)
          if (pos < sorder.length) pickStepOption(sorder[pos])
        } else if (pos < order.length) pickOption(order[pos])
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
  }, [view, quizQ, optionOrder, solved, showHint, guiding, threeStepData, threeStepIdx, threeStepOrder, dialogOpen])

  // ---------- 首页：升级之路 → 勋章墙 → 探险地图（设计稿 §7 顺序） ----------
  if (view.name === 'home') {
    const station = nextStation()
    const nextLevelId = nextLadderLevel(ladder)
    const nextLevel = nextLevelId ? LADDER_LEVEL_MAP[nextLevelId] : null
    const earnedMedals = medalCount(ladder)
    const upcomingMedal = nextMedal(ladder)
    const renderLadderNode = (levelId: string) => {
      const def = LADDER_LEVEL_MAP[levelId]
      const passed = levelPassed(ladder, levelId)
      const unlocked = levelUnlocked(ladder, levelId, preview)
      const reason = levelLockReason(ladder, levelId)
      const pool = poolIdsOfLevel(levelId)
      const trainedN = levelTrainingCount(ladder, levelId)
      const trainedDone = levelTrainingDone(ladder, levelId)
      const due = passed && reviewDue(ladder, levelId)
      const status = passed ? 'passed' : unlocked ? 'current' : 'locked'
      const quiz = ladder.quizzes[levelId]
      return (
        <button
          key={levelId}
          type="button"
          className={'ladder-node ladder-' + status}
          data-testid="ladder-node"
          data-level={levelId}
          data-status={status}
          disabled={status === 'locked' && !preview}
          onClick={() => {
            if (passed) {
              setView({ name: 'medals' })
              return
            }
            if (!unlocked) return
            if (due) openLadder(levelId, 'review')
            else if (trainedDone) openLadder(levelId, 'quiz')
            else openLadder(levelId, 'train')
          }}
        >
          <span className="ladder-node-label">{def.label}</span>
          <span className="ladder-node-name">{def.name}</span>
          <span className="ladder-node-state">
            {passed
              ? `✅ 已获得${MEDALS.find((m) => m.id === def.medalId)?.name ?? ''}`
              : status === 'locked'
                ? `🔒 ${reason ?? '未解锁'}`
                : due
                  ? '🔁 小复查到了'
                  : trainedDone
                    ? `▶ 测验（最高分 ${quiz?.best ?? 0}/10）`
                    : pool.length === 0
                      ? '题目准备中'
                      : `▶ 训练 ${trainedN}/${pool.length}`}
          </span>
          <span className="ladder-node-progress">
            {passed
              ? `测验最高分 ${quiz?.best ?? 0}/10${due ? ' · 待复查' : ''}`
              : pool.length === 0
                ? '补题准备中'
                : `训练 ${trainedN}/${pool.length} · ${quiz ? `测验最高分 ${quiz.best}/10` : '测验未考'}`}
          </span>
        </button>
      )
    }
    return (
      <div className="app">
        <TopNav onNav={setView} stars={totalStars} correct={correctCount} />
        <PreviewBanner preview={preview} />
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

        <h2 className="section-title">🛤️ 升级之路</h2>
        <div className="card ladder-card" data-testid="ladder-section">
          {nextLevel ? (
            <p className="ladder-next">
              下一关：{nextLevel.label} {nextLevel.name}
              <button
                className="primary"
                data-testid="ladder-next-go"
                onClick={() =>
                  openLadder(
                    nextLevel.id,
                    levelTrainingDone(ladder, nextLevel.id) ? 'quiz' : 'train',
                  )
                }
              >
                直达 ▶
              </button>
            </p>
          ) : (
            <p className="ladder-next">🎉 加法、减法两条路都走完啦！L11 混合应用即将开放。</p>
          )}
          <p className="muted">先训练（每题至少练 1 次），再测验（10 道答对 8 道过关），加法、减法两条路分开走。</p>
          <div className="ladder-start">{renderLadderNode('L1')}</div>
          <div className="ladder-lines">
            <div className="ladder-line ladder-add">
              <h3>➕ 加法路</h3>
              {ADD_LINE.filter((id) => id !== 'L1').map(renderLadderNode)}
            </div>
            <div className="ladder-line ladder-sub">
              <h3>➖ 减法路</h3>
              {SUB_LINE.filter((id) => id !== 'L1').map(renderLadderNode)}
            </div>
          </div>
          <div className="ladder-end">
            <span className="ladder-node ladder-locked" data-testid="ladder-node" data-level="L11" data-status="locked">
              <span className="ladder-node-label">L11</span>
              <span className="ladder-node-name">100 以内加减混合应用</span>
              <span className="ladder-node-state">🔒 即将开放</span>
              <span className="ladder-node-progress">通过 L10加与 L10减测验后开放</span>
            </span>
          </div>
        </div>

        <button className="card medal-strip" data-testid="medal-strip" onClick={() => setView({ name: 'medals' })}>
          <span className="medal-strip-count">🏅 勋章 {earnedMedals}/16</span>
          <span className="medal-strip-next">
            {upcomingMedal
              ? `下一枚：${upcomingMedal.name}，通过 ${upcomingMedal.levelId ? LADDER_LEVEL_MAP[upcomingMedal.levelId].label + '测验' : '前置关卡测验'}获得`
              : '16 枚勋章全部集齐啦！'}
          </span>
          <span className="medal-strip-go">勋章墙 →</span>
        </button>

        {/* 数字魔法关卡 + 魔法宝盒（勋章墙附近；首页三段顺序不变：升级之路 → 勋章墙 → 探险地图）。
            宝盒从一开始就可见（初始为空）；魔法关卡只在对应里程碑拿到后出现。 */}
        <h2 className="section-title">✨ 数字魔法关卡</h2>
        <div className="card magic-box-card" data-testid="magic-box">
          <h2>✨ {MAGIC_COPY['magic-box-title']}</h2>
          <p className="big-line">
            魔法奖励 <b data-testid="magic-box-count">{magicCount(ladder)}</b>/3 枚
          </p>
          {magicCount(ladder) === 0 && <p className="muted">{MAGIC_COPY['magic-box-empty']}</p>}
          {magicCount(ladder) === 3 && <p className="muted">{MAGIC_COPY['magic-box-complete']}</p>}
          <div className="magic-slots">
            {MAGIC_LEVELS.map((m) => {
              const earned = magicEarned(ladder, m.id)
              return (
                <div
                  key={m.id}
                  className={'magic-slot' + (earned ? ' earned' : '')}
                  data-testid="magic-slot"
                  data-magic={m.id}
                  data-state={earned ? 'earned' : 'locked'}
                >
                  <MedalIcon shape={m.reward.shape} color={m.reward.color} earned={earned} magic={m.reward.id === 'R-MAGIC3'} />
                  <div className="magic-slot-name">{m.reward.emoji} {m.reward.name}</div>
                  <div className="magic-slot-state">
                    {earned
                      ? `✅ 获得于 ${fmtDate(ladder.magic[m.id])}`
                      : `🔒 通过${m.name}获得`}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        {MAGIC_LEVELS.filter((m) => magicUnlocked(ladder, m.id, preview)).map((m) => {
          const earned = magicEarned(ladder, m.id)
          return (
            <div
              key={m.id}
              className="card magic-entry"
              data-testid="magic-entry"
              data-magic={m.id}
              data-state={earned ? 'done' : 'available'}
            >
              <div className="magic-entry-title">🪄 {m.name}</div>
              <p className="muted">
                拿到「{m.milestoneName}」后出现 · {m.reviewText} · 通过奖励：{m.reward.emoji} {m.reward.name}
              </p>
              {earned && <p className="muted">✅ 已完成 · {m.reward.name}已收进宝盒</p>}
              <button className="primary" data-testid="magic-entry-go" data-magic={m.id} onClick={() => openMagic(m.id)}>
                {earned ? '再玩一次 ▶' : '进入魔法关卡 ▶'}
              </button>
            </div>
          )
        })}

        {/* 生活习惯小岛：5 模块卡片预览 + 进入按钮；进度行与家长报告同口径。 */}
        <h2 className="section-title">🌱 {HABIT_COPY['habits-title']}</h2>
        <div className="card" data-testid="habits-section">
          <HabitArtStyles />
          <p>{HABIT_COPY['habits-entry']}</p>
          <p className="muted">{HABIT_COPY['habits-desc']}</p>
          <p className="big-line" data-testid="habits-progress">
            模块完成 <b>{habitCompletedModules(habits)}</b>/5 · 勋章 <b>{habitMedalCount(habits)}</b>/5 · 已答 <b>{Object.keys(habits.answered).length}</b>/50
          </p>
          <div className="module-grid">
            {HABIT_MODULES.map((m) => {
              const done = habitModuleAnsweredCount(habits, m.id)
              const earned = habitMedalEarned(habits, m.id)
              return (
                <button
                  key={m.id}
                  className="module-card"
                  style={{ borderTopColor: m.color }}
                  data-testid="habit-module-card"
                  data-module={m.id}
                  onClick={() => openHabitModule(m.id)}
                >
                  <HabitImage
                    file={habitModuleImage(m.id)}
                    alt={m.name}
                    className="habit-module-img"
                    fallback={<div className="module-emoji">{m.emoji}</div>}
                  />
                  <div className="module-name">{m.name}</div>
                  <div className="module-desc">{m.desc}</div>
                  <div className="module-progress">
                    <span>
                      {done}/10 题
                    </span>
                    <span>{earned ? `✅ ${m.medal.name}` : '▶ 开始'}</span>
                  </div>
                  <div className="mini-bar">
                    <div style={{ width: `${(done / 10) * 100}%`, background: m.color }} />
                  </div>
                </button>
              )
            })}
          </div>
          <button className="primary" data-testid="habits-enter" onClick={() => setView({ name: 'habits' })}>
            进入生活习惯小岛 ▶
          </button>
        </div>

        <h2 className="section-title">🗺️ 探险地图 · 10 个岛屿</h2>
        {lockNotice && (
          <div className="card lock-notice" data-testid="lock-notice">
            <p>🔒 {lockNotice.text}</p>
            <button className="primary" data-testid="lock-notice-go" onClick={() => { const a = lockNotice.action; setLockNotice(null); a() }}>
              {lockNotice.actionLabel} ▶
            </button>
            <button className="chip-btn" onClick={() => setLockNotice(null)}>知道了</button>
          </div>
        )}
        <div className="module-grid">
          {MODULES.map((m) => {
            const qs = questionsOfModule(m.id)
            const done = qs.filter((q) => progress.answered[q.id]).length
            const stars = qs.reduce((s, q) => s + (progress.stars[q.id] ?? 0), 0)
            const unlocked = islandUnlocked(m.id)
            const wrongIds = islandWrongIds(m.id)
            const isCurrent = unlocked && done < qs.length
            return (
              <div
                key={m.id}
                className={'module-card-wrap' + (unlocked ? '' : ' locked') + (isCurrent ? ' current' : '')}
              >
                <button
                  className="module-card"
                  style={{ borderTopColor: m.color }}
                  data-testid="island-card"
                  data-module={m.id}
                  data-locked={unlocked ? 'false' : 'true'}
                  onClick={() => {
                    if (!unlocked) {
                      const reason = islandLockReason(m.id)
                      if (!practiceAllDone) {
                        setLockNotice({ text: reason, actionLabel: '去练功房', action: () => setView({ name: 'practice' }) })
                      } else {
                        const prevModule = m.id - 1
                        setLockNotice({
                          text: reason,
                          actionLabel: `去做 M${String(prevModule).padStart(2, '0')}`,
                          action: () => {
                            const pqs = questionsOfModule(prevModule)
                            openQuiz(prevModule, pqs.findIndex((q) => !progress.answered[q.id]) === -1 ? 0 : pqs.findIndex((q) => !progress.answered[q.id]))
                          },
                        })
                      }
                      return
                    }
                    openQuiz(m.id, qs.findIndex((q) => !progress.answered[q.id]) === -1 ? 0 : qs.findIndex((q) => !progress.answered[q.id]))
                  }}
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
                  {!unlocked && <span className="module-lock">🔒 {islandLockReason(m.id)}</span>}
                  {unlocked && isCurrent && <span className="module-current">下一站 ▶</span>}
                  {preview && <span className="module-preview">预览</span>}
                  {m.id === 9 && practiceAllDone && (
                    <span className="module-hint">✅ 方法已练，直接进岛。</span>
                  )}
                  {m.id === 9 && !practiceAllDone && (
                    <span
                      className="module-hint"
                      onClick={(e) => {
                        e.stopPropagation()
                        setView({ name: 'practice' })
                      }}
                    >
                      进岛前建议先练方法：凑十法、破十法
                    </span>
                  )}
                  <div className="mini-bar">
                    <div style={{ width: `${(done / qs.length) * 100}%`, background: m.color }} />
                  </div>
                </button>
                {wrongIds.length > 0 && unlocked && (
                  <button
                    className="chip-btn wrong-review-btn"
                    data-testid="wrong-review-btn"
                    data-module={m.id}
                    onClick={() => openWrongReview(m.id)}
                  >
                    🔁 错题重练（{wrongIds.length} 题）
                  </button>
                )}
              </div>
            )
          })}
        </div>

        <div className="card today-card">
          <h2>📌 今日任务</h2>
          {station ? (
            station.kind === 'practice' ? (
              <>
                <p className="muted">
                  下一站：🔧 练功房 · 第 {station.group} 组 {PRACTICE_GROUPS[station.group - 1].name}（先练方法，再进岛）
                </p>
                {/* 按钮文案保持“开始探险 ▶”不变（目标按锁顺序指向练功房，见 §7）：
                    旧回归 check-nav-settings ⑥a 靠此文案进答题页，改文案会误伤回归。 */}
                <button className="primary" onClick={() => openPracticeGroup(station.group)}>
                  开始探险 ▶
                </button>
              </>
            ) : (
              <>
                <p className="muted">
                  下一站：{MODULES[station.module - 1].emoji} {MODULES[station.module - 1].name} · 第{' '}
                  {station.index + 1} 题
                </p>
                <button className="primary" onClick={() => openQuiz(station.module, station.index)}>
                  开始探险 ▶
                </button>
              </>
            )
          ) : (
            <p className="muted">🎉 400 道题全部完成啦！你是真正的数字探险家！可以再玩一遍，集满星星哦。</p>
          )}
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

  // ---------- 勋章墙整页 ----------
  if (view.name === 'medals') {
    const medalCard = (medal: MedalDef) => {
      const earnedAt = ladder.medals[medal.id]
      const earned = !!earnedAt
      const levelId = medal.levelId
      const levelDef = levelId ? LADDER_LEVEL_MAP[levelId] : null
      const dimmed = !!(
        levelId &&
        earned &&
        ladder.reviews[levelId]?.dimmed
      )
      const due = !!(levelId && earned && reviewDue(ladder, levelId))
      const trainedN = levelId ? levelTrainingCount(ladder, levelId) : 0
      const poolN = levelId ? poolIdsOfLevel(levelId).length : 0
      const quiz = levelId ? ladder.quizzes[levelId] : undefined
      const requiresPassed = (medal.requires ?? []).filter((p) => levelPassed(ladder, p)).length
      const condition = medal.comingSoon
        ? 'L11 即将开放'
        : levelId
          ? `通过 ${levelDef?.label}测验获得`
          : `通过 ${(medal.requires ?? []).join('与')}测验获得`
      return (
        <div
          key={medal.id}
          className={'medal-card' + (earned ? ' earned' : '') + (dimmed ? ' dimmed' : '')}
          data-testid="medal-card"
          data-medal={medal.id}
          data-state={earned ? (dimmed ? 'dimmed' : 'earned') : 'locked'}
        >
          <MedalIcon shape={medal.shape} color={medal.color} earned={earned} dimmed={dimmed} />
          <div className="medal-name">{medal.name}</div>
          <div className="medal-state">
            {earned
              ? dimmed
                ? `待复习 · 获得于 ${fmtDate(earnedAt)}`
                : `✅ 获得于 ${fmtDate(earnedAt)}${due ? ' · 小复查到了' : ''}`
              : medal.comingSoon
                ? `🔒 ${condition}`
                : levelId
                  ? `🔒 ${condition}（训练 ${trainedN}/${poolN}${quiz ? ` · 测验最高分 ${quiz.best}/10` : ' · 测验未考'}）`
                  : `🔒 ${condition}（已通过 ${requiresPassed}/${(medal.requires ?? []).length} 关）`}
          </div>
          {earned && due && levelId && (
            <button className="chip-btn" data-testid="medal-review-btn" data-level={levelId} onClick={() => openLadder(levelId, 'review')}>
              🔁 开始小复查（5 题）
            </button>
          )}
          {!earned && levelId && levelUnlocked(ladder, levelId, preview) && !medal.comingSoon && (
            <button className="chip-btn" data-testid="medal-go-btn" data-level={levelId} onClick={() => openLadder(levelId, levelTrainingDone(ladder, levelId) ? 'quiz' : 'train')}>
              去练 {levelDef?.label} ▶
            </button>
          )}
        </div>
      )
    }
    return (
      <div className="app">
        <TopNav onNav={setView} stars={totalStars} correct={correctCount} />
        <PreviewBanner preview={preview} />
        <header className="page-header">
          <button className="back" onClick={() => setView({ name: 'home' })}>
            ← 回首页
          </button>
          <h1>🏅 勋章墙</h1>
          <p className="muted">已获得 {medalCount(ladder)}/16 枚 · 加法星形、减法月亮/宝石形 · 七天小复查没过只变暗，不收回。</p>
        </header>
        <h2 className="section-title">➕ 加法路</h2>
        <div className="medal-grid">
          {MEDALS.filter((m) => m.line === 'add' || (m.line === 'base' && m.id === 'M-L1')).map(medalCard)}
        </div>
        <h2 className="section-title">➖ 减法路</h2>
        <div className="medal-grid">
          {MEDALS.filter((m) => m.line === 'sub').map(medalCard)}
        </div>
        <h2 className="section-title">🎯 混合应用</h2>
        <div className="medal-grid">{MEDALS.filter((m) => m.id === 'M-L11').map(medalCard)}</div>
        <h2 className="section-title">🏆 里程碑</h2>
        <div className="medal-grid medal-milestones">
          {MEDALS.filter((m) => m.line === 'milestone').map(medalCard)}
        </div>
      </div>
    )
  }

  // ---------- 练功房：五组列表（可任意点选、跳组） ----------
  if (view.name === 'practice') {
    return (
      <div className="app">
        <TopNav onNav={setView} stars={totalStars} correct={correctCount} />
        <PreviewBanner preview={preview} />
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
            // 示范分解图：该组第 1 题做标准例题，只画第 ① 步拆法树（mode="split"：
            // 不画汇合、不标答案），首页不再提前泄漏完整推导与答案；推导失败则不渲染、不报错。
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
                    <BondDiagram data={demoDiagram} color={g.color} label="示范：拆法" mode="split" />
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
        <PreviewBanner preview={preview} />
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

        <section>
          <h2 className="section-title">家长</h2>
          <ParentSettings
            preview={preview}
            onPreviewChange={(on) => {
              setParentPreview(on)
              setPreview(on)
            }}
            onClear={() => {
              clearLocalLearningProgress()
              setProgress(loadProgress())
              setPracticeProgress(loadPracticeProgress())
              setLadder(loadLadderState())
              setHabits(loadHabitsState())
              setHabitSession({})
              setPreview(false)
              setView({ name: 'home' })
            }}
          />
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
        <PreviewBanner preview={preview} />
        <header className="page-header">
          <button className="back" onClick={() => setView({ name: 'home' })}>
            ← 回首页
          </button>
          <h1>👨‍👩‍👧 家长报告</h1>
          <p className="muted">数据只保存在本机（localStorage），不上传姓名、照片等个人信息。</p>
        </header>

        <div className="card">
          <h2>🛤️ 升级之路</h2>
          <p className="big-line">
            勋章 <b>{medalCount(ladder)}</b>/16 枚 · 通过测验 <b>{LADDER_LEVELS.filter((l) => !l.comingSoon && levelPassed(ladder, l.id)).length}</b>/13 关
          </p>
          {LADDER_LEVELS.filter((l) => !l.comingSoon).map((l) => {
            const passed = levelPassed(ladder, l.id)
            const quiz = ladder.quizzes[l.id]
            const due = passed && reviewDue(ladder, l.id)
            return (
              <div key={l.id} className="rate-row">
                <span className="rate-name">
                  {l.label} {l.name}
                </span>
                <span className="rate-num">
                  {passed ? `✅ 已通过（最高分 ${quiz?.best ?? 0}/10）${due ? ' · 🔁 小复查到了' : ''}` : quiz ? `测验最高分 ${quiz.best}/10` : '未考'}
                </span>
              </div>
            )
          })}
          <button className="parent-link" onClick={() => setView({ name: 'medals' })}>
            🏅 看勋章墙 →
          </button>
        </div>

        <div className="card" data-testid="parent-magic-box">
          <h2>✨ {MAGIC_COPY['magic-box-title']}</h2>
          <p className="big-line">
            魔法奖励 <b>{magicCount(ladder)}</b>/3 枚
          </p>
          {MAGIC_LEVELS.map((m) => {
            const earned = magicEarned(ladder, m.id)
            return (
              <div key={m.id} className="rate-row">
                <span className="parent-magic-icon">
                  <MedalIcon shape={m.reward.shape} color={m.reward.color} earned={earned} magic={m.reward.id === 'R-MAGIC3'} />
                </span>
                <span className="rate-name">
                  {m.reward.emoji} {m.reward.name}
                </span>
                <span className="rate-num" style={{ width: 'auto', flex: 1, textAlign: 'left' }}>
                  {earned
                    ? `✅ 获得于 ${fmtDate(ladder.magic[m.id])}`
                    : `未获得（通过${m.name}获得，需先拿到「${m.milestoneName}」）`}
                </span>
              </div>
            )
          })}
          <p className="muted">魔法关卡是庆祝检查点，复习已通过关卡的 3 道原题，不卡下一级阶梯；家长预览不发奖励。</p>
        </div>

        <div className="card" data-testid="parent-habits">
          <h2>🌱 {HABIT_COPY['habits-title']}</h2>
          <p className="big-line" data-testid="parent-habits-line">
            <span style={{ whiteSpace: 'nowrap' }}>模块完成 <b>{habitCompletedModules(habits)}</b>/5</span> · <span style={{ whiteSpace: 'nowrap' }}>勋章 <b>{habitMedalCount(habits)}</b>/5</span> · <span style={{ whiteSpace: 'nowrap' }}>已答 <b>{Object.keys(habits.answered).length}</b>/50</span>
          </p>
          {HABIT_MODULES.map((m) => {
            const done = habitModuleAnsweredCount(habits, m.id)
            const earned = habitMedalEarned(habits, m.id)
            return (
              <div key={m.id} className="rate-row">
                <span className="rate-name">
                  {m.emoji} {m.name}
                </span>
                <div className="rate-bar">
                  <div style={{ width: `${(done / 10) * 100}%`, background: m.color }} />
                </div>
                <span className="rate-num">
                  {done}/10 · {earned ? `✅ ${m.medal.name}` : '勋章未获得'}
                </span>
              </div>
            )
          })}
          <p className="muted">生活习惯小岛进度只保存在本机，不计入 400 题；家长预览不写进度、不发勋章。</p>
        </div>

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
        <div className="no-print">
          <PreviewBanner preview={preview} />
        </div>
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

  // ---------- 生活习惯小岛：5 模块卡片页 ----------
  if (view.name === 'habits') {
    return (
      <div className="app">
        <TopNav onNav={setView} stars={totalStars} correct={correctCount} />
        <PreviewBanner preview={preview} />
        <HabitArtStyles />
        <header className="page-header">
          <button className="back" onClick={() => setView({ name: 'home' })}>
            ← 回首页
          </button>
          <h1>🌱 {HABIT_COPY['habits-title']}</h1>
          <p className="muted">{HABIT_COPY['habits-entry']}</p>
          <p className="muted">{HABIT_COPY['habits-desc']}</p>
        </header>
        <div className="card" data-testid="habit-box">
          <h2>🌱 {HABIT_COPY['habit-box-title']}</h2>
          <HabitImage
            file={HABIT_BOX_IMAGE}
            alt={HABIT_COPY['habit-box-title']}
            className="habit-box-img"
            fallback={null}
          />
          <p className="big-line">
            习惯勋章 <b data-testid="habit-box-count">{habitMedalCount(habits)}</b>/5 枚
          </p>
          {habitMedalCount(habits) === 0 && <p className="muted">{HABIT_COPY['habit-box-empty']}</p>}
          {habitMedalCount(habits) === 5 && <p className="muted">{HABIT_COPY['habit-box-complete']}</p>}
          <div className="magic-slots">
            {HABIT_MODULES.map((m) => {
              const earned = habitMedalEarned(habits, m.id)
              return (
                <div
                  key={m.id}
                  className={'magic-slot' + (earned ? ' earned' : '')}
                  data-testid="habit-slot"
                  data-module={m.id}
                  data-state={earned ? 'earned' : 'unearned'}
                >
                  <div className="magic-slot-name">
                    <HabitImage
                      file={habitMedalImage(m.id)}
                      alt={m.medal.name}
                      className="habit-medal-img"
                      fallback={<span>{m.medal.emoji}</span>}
                    />{' '}
                    {m.medal.name}
                  </div>
                  <div className="magic-slot-state">
                    {earned
                      ? `✅ 获得于 ${fmtDate(habits.medals[m.medal.id])}`
                      : `🔒 做完${m.name}获得`}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <p className="big-line" data-testid="habits-progress">
          模块完成 <b>{habitCompletedModules(habits)}</b>/5 · 勋章 <b>{habitMedalCount(habits)}</b>/5 · 已答 <b>{Object.keys(habits.answered).length}</b>/50
        </p>
        {HABIT_MODULES.map((m) => {
          const items = itemsOfModule(m.id)
          const done = habitModuleAnsweredCount(habits, m.id)
          const earned = habitMedalEarned(habits, m.id)
          return (
            <div
              key={m.id}
              className="card"
              data-testid="habit-module-card"
              data-module={m.id}
              style={{ borderTop: `4px solid ${m.color}` }}
            >
              <HabitImage
                file={habitModuleImage(m.id)}
                alt={m.name}
                className="habit-module-img"
                fallback={<div className="module-emoji">{m.emoji}</div>}
              />
              <h2>{m.name}</h2>
              <p className="muted">{m.intro}</p>
              {speechSupported && (
                <button
                  type="button"
                  className={'speak-btn' + (speaking ? ' speaking' : '')}
                  data-testid="habit-module-intro-speak"
                  data-module={m.id}
                  onClick={() => speakHabitIntro(m.intro)}
                  aria-label={speaking ? '停止朗读' : '朗读模块介绍'}
                  aria-pressed={speaking}
                >
                  {speaking ? '⏹️ 停一停' : '🔊 听一听'}
                </button>
              )}
              <p className="big-line">
                已答 {done}/10 题{earned ? ` · ✅ ${m.medal.name}` : ''}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {(() => {
                  // 沉底分区（§1.1.1）：未答在前、已答在后，各保原序；第一道未答题
                  // 加 ▶ 下一道标记，已答题弱色；openHabitQuiz 仍用原题号进题。
                  const ordered = habitOrderedItems[m.id] ?? items
                  const firstTodo = ordered.find((x) => !habitAnsweredHere(x.id))
                  return ordered.map((it) => {
                    const idx = items.indexOf(it)
                    const answered = habitAnsweredHere(it.id)
                    return (
                      <button
                        key={it.id}
                        className={'chip-btn' + (answered ? ' done' : '')}
                        data-testid="habit-item-go"
                        data-item={it.id}
                        onClick={() => openHabitQuiz(m.id, idx)}
                      >
                        {it.id === firstTodo?.id ? '▶ 下一道 ' : ''}
                        {answered ? '✅' : '○'} {it.title}
                      </button>
                    )
                  })
                })()}
              </div>
              <button
                className="primary"
                data-testid="habit-module-go"
                data-module={m.id}
                onClick={() => openHabitModule(m.id)}
                style={{ marginTop: 12 }}
              >
                进入{m.name} ▶
              </button>
            </div>
          )
        })}
      </div>
    )
  }

  // ---------- 生活习惯小岛：做题页（按 kind 渲染；不进顶部导航） ----------
  if (view.name === 'habit-quiz') {
    const hItems = itemsOfModule(view.module)
    const hItem = hItems[Math.min(view.index, hItems.length - 1)]
    const hMod = HABIT_MODULES.find((m) => m.id === view.module) ?? HABIT_MODULES[0]
    const hStepIdx = hItem.kind === 'plate' ? habitStep : 0
    const hStep = hItem.steps[hStepIdx]
    const hChoiceOrder =
      habitChoiceOrder.length === hStep.options.length
        ? habitChoiceOrder
        : hStep.options.map((_, i) => i)
    const hMatchLeftOrder =
      habitMatchLeftOrder.length === 3 ? habitMatchLeftOrder : [0, 1, 2]
    const hMatchRightOrder =
      habitMatchRightOrder.length === 3 ? habitMatchRightOrder : [3, 4, 5]
    const hSortOrder =
      habitSortOrder.length === hItem.steps[0].options.length
        ? habitSortOrder
        : hItem.steps[0].options.map((_, i) => i)
    // “再读选项”段表（设计 §3.3）：按屏幕显示顺序；choice/plate 读当前步选项，
    // match 左列上→下再右列上→下共 6 段，sort 读排序区当前从上到下的选项；
    // race 无固定选项列，不设此按钮（渲染处按 kind 排除）。
    const hReadOptionSegments =
      hItem.kind === 'match'
        ? readOptionSegments(
            [...hMatchLeftOrder, ...hMatchRightOrder].map((orig) => hItem.steps[0].options[orig]),
          )
        : hItem.kind === 'sort'
          ? readOptionSegments(hSortOrder.map((origIdx) => hItem.steps[0].options[origIdx]))
          : readOptionSegments(hChoiceOrder.map((optIdx) => hStep.options[optIdx]))
    const hIsLast = view.index + 1 >= hItems.length
    // 弹框主按钮文案：还有未答题 → 下一题；本模块已答完 → 回生活习惯小岛。
    const hHasNext = hItems.some((it) => !habitAnsweredHere(it.id))
    const hPlateSlots: (string | null)[] =
      hItem.kind === 'plate'
        ? hItem.steps.map((s, i) =>
            habitPlateChoices[i] !== undefined ? s.options[habitPlateChoices[i]] : null,
          )
        : []
    const hSolvedStep = hItem.kind === 'plate' ? hItem.steps[hItem.steps.length - 1] : hItem.steps[0]
    // sort 正确顺序的步骤图（只作轮播展示，不参与答案判定）；
    // H3-02 穿衣两步：内衣 → 外套（正确顺序整图见正确选项的 act-ok-dress-order.webp）。
    const hSortCorrectSteps =
      hItem.kind === 'sort'
        ? (hItem.steps[0].answer as number[]).map((oi) => ({
            label: hItem.steps[0].options[oi],
            files: habitOptionImages(hItem.steps[0].options[oi]),
          }))
        : []
    const hDressSteps =
      hItem.id === 'H3-02'
        ? [
            { label: '先穿内衣', files: [HABIT_DRESS_STEPS[0]] },
            { label: '再穿外套', files: [HABIT_DRESS_STEPS[1]] },
          ]
        : []
    return (
      <div className="app">
        <PreviewBanner preview={preview} />
        <HabitArtStyles />
        <header className="quiz-header">
          <button className="back" onClick={() => setView({ name: 'habits' })}>
            ← 生活习惯小岛
          </button>
          <span className="quiz-progress">
            🌱 {hMod.name} · 第 {view.index + 1}/{hItems.length} 题
          </span>
        </header>
        <div className="quiz-dots">
          {hItems.map((it, i) => (
            <span
              key={it.id}
              className={'quiz-dot' + (i === view.index ? ' current' : '') + (habitAnsweredHere(it.id) ? ' done' : '')}
            />
          ))}
        </div>
        <div className="card quiz-card" data-testid="habit-quiz" data-item={hItem.id} data-kind={hItem.kind} tabIndex={-1}>
          <h2 className="quiz-title">{hItem.title}</h2>
          {speechSupported && (
            <div className="speak-row">
              <button
                type="button"
                className={'speak-btn' + (speaking ? ' speaking' : '')}
                data-testid="habit-speak"
                onClick={habitSpeakQuestion}
                aria-label={speaking ? '停止朗读' : '朗读题目'}
                aria-pressed={speaking}
              >
                {speaking ? '⏹️ 停一停' : '🔊 听一听'}
              </button>
              {hItem.kind !== 'race' && (
                <button
                  type="button"
                  className={'speak-btn' + (speaking ? ' speaking' : '')}
                  data-testid="read-options"
                  onClick={() => toggleReadOptions(hReadOptionSegments)}
                  aria-label={speaking ? '停止朗读' : '再读选项'}
                  aria-pressed={speaking}
                >
                  {speaking ? '⏹️ 停一停' : '🔊 再读选项'}
                </button>
              )}
            </div>
          )}
          <p className="quiz-story">{hItem.scenario}</p>
          <HabitSceneImage itemId={hItem.id} visual={hItem.visual} alt={hItem.title} />
          <p className="quiz-question">{hStep.question}</p>
          {hItem.kind === 'match' && (
            <p className="muted" data-testid="habit-match-how">
              {HABIT_COPY['habit-match-how']}
            </p>
          )}

          {(hItem.kind === 'choice' || hItem.kind === 'plate') && (
            <>
              {hItem.kind === 'plate' && <HabitPlateVisual slots={hPlateSlots} />}
              <div className="options">
                {hChoiceOrder.map((optIdx) => {
                  const isAnswer = optIdx === hStep.answer
                  const isPicked = habitPicked === optIdx
                  let cls = 'option'
                  if (habitSolved && isAnswer) cls += ' correct'
                  else if (isPicked && !isAnswer) cls += ' wrong'
                  return (
                    <button
                      key={optIdx}
                      className={cls + ' habit-option-with-img'}
                      data-testid="habit-option"
                      data-option-index={optIdx}
                      disabled={habitSolved}
                      onClick={() => habitPickChoice(optIdx)}
                    >
                      <HabitOptionImages label={hStep.options[optIdx]} />
                      <span className="habit-option-label">{hStep.options[optIdx]}</span>
                    </button>
                  )
                })}
              </div>
              {hItem.id === 'H3-02' && <HabitStepCarousel steps={hDressSteps} />}
            </>
          )}

          {hItem.kind === 'match' && (
            <div className="habit-match-wrap" ref={matchWrapRef}>
              <svg className="habit-match-lines" data-testid="habit-match-lines" aria-hidden="true">
                {habitMatchLines.map((ln, i) => {
                  const mx = (ln.x1 + ln.x2) / 2
                  const my = (ln.y1 + ln.y2) / 2
                  return ln.ok ? (
                    <g key={`ok-${i}`} data-testid="habit-match-line-ok">
                      <line x1={ln.x1} y1={ln.y1} x2={ln.x2} y2={ln.y2} stroke="#2b8a3e" strokeWidth={4} strokeLinecap="round" />
                      <circle cx={ln.x1} cy={ln.y1} r={5} fill="#2b8a3e" />
                      <circle cx={ln.x2} cy={ln.y2} r={5} fill="#2b8a3e" />
                    </g>
                  ) : (
                    <g key={`bad-${i}`} data-testid="habit-match-line-bad">
                      <line x1={ln.x1} y1={ln.y1} x2={ln.x2} y2={ln.y2} stroke="#e03131" strokeWidth={4} strokeLinecap="round" />
                      <circle cx={mx} cy={my} r={11} fill="#fff" stroke="#e03131" strokeWidth={2} />
                      <g data-testid="habit-match-line-x" stroke="#e03131" strokeWidth={3.5} strokeLinecap="round">
                        <line x1={mx - 5} y1={my - 5} x2={mx + 5} y2={my + 5} />
                        <line x1={mx + 5} y1={my - 5} x2={mx - 5} y2={my + 5} />
                      </g>
                    </g>
                  )
                })}
              </svg>
              <div className="habit-match-cols">
                {(['left', 'right'] as const).map((side) => (
                  <div key={side} className="habit-match-col" data-testid={`habit-match-col-${side}`}>
                    {(side === 'left' ? hMatchLeftOrder : hMatchRightOrder).map((orig) => {
                      const matched = habitMatchPairs.some((p) => p.left === orig || p.right === orig)
                      const selected = habitMatchSel?.side === side && habitMatchSel.orig === orig
                      let cls = 'option'
                      if (matched) cls += ' correct'
                      else if (selected) cls += ' sel'
                      return (
                        <button
                          key={orig}
                          ref={(el) => {
                            matchCardRefs.current[orig] = el
                          }}
                          className={cls + ' habit-option-with-img'}
                          data-testid="habit-match-card"
                          data-card={orig}
                          data-side={side}
                          data-matched={matched ? 'true' : 'false'}
                          disabled={habitSolved || matched}
                          onClick={() => habitPickMatch(side, orig)}
                        >
                          <HabitOptionImages label={hItem.steps[0].options[orig]} />
                          <span className="habit-option-label">
                            {matched ? '✅ ' : ''}
                            {hItem.steps[0].options[orig]}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {hItem.kind === 'sort' && (
            <>
              <div className="options">
                {hSortOrder.map((origIdx, displayPos) => {
                  const pickNo = habitSortPicked.indexOf(displayPos)
                  const picked = pickNo >= 0
                  return (
                    <button
                      key={displayPos}
                      className={'option habit-option-with-img' + (picked ? ' dim' : '')}
                      data-testid="habit-sort-card"
                      data-card={displayPos}
                      data-picked={picked ? 'true' : 'false'}
                      disabled={habitSolved || picked}
                      onClick={() => habitPickSort(displayPos)}
                    >
                      <HabitOptionImages label={hItem.steps[0].options[origIdx]} />
                      <span className="habit-option-label">
                        {picked ? `${pickNo + 1}. ` : ''}
                        {hItem.steps[0].options[origIdx]}
                      </span>
                    </button>
                  )
                })}
              </div>
              <div className="habit-sort-slots" data-testid="habit-sort-slots">
                {hSortOrder.map((_, slotIdx) => {
                  const displayPos = habitSortPicked[slotIdx]
                  const label =
                    displayPos !== undefined
                      ? hItem.steps[0].options[hSortOrder[displayPos]]
                      : null
                  return (
                    <span key={slotIdx} className={'habit-sort-slot' + (label ? ' filled' : '')}>
                      {label ? (
                        <>
                          <HabitOptionImages label={label} size={40} />
                          <span className="habit-sort-slot-text">
                            {slotIdx + 1}. {label}
                          </span>
                        </>
                      ) : (
                        <span className="habit-sort-slot-text">第 {slotIdx + 1} 步</span>
                      )}
                    </span>
                  )
                })}
              </div>
              <HabitStepCarousel steps={hSortCorrectSteps} />
            </>
          )}

          {hItem.kind === 'race' && hItem.race && (
            <div data-testid="habit-race">
              {!raceRunning && !raceDone && (
                <>
                  <p className="muted" data-testid="habit-race-how">
                    {HABIT_COPY['habit-race-how']}
                  </p>
                  <button className="primary" data-testid="habit-race-start" onClick={startRace}>
                    开始慢慢吃 ▶
                  </button>
                </>
              )}
              {(raceRunning || raceDone) && (
                <>
                  <div className="habit-race-timer" data-testid="habit-race-timer">
                    <p className="big-line" data-testid="habit-race-time">
                      {raceDone ? '都吃完了' : '慢慢嚼，吃完一样再点下一样'}
                    </p>
                    <p className="big-line" data-testid="habit-race-eaten">
                      吃了 {raceEaten.length} 个食物
                    </p>
                  </div>
                  <div className="options habit-race-foods">
                    {hItem.race.foods.map((food) => {
                      const eaten = raceEaten.includes(food)
                      const chewing = raceChewing === food
                      return (
                        <button
                          key={food}
                          className="option habit-option-with-img"
                          data-testid="habit-race-food"
                          data-food={food}
                          data-eaten={eaten ? 'true' : 'false'}
                          disabled={!raceRunning || raceDone || eaten || raceChewing !== null}
                          onClick={() => raceClickFood(food)}
                          style={eaten ? { opacity: 0.35 } : undefined}
                        >
                          {chewing ? (
                            <span className="habit-chew">
                              <HabitImage
                                file={HABIT_CHEW_IMAGE}
                                alt="嚼一嚼"
                                className="habit-chew-img"
                                fallback={null}
                              />
                              嚼一嚼
                            </span>
                          ) : (
                            <>
                              <HabitOptionImages label={food} size={56} />
                              <span className="habit-option-label">{food}</span>
                            </>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
              {raceDone && (
                <div className="feedback correct-box pop" data-testid="habit-race-result">
                  <div className="praise habit-star-pop" data-testid="habit-race-stars">
                    <HabitImage
                      file={HABIT_STAR_IMAGE}
                      alt="小星星"
                      className="habit-medal-img"
                      fallback={<span>⭐</span>}
                    />{' '}
                    ⭐⭐⭐
                  </div>
                  <div>{HABIT_COPY['habit-race-done']}</div>
                  <div className="explain">{hItem.steps[0].explain}</div>
                  <button
                    className="chip-btn"
                    data-testid="habit-race-again"
                    onClick={() => {
                      stopVoice()
                      setSpeaking(false)
                      setRaceRunning(false)
                      setRaceEaten([])
                      setRaceChewing(null)
                      setRaceDone(false)
                    }}
                  >
                    {HABIT_COPY['habit-race-again']}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 答错 inline 提示只留不弹框的情形（match 单对配错、sort 选错顺序、
              plate 中间步骤答错）；choice 与 plate 最后一步答错进弹框，不留两份。 */}
          {habitWrong && !habitSolved && (hItem.kind === 'match' || hItem.kind === 'sort' || (hItem.kind === 'plate' && habitStep < hItem.steps.length - 1)) && (
            <div className="feedback wrong-box" data-testid="habit-hint">
              <div>{HABIT_COPY['habit-wrong']}</div>
              <div className="hint-line">💡 {hStep.hint}</div>
              {hItem.kind === 'plate' && (
                <div className="explain">{hStep.explain}</div>
              )}
              {hItem.kind === 'sort' && (
                <button
                  className="chip-btn"
                  data-testid="habit-sort-retry"
                  onClick={() => {
                    setHabitSortPicked([])
                    setHabitWrong(false)
                  }}
                >
                  {HABIT_COPY['habit-try-again']}
                </button>
              )}
            </div>
          )}

          {/* 答对反馈与勋章庆祝已整体搬进结果弹框（见本页末尾），题下不留两份。 */}

          {/* race 用现有结果块 + 题下“下一题”按钮。 */}
          {raceDone && (
            <button className="primary" data-testid="habit-next" onClick={goNextHabit}>
              {hIsLast ? '回生活习惯小岛 ▶' : '下一题 ▶'}
            </button>
          )}
        </div>
        {/* 习惯岛结果弹框（§2.6）：答对框有“下一题”，答错框只有“再选一次”、
            没有“下一题”；勋章庆祝内容并入答对框。 */}
        {habitDialogOpen && habitSolved && (
          <ResultDialog
            title="✅ 做对啦！"
            primaryLabel={hHasNext ? '下一题 ▶' : '回生活习惯小岛 ▶'}
            onPrimary={() => {
              stopCurrentSpeech()
              goNextHabit()
            }}
            secondaryLabel="回生活习惯小岛"
            onSecondary={() => {
              stopCurrentSpeech()
              setView({ name: 'habits' })
            }}
            onListen={listenHabitFeedback}
          >
            <div className="feedback correct-box pop" data-testid="habit-feedback">
              <div className="praise">{HABIT_COPY['habit-correct']}</div>
              <div className="explain">{hSolvedStep.explain}</div>
            </div>
            {habitCelebrate && (
              <div className="feedback correct-box pop" data-testid="habit-celebrate">
                <div className="praise habit-star-pop">
                  <HabitImage
                    file={habitMedalImage(habitCelebrate.module)}
                    alt={HABIT_MODULES.find((m) => m.id === habitCelebrate.module)?.medal.name ?? '勋章'}
                    className="habit-medal-img"
                    fallback={<span>⭐</span>}
                  />{' '}
                  {HABIT_COPY['habit-module-complete']}
                </div>
                {preview ? (
                  <div className="explain">{HABIT_COPY['habit-preview-note']}</div>
                ) : (
                  <div className="explain">{HABIT_COPY[`habit-m${habitCelebrate.module}-reward`]}</div>
                )}
              </div>
            )}
          </ResultDialog>
        )}
        {habitDialogWrong && (
          <ResultDialog
            title="❌ 再想一想"
            retryLabel="再选一次"
            onRetry={habitReselect}
            secondaryLabel="回生活习惯小岛"
            onSecondary={() => {
              stopCurrentSpeech()
              setView({ name: 'habits' })
            }}
            onListen={listenHabitFeedback}
          >
            <div className="feedback wrong-box">
              <div>{HABIT_COPY['habit-wrong']}</div>
              <div className="hint-line">💡 {hStep.hint}</div>
              <div className="explain">{hStep.explain}</div>
            </div>
          </ResultDialog>
        )}
      </div>
    )
  }

  // ---------- 数字魔法关卡（全屏魔法场景；复用原题一字不改，答错提示重做不罚） ----------
  // 入口只在对应里程碑拿到后出现（首页）；预览下全部出现，只看不记分。
  // 答题本身不写任何进度；3 道全对进庆祝页时，非预览且未收过才把奖励写进宝盒。
  if (view.name === 'magic') {
    const def = MAGIC_MAP[view.magic]
    const mqs = def.questionIds
      .map((id) => ladderQuestionById(id))
      .filter((q): q is Question => q !== undefined)
    const mq = mqs[Math.min(magicPos, mqs.length - 1)]
    const morder =
      magicOptionOrder.length === mq.options.length
        ? magicOptionOrder
        : mq.options.map((_, i) => i)
    // 反馈分解图：与阶梯题同一推导（PR 题按组、LD 题按关卡；M09 题无图，不渲染）
    // 注意：题号取 id.slice(4)（如 PR-Q25 → 25）；旧代码 slice(5) 只取末位数字，
    // 两位数题号会算错组别、推导返回 null、图悄悄消失（仅 PR-Q01–Q09 能画出）。
    const mBond = mq.id.startsWith('PR-')
      ? deriveBondDiagram(mq, Math.ceil(Number(mq.id.slice(4)) / 12))
      : mq.id.startsWith('LD') && MAGIC_DRILL_LEVEL[mq.id]
        ? deriveDrillDiagram(mq, MAGIC_DRILL_LEVEL[mq.id])
        : null
    const isLastMagic = magicPos + 1 >= mqs.length
    const sparkles = [
      { left: '6%', top: '10%', delay: '0s', char: '✨' },
      { left: '84%', top: '8%', delay: '0.4s', char: '⭐' },
      { left: '12%', top: '46%', delay: '0.8s', char: '💫' },
      { left: '80%', top: '52%', delay: '0.2s', char: '✨' },
      { left: '70%', top: '26%', delay: '1s', char: '⭐' },
      { left: '26%', top: '78%', delay: '0.6s', char: '✨' },
      { left: '80%', top: '82%', delay: '1.2s', char: '💫' },
      { left: '4%', top: '84%', delay: '0.3s', char: '⭐' },
    ]
    const confettiColors = ['#ffb020', '#ef5da8', '#2f9be8', '#5cb531', '#ff6b4a', '#9775fa']
    return (
      <div className="magic-overlay" data-testid="magic-scene" data-magic={def.id} data-stage={magicStage}>
        {sparkles.map((s, i) => (
          <span key={i} className="magic-sparkle" style={{ left: s.left, top: s.top, animationDelay: s.delay }}>
            {s.char}
          </span>
        ))}
        <div className="magic-card" tabIndex={-1}>
          <PreviewBanner preview={preview} />
          <button className="back" onClick={() => setView({ name: 'home' })}>
            ← 回首页
          </button>
          {magicStage === 'intro' && (
            <div data-testid="magic-intro">
              <div className="magic-castle">🪄✨</div>
              <h1 className="magic-title">{def.name}</h1>
              <p className="magic-intro-text">{def.intro}</p>
              <p className="magic-mission">{MAGIC_COPY['magic-task']}</p>
              <div className="magic-reward-chip">🎁 通过奖励：{def.reward.emoji} {def.reward.name}</div>
              {speechSupported && (
                <button
                  type="button"
                  className={'speak-btn' + (speaking ? ' speaking' : '')}
                  data-testid="magic-intro-speak"
                  onClick={() => speakMagicText(def.intro)}
                  aria-label={speaking ? '停止朗读' : '朗读任务语'}
                  aria-pressed={speaking}
                >
                  {speaking ? '⏹️ 停一停' : '🔊 听一听'}
                </button>
              )}
              <button className="primary" data-testid="magic-start" onClick={() => startMagicQuiz(def.id)}>
                开始挑战 ▶
              </button>
            </div>
          )}
          {magicStage === 'quiz' && (
            <div data-testid="magic-quiz">
              <p className="magic-progress">
                🪄 {def.name} · 第 {magicPos + 1}/{mqs.length} 道
              </p>
              <div className="magic-dots" data-testid="magic-dots">
                {mqs.map((item, i) => (
                  <span
                    key={item.id}
                    className={'magic-dot' + (magicDone[item.id] ? ' on' : magicWrongDone[item.id] ? ' wrong' : '') + (i === magicPos ? ' now' : '')}
                  />
                ))}
              </div>
              <div className="level-stars">
                {'⭐'.repeat(mq.level)}
                <span className="level-text">{mq.level === 1 ? '入门' : mq.level === 2 ? '进阶' : '挑战'}</span>
              </div>
              <h2 className="quiz-title">{mq.title}</h2>
              {speechSupported && (
                <div className="speak-row">
                  <button
                    type="button"
                    className={'speak-btn' + (speaking ? ' speaking' : '')}
                    data-testid="magic-speak"
                    onClick={() => speakMagicText(`${mq.story} ${mq.question}`)}
                    aria-label={speaking ? '停止朗读' : '朗读题目'}
                    aria-pressed={speaking}
                  >
                    {speaking ? '⏹️ 停一停' : '🔊 听一听'}
                  </button>
                  <button
                    type="button"
                    className={'speak-btn' + (speaking ? ' speaking' : '')}
                    data-testid="read-options"
                    onClick={() =>
                      toggleReadOptions(readOptionSegments(morder.map((optIdx) => mq.options[optIdx])))
                    }
                    aria-label={speaking ? '停止朗读' : '再读选项'}
                    aria-pressed={speaking}
                  >
                    {speaking ? '⏹️ 停一停' : '🔊 再读选项'}
                  </button>
                </div>
              )}
              <p className="quiz-story">{mq.story}</p>
              <Visual q={mq} />
              <p className="quiz-question">{mq.question}</p>
              <div className="options">
                {morder.map((optIdx, pos) => {
                  const isAnswer = optIdx === mq.answer
                  const isPicked = magicPicked === optIdx
                  let cls = 'option'
                  if (magicSolved && isAnswer) cls += ' correct'
                  else if (isPicked && !isAnswer) cls += ' wrong'
                  return (
                    <button
                      key={optIdx}
                      className={cls}
                      disabled={magicSolved}
                      onClick={() => magicPick(optIdx)}
                    >
                      <span className="option-key" aria-hidden="true">{MATH_OPT_ICONS[pos]}</span>
                      <span className="option-art-label">{mq.options[optIdx]}</span>
                    </button>
                  )
                })}
              </div>
              {magicWrong && !magicSolved && (
                <div className="feedback wrong-box" data-testid="magic-hint">
                  <div>{MAGIC_COPY['magic-wrong']}</div>
                  <div className="hint-line">💡 {mq.hint}</div>
                </div>
              )}
              {/* 答对反馈已整体搬进结果弹框（见魔法卡末尾）；答错保持 inline 提示 +
                  原地重选，不弹框（§3-5）。 */}
            </div>
          )}
          {/* 魔法结果弹框（§2.5）：只答对弹框；答错不弹框。 */}
          {magicDialogOpen && (
            <ResultDialog
              title="✅ 对了！"
              primaryLabel={isLastMagic ? '看庆祝 ▶' : '下一题 ▶'}
              onPrimary={() => {
                stopCurrentSpeech()
                goNextMagic()
              }}
              secondaryLabel="回首页"
              onSecondary={() => {
                stopCurrentSpeech()
                setView({ name: 'home' })
              }}
              onListen={() => {
                if (!speechSupported) return
                stopCurrentSpeech()
                const pickedWord = magicPicked !== null ? stripEmoji(mq.options[magicPicked]) : ''
                const head = pickedWord ? [`选择了${pickedWord}`] : []
                speakSource.current = 'feedback'
                setSpeaking(true)
                void speakSegments([...head, stripEmoji(magicPraise), mq.explain], {
                  onEnd: () => setSpeaking(false),
                })
              }}
            >
              <div className="feedback correct-box pop">
                <div className="praise">{magicPraise}</div>
                <div className="explain">{mq.explain}</div>
                {mBond && (
                  <BondDiagram data={mBond} color={def.reward.color} label="分解图" />
                )}
              </div>
            </ResultDialog>
          )}
          {magicStage === 'done' && (
            <div className="magic-celebrate" data-testid="magic-celebrate">
              <div className="magic-confetti">
                {Array.from({ length: 26 }, (_, i) => (
                  <i
                    key={i}
                    style={{
                      left: `${(i * 37) % 100}%`,
                      background: confettiColors[i % confettiColors.length],
                      animationDelay: `${(i % 9) * 0.16}s`,
                    }}
                  />
                ))}
              </div>
              <div className="magic-castle">🎉</div>
              <h2 className="magic-title">{def.celebrate}</h2>
              <div className="magic-reward-big">
                <MedalIcon shape={def.reward.shape} color={def.reward.color} earned={true} magic={def.reward.id === 'R-MAGIC3'} />
                <div className="magic-reward-name">{def.reward.emoji} {def.reward.name}</div>
              </div>
              <p className="magic-intro-text">{def.rewardText}</p>
              <p className="muted">
                魔法宝盒：{magicCount(ladder)}/3 枚
              </p>
              {preview && <p className="muted">{MAGIC_COPY['magic-preview-note']}</p>}
              <button className="primary" data-testid="magic-home" onClick={() => setView({ name: 'home' })}>
                回首页看看宝盒 ▶
              </button>
              <button className="parent-link" onClick={() => startMagicQuiz(def.id)}>
                再玩一次 →
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ---------- 做题页（岛内、练功房、阶梯、错题重练共用同一套组件与语音） ----------
  // 前面 home / practice / parent / medals / settings 已 early return；这里显式收窄，满足 TS。
  if (view.name !== 'quiz' && view.name !== 'practice-quiz' && view.name !== 'ladder-quiz' && view.name !== 'wrong-review') return null
  const isPracticeQuiz = view.name === 'practice-quiz'
  const isLadderQuiz = view.name === 'ladder-quiz'
  const isWrongReview = view.name === 'wrong-review'
  const quizModule = view.name === 'quiz' ? view.module : 0
  const quizIndex = view.name === 'quiz' ? view.index : isPracticeQuiz ? practicePos : isLadderQuiz ? lqPos : wrongPos
  const qs = view.name === 'quiz'
    ? questionsOfModule(quizModule)
    : isPracticeQuiz
      ? practiceQueue.map((id) => PRACTICE_ROOM.find((x) => x.id === id)!)
      : isLadderQuiz
        ? lqQueue.map((id) => ladderQuestionById(id)!)
        : wrongQueue.map((id) => questionById(id)!)
  const q = qs[quizIndex]
  const meta = view.name === 'quiz' ? moduleOf(q) : null
  const order = optionOrder.length === q.options.length ? optionOrder : q.options.map((_, i) => i)
  // 三步引导当前步骤选项洗牌（与原选项同一口径：长度不符时回落原序）
  const stepOpts =
    guiding && threeStepData && threeStepIdx < 2 ? threeStepData.steps[threeStepIdx].options : []
  const stepOrder =
    stepOpts.length > 0 && threeStepOrder.length === stepOpts.length
      ? threeStepOrder
      : stepOpts.map((_, i) => i)
  const songLine =
    threeStepData && threeStepData.group === 3 ? makeTenSongLine(threeStepData.a) : null
  const practiceGroupMeta = isPracticeQuiz
    ? PRACTICE_GROUPS[(view.name === 'practice-quiz' ? view.group : 1) - 1]
    : null
  const ladderLevelDef = view.name === 'ladder-quiz' ? LADDER_LEVEL_MAP[view.level] : null
  const ladderColor = ladderLevelDef
    ? ladderLevelDef.line === 'add'
      ? '#ff6b6b'
      : ladderLevelDef.line === 'sub'
        ? '#4dabf7'
        : '#9775fa'
    : '#ff922b'
  // 反馈分解图：练功房题（组内推导）与阶梯题（练功房题组内推导、补题按关卡推导）；
  // 推导失败则不渲染、不报错、不画错图。岛屿答题绝不加图。
  // 图示不另加语音（反馈朗读只读显式传入的字符串，不读 DOM）。
  const bondDiagram = isPracticeQuiz
    ? deriveBondDiagram(q, view.name === 'practice-quiz' ? view.group : 0)
    : view.name === 'ladder-quiz'
      ? q.id.startsWith('PR-')
        ? deriveBondDiagram(q, Math.ceil(Number(q.id.slice(4)) / 12))
        : q.id.startsWith('LD')
          ? deriveDrillDiagram(q, view.level as DrillLevelId)
          : null
      : null
  const isLastPractice = isPracticeQuiz && practicePos + 1 >= practiceQueue.length
  const isLastLadder = isLadderQuiz && lqPos + 1 >= lqQueue.length
  const isLastWrong = isWrongReview && wrongPos + 1 >= wrongQueue.length

  return (
    <div className="app">
      <PreviewBanner preview={preview} />
      <header className="quiz-header">
        <button
          className="back"
          onClick={() =>
            setView(isPracticeQuiz ? { name: 'practice' } : { name: 'home' })
          }
        >
          ← {isPracticeQuiz ? '练功房' : isLadderQuiz ? '升级之路' : isWrongReview ? '岛屿地图' : '岛屿地图'}
        </button>
        <span className="quiz-progress">
          {isPracticeQuiz && practiceGroupMeta
            ? `🔧 练功房 · 第 ${practiceGroupMeta.group} 组 ${practiceGroupMeta.name} · 第 ${practicePos + 1}/${practiceQueue.length} 题`
            : isLadderQuiz && ladderLevelDef && view.name === 'ladder-quiz'
              ? `🛤️ 升级之路 · ${ladderLevelDef.label} ${ladderLevelDef.name} · ${view.mode === 'quiz' ? '测验' : view.mode === 'review' ? '小复查' : '训练'} · 第 ${lqPos + 1}/${lqQueue.length} 题`
              : isWrongReview && view.name === 'wrong-review'
                ? `🔁 错题重练 · ${MODULES[view.module - 1].emoji} ${MODULES[view.module - 1].name} · 第 ${wrongPos + 1}/${wrongQueue.length} 题`
                : `${meta?.emoji} ${meta?.name} · 第 ${quizIndex + 1}/${qs.length} 题`}
        </span>
      </header>

      <div className="quiz-dots">
        {qs.map((item, i) => {
          // 圆点第三态（§1.3）：本轮/岛屿记录答错 = 琥珀色 wrong；答对 = 绿 done。
          // round 值 false ⟺ 答错，undefined ⟺ 未答；预览下不写记录，故不标错。
          const roundVal: boolean | undefined = isPracticeQuiz
            ? practiceRound[item.id]
            : isLadderQuiz
              ? lqRound[item.id]
              : isWrongReview
                ? wrongRound[item.id]
                : progress.answered[item.id]?.correct
          const dotState = roundVal === true ? ' done' : roundVal === false ? ' wrong' : ''
          const cls = 'quiz-dot' + (i === quizIndex ? ' current' : '') + dotState
          // 岛内圆点可点跳题（向空间版对齐，§7-1）；练功房/阶梯/错题重练队列不许跳题，保持不可点。
          return view.name === 'quiz' ? (
            <button
              key={item.id}
              type="button"
              className={cls}
              aria-label={`第 ${i + 1} 题`}
              onClick={() => openQuiz(quizModule, i)}
            />
          ) : (
            <span key={item.id} className={cls} />
          )
        })}
      </div>

      {view.name === 'quiz' ? (
        <p className="kbd-hint">⌨️ 键盘操作：按 1–4 或 A–D 选答案 · Enter 下一题 · H 看提示 · ← → 换题</p>
      ) : (
        <p className="kbd-hint">⌨️ 键盘操作：按 1–4 或 A–D 选答案 · Enter 下一题 · H 看提示</p>
      )}

      {isLadderQuiz && lqResult ? (
        <div className="card quiz-card" data-testid="ladder-result">
          {lqResult.mode === 'train' ? (
            <>
              <h2 className="quiz-title">
                {levelTrainingDone(ladder, lqResult.level) ? '🎉 训练完成！' : '训练进行中'}
              </h2>
              <p className="quiz-story">
                {LADDER_LEVEL_MAP[lqResult.level].label} {LADDER_LEVEL_MAP[lqResult.level].name}：
                已练 {levelTrainingCount(ladder, lqResult.level)}/{poolIdsOfLevel(lqResult.level).length} 题
                {levelTrainingDone(ladder, lqResult.level) ? '，可以参加测验了（10 道，答对 8 道过关）。' : '，每题至少练 1 次才能参加测验。'}
              </p>
              {levelTrainingDone(ladder, lqResult.level) ? (
                <button className="primary" data-testid="ladder-result-quiz" onClick={() => openLadder(lqResult.level, 'quiz')}>
                  开始测验 ▶
                </button>
              ) : (
                <button className="primary" onClick={() => openLadder(lqResult.level, 'train')}>
                  继续训练 ▶
                </button>
              )}
            </>
          ) : lqResult.mode === 'review' ? (
            <>
              <h2 className="quiz-title">
                {lqResult.correct >= REVIEW_PASS_SCORE ? '✨ 保持闪亮！' : '📖 待复习'}
              </h2>
              <p className="quiz-story">
                小复查答对 {lqResult.correct}/{lqResult.total} 题
                {lqResult.correct >= REVIEW_PASS_SCORE
                  ? '，勋章继续闪亮，7 天后再来复查。'
                  : '，还差一点，勋章先变暗为“待复习”，不收回；重练后随时可以再复查。'}
              </p>
              {lqResult.correct < REVIEW_PASS_SCORE && (
                <button className="primary" onClick={() => openLadder(lqResult.level, 'train', lqResult.wrongIds)}>
                  回训练重练错题 ▶
                </button>
              )}
              <button className="primary" data-testid="ladder-result-review-again" onClick={() => openLadder(lqResult.level, 'review')}>
                再复查一次
              </button>
            </>
          ) : lqResult.correct >= 8 ? (
            <>
              <h2 className="quiz-title">🎉 通过啦！</h2>
              <p className="quiz-story">
                {LADDER_LEVEL_MAP[lqResult.level].label} {LADDER_LEVEL_MAP[lqResult.level].name}测验答对{' '}
                {lqResult.correct}/{lqResult.total} 题，获得
                {MEDALS.find((m) => m.id === LADDER_LEVEL_MAP[lqResult.level].medalId)?.name ?? ''}勋章！
              </p>
              {(() => {
                const line = LADDER_LEVEL_MAP[lqResult.level].line === 'add' ? ADD_LINE : SUB_LINE
                const idx = line.indexOf(lqResult.level)
                const next = idx >= 0 && idx + 1 < line.length ? line[idx + 1] : null
                return next ? (
                  <button className="primary" data-testid="ladder-result-next" onClick={() => openLadder(next, 'train')}>
                    下一关：{LADDER_LEVEL_MAP[next].label} {LADDER_LEVEL_MAP[next].name} ▶
                  </button>
                ) : null
              })()}
              <button className="parent-link" onClick={() => setView({ name: 'medals' })}>
                去勋章墙看看 →
              </button>
            </>
          ) : (
            <>
              <h2 className="quiz-title">差一点点！再练练错的几道题</h2>
              <p className="quiz-story">
                {LADDER_LEVEL_MAP[lqResult.level].label}测验答对 {lqResult.correct}/{lqResult.total} 题，
                答对 8 道才通过；失败不罚，随时可以重考，重考重新随机抽 10 道。
              </p>
              <div className="ladder-wrong-list">
                {lqResult.wrongIds.map((id) => {
                  const wq = ladderQuestionById(id)
                  if (!wq) return null
                  const wd = wq.id.startsWith('PR-')
                    ? deriveBondDiagram(wq, Math.ceil(Number(wq.id.slice(4)) / 12))
                    : wq.id.startsWith('LD')
                      ? deriveDrillDiagram(wq, lqResult.level as DrillLevelId)
                      : null
                  return (
                    <details key={id} className="ladder-wrong-item">
                      <summary><b>{wq.title}</b>：正确答案是 {wq.options[wq.answer]}</summary>
                      <p className="muted">{wq.explain}</p>
                      {wd && <BondDiagram data={wd} color={ladderColor} label="分解图" />}
                    </details>
                  )
                })}
              </div>
              <button className="primary" data-testid="ladder-result-retrain" onClick={() => openLadder(lqResult.level, 'train', lqResult.wrongIds)}>
                回训练重练错题 ▶
              </button>
              <button className="primary" data-testid="ladder-result-retry" onClick={() => openLadder(lqResult.level, 'quiz')}>
                再考一次
              </button>
            </>
          )}
          <button className="parent-link" onClick={() => setView({ name: 'home' })}>
            回首页 →
          </button>
        </div>
      ) : isWrongReview && wrongResult ? (
        <div className="card quiz-card" data-testid="wrong-review-result">
          <h2 className="quiz-title">
            {wrongResult.correct === wrongResult.total ? '🎉 错题全都练对啦！' : '错题重练完成'}
          </h2>
          <p className="quiz-story">
            {MODULES[wrongResult.module - 1].name}：答对 {wrongResult.correct}/{wrongResult.total} 题，
            答对的题记录已更新。
          </p>
          {islandWrongIds(wrongResult.module).length > 0 && (
            <button className="primary" onClick={() => openWrongReview(wrongResult.module)}>
              再练剩下的 {islandWrongIds(wrongResult.module).length} 道错题 ▶
            </button>
          )}
          <button className="parent-link" onClick={() => setView({ name: 'home' })}>
            回首页 →
          </button>
        </div>
      ) : isPracticeQuiz && practiceResult ? (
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
      <div className="card quiz-card" tabIndex={-1}>
        <div className="quiz-layout">
          <div className="quiz-main">
            <div className="level-stars">
              {'⭐'.repeat(q.level)}
              <span className="level-text">{q.level === 1 ? '入门' : q.level === 2 ? '进阶' : '挑战'}</span>
            </div>
            <h2 className="quiz-title">{q.title}</h2>
            {speechSupported && (
              <div className="speak-row">
                <button
                  type="button"
                  className={'speak-btn' + (speaking ? ' speaking' : '')}
                  data-testid="speak-question"
                  onClick={toggleSpeak}
                  aria-label={speaking ? '停止朗读' : '朗读题目'}
                  aria-pressed={speaking}
                >
                  {speaking ? '⏹️ 停一停' : '🔊 听一听'}
                </button>
                <button
                  type="button"
                  className={'speak-btn' + (speaking ? ' speaking' : '')}
                  data-testid="read-options"
                  onClick={() =>
                    toggleReadOptions(
                      readOptionSegments(
                        guiding && threeStepData && threeStepIdx < 2
                          ? stepOrder.map((optIdx) => threeStepData.steps[threeStepIdx].options[optIdx])
                          : order.map((optIdx) => q.options[optIdx]),
                      ),
                    )
                  }
                  aria-label={speaking ? '停止朗读' : '再读选项'}
                  aria-pressed={speaking}
                >
                  {speaking ? '⏹️ 停一停' : '🔊 再读选项'}
                </button>
              </div>
            )}
            <p className="quiz-story">{q.story}</p>
            <Visual q={q} />
            <p className="quiz-question">{q.question}</p>
          </div>

          <div className="quiz-side">
            {guiding && threeStepData && (
              <div
                className="three-step-panel"
                data-testid="three-step-panel"
                data-group={threeStepData.group}
                data-step={threeStepIdx + 1}
              >
                <div className="three-step-title">一步一步来</div>
                <TenFrame data={threeStepData} step={threeStepIdx} color={practiceGroupMeta?.color ?? '#ff922b'} />
                {threeStepData.steps.slice(0, threeStepIdx).map((s) => (
                  <p key={s.no} className="three-step-done" data-testid="three-step-done">
                    ✅ {s.answerText}
                  </p>
                ))}
                <p
                  className={'three-step-prompt' + (threeStepWrong ? ' step-wrong' : '')}
                  data-testid="three-step-prompt"
                >
                  第 {['一', '二', '三'][threeStepIdx]} 步：{threeStepData.steps[threeStepIdx].prompt}
                </p>
                {/* 三步答错可见行（2026-12-10）：与语音“再想一想。”同一句，静音时屏幕上也有反馈 */}
                {threeStepWrong && (
                  <p className="three-step-wrong-line" data-testid="three-step-wrong-line">再想一想</p>
                )}
                {threeStepData.group === 3 && threeStepIdx === 0 && songLine && (
                  <p className="three-step-song" data-testid="three-step-song">
                    {songLine}
                  </p>
                )}
              </div>
            )}
            {guiding && threeStepData && threeStepIdx < 2 ? (
              <div className="options" data-testid="three-step-options">
                {stepOrder.map((optIdx, pos) => (
                  <button
                    key={optIdx}
                    className="option"
                    onClick={() => pickStepOption(optIdx)}
                  >
                    <span className="option-key" aria-hidden="true">{MATH_OPT_ICONS[pos]}</span>
                    <OptionArt text={threeStepData.steps[threeStepIdx].options[optIdx]} />
                  </button>
                ))}
              </div>
            ) : (
            <div className="options">
              {order.map((optIdx, pos) => {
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
                    <span className="option-key" aria-hidden="true">{MATH_OPT_ICONS[pos]}</span>
                    <OptionArt text={q.options[optIdx]} />
                  </button>
                )
              })}
            </div>)}

            {/* 反馈区与“下一题”按钮已整体搬进结果弹框（见本页末尾），题下不留两份；
                只留“家长提示”按钮/提示框（未答题时可用）。 */}

            {!showHint && !solved && (
              <button className="hint-btn" onClick={() => setShowHint(true)}>
                💡 家长提示
              </button>
            )}
            {showHint && !solved && <div className="hint-box">💡 {q.hint}</div>}
          </div>
        </div>
      </div>
      )}
      {/* 数学侧结果弹框（§2.1–§2.4）：岛题/练功房/阶梯/错题重练共用。
          训练模式答错框多一个“再做一次”（§3-3）；测验/复查不加。 */}
      {mathDialogOpen && (
        <ResultDialog
          title={picked === q.answer ? '✅ 对了！' : '❌ 答错了'}
          primaryLabel={
            isPracticeQuiz
              ? isLastPractice
                ? '完成本组 ▶'
                : '下一题 ▶'
              : isLadderQuiz
                ? isLastLadder
                  ? '看结果 ▶'
                  : '下一题 ▶'
                : isWrongReview
                  ? isLastWrong
                    ? '看结果 ▶'
                    : '下一题 ▶'
                  : quizIndex + 1 < qs.length
                    ? '下一题 ▶'
                    : '回到岛屿地图 🏝️'
          }
          onPrimary={() => goNextQuiz()}
          secondaryLabel={isPracticeQuiz ? '回练功房' : isLadderQuiz ? '回升级之路' : '回岛屿地图'}
          onSecondary={() => {
            stopCurrentSpeech()
            setView(isPracticeQuiz ? { name: 'practice' } : { name: 'home' })
          }}
          retryLabel={
            view.name === 'ladder-quiz' && view.mode === 'train' && picked !== null && picked !== q.answer
              ? '再做一次'
              : undefined
          }
          onRetry={retryLadderTrain}
          onListen={listenMathFeedback}
        >
          {picked === q.answer ? (
            <div className="feedback correct-box pop">
              <div className="praise">{praise}</div>
              <div className="explain">{q.explain}</div>
              {bondDiagram && (
                <BondDiagram data={bondDiagram} color={isLadderQuiz ? ladderColor : (practiceGroupMeta?.color ?? '#ff922b')} label="分解图" />
              )}
              {!isPracticeQuiz && !isLadderQuiz && !preview && <div className="stars-earned">⭐ 加 1 颗星星</div>}
              {/* 错题重练答对小字（设计 §2.4）：只显示、不朗读；预览下记录本来就不更新，故不显示。 */}
              {isWrongReview && !preview && <div className="result-dialog-note">记录已更新</div>}
            </div>
          ) : (
            <div className="feedback wrong-box">
              <div>❌ 答错了</div>
              <div className="explain">{stripWrongPrefix(q.explain)}</div>
              {bondDiagram && (
                <BondDiagram data={bondDiagram} color={isLadderQuiz ? ladderColor : (practiceGroupMeta?.color ?? '#ff922b')} label="分解图" />
              )}
              {/* 新增小字只显示、不朗读（§4：全量预生成已封版，新文本无预生成音频）。 */}
              {isPracticeQuiz && <div className="result-dialog-note">这道题会回到组末再练一次</div>}
              {view.name === 'quiz' && <div className="result-dialog-note">这道题进了错题本，做完可以去重练</div>}
            </div>
          )}
        </ResultDialog>
      )}
    </div>
  )
}
