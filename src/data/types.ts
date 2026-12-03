// 数字探险岛 · 题库类型定义
// 教育依据（真实通用框架，不虚构校名/课程名）：
// 1. 蒙台梭利 — 具体操作、感官体验：先动手数实物、摆卡片，再认数字
// 2. 瑞吉欧 — 探究提问：每题用情景故事提问，鼓励孩子说出“为什么”
// 3. HighScope（主动学习）— 孩子通过选择、操作、复述主动建构
// 4. 新加坡数学 CPA — 具体（实物）→ 图示（图画/点子）→ 抽象（数字算式）三步
// 5. 中国《3-6岁儿童学习与发展指南》— 数学认知目标：数数、比较、分类、
//    排序、简单加减、时间与空间感知

export type Visual =
  | { type: 'items'; items: string[] } // emoji 实物卡片，如 ['🍎','🍎','🍎']
  | { type: 'numbers'; items: string[] } // 数字卡片，如 ['3','4','5']
  | { type: 'sequence'; items: string[] } // 规律序列，'？' 为待填空，如 ['2','4','？','8']
  | { type: 'text'; text: string } // 大字图示，如 '🕖 早上 7 点'
  | { type: 'grid'; rows: string[][]; start: [number, number] | null } // 格子图：rows[行][列]（行从上往下数，列从左往右数，均从 0 起）；start 为起点 [行, 列]，无移动指令的定位题为 null

export interface Question {
  id: string // 如 M01-Q01
  module: number // 1-10
  level: 1 | 2 | 3 // 1星=5岁能做，2星=5-6岁，3星=6-7岁挑战
  title: string // 短标题，如“数一数小苹果”
  story: string // 恰好 1 句简洁情景，家长可朗读，讲清角色、目标和困境
  visual: Visual
  question: string // 题干，家长可朗读；加减必须藏在故事里，禁止裸算式 “3 + 4 = ？”
  options: string[] // 3-4 个选项，内容不重复
  answer: number // 正确选项下标（0 起）
  hint: string // 家长提示一句话
  explain: string // 无表扬语的讲解，含“因为…所以…”推理链；加法用凑十法、减法用破十法、不进位/不退位用数位方法
  skill: string // 能力标签，如“一一对应数数”
}

export interface ModuleMeta {
  id: number
  name: string
  emoji: string
  color: string
  desc: string
  skill: string
}

export const MODULES: ModuleMeta[] = [
  { id: 1, name: '密码锁大作战', emoji: '🔐', color: '#9775fa', desc: '开密码锁：连续数、单双数、数列规律，数到几百', skill: '数感与 100 以内加减' },
  { id: 2, name: '藏宝图方向课', emoji: '🗺️', color: '#4dabf7', desc: '按指令走格子、过迷宫、找宝藏，网格扩到 4×4 / 5×5', skill: '空间逻辑与方向' },
  { id: 3, name: '机关规律站', emoji: '🔁', color: '#ff922b', desc: '颜色、形状、数字规律，两步规律与 100 以内加减', skill: '规律发现与排序' },
  { id: 4, name: '小侦探找线索', emoji: '🔍', color: '#f783ac', desc: '排除法、找不同、按线索找人找物，多步推理', skill: '演绎推理' },
  { id: 5, name: '分宝藏公平会', emoji: '⚖️', color: '#ffd43b', desc: '平均分、试分拆分，怎么分才公平', skill: '平均分与比较推理' },
  { id: 6, name: '探险小卖部', emoji: '🛒', color: '#69db7c', desc: '够不够买、找零、凑钱，怎么搭配最划算', skill: '钱币与 100 以内加减' },
  { id: 7, name: '时间大作战', emoji: '🕐', color: '#38d9a9', desc: '钟表读数、时间推算与间隔，分钟数在 100 以内', skill: '时间顺序推理' },
  { id: 8, name: '图形拼搭工坊', emoji: '🔺', color: '#ffa94d', desc: '图形拼合、分类标准、影子配对，直角与对称轴', skill: '图形组合与分类' },
  { id: 9, name: '加减大冒险', emoji: '➕', color: '#ff6b6b', desc: '100 以内加减：不进位到进位、退位与混合，分级推进', skill: '100 以内加减（凑十法 / 破十法）' },
  { id: 10, name: '终极宝藏推理', emoji: '🏆', color: '#e599f7', desc: '多条件排序、多步推理、真假判断，综合运用', skill: '综合逻辑推理' },
]

export function moduleOf(q: Question): ModuleMeta {
  return MODULES[q.module - 1]
}
