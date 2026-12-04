// 数字探险岛 · 升级之路：阶梯、题池、勋章、上锁的纯定义与纯逻辑
// 依据：~/workspace/research_notes/number-logic-quest/level-ladder-design.md
//   §1 阶梯总表、§2.2 题池映射、§3 勋章规则、§4 上锁规则、§3.2 测验规则。
// 已确认决定（2026-12-04）：先上 L1–L10，L11 不上（标“即将开放”）；
//   勋章 17 枚（关卡 14 + 里程碑 3，L11 勋章只展示、不可获得）；
//   岛屿奖章本次不做。
// 本文件不碰 localStorage（存储见 src/ladderApi.ts），不含 JSX，可被检查脚本复用。
import { QUESTIONS, questionById } from './questions'
import { PRACTICE_ROOM } from './practiceRoom'
import { LADDER_DRILLS } from './ladderDrills'
import type { Question } from './types'

export type LadderLine = 'base' | 'add' | 'sub'

export interface LadderLevelDef {
  id: string // 'L1' | 'L2A' | 'L3S' | 'L4A' | 'L4S' | 'L5' | 'L6' | 'L7A' | 'L7S' | 'L8' | 'L9' | 'L10A' | 'L10S' | 'L11'
  label: string // 'L1' / 'L2加' …（界面显示）
  name: string
  line: LadderLine
  /** 前置关卡：全部测验通过才开本级；L1 为 []（开局即开放） */
  prev: string[]
  /** 本级题池 id（按 §2.2 映射；含 drills 的部分由 LADDER_DRILLS 的 level 字段取） */
  poolIds: string[]
  medalId: string
  comingSoon?: boolean // L11：本次不上，只展示
}

const PR = (a: number, b: number): string[] => {
  const out: string[] = []
  for (let n = a; n <= b; n++) out.push(`PR-Q${String(n).padStart(2, '0')}`)
  return out
}

export const LADDER_LEVELS: LadderLevelDef[] = [
  { id: 'L1', label: 'L1', name: '数感基础：数的分合', line: 'base', prev: [], poolIds: PR(13, 24), medalId: 'M-L1' },
  { id: 'L2A', label: 'L2加', name: '10 以内加法', line: 'add', prev: ['L1'], poolIds: [], medalId: 'M-L2A' },
  { id: 'L3S', label: 'L3减', name: '10 以内减法', line: 'sub', prev: ['L1'], poolIds: [...PR(1, 12)], medalId: 'M-L3S' },
  { id: 'L4A', label: 'L4加', name: '20 以内不进位加法', line: 'add', prev: ['L2A'], poolIds: [], medalId: 'M-L4A' },
  { id: 'L4S', label: 'L4减', name: '20 以内不退位减法', line: 'sub', prev: ['L3S'], poolIds: [], medalId: 'M-L4S' },
  { id: 'L5', label: 'L5', name: '20 以内进位加法 · 凑十法', line: 'add', prev: ['L4A'], poolIds: PR(25, 36), medalId: 'M-L5' },
  { id: 'L6', label: 'L6', name: '20 以内退位减法 · 破十法', line: 'sub', prev: ['L4S'], poolIds: PR(37, 48), medalId: 'M-L6' },
  {
    id: 'L7A', label: 'L7加', name: '整十数加法 + 两位数加整十数', line: 'add', prev: ['L5'],
    poolIds: ['M09-Q03', 'M09-Q09', 'M09-Q12', 'M09-Q23', 'M09-Q24', 'M09-Q25'], medalId: 'M-L7A',
  },
  {
    id: 'L7S', label: 'L7减', name: '整十数减法 + 两位数减整十数', line: 'sub', prev: ['L6'],
    poolIds: ['M09-Q06', 'M09-Q26', 'M09-Q27', 'M09-Q28'], medalId: 'M-L7S',
  },
  {
    id: 'L8', label: 'L8', name: '两位数加一位数', line: 'add', prev: ['L7A'],
    poolIds: ['M09-Q01', 'M09-Q05', 'M09-Q07', 'M09-Q10', 'M09-Q13', 'M09-Q14', 'M09-Q15', 'M09-Q16', 'M09-Q17', ...PR(49, 54)],
    medalId: 'M-L8',
  },
  {
    id: 'L9', label: 'L9', name: '两位数减一位数', line: 'sub', prev: ['L7S'],
    poolIds: ['M09-Q02', 'M09-Q04', 'M09-Q08', 'M09-Q11', 'M09-Q18', 'M09-Q19', 'M09-Q20', 'M09-Q21', 'M09-Q22', ...PR(55, 60)],
    medalId: 'M-L9',
  },
  {
    id: 'L10A', label: 'L10加', name: '两位数加两位数', line: 'add', prev: ['L8'],
    poolIds: ['M09-Q29', 'M09-Q30', 'M09-Q31', 'M09-Q32'], medalId: 'M-L10A',
  },
  {
    id: 'L10S', label: 'L10减', name: '两位数减两位数', line: 'sub', prev: ['L9'],
    poolIds: ['M09-Q33', 'M09-Q34', 'M09-Q35', 'M09-Q36'], medalId: 'M-L10S',
  },
  { id: 'L11', label: 'L11', name: '100 以内加减混合应用', line: 'base', prev: ['L10A', 'L10S'], poolIds: [], medalId: 'M-L11', comingSoon: true },
]

export const LADDER_LEVEL_MAP: Record<string, LadderLevelDef> = Object.fromEntries(
  LADDER_LEVELS.map((l) => [l.id, l]),
)

/** drills 的 level 字段（'L2加' 等）→ 本文件关卡 id */
export const DRILL_LEVEL_TO_ID: Record<string, string> = {
  'L2加': 'L2A',
  'L3减': 'L3S',
  'L4加': 'L4A',
  'L4减': 'L4S',
  'L7加': 'L7A',
  'L7减': 'L7S',
  'L10加': 'L10A',
  'L10减': 'L10S',
}

/** 某关卡的 drills 题号（按 LADDER_DRILLS 的 level 字段取，顺序即文件顺序） */
export function drillIdsOfLevel(levelId: string): string[] {
  return LADDER_DRILLS.filter((d) => DRILL_LEVEL_TO_ID[d.level] === levelId).map((d) => d.id)
}

/** 某关卡的完整题池 id（含 drills；L3S 的 12 道补数对在 poolIds 里，10 道通用型来自 drills） */
export function poolIdsOfLevel(levelId: string): string[] {
  const def = LADDER_LEVEL_MAP[levelId]
  if (!def) return []
  return [...def.poolIds, ...drillIdsOfLevel(levelId)]
}

/** 全部可查题：400 岛题 + 60 练功房 + drills（drill 的 level 字段是关卡名，
//  转成 Question 时按关卡给一个 1–3 的展示星级，不改原题内容） */
const DRILL_DISPLAY_LEVEL: Record<string, 1 | 2 | 3> = {
  'L2加': 1, 'L3减': 1, 'L4加': 2, 'L4减': 2, 'L7加': 2, 'L7减': 2, 'L10加': 3, 'L10减': 3,
}

export function ladderQuestionById(id: string): Question | undefined {
  if (id.startsWith('PR-')) return PRACTICE_ROOM.find((q) => q.id === id)
  if (id.startsWith('LD')) {
    const d = LADDER_DRILLS.find((x) => x.id === id)
    if (!d) return undefined
    return { ...d, level: DRILL_DISPLAY_LEVEL[d.level] ?? 2 }
  }
  return questionById(id)
}

export function poolQuestionsOfLevel(levelId: string): Question[] {
  return poolIdsOfLevel(levelId)
    .map((id) => ladderQuestionById(id))
    .filter((q): q is Question => q !== undefined)
}

// ---------- 勋章（17 枚：关卡 14 + 里程碑 3；L11 勋章本次只展示） ----------
export type MedalShape = 'star' | 'moon' | 'gem' | 'crown' | 'puzzle' | 'medal' | 'trophy' | 'target' | 'rainbow-star' | 'crystal-ball'

export interface MedalDef {
  id: string
  name: string
  shape: MedalShape
  color: string
  line: LadderLine | 'milestone'
  /** 关卡勋章：对应关卡；里程碑：需同时通过的关卡 */
  levelId?: string
  requires?: string[]
  comingSoon?: boolean
}

export const MEDALS: MedalDef[] = [
  { id: 'M-L1', name: '拆合小达人', shape: 'puzzle', color: '#9775fa', line: 'base', levelId: 'L1' },
  { id: 'M-L2A', name: '加法铜星', shape: 'star', color: '#cd7f32', line: 'add', levelId: 'L2A' },
  { id: 'M-L3S', name: '减法铜月', shape: 'moon', color: '#cd7f32', line: 'sub', levelId: 'L3S' },
  { id: 'M-L4A', name: '加法银星', shape: 'star', color: '#adb5bd', line: 'add', levelId: 'L4A' },
  { id: 'M-L4S', name: '减法银月', shape: 'moon', color: '#adb5bd', line: 'sub', levelId: 'L4S' },
  { id: 'M-L5', name: '凑十金星', shape: 'star', color: '#ffd43b', line: 'add', levelId: 'L5' },
  { id: 'M-L6', name: '破十紫晶', shape: 'gem', color: '#9775fa', line: 'sub', levelId: 'L6' },
  { id: 'M-L7A', name: '整十加法蓝宝石', shape: 'gem', color: '#4dabf7', line: 'add', levelId: 'L7A' },
  { id: 'M-L7S', name: '整十减法黄宝石', shape: 'gem', color: '#ffd43b', line: 'sub', levelId: 'L7S' },
  { id: 'M-L8', name: '两位数加法红宝石', shape: 'gem', color: '#ff6b6b', line: 'add', levelId: 'L8' },
  { id: 'M-L9', name: '两位数减法绿宝石', shape: 'gem', color: '#69db7c', line: 'sub', levelId: 'L9' },
  { id: 'M-L10A', name: '百数加法皇冠', shape: 'crown', color: '#ff6b6b', line: 'add', levelId: 'L10A' },
  { id: 'M-L10S', name: '百数减法皇冠', shape: 'crown', color: '#4dabf7', line: 'sub', levelId: 'L10S' },
  { id: 'M-L11', name: '应用小达人', shape: 'target', color: '#ff922b', line: 'base', levelId: 'L11', comingSoon: true },
  { id: 'M-MS1', name: '十以内小勇士', shape: 'medal', color: '#ffd43b', line: 'milestone', requires: ['L2A', 'L3S'] },
  { id: 'M-MS2', name: '二十小达人', shape: 'medal', color: '#ff922b', line: 'milestone', requires: ['L5', 'L6'] },
  { id: 'M-MS3', name: '百数探险大师', shape: 'trophy', color: '#ffd43b', line: 'milestone', requires: ['L10A', 'L10S'] },
]

export const MEDAL_MAP: Record<string, MedalDef> = Object.fromEntries(MEDALS.map((m) => [m.id, m]))

// ---------- 阶梯状态（与存储结构对应，见 ladderApi.ts） ----------
export interface LadderQuizRecord {
  passed: boolean
  best: number // 历次测验最高分（/10）
  attempts: number
  lastAt: string | null
}

export interface LadderReviewRecord {
  dueAt: string // 勋章到手 +7 天（ISO）；复查通过后顺延 7 天
  dimmed: boolean // 复查没过 → 变暗“待复习”，不收回
  lastScore: number | null // 最近一次复查答对数（/5）
  lastAt: string | null
}

export interface LadderState {
  trained: Record<string, string[]> // 关卡 id -> 已答过至少 1 次的题号
  quizzes: Record<string, LadderQuizRecord>
  medals: Record<string, string> // 勋章 id -> 获得时间 ISO
  reviews: Record<string, LadderReviewRecord>
  magic: Record<string, string> // 魔法奖励 id（'magic1'|'magic2'|'magic3'）-> 获得时间 ISO
}

export function emptyLadderState(): LadderState {
  return { trained: {}, quizzes: {}, medals: {}, reviews: {}, magic: {} }
}

/** 关卡是否测验通过（= 勋章到手） */
export function levelPassed(state: LadderState, levelId: string): boolean {
  return state.quizzes[levelId]?.passed === true
}

/** 关卡是否解锁：前置全部通过；L1 开局即开放；L11 本次不上 */
export function levelUnlocked(state: LadderState, levelId: string, preview = false): boolean {
  if (preview) return true
  const def = LADDER_LEVEL_MAP[levelId]
  if (!def || def.comingSoon) return false
  return def.prev.every((p) => levelPassed(state, p))
}

/** 未解锁原因（无原因返回 null） */
export function levelLockReason(state: LadderState, levelId: string): string | null {
  const def = LADDER_LEVEL_MAP[levelId]
  if (!def) return null
  if (def.comingSoon) return '即将开放'
  const missing = def.prev.filter((p) => !levelPassed(state, p))
  if (missing.length === 0) return null
  return `通过 ${missing.map((p) => LADDER_LEVEL_MAP[p].label + '测验').join('、')}解锁`
}

/** 训练完成：题池每题至少答过 1 次（题池为空时不算完成） */
export function levelTrainingDone(state: LadderState, levelId: string): boolean {
  const pool = poolIdsOfLevel(levelId)
  if (pool.length === 0) return false
  const done = new Set(state.trained[levelId] ?? [])
  return pool.every((id) => done.has(id))
}

export function levelTrainingCount(state: LadderState, levelId: string): number {
  const pool = new Set(poolIdsOfLevel(levelId))
  return (state.trained[levelId] ?? []).filter((id) => pool.has(id)).length
}

/** 某关卡的下一关（同线）：加法线 L1→L2A→L4A→L5→L7A→L8→L10A；减法线 L1→L3S→L4S→L6→L7S→L9→L10S */
export const ADD_LINE = ['L1', 'L2A', 'L4A', 'L5', 'L7A', 'L8', 'L10A']
export const SUB_LINE = ['L1', 'L3S', 'L4S', 'L6', 'L7S', 'L9', 'L10S']

export function nextLevelOnLine(line: string[], levelId: string): string | null {
  const i = line.indexOf(levelId)
  return i >= 0 && i + 1 < line.length ? line[i + 1] : null
}

/** 当前可做的第一关（两线各取第一个未通过且已解锁的；L1 优先） */
export function nextLadderLevel(state: LadderState): string | null {
  for (const id of ['L1', 'L2A', 'L3S', 'L4A', 'L4S', 'L5', 'L6', 'L7A', 'L7S', 'L8', 'L9', 'L10A', 'L10S']) {
    if (!levelPassed(state, id) && levelUnlocked(state, id)) return id
  }
  return null
}

/** 里程碑是否达成（前置关卡全部通过） */
export function milestoneEarned(state: LadderState, medal: MedalDef): boolean {
  return (medal.requires ?? []).every((p) => levelPassed(state, p))
}

/** 勋章墙计数：16 枚可获得中已获得数（L11 即将开放，不可获得） */
export function medalCount(state: LadderState): number {
  return MEDALS.filter((m) => !m.comingSoon && state.medals[m.id]).length
}

/** 下一枚勋章：按线路顺序，第一枚未获得且其关卡已解锁（或里程碑前置只差一关）的 */
export function nextMedal(state: LadderState): MedalDef | null {
  for (const m of MEDALS) {
    if (m.comingSoon || state.medals[m.id]) continue
    if (m.levelId && levelUnlocked(state, m.levelId)) return m
    if (m.requires && m.requires.some((p) => levelPassed(state, p))) return m
  }
  return null
}

/** 某勋章是否到复查时间（获得 7 天后；复查通过顺延 7 天；没过则一直可复查） */
export function reviewDue(state: LadderState, levelId: string, now = new Date()): boolean {
  const def = LADDER_LEVEL_MAP[levelId]
  if (!def || state.medals[def.medalId] === undefined) return false
  const rec = state.reviews[levelId]
  if (!rec) return now.getTime() >= new Date(state.medals[def.medalId]).getTime() + 7 * 86400000
  return now.getTime() >= new Date(rec.dueAt).getTime()
}

export const QUIZ_PASS_SCORE = 8
export const QUIZ_SIZE = 10
export const REVIEW_SIZE = 5
export const REVIEW_PASS_SCORE = 4
export const REVIEW_DELAY_DAYS = 7

/** 全部 400+60 题 + drills 的题号集合（供 verify 脚本核对口径参考） */
export function allLadderPoolIds(): string[] {
  return LADDER_LEVELS.flatMap((l) => poolIdsOfLevel(l.id))
}

export { QUESTIONS }
