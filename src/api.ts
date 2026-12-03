// 进度存储：优先 localStorage（key: number-logic-quest-progress-v1），
// 同时尝试把答题记录同步到 Worker /api/progress（D1）；无后端或请求失败时
// 静默 fallback 到 localStorage，页面绝不因 API 失败而报错。
// 不做登录/注册，不收集孩子姓名、照片等个人信息；device_id 只是本机随机串。

export interface AnswerRecord {
  questionId: string
  module: number
  correct: boolean
  answeredAt: string // ISO
}

export interface Progress {
  answered: Record<string, AnswerRecord> // questionId -> 最新一次记录
  stars: Record<string, number> // questionId -> 星星数（答对得 1 颗，最高 3 颗）
  lastPlayedAt: string | null
}

const KEY = 'number-logic-quest-progress-v1'
const DEVICE_KEY = 'number-logic-quest-device-v1'

export function getDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY)
    if (!id) {
      id = 'dev-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
      localStorage.setItem(DEVICE_KEY, id)
    }
    return id
  } catch {
    return 'dev-anon'
  }
}

export function emptyProgress(): Progress {
  return { answered: {}, stars: {}, lastPlayedAt: null }
}

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return emptyProgress()
    const p = JSON.parse(raw) as Progress
    if (!p || typeof p !== 'object' || !p.answered || !p.stars) return emptyProgress()
    return p
  } catch {
    return emptyProgress()
  }
}

export function saveProgress(p: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    // 存储满了或不可用：忽略，页面继续可用
  }
}

// 记录一次答题：本地先写，再异步同步云端（失败静默）。
export function recordAnswer(qid: string, module: number, correct: boolean): Progress {
  const p = loadProgress()
  const now = new Date().toISOString()
  p.answered[qid] = { questionId: qid, module, correct, answeredAt: now }
  if (correct) {
    p.stars[qid] = Math.min(3, (p.stars[qid] ?? 0) + 1)
  }
  p.lastPlayedAt = now
  saveProgress(p)
  // 云端同步：fire-and-forget，任何失败都不影响本地。
  try {
    void fetch('/api/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device_id: getDeviceId(),
        module,
        question_id: qid,
        correct: correct ? 1 : 0,
        answered_at: now,
      }),
    }).catch(() => undefined)
  } catch {
    // fetch 本身抛错（如离线）也忽略
  }
  return p
}

// ---------- 练功房进度：单独的 localStorage 键，只存本地，不走 D1 同步 ----------
// 决定（2026-12-03）：岛的 /api/progress 同步按 questionId 合并进岛进度，
// PR-Q* 一旦同步会污染 400 题计数；练功房进度只存本机，不上传、不拉取。
// 结构复用 Progress 的 answered 记录（questionId -> 最新一次记录），另加 groups
// （每组一轮的练完结果）；不设星星（练功房不设星星奖励），故无 stars 字段。
export interface PracticeGroupResult {
  done: boolean // 该组一轮答对 ≥10/12 题即练完
  correct: number // 该组最近一轮答对题数（12 题计）
}

export interface PracticeProgress {
  answered: Record<string, AnswerRecord> // PR-Q01..PR-Q60 -> 最新一次记录
  groups: Record<number, PracticeGroupResult> // 组号 1-5 -> 最近一轮结果
  lastPlayedAt: string | null
}

const PRACTICE_KEY = 'number-logic-quest-practice-v1'

export function emptyPracticeProgress(): PracticeProgress {
  return { answered: {}, groups: {}, lastPlayedAt: null }
}

export function loadPracticeProgress(): PracticeProgress {
  try {
    const raw = localStorage.getItem(PRACTICE_KEY)
    if (!raw) return emptyPracticeProgress()
    const p = JSON.parse(raw) as PracticeProgress
    if (!p || typeof p !== 'object' || !p.answered || !p.groups) return emptyPracticeProgress()
    return p
  } catch {
    return emptyPracticeProgress()
  }
}

export function savePracticeProgress(p: PracticeProgress): void {
  try {
    localStorage.setItem(PRACTICE_KEY, JSON.stringify(p))
  } catch {
    // 存储满了或不可用：忽略，页面继续可用
  }
}

// 记录练功房一次答题：只写本地，不同步云端（见本节顶部的决定）。
export function recordPracticeAnswer(qid: string, correct: boolean): PracticeProgress {
  const p = loadPracticeProgress()
  const now = new Date().toISOString()
  p.answered[qid] = { questionId: qid, module: 0, correct, answeredAt: now }
  p.lastPlayedAt = now
  savePracticeProgress(p)
  return p
}

// 记录一组一轮的结果：correct 为该轮 12 题计答对数，≥10 即 done。
export function recordPracticeGroup(group: number, correct: number): PracticeProgress {
  const p = loadPracticeProgress()
  p.groups[group] = { done: correct >= 10, correct }
  p.lastPlayedAt = new Date().toISOString()
  savePracticeProgress(p)
  return p
}
export async function trySyncFromCloud(): Promise<void> {
  try {
    const res = await fetch(`/api/progress?device_id=${encodeURIComponent(getDeviceId())}`)
    if (!res.ok) return
    const rows = (await res.json()) as AnswerRecord[]
    if (!Array.isArray(rows) || rows.length === 0) return
    const p = loadProgress()
    let changed = false
    for (const r of rows) {
      if (!r.questionId || !p.answered[r.questionId]) {
        p.answered[r.questionId] = r
        if (r.correct) p.stars[r.questionId] = Math.max(p.stars[r.questionId] ?? 0, 1)
        changed = true
      }
    }
    if (changed) saveProgress(p)
  } catch {
    // 无后端/离线：静默
  }
}
