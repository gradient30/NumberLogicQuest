// 数字探险岛 · 升级之路存储：阶梯进度、家长预览、已有进度迁移
// 键：
//   number-logic-quest-ladder-v1（本机，只存本机，不同步云端）
//   number-logic-quest-parent-preview-v1（本机，'1' 开 / '0' 关，默认关）
// 迁移（设计稿 §6）：已有进度全部保留、不清空。
//   - 练功房 groups 缺失时按 answered ≥10/12 一次性回填 done=true（不覆盖已有记录）
//   - 阶梯 trained 从练功房 answered + 岛屿 answered 派生（题池内每题至少答过 1 次）
//   - 测验与勋章从零开始。
import {
  LADDER_LEVELS,
  MEDALS,
  emptyLadderState,
  levelPassed,
  milestoneEarned,
  poolIdsOfLevel,
  reviewDue,
} from './data/ladder'
import type { LadderState } from './data/ladder'
import { getDeviceId, loadPracticeProgress, loadProgress, recordPracticeGroup, savePracticeProgress } from './api'
import type { PracticeProgress, Progress } from './api'
import { HABITS_KEY } from './habitsApi'

export const LADDER_KEY = 'number-logic-quest-ladder-v1'
export const PARENT_PREVIEW_KEY = 'number-logic-quest-parent-preview-v1'

export function loadLadderState(): LadderState {
  try {
    const raw = localStorage.getItem(LADDER_KEY)
    if (!raw) return emptyLadderState()
    const s = JSON.parse(raw) as LadderState
    if (!s || typeof s !== 'object' || !s.trained || !s.quizzes || !s.medals || !s.reviews) {
      return emptyLadderState()
    }
    // 兼容魔法关卡上线前存的状态：缺 magic 字段时补空对象，不清空已有进度
    if (!s.magic || typeof s.magic !== 'object') s.magic = {}
    return s
  } catch {
    return emptyLadderState()
  }
}

export function saveLadderState(s: LadderState): void {
  try {
    localStorage.setItem(LADDER_KEY, JSON.stringify(s))
  } catch {
    // 存储不可用：忽略，页面继续可用
  }
}

// ---------- 家长预览 ----------
export function loadParentPreview(): boolean {
  try {
    return localStorage.getItem(PARENT_PREVIEW_KEY) === '1'
  } catch {
    return false
  }
}

export function setParentPreview(on: boolean): void {
  try {
    localStorage.setItem(PARENT_PREVIEW_KEY, on ? '1' : '0')
  } catch {
    // 忽略
  }
}

/** 成人算术验证题：两位数加法（47+25 这类），每次打开开关时重新出 */
export function makeAdultCheck(): { a: number; b: number; answer: number } {
  const a = 10 + Math.floor(Math.random() * 80)
  const b = 10 + Math.floor(Math.random() * 80)
  return { a, b, answer: a + b }
}

// ---------- 迁移（上线首次加载时跑一次；幂等，不覆盖已有记录） ----------
// 练功房 groups 回填：某组 groups 缺失、但 answered 里该组 12 题答对 ≥10 → done=true。
// 阶梯 trained 派生：L1/L3/L5/L6/L8/L9 的题池题号若在练功房或岛屿 answered 里出现过，
//   即记为该级已训练（训练完成只看“答过”，不看对错，与 §3.2 一致）。
export function migrateLegacyProgress(): { practiceBackfilled: number[]; ladderDerived: string[] } {
  const practiceBackfilled: number[] = []
  const ladderDerived: string[] = []
  try {
    const pp: PracticeProgress = loadPracticeProgress()
    let practiceChanged = false
    for (let g = 1; g <= 5; g++) {
      if (pp.groups[g]) continue
      const ids = Array.from({ length: 12 }, (_, i) => `PR-Q${String((g - 1) * 12 + i + 1).padStart(2, '0')}`)
      const correct = ids.filter((id) => pp.answered[id]?.correct).length
      if (correct >= 10) {
        pp.groups[g] = { done: true, correct }
        practiceChanged = true
        practiceBackfilled.push(g)
      }
    }
    if (practiceChanged) savePracticeProgress(pp)

    const island: Progress = loadProgress()
    const answeredIds = new Set([
      ...Object.keys(pp.answered),
      ...Object.keys(island.answered),
    ])
    const ladder = loadLadderState()
    let ladderChanged = false
    for (const level of LADDER_LEVELS) {
      if (level.comingSoon) continue
      const pool = poolIdsOfLevel(level.id)
      const hit = pool.filter((id) => answeredIds.has(id))
      if (hit.length === 0) continue
      const cur = new Set(ladder.trained[level.id] ?? [])
      let added = false
      for (const id of hit) {
        if (!cur.has(id)) {
          cur.add(id)
          added = true
        }
      }
      if (added) {
        ladder.trained[level.id] = [...cur]
        ladderChanged = true
        ladderDerived.push(level.id)
      }
    }
    if (ladderChanged) saveLadderState(ladder)
  } catch {
    // 迁移失败不阻塞页面
  }
  return { practiceBackfilled, ladderDerived }
}

// ---------- 阶梯答题记录（预览模式下调用方不得调用，见 App.tsx） ----------
export function recordLadderTrained(levelId: string, questionId: string): LadderState {
  const s = loadLadderState()
  const cur = new Set(s.trained[levelId] ?? [])
  cur.add(questionId)
  s.trained[levelId] = [...cur]
  saveLadderState(s)
  return s
}

/** 记录一次测验：score 为 10 道答对数；≥8 通过 → 授关卡勋章（+可能触发的里程碑），并设复查到期日 */
export function recordLadderQuiz(levelId: string, score: number): LadderState {
  const s = loadLadderState()
  const prev = s.quizzes[levelId]
  const passed = score >= 8
  s.quizzes[levelId] = {
    passed: prev?.passed === true || passed,
    best: Math.max(prev?.best ?? 0, score),
    attempts: (prev?.attempts ?? 0) + 1,
    lastAt: new Date().toISOString(),
  }
  if (passed) {
    const def = LADDER_LEVELS.find((l) => l.id === levelId)
    if (def && !s.medals[def.medalId]) {
      const now = new Date()
      s.medals[def.medalId] = now.toISOString()
      s.reviews[levelId] = {
        dueAt: new Date(now.getTime() + 7 * 86400000).toISOString(),
        dimmed: false,
        lastScore: null,
        lastAt: null,
      }
    }
    // 里程碑：前置关卡全部通过即授（获得时间取本次测验时间）
    for (const m of MEDALS) {
      if (m.line !== 'milestone' || s.medals[m.id]) continue
      if (milestoneEarned(s, m)) s.medals[m.id] = new Date().toISOString()
    }
  }
  saveLadderState(s)
  return s
}

/** 记录一次 7 天小复查：5 题答对 score；≥4 保持闪亮并顺延 7 天；没过只变暗，不收回 */
export function recordLadderReview(levelId: string, score: number): LadderState {
  const s = loadLadderState()
  const now = new Date()
  const keep = score >= 4
  s.reviews[levelId] = {
    dueAt: keep
      ? new Date(now.getTime() + 7 * 86400000).toISOString()
      : (s.reviews[levelId]?.dueAt ?? now.toISOString()),
    dimmed: !keep,
    lastScore: score,
    lastAt: now.toISOString(),
  }
  saveLadderState(s)
  return s
}

/** 记录一次魔法关卡通过：奖励收进宝盒（magic[id] = 获得时间）。
 *  已收过的关卡不再重写时间（再玩一次不重复发奖）。调用方须保证非预览模式。 */
export function recordMagic(magicId: string): LadderState {
  const s = loadLadderState()
  if (!s.magic) s.magic = {}
  if (!s.magic[magicId]) s.magic[magicId] = new Date().toISOString()
  saveLadderState(s)
  return s
}

export function clearLocalLearningProgress(): void {
  try {
    localStorage.removeItem('number-logic-quest-progress-v1')
    localStorage.removeItem('number-logic-quest-practice-v1')
    localStorage.removeItem(LADDER_KEY)
    localStorage.removeItem(HABITS_KEY)
    setParentPreview(false)
  } catch {
    // 忽略
  }
  // 云端也清：只删本 device_id 的 D1 行（POST /api/progress/clear），否则下次
  // 挂载 trySyncFromCloud 会把云端记录合并回来、本地清空被“复活”。
  // best-effort：网络失败不阻塞本地清空、不报错打断用户。
  try {
    void fetch('/api/progress/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device_id: getDeviceId() }),
    }).catch(() => undefined)
  } catch {
    // fetch 本身抛错（如离线）也忽略
  }
}

export { reviewDue, levelPassed }
export type { LadderState }
