// 数字探险岛 · 数字魔法关卡：3 个庆祝检查点（MS1/MS2/MS3 里程碑后出现）
// 依据：总协调员任务（2026-12-04）——每个魔法关卡复用孩子已通过关卡里的
//   3 道原题（题目、选项、答案、讲解一字不改，只换魔法包装文案），趣味复习，
//   不出新难题；通过后发 1 枚独一无二的魔法奖励进“魔法宝盒”（3/3）；
//   魔法关卡不卡下一级阶梯；家长预览可进看内容、不写进度、不发奖励。
// 复用题挑选（加法线与减法线兼顾、题型不重复）：
//   魔法一（MS1：L2加+L3减）：LD03 加法双倍数 3+3、LD11 通用减法 7−3、
//     PR-Q05 补数对 5 和 5 凑成 10。
//   魔法二（MS2：L5+L6）：PR-Q25 凑十 9+5、PR-Q31 凑十 7+6、
//     PR-Q42 破十 13−7。
//   魔法三（MS3：L10加+L10减）：LD51 两位数加两位数不进位 42+31、
//     M09-Q30 两位数加两位数进位 57+28、M09-Q34 两位数减两位数退位 62−37。
// 本文件只含定义与文案，不碰 localStorage（奖励存储见 ladderApi.recordMagic），
// 不含 JSX，可被检查脚本复用。
// 文案标准：严谨、简洁、准确，无表扬词堆砌（“太棒了”类一律不用）；
//   魔法趣味靠场景与奖励，不靠夸张文案。
// MAGIC_COPY 是魔法文案的唯一来源：App 内显示/朗读都用这里的字符串；
//   ~/workspace/research_notes/number-logic-quest/tts-audio/magic-copy.json
//   是同一份文案的音频清单，check-magic.mjs 逐字比对两者一致。
import type { LadderState } from './ladder'
import type { MedalShape } from './ladder'
import type { DrillLevelId } from '../components/bondDiagram'

/** 复用题里补题（LD）的分解图推导用关卡 id；PR 题按组号推导；M09 题无分解图 */
export const MAGIC_DRILL_LEVEL: Record<string, DrillLevelId> = {
  LD03: 'L2A',
  LD11: 'L3S',
  LD51: 'L10A',
}

export const MAGIC_COPY: Record<string, string> = {
  'magic1-intro': '魔法关卡一到了。星星亮起来了，复习 3 道 10 以内的加法和减法。',
  'magic1-celebrate': '3 道题都做对了，魔法关卡一完成。',
  'magic1-reward': '获得魔法彩虹星，放进魔法宝盒。',
  'magic2-intro': '魔法关卡二到了。水晶球亮起来了，复习 3 道 20 以内的进位加法和退位减法。',
  'magic2-celebrate': '3 道题都做对了，魔法关卡二完成。',
  'magic2-reward': '获得魔法数字水晶球，放进魔法宝盒。',
  'magic3-intro': '魔法关卡三到了。皇冠亮起来了，复习 3 道 100 以内的两位数加减法。',
  'magic3-celebrate': '3 道题都做对了，魔法关卡三完成。',
  'magic3-reward': '获得魔法百数皇冠，放进魔法宝盒。',
  'magic-wrong': '答错了，再想一想，看看提示再选一次。',
  'magic-box-title': '魔法宝盒',
  'magic-box-empty': '还没有魔法奖励，通过魔法关卡就能得到。',
  'magic-box-complete': '3 枚魔法奖励都集齐了，魔法宝盒满了。',
  'magic-preview-note': '家长预览中，只看不记分，奖励不放进宝盒。',
  'magic-task': '3 道题，都是你做过的原题，再做一次给魔法小精灵看。答错了没关系，看提示、再试一次就行。',
  'magic1-review': '复习 3 道 10 以内加减法',
  'magic2-review': '复习 3 道 20 以内进位加法和退位减法',
  'magic3-review': '复习 3 道 100 以内两位数加减法',
}

export interface MagicRewardDef {
  id: string // 'R-MAGIC1' | 'R-MAGIC2' | 'R-MAGIC3'
  name: string
  shape: MedalShape // 'rainbow-star' | 'crystal-ball' | 'crown'
  color: string
  emoji: string
}

export interface MagicLevelDef {
  id: string // 'magic1' | 'magic2' | 'magic3'
  name: string // '数字魔法关卡一'
  milestoneMedalId: string // 'M-MS1' | 'M-MS2' | 'M-MS3'
  milestoneName: string // '十以内小勇士'
  reviewText: string // 入口卡片：复习范围
  reward: MagicRewardDef
  /** 复用的 3 道原题题号（顺序即出场顺序） */
  questionIds: string[]
  intro: string
  celebrate: string
  rewardText: string
}

export const MAGIC_LEVELS: MagicLevelDef[] = [
  {
    id: 'magic1',
    name: '数字魔法关卡一',
    milestoneMedalId: 'M-MS1',
    milestoneName: '十以内小勇士',
    reviewText: MAGIC_COPY['magic1-review'],
    reward: { id: 'R-MAGIC1', name: '魔法彩虹星', shape: 'rainbow-star', color: '#f76707', emoji: '🌈' },
    questionIds: ['LD03', 'LD11', 'PR-Q05'],
    intro: MAGIC_COPY['magic1-intro'],
    celebrate: MAGIC_COPY['magic1-celebrate'],
    rewardText: MAGIC_COPY['magic1-reward'],
  },
  {
    id: 'magic2',
    name: '数字魔法关卡二',
    milestoneMedalId: 'M-MS2',
    milestoneName: '二十小达人',
    reviewText: MAGIC_COPY['magic2-review'],
    reward: { id: 'R-MAGIC2', name: '魔法数字水晶球', shape: 'crystal-ball', color: '#9775fa', emoji: '🔮' },
    questionIds: ['PR-Q25', 'PR-Q31', 'PR-Q42'],
    intro: MAGIC_COPY['magic2-intro'],
    celebrate: MAGIC_COPY['magic2-celebrate'],
    rewardText: MAGIC_COPY['magic2-reward'],
  },
  {
    id: 'magic3',
    name: '数字魔法关卡三',
    milestoneMedalId: 'M-MS3',
    milestoneName: '百数探险大师',
    reviewText: MAGIC_COPY['magic3-review'],
    reward: { id: 'R-MAGIC3', name: '魔法百数皇冠', shape: 'crown', color: '#f59f00', emoji: '👑' },
    questionIds: ['LD51', 'M09-Q30', 'M09-Q34'],
    intro: MAGIC_COPY['magic3-intro'],
    celebrate: MAGIC_COPY['magic3-celebrate'],
    rewardText: MAGIC_COPY['magic3-reward'],
  },
]

export const MAGIC_MAP: Record<string, MagicLevelDef> = Object.fromEntries(
  MAGIC_LEVELS.map((m) => [m.id, m]),
)

/** 魔法关卡是否出现：对应里程碑勋章到手才出现；家长预览下全部出现（只看不记分） */
export function magicUnlocked(state: LadderState, magicId: string, preview = false): boolean {
  if (preview) return true
  const def = MAGIC_MAP[magicId]
  if (!def) return false
  return !!state.medals[def.milestoneMedalId]
}

/** 该魔法关卡是否已通过（奖励已收进宝盒） */
export function magicEarned(state: LadderState, magicId: string): boolean {
  return !!state.magic?.[magicId]
}

/** 魔法宝盒计数：已收奖励数 / 3 */
export function magicCount(state: LadderState): number {
  return MAGIC_LEVELS.filter((m) => magicEarned(state, m.id)).length
}
