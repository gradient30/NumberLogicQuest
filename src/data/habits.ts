// 数字探险岛 · 生活习惯小岛：5 个模块、50 道题（中班，约 4–5 岁）
// 本文件是生活习惯小岛的唯一数据源，只含定义与文案，不含 JSX，
// 不碰 localStorage，不碰语音生成，不推代码。
// 文案标准：语言比数学题更简单，短句、多图、少字；scenario 恰好 1 句；
//   explain 1–3 句短句，含“因为…所以…”推理链；不写表扬词堆砌
//   （配对题每对给一句，避免错配；其余题一般 1–2 句）；
//   （“太棒了”类一律不用）；全部正向引导，不贴标签、不羞辱、不吓唬。
// 营养知识只写有把握的通识（中国居民膳食指南学龄前儿童相关常识）：
//   蛋白质帮助长高长力气；钙帮助骨头牙齿结实；维生素 A 保护眼睛、
//   维生素 C 帮助少生病、维生素 D 帮助身体用好钙；膳食纤维帮助肚子舒服；
//   水帮助身体工作。不编造任何具体数值，不写医学断言、不写疾病名称。
// HABIT_COPY 是生活习惯小岛文案的唯一来源：App 内显示/朗读都用这里的字符串；
//   ~/workspace/research_notes/number-logic-quest/tts-audio/habits-copy.json
//   是同一份文案的音频清单，verify-habits.mjs 逐字比对两者一致。
//   habits-copy.json 由 scripts/gen-habits-copy.mjs 从本文件生成，不手写第二份。

export type HabitKind = 'choice' | 'match' | 'plate' | 'sort' | 'race'

export interface HabitStep {
  question: string
  options: string[] // choice: 3 个；match: 6 张卡（3 对，App 端打乱）；plate/sort: 按步给
  answer: number | number[] // choice: 正确下标；match: 配对表，answer[i] = 与第 i 张卡配对的下标；sort: 正确顺序的下标排列；race: 不用，固定 0
  hint: string
  explain: string
}

export interface HabitItem {
  id: string // 'H1-01' … 'H5-10'
  module: 1 | 2 | 3 | 4 | 5
  kind: HabitKind
  title: string
  scenario: string // 恰好 1 句简短情景
  visual: string[] // emoji 或图示 key
  steps: HabitStep[] // choice/match: 1 步；plate: 3 步（一格一步：主食/蛋白质/蔬菜）；sort: 1 步；race: 1 步（说明步，question 为玩法说明）
  race?: { seconds: number; foods: string[]; starsAt: [number, number, number] } // 仅 race：限时秒数、可点的食物、得 1/2/3 星要吃掉的数量
}

export interface HabitModuleDef {
  id: 1 | 2 | 3 | 4 | 5
  name: string
  emoji: string
  color: string
  desc: string
  medal: { id: string; name: string; emoji: string; color: string }
  intro: string // 模块介绍语（放进 COPY）
}

export const HABIT_COPY: Record<string, string> = {
  'habits-title': '生活习惯小岛',
  'habits-entry': '生活习惯小岛到了，来学吃饭、学好习惯、学运动。',
  'habits-desc': '吃饭、好习惯、自己动手、早睡早起、运动，一共五个小岛。',
  'habit-m1-intro': '吃饭小达人：认识鸡蛋、牛奶、蔬菜，知道它们怎么帮身体长大。',
  'habit-m2-intro': '好习惯小卫士：走路轻轻走，撞到别人说对不起，想要先问一问。',
  'habit-m3-intro': '自理小能手：自己穿衣、洗手、刷牙、整理玩具。',
  'habit-m4-intro': '生活小习惯：早睡早起、有礼貌、排队等一等。',
  'habit-m5-intro': '运动小健将：跑、跳、单脚站、拍球、钻爬，动起来。',
  'habit-race-how': '吃饭小比赛：时间到了之前，点一点盘子里的食物，把它们吃掉，吃得越多，星星越多。',
  'habit-match-how': '先点左边一个，再点右边一个，配对了打勾。',
  'habit-race-timeup': '时间到了，看看你吃了多少。',
  'habit-race-again': '再比一次。',
  'habit-correct': '答对了。',
  'habit-wrong': '再想一想，看看提示再选一次。',
  'habit-try-again': '再试一次。',
  'habit-module-complete': '这一组都做完了。',
  'habit-m1-reward': '获得营养小达人勋章，放进习惯宝盒。',
  'habit-m2-reward': '获得礼貌小卫士勋章，放进习惯宝盒。',
  'habit-m3-reward': '获得自理小能手勋章，放进习惯宝盒。',
  'habit-m4-reward': '获得习惯小明星勋章，放进习惯宝盒。',
  'habit-m5-reward': '获得运动小健将勋章，放进习惯宝盒。',
  'habit-box-title': '习惯宝盒',
  'habit-box-empty': '还没有习惯勋章，做完一组就能得到。',
  'habit-box-complete': '习惯勋章都集齐了，习惯宝盒满了。',
  'habit-preview-note': '家长预览中，只看不记分，勋章不放进宝盒。',
}

export const HABIT_MODULES: HabitModuleDef[] = [
  {
    id: 1, name: '吃饭小达人', emoji: '🍽️', color: '#69db7c', desc: '认识鸡蛋、牛奶、蔬菜，搭配一顿饭',
    medal: { id: 'H-M1', name: '营养小达人', emoji: '🥦', color: '#69db7c' },
    intro: HABIT_COPY['habit-m1-intro'],
  },
  {
    id: 2, name: '好习惯小卫士', emoji: '🤝', color: '#4dabf7', desc: '走路轻轻走，撞到说对不起，想要先问一问',
    medal: { id: 'H-M2', name: '礼貌小卫士', emoji: '🤝', color: '#4dabf7' },
    intro: HABIT_COPY['habit-m2-intro'],
  },
  {
    id: 3, name: '自理小能手', emoji: '🧼', color: '#ff922b', desc: '自己穿衣、洗手、刷牙、整理玩具',
    medal: { id: 'H-M3', name: '自理小能手', emoji: '🧼', color: '#ff922b' },
    intro: HABIT_COPY['habit-m3-intro'],
  },
  {
    id: 4, name: '生活小习惯', emoji: '🌙', color: '#9775fa', desc: '早睡早起、有礼貌、排队等一等',
    medal: { id: 'H-M4', name: '习惯小明星', emoji: '⭐', color: '#9775fa' },
    intro: HABIT_COPY['habit-m4-intro'],
  },
  {
    id: 5, name: '运动小健将', emoji: '⚽', color: '#ff6b6b', desc: '跑、跳、单脚站、拍球、钻爬',
    medal: { id: 'H-M5', name: '运动小健将', emoji: '⚽', color: '#ff6b6b' },
    intro: HABIT_COPY['habit-m5-intro'],
  },
]

export const HABIT_ITEMS: HabitItem[] = [
  // ============ 模块 1 · 吃饭小达人（H1-01 … H1-10） ============
  {
    id: 'H1-01', module: 1, kind: 'match', title: '食物找朋友',
    scenario: '小熊的午饭盘里有鸡蛋、牛奶和西兰花，它们各有一个好朋友。',
    visual: ['🥚', '🥛', '🥦'],
    steps: [{
      question: '把食物和它的好朋友连起来。',
      options: ['🥚 鸡蛋', '🥛 牛奶', '🥦 西兰花', '💪 长高长力气', '🦷 骨头牙齿结实', '👀 眼睛亮亮的'],
      answer: [3, 4, 5, 0, 1, 2],
      hint: '想一想，鸡蛋帮身体长高长力气，牛奶帮骨头牙齿结实。',
      explain: '因为鸡蛋里有蛋白质，所以吃了能长高长力气。因为牛奶里有钙，所以骨头和牙齿会结实。因为西兰花里有维生素 A，所以眼睛会亮亮的。',
    }],
  },
  {
    id: 'H1-02', module: 1, kind: 'match', title: '蔬菜找朋友',
    scenario: '菜园里长出了胡萝卜、西红柿和菠菜，它们也想找好朋友。',
    visual: ['🥕', '🍅', '🥬'],
    steps: [{
      question: '把蔬菜和它的好朋友连起来。',
      options: ['🥕 胡萝卜', '🍅 西红柿', '🥬 菠菜', '👀 眼睛亮亮的', '🛡️ 少生病', '😌 肚子舒服'],
      answer: [3, 4, 5, 0, 1, 2],
      hint: '胡萝卜帮眼睛，西红柿帮身体少生病，菠菜帮肚子舒服。',
      explain: '因为胡萝卜里有维生素 A，所以眼睛会亮亮的。因为西红柿里有维生素 C，所以身体少生病。因为菠菜里有膳食纤维，所以肚子会舒服。',
    }],
  },
  {
    id: 'H1-03', module: 1, kind: 'choice', title: '不爱吃蔬菜会怎样',
    scenario: '小兔子不爱吃蔬菜，只爱吃白米饭。',
    visual: ['🥬', '🍚'],
    steps: [{
      question: '不吃蔬菜，身体会怎么样？',
      options: ['眼睛没有以前亮，身体也没有以前结实', '跑得更快', '长得更快'],
      answer: 0,
      hint: '蔬菜里有维生素，能让眼睛亮亮的，身体结实。',
      explain: '因为蔬菜里有维生素，所以不吃一点，眼睛没有以前亮，身体也没有以前结实。',
    }],
  },
  {
    id: 'H1-04', module: 1, kind: 'choice', title: '没力气了',
    scenario: '小猫今天没有吃鸡蛋，也没有吃肉，玩了一会儿就想坐下歇一歇。',
    visual: ['🥚', '🍗'],
    steps: [{
      question: '不吃鸡蛋和肉，身体会怎么样？',
      options: ['没力气，容易累', '长得更快', '跑得更快'],
      answer: 0,
      hint: '鸡蛋和肉里有蛋白质，是让身体有力气的。',
      explain: '因为鸡蛋和肉里有蛋白质，所以不吃一点，身体会没力气，容易累。',
    }],
  },
  {
    id: 'H1-05', module: 1, kind: 'choice', title: '牛奶的本领',
    scenario: '小牛爱喝牛奶，牙齿白白的，骨头结实。',
    visual: ['🥛'],
    steps: [{
      question: '牛奶里有什么，能让骨头和牙齿结实？',
      options: ['钙', '糖', '水'],
      answer: 0,
      hint: '牛奶里有钙，钙能让骨头和牙齿结实。',
      explain: '因为牛奶里有钙，所以喝了牛奶，骨头和牙齿会结实。',
    }],
  },
  {
    id: 'H1-06', module: 1, kind: 'choice', title: '维生素 D 的本领',
    scenario: '小熊喝完牛奶，又到院子里晒了晒太阳。',
    visual: ['🥛', '☀️'],
    steps: [{
      question: '身体要用什么，才能用好牛奶里的钙？',
      options: ['维生素 D', '巧克力酱', '果汁'],
      answer: 0,
      hint: '晒晒太阳，身体里就有维生素 D，能帮身体用好钙。',
      explain: '因为维生素 D 能帮助身体用好钙，所以喝牛奶、晒一小会儿太阳，骨头会更结实。',
    }],
  },
  {
    id: 'H1-07', module: 1, kind: 'choice', title: '口渴了喝水',
    scenario: '小狗跑了一圈回来，口渴了，想喝点东西。',
    visual: ['💧'],
    steps: [{
      question: '口渴了，喝什么最好？',
      options: ['水', '汽水', '果汁'],
      answer: 0,
      hint: '水能帮助身体工作，口渴了喝水最好。',
      explain: '因为水能帮助身体工作，所以口渴了，喝水最好。',
    }],
  },
  {
    id: 'H1-08', module: 1, kind: 'plate', title: '午饭彩虹餐盘',
    scenario: '中午吃饭了，小熊要给自己搭配一盘午饭。',
    visual: ['🍚', '🍗', '🍅'],
    steps: [
      {
        question: '先选一样主食，放在盘子中间。',
        options: ['米饭', '鸡蛋', '青菜'],
        answer: 0,
        hint: '米饭、面条、馒头都是主食。',
        explain: '因为米饭是主食，所以先把米饭放在盘子中间。',
      },
      {
        question: '再选一样有蛋白质的，帮身体长高长力气。',
        options: ['鸡腿', '胡萝卜', '面条'],
        answer: 0,
        hint: '鸡腿、鸡蛋、鱼里都有蛋白质。',
        explain: '因为鸡腿里有蛋白质，所以吃了能长高长力气。',
      },
      {
        question: '最后选一样蔬菜，让盘子五颜六色。',
        options: ['西红柿', '牛奶', '馒头'],
        answer: 0,
        hint: '西红柿、青菜、胡萝卜都是蔬菜。',
        explain: '因为西红柿是蔬菜，所以放在盘子里，午饭就搭配好了。',
      },
    ],
  },
  {
    id: 'H1-09', module: 1, kind: 'plate', title: '早餐彩虹餐盘',
    scenario: '早上起床了，小兔子要给自己搭配一顿早饭。',
    visual: ['🍞', '🥛', '🥒'],
    steps: [
      {
        question: '先选一样主食，放在盘子中间。',
        options: ['馒头', '苹果', '鸡蛋'],
        answer: 0,
        hint: '馒头、面包、米粥都是主食。',
        explain: '因为馒头是主食，所以先把馒头放在盘子中间。',
      },
      {
        question: '再选一样有蛋白质的，帮身体长高长力气。',
        options: ['鸡蛋', '青菜', '米饭'],
        answer: 0,
        hint: '鸡蛋、牛奶里都有蛋白质。',
        explain: '因为鸡蛋里有蛋白质，所以吃了能长高长力气。',
      },
      {
        question: '最后选一样蔬菜，让早饭五颜六色。',
        options: ['黄瓜', '面条', '鸡腿'],
        answer: 0,
        hint: '黄瓜、西红柿、青菜都是蔬菜。',
        explain: '因为黄瓜是蔬菜，所以放在盘子里，早饭就搭配好了。',
      },
    ],
  },
  {
    id: 'H1-10', module: 1, kind: 'race', title: '吃饭小比赛',
    scenario: '学校里吃饭有比赛，把盘子里的饭都吃完，就能得到小星星。',
    visual: ['🍚', '🥚', '🥛', '🥦'],
    steps: [{
      question: '吃饭小比赛开始了，时间到了之前，点一点盘子里的食物，每一口都嚼一嚼再吃掉，把它们都吃完。',
      options: ['🍚 米饭', '🥚 鸡蛋', '🥛 牛奶', '🥦 西兰花', '🥕 胡萝卜', '🍅 西红柿', '🍎 苹果', '🍗 鸡腿', '🍞 面包', '🥬 青菜'],
      answer: 0,
      hint: '点一点食物，就能把它吃掉。',
      explain: '因为每一口都嚼一嚼再咽下去，所以吃得香，也能得到小星星。',
    }],
    race: {
      seconds: 60,
      foods: ['🍚 米饭', '🥚 鸡蛋', '🥛 牛奶', '🥦 西兰花', '🥕 胡萝卜', '🍅 西红柿', '🍎 苹果', '🍗 鸡腿', '🍞 面包', '🥬 青菜'],
      starsAt: [5, 8, 10],
    },
  },

  // ============ 模块 2 · 好习惯小卫士（H2-01 … H2-10） ============
  {
    id: 'H2-01', module: 2, kind: 'choice', title: '轻轻绕过去',
    scenario: '小明走在路上，看到一颗小石子，脚有点想踢一踢。',
    visual: ['🪨', '🚶'],
    steps: [{
      question: '看到路上的小石子，应该怎么做？',
      options: ['轻轻绕过去', '踢一脚玩', '踩着它跳一跳'],
      answer: 0,
      hint: '小石子踢飞了，会碰到别人。',
      explain: '因为小石子踢飞了会碰到别人，所以轻轻绕过去最安全。',
    }],
  },
  {
    id: 'H2-02', module: 2, kind: 'choice', title: '路中间的小树枝',
    scenario: '小区里有一根小树枝，掉在路中间。',
    visual: ['🌿'],
    steps: [{
      question: '看到路中间的小树枝，怎么做？',
      options: ['绕开走过去', '用脚踢到一边去', '站在上面踩着玩'],
      answer: 0,
      hint: '路中间的东西，绕开走就好。',
      explain: '因为踢东西会碰到别人，所以绕开走过去。',
    }],
  },
  {
    id: 'H2-03', module: 2, kind: 'choice', title: '撞到别人了',
    scenario: '小红跑着跑着，不小心撞到了前面的小朋友，他揉着胳膊。',
    visual: ['🤝'],
    steps: [{
      question: '撞到别人了，应该怎么做？',
      options: ['说对不起，问他疼不疼', '马上跑开', '笑一笑走开'],
      answer: 0,
      hint: '撞到别人，先说对不起，再问问他疼不疼。',
      explain: '因为说对不起能让别人心里舒服一点，所以撞到别人要先说对不起。',
    }],
  },
  {
    id: 'H2-04', module: 2, kind: 'choice', title: '被撞到的感觉',
    scenario: '如果你在排队，有人从后面撞了你一下，你的背有点疼。',
    visual: ['💭'],
    steps: [{
      question: '被撞到的时候，你是什么感觉？',
      options: ['有点疼，希望他说对不起', '很开心', '什么感觉也没有'],
      answer: 0,
      hint: '想一想，别人撞到你的时候，你希望他怎么做。',
      explain: '因为被撞到会有点疼，所以撞到别人要说对不起，问问他疼不疼。',
    }],
  },
  {
    id: 'H2-05', module: 2, kind: 'choice', title: '想吃别人的饼干',
    scenario: '同桌的饼干闻起来很香，小刚也想吃一块。',
    visual: ['🍪'],
    steps: [{
      question: '想吃别人的饼干，应该怎么做？',
      options: ['先问一问他，可不可以分一点', '直接拿过来吃', '趁他不注意拿走'],
      answer: 0,
      hint: '别人的东西，先问一问再拿。',
      explain: '因为饼干是别人的，所以想吃要先问一问，别人同意了再吃。',
    }],
  },
  {
    id: 'H2-06', module: 2, kind: 'choice', title: '换着吃',
    scenario: '小丽有一个苹果，小刚有一个香蕉，小丽想吃香蕉。',
    visual: ['🍎', '🍌'],
    steps: [{
      question: '想吃别人的香蕉，可以怎么做？',
      options: ['问他要不要换着吃', '直接抢过来', '把苹果藏起来'],
      answer: 0,
      hint: '换着吃，两个人都能吃到两种水果。',
      explain: '因为换着吃，两个人都能吃到两种水果，所以问一问要不要换着吃。',
    }],
  },
  {
    id: 'H2-07', module: 2, kind: 'choice', title: '分给别人',
    scenario: '家里买了好多橘子，邻居小朋友来家里玩。',
    visual: ['🍊'],
    steps: [{
      question: '家里有好多橘子，可以怎么做？',
      options: ['分给他一个，一起吃', '藏起来不给他看', '说家里没有橘子'],
      answer: 0,
      hint: '分给别人一个，一起吃更开心。',
      explain: '因为分给别人一起吃，所以两个人都会很开心。',
    }],
  },
  {
    id: 'H2-08', module: 2, kind: 'choice', title: '眼睛看前面的路',
    scenario: '小明走在小区里，前面有一辆小车停在路边。',
    visual: ['👀', '🚶'],
    steps: [{
      question: '走路的时候，眼睛应该看哪里？',
      options: ['看前面的路', '看天上的云', '低头看自己的脚尖'],
      answer: 0,
      hint: '眼睛看前面的路，才不会撞到东西。',
      explain: '因为眼睛看前面的路，所以能看到小车，也不会撞到别人。',
    }],
  },
  {
    id: 'H2-09', module: 2, kind: 'choice', title: '身体小刹车',
    scenario: '小红跑得很快，前面有一个小朋友慢慢走着。',
    visual: ['🛑'],
    steps: [{
      question: '跑着跑着前面有人，身体要怎么做？',
      options: ['慢慢停下来，像踩了小刹车', '继续冲过去', '闭上眼睛跑'],
      answer: 0,
      hint: '前面有人，先慢慢停下来。',
      explain: '因为慢慢停下来不会撞到别人，所以跑步的时候要记得踩小刹车。',
    }],
  },
  {
    id: 'H2-10', module: 2, kind: 'match', title: '行为找朋友',
    scenario: '小熊想做好习惯小卫士，这些做法各有一个好朋友。',
    visual: ['🤝', '🍪', '🚶'],
    steps: [{
      question: '把做法和它的好朋友连起来。',
      options: ['撞到别人', '想吃别人的饼干', '走路踢东西', '🙏 说对不起', '🙋 先问一问', '🚶 轻轻绕过去'],
      answer: [3, 4, 5, 0, 1, 2],
      hint: '撞到别人说对不起，想吃先问一问，踢东西要轻轻绕过去。',
      explain: '因为说对不起、先问一问、轻轻绕过去都是好做法，所以记住它们，走路、吃饭都用得上。',
    }],
  },

  // ============ 模块 3 · 自理小能手（H3-01 … H3-10） ============
  {
    id: 'H3-01', module: 3, kind: 'sort', title: '洗手排一排',
    scenario: '小明玩完玩具，手脏脏的，要去洗手了。',
    visual: ['🧼', '🤲'],
    steps: [{
      question: '把洗手的步骤按顺序排一排。',
      options: ['冲干净', '打湿手', '擦干', '抹肥皂', '搓手心手背', '搓手指缝'],
      answer: [1, 3, 4, 5, 0, 2],
      hint: '先打湿手，再抹肥皂，搓一搓，最后冲干净、擦干。',
      explain: '因为按顺序洗手，手才能洗干净，所以打湿、抹肥皂、搓一搓、冲干净、擦干，一步都不能少。',
    }],
  },
  {
    id: 'H3-02', module: 3, kind: 'choice', title: '穿衣服的顺序',
    scenario: '早上起床了，小红要自己穿衣服。',
    visual: ['👕'],
    steps: [{
      question: '穿衣服，先穿什么？',
      options: ['先穿内衣，再穿外套', '先穿外套，再穿内衣', '只穿外套，不穿内衣'],
      answer: 0,
      hint: '内衣贴着身体穿，外套穿在最外面。',
      explain: '因为内衣贴着身体穿，所以先穿内衣，再穿外套。',
    }],
  },
  {
    id: 'H3-03', module: 3, kind: 'choice', title: '刷牙刷哪里',
    scenario: '晚上睡觉前，小明拿起牙刷要刷牙了。',
    visual: ['🪥'],
    steps: [{
      question: '刷牙要刷哪里？',
      options: ['牙齿前面、后面都要刷', '只刷前面的牙齿', '只刷舌头'],
      answer: 0,
      hint: '前面的牙齿、后面的牙齿都要刷到。',
      explain: '因为每颗牙齿都要刷干净，所以前面、后面都要刷一刷。',
    }],
  },
  {
    id: 'H3-04', module: 3, kind: 'choice', title: '整理玩具',
    scenario: '小红玩完了积木，地上摆得满满的。',
    visual: ['🧸'],
    steps: [{
      question: '玩完积木，应该怎么做？',
      options: ['把积木放回玩具箱', '放在地上不管', '等妈妈来收'],
      answer: 0,
      hint: '玩完了，把玩具送回它们的家。',
      explain: '因为玩具放回玩具箱，下次玩的时候一下子就能找到，所以玩完要自己收好。',
    }],
  },
  {
    id: 'H3-05', module: 3, kind: 'choice', title: '自己拿勺子',
    scenario: '中午吃饭了，小明面前有一碗饭和一把勺子。',
    visual: ['🥄'],
    steps: [{
      question: '吃饭的时候，勺子应该怎么拿？',
      options: ['自己拿勺子，一口一口慢慢吃', '等妈妈喂', '把勺子扔在桌子上'],
      answer: 0,
      hint: '自己拿勺子，一口一口吃。',
      explain: '因为自己拿勺子吃饭，所以能一口一口慢慢吃，吃得又香又干净。',
    }],
  },
  {
    id: 'H3-06', module: 3, kind: 'sort', title: '刷牙排一排',
    scenario: '小红吃完晚饭，要去刷牙了。',
    visual: ['🪥'],
    steps: [{
      question: '把刷牙的步骤按顺序排一排。',
      options: ['漱口', '挤牙膏', '刷牙齿'],
      answer: [1, 2, 0],
      hint: '先挤牙膏，再刷牙齿，最后漱口。',
      explain: '因为先挤牙膏，再刷牙齿，最后漱口，所以牙齿刷得干干净净。',
    }],
  },
  {
    id: 'H3-07', module: 3, kind: 'choice', title: '洗脸用毛巾',
    scenario: '早上起床，小明的脸有点脏，要洗脸了。',
    visual: ['🧺'],
    steps: [{
      question: '洗脸用什么？',
      options: ['自己的小毛巾', '自己的袖子', '妈妈的围裙'],
      answer: 0,
      hint: '用自己的小毛巾洗脸，洗得最干净。',
      explain: '因为小毛巾是洗脸用的，所以用自己的小毛巾洗脸，脸洗得干干净净。',
    }],
  },
  {
    id: 'H3-08', module: 3, kind: 'choice', title: '上完厕所洗手',
    scenario: '小红上完厕所，出来了。',
    visual: ['🚻', '🧼'],
    steps: [{
      question: '上完厕所，要先做什么？',
      options: ['去洗手', '直接去玩玩具', '先去喝水'],
      answer: 0,
      hint: '上完厕所，手上有小脏东西，要洗干净。',
      explain: '因为上完厕所手上会有小脏东西，所以要先去洗手，再去玩。',
    }],
  },
  {
    id: 'H3-09', module: 3, kind: 'choice', title: '脱下的衣服',
    scenario: '晚上睡觉前，小明脱下了白天穿的衣服。',
    visual: ['👕', '🪑'],
    steps: [{
      question: '脱下的衣服放在哪里？',
      options: ['叠好放在椅子上', '扔在地上', '塞进被子里'],
      answer: 0,
      hint: '脱下的衣服叠一叠，放好。',
      explain: '因为衣服叠好放在椅子上，所以明天早上一下子就能找到。',
    }],
  },
  {
    id: 'H3-10', module: 3, kind: 'choice', title: '脏袜子放哪里',
    scenario: '小红跑了一天，袜子脏脏的，脱下来了。',
    visual: ['🧦'],
    steps: [{
      question: '脏袜子放在哪里？',
      options: ['放进脏衣篮', '扔在地上', '藏在枕头下面'],
      answer: 0,
      hint: '脏衣服都放进脏衣篮，等着洗干净。',
      explain: '因为脏袜子放进脏衣篮，所以妈妈洗衣服的时候一下子就能找到。',
    }],
  },

  // ============ 模块 4 · 生活小习惯（H4-01 … H4-10） ============
  {
    id: 'H4-01', module: 4, kind: 'choice', title: '早点睡觉',
    scenario: '天黑了，明天早上要上幼儿园，小明还在玩玩具。',
    visual: ['🌙'],
    steps: [{
      question: '晚上应该怎么做？',
      options: ['早点睡觉', '再玩一会儿', '看电视到很晚'],
      answer: 0,
      hint: '早点睡觉，明天早上才有精神。',
      explain: '因为早点睡觉，身体能好好休息，所以明天早上起来才有精神。',
    }],
  },
  {
    id: 'H4-02', module: 4, kind: 'choice', title: '闹钟响了',
    scenario: '早上闹钟响了，小红还在被窝里。',
    visual: ['⏰'],
    steps: [{
      question: '闹钟响了，应该怎么做？',
      options: ['自己起床穿衣服', '赖在床上不起来', '哭着说不想起'],
      answer: 0,
      hint: '闹钟响了，自己起床穿衣服。',
      explain: '因为自己起床穿衣服，所以能快快准备好，不会迟到。',
    }],
  },
  {
    id: 'H4-03', module: 4, kind: 'choice', title: '请帮我',
    scenario: '小明想喝水，水杯放在高高的架子上，够不着。',
    visual: ['🥛'],
    steps: [{
      question: '想让妈妈帮忙拿水杯，应该怎么说？',
      options: ['请帮我拿一下水杯', '快拿水杯', '不说话，指一指'],
      answer: 0,
      hint: '请别人帮忙的时候，先说一个请字。',
      explain: '因为说了请，妈妈就知道你想请她帮忙，所以想请人帮忙要先说请。',
    }],
  },
  {
    id: 'H4-04', module: 4, kind: 'choice', title: '谢谢',
    scenario: '邻居阿姨给了小红一颗糖。',
    visual: ['🍬'],
    steps: [{
      question: '收到别人的东西，应该说什么？',
      options: ['谢谢', '没什么', '转身走开'],
      answer: 0,
      hint: '收到别人的东西，说一声谢谢。',
      explain: '因为说了谢谢，阿姨就知道你很喜欢，所以收到东西要说谢谢。',
    }],
  },
  {
    id: 'H4-05', module: 4, kind: 'choice', title: '对不起',
    scenario: '小明不小心碰倒了小朋友的水杯，水洒了一桌子。',
    visual: ['🥛'],
    steps: [{
      question: '弄倒了别人的水杯，应该说什么？',
      options: ['对不起，我帮你擦干净', '是你自己放得不好', '跑开不管'],
      answer: 0,
      hint: '弄倒了别人的东西，先说对不起，再帮忙擦干净。',
      explain: '因为说了对不起，还帮忙擦干净，所以小朋友心里会舒服一点。',
    }],
  },
  {
    id: 'H4-06', module: 4, kind: 'choice', title: '排队等一等',
    scenario: '滑滑梯前面排了好多小朋友，小刚很想马上玩。',
    visual: ['🛝'],
    steps: [{
      question: '滑滑梯前面有人，应该怎么做？',
      options: ['排队等一等', '插到前面去', '推开别人'],
      answer: 0,
      hint: '大家都在排队，一个一个轮流玩。',
      explain: '因为大家排队一个一个玩，所以每个人都能玩到，也不会撞到。',
    }],
  },
  {
    id: 'H4-07', module: 4, kind: 'choice', title: '等妈妈打完电话',
    scenario: '妈妈正在打电话，小明有话想跟妈妈说。',
    visual: ['📞'],
    steps: [{
      question: '妈妈打电话的时候，应该怎么做？',
      options: ['等妈妈打完电话再说', '大声喊妈妈', '拉妈妈的衣服'],
      answer: 0,
      hint: '等妈妈打完电话，再跟她说。',
      explain: '因为等妈妈打完电话再说，所以妈妈能认真听你说话。',
    }],
  },
  {
    id: 'H4-08', module: 4, kind: 'sort', title: '睡觉前的准备',
    scenario: '天黑了，小红要睡觉了。',
    visual: ['🛏️'],
    steps: [{
      question: '把睡觉前的准备按顺序排一排。',
      options: ['躺到床上', '刷牙', '换上睡衣'],
      answer: [1, 2, 0],
      hint: '先刷牙，再换上睡衣，最后躺到床上。',
      explain: '因为先刷牙，再换睡衣，最后躺到床上，所以睡觉前准备得整整齐齐。',
    }],
  },
  {
    id: 'H4-09', module: 4, kind: 'choice', title: '轻轻地说',
    scenario: '图书角里，小朋友们都在安安静静地看书。',
    visual: ['📖'],
    steps: [{
      question: '在图书角说话，应该怎么样？',
      options: ['轻轻地说', '大声喊', '跺脚'],
      answer: 0,
      hint: '轻轻地说，不打扰别人看书。',
      explain: '因为轻轻地说，所以不会打扰别人看书，大家都能安安静静地看。',
    }],
  },
  {
    id: 'H4-10', module: 4, kind: 'choice', title: '收拾书包',
    scenario: '明天要上幼儿园了，小明要把东西装进书包。',
    visual: ['🎒'],
    steps: [{
      question: '去幼儿园之前，书包里要装好什么？',
      options: ['水杯和绘本', '积木和玩具车', '小石子'],
      answer: 0,
      hint: '水杯和绘本是上幼儿园要用的，装进书包。',
      explain: '因为水杯和绘本是上幼儿园要用的东西，所以把它们装进书包，书包就收拾好了。',
    }],
  },

  // ============ 模块 5 · 运动小健将（H5-01 … H5-10） ============
  {
    id: 'H5-01', module: 5, kind: 'choice', title: '跑步之前',
    scenario: '操场上，小明想和大家一起跑步。',
    visual: ['🏃'],
    steps: [{
      question: '跑步之前，要先做什么？',
      options: ['活动活动手脚', '马上冲出去', '坐在地上不动'],
      answer: 0,
      hint: '跑步之前，先活动活动手脚，身体热起来。',
      explain: '因为活动了手脚，身体热起来了，所以跑步的时候不容易摔倒。',
    }],
  },
  {
    id: 'H5-02', module: 5, kind: 'choice', title: '跳下来',
    scenario: '小红站在小台阶上，想跳下来。',
    visual: ['🤸'],
    steps: [{
      question: '跳下来，落在什么地方最安全？',
      options: ['软软的垫子上', '硬硬的水泥地上', '台阶边上'],
      answer: 0,
      hint: '落在软软的垫子上，最安全。',
      explain: '因为垫子软软的，所以落在垫子上不会摔疼。',
    }],
  },
  {
    id: 'H5-03', module: 5, kind: 'choice', title: '单脚站像小树',
    scenario: '小明像一棵小树，用一只脚站着，身体有点晃。',
    visual: ['🌳'],
    steps: [{
      question: '单脚站不稳的时候，可以怎么做？',
      options: ['扶着墙慢慢练', '马上放弃不练了', '踮着脚跑开'],
      answer: 0,
      hint: '扶着墙，一只脚慢慢站稳。',
      explain: '因为扶着墙慢慢练，所以一只脚也能站得稳稳的。',
    }],
  },
  {
    id: 'H5-04', module: 5, kind: 'choice', title: '拍球看哪里',
    scenario: '小红拿着一个皮球，想拍一拍。',
    visual: ['🏀'],
    steps: [{
      question: '拍球的时候，眼睛看哪里？',
      options: ['看着球', '看着天', '闭着眼睛'],
      answer: 0,
      hint: '眼睛看着球，手才能拍到它。',
      explain: '因为眼睛看着球，所以手能一下一下拍到球，球也不会跑远。',
    }],
  },
  {
    id: 'H5-05', module: 5, kind: 'choice', title: '钻山洞',
    scenario: '前面有一个小山洞，小朋友们要一个一个钻过去。',
    visual: ['🕳️'],
    steps: [{
      question: '钻山洞的时候，身体应该怎么样？',
      options: ['低下身子慢慢钻', '站着冲过去', '倒着爬进去'],
      answer: 0,
      hint: '低下身子，慢慢钻过去。',
      explain: '因为低下身子慢慢钻，所以不会碰到头，也能钻过去。',
    }],
  },
  {
    id: 'H5-06', module: 5, kind: 'choice', title: '跑完喝水',
    scenario: '小明跑得满头大汗，口渴了。',
    visual: ['💧'],
    steps: [{
      question: '跑完步口渴了，应该怎么做？',
      options: ['慢慢喝点水', '一口气喝很多冰水', '不喝水，忍着'],
      answer: 0,
      hint: '慢慢喝点水，身体最舒服。',
      explain: '因为慢慢喝点水，所以身体能好好休息，口也不渴了。',
    }],
  },
  {
    id: 'H5-07', module: 5, kind: 'choice', title: '跑累了歇一歇',
    scenario: '小红跑了两圈，觉得有点累了。',
    visual: ['🚶'],
    steps: [{
      question: '跑累了，应该怎么做？',
      options: ['慢慢走一走，歇一歇', '继续拼命跑', '躺在地上不动'],
      answer: 0,
      hint: '跑累了，慢慢走一走，歇一歇。',
      explain: '因为慢慢走一走，身体能慢慢歇过来，所以跑累了要先歇一歇。',
    }],
  },
  {
    id: 'H5-08', module: 5, kind: 'choice', title: '跳格子',
    scenario: '地上画着一格一格的格子，小明想玩跳格子。',
    visual: ['⬜'],
    steps: [{
      question: '跳格子的时候，一次跳进几个格子？',
      options: ['一个格子', '三个格子', '跳到格子外面'],
      answer: 0,
      hint: '一次跳进一个格子，稳稳地跳。',
      explain: '因为一次跳一个格子，所以能稳稳地跳，不会摔倒。',
    }],
  },
  {
    id: 'H5-09', module: 5, kind: 'choice', title: '上楼梯扶扶手',
    scenario: '小红要上楼梯，去二楼的教室。',
    visual: ['🪜'],
    steps: [{
      question: '上楼梯的时候，手应该扶着什么？',
      options: ['扶手', '别人的衣服', '什么都不扶，跑上去'],
      answer: 0,
      hint: '手扶着扶手，一步一步走上去。',
      explain: '因为手扶着扶手，所以一步一步走上去最安全。',
    }],
  },
  {
    id: 'H5-10', module: 5, kind: 'sort', title: '运动前的准备',
    scenario: '下午要去操场运动了，小明要准备一下。',
    visual: ['👟'],
    steps: [{
      question: '把运动前的准备按顺序排一排。',
      options: ['开始跑步', '换上运动鞋', '活动活动手脚'],
      answer: [1, 2, 0],
      hint: '先换上运动鞋，再活动活动手脚，最后开始跑步。',
      explain: '因为先换鞋，再活动手脚，最后开始跑，所以身体准备好了，跑起来最安全。',
    }],
  },
]

export const HABIT_MAP: Record<string, HabitItem> = Object.fromEntries(
  HABIT_ITEMS.map((item) => [item.id, item]),
)

export const HABIT_MODULE_MAP: Record<number, HabitModuleDef> = Object.fromEntries(
  HABIT_MODULES.map((m) => [m.id, m]),
)

/** 某模块的全部题目（顺序即文件顺序） */
export function itemsOfModule(moduleId: number): HabitItem[] {
  return HABIT_ITEMS.filter((item) => item.module === moduleId)
}
