// 生活习惯小岛 · 图片映射（网页版视觉升级，2026-12-08）
// 来源：src/data/habits.ts 的选项文字 + 资产清单
//   ~/workspace/research_notes/number-logic-quest/habits-visual-asset-list.md
//   （§六去重对照：181 槽位 → 153 种去 emoji 选项文字 → 同义合并 4 组 →
//   148 种唯一选项文字，对应 147 个独立文件 + 2 个组合选项拼合）。
// 本文件只做“选项文字 → R2 文件名”映射，不改任何题目文本、答案、讲解、
// 语音、进度、勋章逻辑。key 是去掉选项文字开头 emoji 前缀与空格后的文本。
// 同义合并（清单 §六）：轻轻绕过去＝绕开走过去；马上跑开＝跑开不管；
//   刷牙＝刷牙齿＝牙齿前面、后面都要刷；说对不起＝说对不起，问他疼不疼；
//   走路踢东西复用“踢一脚玩”的图（act-no-kick-pebble.webp）。
// 组合选项映射为两个文件数组，由调用方并排显示。
// 抽象 3 张按清单 §八定稿画法核对文件名：abs-calcium / abs-vitamin-d / abs-sugar。
// 场景图、模块卡、勋章、宝盒、餐盘底图按 id/模块号推导文件名。
// 自检见 scripts/check-habit-images.mjs：映射引用的每个文件都必须在
//   images-manifest.json 的 252 个 key 里；181 槽位逐个解析 resolve。

export type HabitImageRef = string | string[]

/** 去掉选项文字开头的 emoji 前缀与空格（与清单 §六的归一口径一致）。 */
export function stripOptionEmoji(label: string): string {
  return label
    .replace(
      /^[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u200D\s]+/u,
      '',
    )
    .trim()
}

/**
 * 选项文字（去 emoji 后）→ R2 图片文件（不含 images/ 前缀）。
 * 148 种唯一选项文字：A1 食物 18 + A2 概念 7 + A5 抽象 3 + A3 小石子 1
 * + A4 动作 117（116 个独立文件，走路踢东西复用踢一脚玩）+ 组合 2。
 */
export const HABIT_OPTION_IMAGES: Record<string, HabitImageRef> = {
  // ---- A1 食物与饮品（18 张直接作选项图） ----
  '鸡蛋': 'food-egg.webp',
  '牛奶': 'food-milk.webp',
  '西兰花': 'food-broccoli.webp',
  '胡萝卜': 'food-carrot.webp',
  '西红柿': 'food-tomato.webp',
  '菠菜': 'food-spinach.webp',
  '青菜': 'food-greens.webp',
  '米饭': 'food-rice.webp',
  '面条': 'food-noodles.webp',
  '馒头': 'food-bun.webp',
  '面包': 'food-bread.webp',
  '鸡腿': 'food-chicken-leg.webp',
  '苹果': 'food-apple.webp',
  '水': 'food-water.webp',
  '汽水': 'food-soda.webp',
  '果汁': 'food-juice.webp',
  '巧克力酱': 'food-choc-spread.webp',
  '黄瓜': 'food-cucumber.webp',
  // ---- A2 身体与健康概念图（7 张直接作选项图） ----
  '长高长力气': 'body-grow-strong.webp',
  '骨头牙齿结实': 'body-bone-tooth.webp',
  '眼睛亮亮的': 'body-bright-eyes.webp',
  '少生病': 'body-rarely-sick.webp',
  '肚子舒服': 'body-happy-tummy.webp',
  '没力气，容易累': 'body-tired.webp',
  '眼睛没有以前亮，身体也没有以前结实': 'body-dim-eyes-weak.webp',
  // ---- A5 抽象选项专项（3 张，清单 §八定稿画法） ----
  '钙': 'abs-calcium.webp',
  '维生素 D': 'abs-vitamin-d.webp',
  '糖': 'abs-sugar.webp',
  // ---- A3 物品（1 张直接作选项） ----
  '小石子': 'item-pebble.webp',
  // ---- A4 正确做法（47 张；含配对左卡 2 张，见“撞到别人/想吃别人的饼干”） ----
  '轻轻绕过去': 'act-ok-walk-around.webp',
  '绕开走过去': 'act-ok-walk-around.webp',
  '说对不起，问他疼不疼': 'act-ok-sorry.webp',
  '说对不起': 'act-ok-sorry.webp',
  '对不起，我帮你擦干净': 'act-ok-sorry-wipe.webp',
  '先问一问': 'act-ok-ask-first.webp',
  '先问一问他，可不可以分一点': 'act-ok-ask-cookie.webp',
  '问他要不要换着吃': 'act-ok-ask-swap.webp',
  '分给他一个，一起吃': 'act-ok-share-orange.webp',
  '看前面的路': 'act-ok-look-ahead.webp',
  '慢慢停下来，像踩了小刹车': 'act-ok-slow-stop.webp',
  '把积木放回玩具箱': 'act-ok-blocks-away.webp',
  '自己拿勺子，一口一口慢慢吃': 'act-ok-spoon-self.webp',
  '去洗手': 'act-ok-go-wash.webp',
  '叠好放在椅子上': 'act-ok-fold-chair.webp',
  '放进脏衣篮': 'act-ok-socks-basket.webp',
  '早点睡觉': 'act-ok-sleep-early.webp',
  '自己起床穿衣服': 'act-ok-get-up-dress.webp',
  '请帮我拿一下水杯': 'act-ok-please-cup.webp',
  '谢谢': 'act-ok-thank-you.webp',
  '排队等一等': 'act-ok-queue.webp',
  '等妈妈打完电话再说': 'act-ok-wait-call.webp',
  '轻轻地说': 'act-ok-speak-softly.webp',
  '活动活动手脚': 'act-ok-warm-up.webp',
  '扶着墙慢慢练': 'act-ok-wall-stand.webp',
  '看着球': 'act-ok-watch-ball.webp',
  '低下身子慢慢钻': 'act-ok-crawl-low.webp',
  '慢慢喝点水': 'act-ok-sip-water.webp',
  '慢慢走一走，歇一歇': 'act-ok-walk-rest.webp',
  '一个格子': 'act-ok-hop-one.webp',
  '扶手': 'act-ok-hold-rail.webp',
  '换上运动鞋': 'act-ok-sport-shoes.webp',
  '开始跑步': 'act-ok-start-run.webp',
  '先穿内衣，再穿外套': 'act-ok-dress-order.webp',
  '牙齿前面、后面都要刷': 'act-ok-brush-teeth.webp',
  '刷牙齿': 'act-ok-brush-teeth.webp',
  '刷牙': 'act-ok-brush-teeth.webp',
  '自己的小毛巾': 'act-ok-towel-face.webp',
  '挤牙膏': 'act-ok-squeeze-paste.webp',
  '漱口': 'act-ok-rinse.webp',
  '打湿手': 'act-ok-wet-hands.webp',
  '抹肥皂': 'act-ok-soap-hands.webp',
  '搓手心手背': 'act-ok-rub-palms.webp',
  '搓手指缝': 'act-ok-rub-fingers.webp',
  '冲干净': 'act-ok-rinse-hands.webp',
  '擦干': 'act-ok-dry-hands.webp',
  '换上睡衣': 'act-ok-pajamas.webp',
  '躺到床上': 'act-ok-into-bed.webp',
  '有点疼，希望他说对不起': 'act-ok-hurt-feeling.webp',
  '软软的垫子上': 'act-ok-land-mat.webp',
  // ---- A4 错误做法（68 张） ----
  '踢一脚玩': 'act-no-kick-pebble.webp',
  '走路踢东西': 'act-no-kick-pebble.webp',
  '踩着它跳一跳': 'act-no-hop-pebble.webp',
  '用脚踢到一边去': 'act-no-kick-twig.webp',
  '站在上面踩着玩': 'act-no-stand-twig.webp',
  '马上跑开': 'act-no-run-away.webp',
  '跑开不管': 'act-no-run-away.webp',
  '笑一笑走开': 'act-no-smile-leave.webp',
  '直接拿过来吃': 'act-no-grab-cookie.webp',
  '趁他不注意拿走': 'act-no-sneak-cookie.webp',
  '直接抢过来': 'act-no-snatch.webp',
  '把苹果藏起来': 'act-no-hide-apple.webp',
  '藏起来不给他看': 'act-no-hide-oranges.webp',
  '说家里没有橘子': 'act-no-lie-oranges.webp',
  '看天上的云': 'act-no-look-clouds.webp',
  '低头看自己的脚尖': 'act-no-look-toes.webp',
  '继续冲过去': 'act-no-rush-through.webp',
  '闭上眼睛跑': 'act-no-eyes-closed-run.webp',
  '先穿外套，再穿内衣': 'act-no-dress-wrong.webp',
  '只穿外套，不穿内衣': 'act-no-coat-only.webp',
  '只刷前面的牙齿': 'act-no-brush-front-only.webp',
  '只刷舌头': 'act-no-brush-tongue.webp',
  '放在地上不管': 'act-no-blocks-floor.webp',
  '等妈妈来收': 'act-no-wait-mum-clean.webp',
  '等妈妈喂': 'act-no-wait-fed.webp',
  '把勺子扔在桌子上': 'act-no-throw-spoon.webp',
  '自己的袖子': 'act-no-sleeve-face.webp',
  '妈妈的围裙': 'act-no-apron-face.webp',
  '直接去玩玩具': 'act-no-play-first.webp',
  '先去喝水': 'act-no-drink-first.webp',
  '扔在地上': 'act-no-throw-floor.webp',
  '塞进被子里': 'act-no-stuff-blanket.webp',
  '藏在枕头下面': 'act-no-hide-pillow.webp',
  '再玩一会儿': 'act-no-play-more.webp',
  '看电视到很晚': 'act-no-tv-late.webp',
  '赖在床上不起来': 'act-no-stay-bed.webp',
  '哭着说不想起': 'act-no-cry-bed.webp',
  '快拿水杯': 'act-no-demand-cup.webp',
  '不说话，指一指': 'act-no-point-silent.webp',
  '没什么': 'act-no-nothing.webp',
  '转身走开': 'act-no-turn-leave.webp',
  '是你自己放得不好': 'act-no-blame.webp',
  '插到前面去': 'act-no-cut-queue.webp',
  '推开别人': 'act-no-push.webp',
  '大声喊妈妈': 'act-no-shout-mum.webp',
  '拉妈妈的衣服': 'act-no-pull-clothes.webp',
  '大声喊': 'act-no-shout-library.webp',
  '跺脚': 'act-no-stomp.webp',
  '马上冲出去': 'act-no-dash-out.webp',
  '坐在地上不动': 'act-no-sit-still.webp',
  '硬硬的水泥地上': 'act-no-land-concrete.webp',
  '台阶边上': 'act-no-land-edge.webp',
  '马上放弃不练了': 'act-no-give-up.webp',
  '踮着脚跑开': 'act-no-tiptoe-run.webp',
  '看着天': 'act-no-look-sky-ball.webp',
  '闭着眼睛': 'act-no-eyes-closed-ball.webp',
  '站着冲过去': 'act-no-rush-tunnel.webp',
  '倒着爬进去': 'act-no-crawl-backwards.webp',
  '一口气喝很多冰水': 'act-no-gulp-ice.webp',
  '不喝水，忍着': 'act-no-no-water.webp',
  '继续拼命跑': 'act-no-run-hard.webp',
  '躺在地上不动': 'act-no-lie-ground.webp',
  '三个格子': 'act-no-hop-three.webp',
  '跳到格子外面': 'act-no-hop-outside.webp',
  '别人的衣服': 'act-no-grab-clothes.webp',
  '什么都不扶，跑上去': 'act-no-run-stairs.webp',
  '跑得更快': 'act-no-run-faster.webp',
  '长得更快': 'act-no-grow-faster.webp',
  '很开心': 'act-no-happy-bumped.webp',
  '什么感觉也没有': 'act-no-no-feeling.webp',
  // ---- A4 配对左卡（2 张，H2-10 左侧情景卡） ----
  '撞到别人': 'act-pair-bumped.webp',
  '想吃别人的饼干': 'act-pair-want-cookie.webp',
  // ---- 组合选项（2 个，由 A3 资产拼合，不单独生成新图） ----
  '水杯和绘本': ['item-cup.webp', 'item-picture-book.webp'],
  '积木和玩具车': ['item-blocks.webp', 'item-toy-car.webp'],
}

/** 选项文字（含 emoji 前缀的原始文本）→ 图片文件数组；无映射返回 []。 */
export function habitOptionImages(label: string): string[] {
  const ref = HABIT_OPTION_IMAGES[stripOptionEmoji(label)]
  if (!ref) return []
  return Array.isArray(ref) ? ref : [ref]
}

/** 每题场景图：scene-h1-01.webp … scene-h5-10.webp（共 50 张）。 */
export function habitSceneImage(itemId: string): string {
  return `scene-${itemId.toLowerCase()}.webp`
}

/** 模块卡图：mod-m1-eating.webp … mod-m5-sport.webp。 */
export function habitModuleImage(moduleId: number): string {
  const slug = ['', 'eating', 'manners', 'selfcare', 'daily', 'sport'][moduleId] ?? 'eating'
  return `mod-m${moduleId}-${slug}.webp`
}

/** 勋章图：medal-m1.webp … medal-m5.webp。 */
export function habitMedalImage(moduleId: number): string {
  return `medal-m${moduleId}.webp`
}

/** 习惯宝盒图。 */
export const HABIT_BOX_IMAGE = 'box-habit-treasure.webp'

/** 餐盘底图（§三 D7，空餐盘 1 张）。 */
export const HABIT_PLATE_EMPTY_IMAGE = 'dyn-plate-empty.webp'

/** 嚼一嚼图（race 玩法说明，A4-C46，无选项槽位）。 */
export const HABIT_CHEW_IMAGE = 'act-ok-chew.webp'

/** H3-02 穿衣两步：内衣 → 外套（步骤图轮播用；正确顺序整图见 act-ok-dress-order.webp）。 */
export const HABIT_DRESS_STEPS = ['item-underwear.webp', 'item-coat.webp']

/** 图片 URL（Worker /images/ 路由对外服务）。 */
export function habitImageUrl(file: string): string {
  return `/images/${file}`
}
