// 数字探险岛 · 生活习惯小岛存储：本机进度、勋章
// 键：number-logic-quest-habits-v1（本机，只存本机，不同步云端）
// 结构：{ answered: { [itemId]: { correct, answeredAt } }, medals: { [medalId]: 获得时间 } }
// recordHabitAnswer 只记一题；recordHabitMedal 只在该模块 10 项全部有记录时授勋章，
// 已授过的不重写获得时间（再玩不重复授）。调用方须保证非预览模式（见 App.tsx）。
import { itemsOfModule } from './data/habits'

export const HABITS_KEY = 'number-logic-quest-habits-v1'

export interface HabitAnswerRecord {
  correct: boolean
  answeredAt: string
}

export interface HabitsState {
  answered: Record<string, HabitAnswerRecord>
  medals: Record<string, string>
}

export function emptyHabitsState(): HabitsState {
  return { answered: {}, medals: {} }
}

/** 兼容缺字段的旧状态：缺 answered/medals 时补空对象；
//  旧记录若是布尔值（只有对错）则补 answeredAt 为空串；非法条目直接丢弃。 */
export function loadHabitsState(): HabitsState {
  try {
    const raw = localStorage.getItem(HABITS_KEY)
    if (!raw) return emptyHabitsState()
    const s = JSON.parse(raw) as Partial<HabitsState> | null
    if (!s || typeof s !== 'object') return emptyHabitsState()
    const answered: Record<string, HabitAnswerRecord> = {}
    const rawAnswered = (s as Record<string, unknown>).answered
    if (rawAnswered && typeof rawAnswered === 'object') {
      for (const [id, rec] of Object.entries(rawAnswered as Record<string, unknown>)) {
        if (typeof rec === 'boolean') {
          answered[id] = { correct: rec, answeredAt: '' }
        } else if (rec && typeof rec === 'object' && typeof (rec as { correct?: unknown }).correct === 'boolean') {
          const r = rec as { correct: boolean; answeredAt?: unknown }
          answered[id] = {
            correct: r.correct,
            answeredAt: typeof r.answeredAt === 'string' ? r.answeredAt : '',
          }
        }
      }
    }
    const medals: Record<string, string> = {}
    const rawMedals = (s as Record<string, unknown>).medals
    if (rawMedals && typeof rawMedals === 'object') {
      for (const [id, at] of Object.entries(rawMedals as Record<string, unknown>)) {
        if (typeof at === 'string' && at.length > 0) medals[id] = at
      }
    }
    return { answered, medals }
  } catch {
    return emptyHabitsState()
  }
}

export function saveHabitsState(s: HabitsState): void {
  try {
    localStorage.setItem(HABITS_KEY, JSON.stringify(s))
  } catch {
    // 存储不可用：忽略，页面继续可用
  }
}

/** 某模块的勋章 id：H-M1 … H-M5（与 HABIT_MODULES 的 medal.id 一致） */
export function habitMedalId(moduleId: number): string {
  return `H-M${moduleId}`
}

/** 已答题数（全部 50 题） */
export function habitAnsweredCount(s: HabitsState): number {
  return Object.keys(s.answered).length
}

/** 某模块已答题数 */
export function habitModuleAnsweredCount(s: HabitsState, moduleId: number): number {
  return itemsOfModule(moduleId).filter((it) => s.answered[it.id]).length
}

/** 某模块 10 项是否全部有记录 */
export function habitModuleDone(s: HabitsState, moduleId: number): boolean {
  const items = itemsOfModule(moduleId)
  return items.length > 0 && items.every((it) => !!s.answered[it.id])
}

/** 已完成模块数（x/5） */
export function habitCompletedModules(s: HabitsState): number {
  let n = 0
  for (let m = 1; m <= 5; m++) if (habitModuleDone(s, m)) n++
  return n
}

/** 已获勋章数（x/5） */
export function habitMedalCount(s: HabitsState): number {
  return Object.keys(s.medals).length
}

/** 某模块勋章是否已获得 */
export function habitMedalEarned(s: HabitsState, moduleId: number): boolean {
  return !!s.medals[habitMedalId(moduleId)]
}

/** 记录一题的答题结果（只记最新一次；不授勋章，授勋章见 recordHabitMedal）。
 *  调用方须保证非预览模式。 */
export function recordHabitAnswer(moduleId: number, itemId: string, correct: boolean): HabitsState {
  void moduleId
  const s = loadHabitsState()
  s.answered[itemId] = { correct, answeredAt: new Date().toISOString() }
  saveHabitsState(s)
  return s
}

/** 授模块勋章：该模块 10 项全部有记录才授；已授过的不重写获得时间。
 *  调用方须保证非预览模式。 */
export function recordHabitMedal(moduleId: number): HabitsState {
  const s = loadHabitsState()
  const medalId = habitMedalId(moduleId)
  if (!s.medals[medalId] && habitModuleDone(s, moduleId)) {
    s.medals[medalId] = new Date().toISOString()
    saveHabitsState(s)
  }
  return s
}
