// CAR PARK 主场景（第 7 步：150° 弧面 + 薄薄的分层）
//   - 起始页：白底黑线 → 点 start → 慢慢变成黑底白线
//   - 前方：手绘的分层街景。每一层是一张弯卡片，全部挤在离你很远的一个薄薄的范围里（几乎不会错位）
//   - 身后：空地（一条地平线）。看不见的圆楼就在那里
//   - 绿色（青色）= 反射点：一整块白玻璃。走到对的位置，楼（灰色 + 黑线）会滑进玻璃里
//   - 点玻璃：把你此刻在玻璃里看到的那部分楼"取出来"，飞到身后的空地上
//   - 控制：鼠标拖动 = 转身（360°）、上下看；滚轮 / 双指 = 往前走
import * as THREE from "three";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import {
  FaceLandmarker,
  HandLandmarker,
  FilesetResolver,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

// ===== 我们一起调的参数 =====
const CONFIG = {
  // --- 画面（图层）---
  //   按 从远到近 的顺序写，后面的会盖住前面的（和画里一样，永远不会盖错）
  //   大图（和全景一样大）：{ id }；小图（巴士 / Mini / 人）：{ id, x, y }，x, y = 小图中心在大图上的像素
  //   z ：这一层往前站多少（0 = 在最远的墙 / 地面上，1 = 最前面）。乘上 depth 才是真的距离
  //   绿色 = 反射点（只是标记，画面上不会出现绿色）
  //   第二套图层（2026-12-01，assets/layers2/，用户在 Procreate 里重画的）：
  //   file ：图片文件名（不写 = 和 id 一样）；refl：这一层的反射点（青色）单独一张图，叠在上面
  //   tone ：质感层（灰色的路面、裂缝、墙上的字）：保持原来的灰，不跟着白天 / 晚上变色，也不挡住反射点
  //   keep ：只要这几段 x（像素）——路灯拆成两层：穿过公交的那根在公交后面，其他在前面
  //   sprite：会动的（公交、Mini、人）：路线里的 x, y = 这一层（有东西的范围）的中心
  //   puddle：水坑轮廓，没水坑的时候藏起来
  layerPath: "assets/layers2/",
  layers: [
    // 地面（平躺在水平地面上）
    { id: "road_tex", ground: true, tone: true },  // 灰色路面在下面
    { id: "pave_tex", ground: true, tone: true },
    { id: "road", ground: true },                  // 路的线压在灰色路面上面
    { id: "puddle", refl: "puddle_r", ground: true, puddle: true },
    { id: "carpark", ground: true },              // 停车场坡道 + 右上角入口三角
    // 站着的（从远到近）
    { id: "back2", z: 0 },
    { id: "back1", z: 0.05 },
    { id: "trees", z: 0.2 },
    { id: "building", refl: "building_r", z: 0.25 },
    { id: "building_tex", z: 0.25, tone: true },
    { id: "sign2", z: 0.3 },
    { id: "sign1", z: 0.35 },
    { id: "railing", z: 0.45 },
    { id: "lampB", file: "lights", refl: "lights_r", keep: [[990, 1110]], z: 0.5 }, // 房子旁边那根路灯：在公交后面，公交开过去会挡住它
    { id: "bus", refl: "bus_r", z: 0.55, sprite: true },
    { id: "lights", refl: "lights_r", keep: [[0, 990], [1110, 9999]], z: 0.6 },     // 其他 3 根在公交前面
    { id: "car", refl: "car_r", z: 0.7 },
    { id: "parterre", z: 0.8 },
    { id: "mini", refl: "mini_r", z: 0.85, sprite: true },
    { id: "people", refl: "people_r", z: 1, sprite: true },
  ],
  depth: 0.16,         // 立体程度：0 = 全部贴在一面墙上；0.16 = 最前面那层离你 50 × (1 − 0.16) = 42 m
  fillOutline: 5,      // 整块涂黑的地方只留几像素的轮廓（整块白色只留给反射点）
  // 线条干净一点（网址加 ?clean=0 = 原来的样子，对比用）
  clean: {
    ink: 0.35,         // 多黑算线（0~1）：比这个淡的笔触会消失，比这个深的变成干净的墨线
    speck: 14,         // 小于这么多像素的零散黑点擦掉
    soft: 0.75,        // 线边缘的柔和度（屏幕像素，越大越软）
  },
  radius: 50,          // 最远处（墙）离你多少米
  arc: 150,            // 全景在你周围占多少度
  zoom: 1,             // 1 = 正中刚好看到整张图的高度；越大越近

  // --- 颜色：起始页（点 start 以后跟着天气和时间走，见下面的 env）---
  startBackground: "#ffffff",
  startLine: "#000000",
  playBackground: "#000000",
  playLine: "#ffffff",

  // --- 天气 + 时间（第 11 步）---
  env: {
    lat: 51.41, lon: -0.30,        // Kingston upon Thames
    timeZone: "Europe/London",
    refresh: 15,                   // 每几分钟重新拿一次天气
    sky: {                         // 背景色（线的颜色自动：底色亮 = 黑线，暗 = 白线）
      sunny: "#ffffff",            // 大晴天的白天
      cloudy: "#bdbdbd",           // 阴天 / 潮湿 / 下雨的白天：浅灰
      blue: "#14275c",             // 蓝调时刻（日落后 / 日出前）
      night: "#000000",            // 晚上
    },
    // 一天里背景怎么变（分钟，相对日出 / 日落）：日出前 70 分钟还是夜，-40 到 -10 是蓝调，+20 以后是白天……
    dawn: [-70, -40, -10, 20],
    dusk: [-20, 10, 40, 70],
    lineSwitch: 1,                 // 线黑白互换用几秒
    glassLight: "#d6d6d6",         // 底色很亮的时候，玻璃变成这个浅灰（不然白玻璃看不见）
    humid: 85,                     // 湿度 ≥ 这个 = HUMID（水坑缩小）
    rainHours: 6,                  // 最近几小时下过雨也算有水坑
    smallPuddle: 14,               // HUMID 的时候水坑往里收几像素
    rainColor: "#2448d8",          // 雨线的颜色（深蓝）
    rainDrops: 260,                // 大雨的时候屏幕上有几条雨线
    beam: 0.22,                    // 晚上路灯光束的亮度（0 = 没有）
    dayLength: 120,                // SIMULATE 里按 ▶ 时，一整天走完用几秒
  },

  // --- 地面（真的水平地面，不折）---
  //   ground: true 的层（floor、carpark1）平躺在一块水平的地面上，直线走到哪里看都是直的
  //   站着的层：下半截如果比地面还远，会贴到地面上（脚踩在地上）
  horizon: 0.311,      // 画里的地平线在画面的哪个高度（0 = 顶，1 = 底）= 眼睛的高度
  near: 28,            // 画的最下面一行离你多少米（要比能走的距离大，不然走近了线会被拉长）
  // 防滑：远处的地面（比 hold 米更远）跟着你一起挪一点，看起来像在 hold 米那么远，
  //   这样房子、公交、路灯的脚不会在路上大面积滑动。近处的地面是真的平地，不受影响
  hold: 46,            // 多远以外开始"防滑"（米）。大约是站着的那些层的距离
  holdSoft: 6,         // 开始防滑的地方过渡多柔和（米）

  // --- 走动 ---
  eyeHeight: 1.6,      // 眼睛离地多高（米）
  walk: { forward: 18, side: 25, back: 0 }, // 往前最多几米、左右各几米、往后几米（往前 10 → 18：用户要正前方走得更近）
  zoomMax: 1.4,        // 往前走到头以后，再往前 = 镜头放大，最多几倍（不变形；1.4 ≈ 人一半出画面）
  zoomPerMeter: 0.05,  // 走到头以后，每多"走"1 米放大多少
  wheelSpeed: 0.01,    // 滚轮滚一下走多远
  dragSpeed: 180,      // 拖过整个屏幕宽度转多少度
  dragInvert: false,   // 拖的方向反了就改成 true
  pitchSpeed: 90,      // 上下拖过整个屏幕高度，抬头 / 低头多少度
  pitchUp: 60,         // 最多抬头几度
  pitchDown: 30,       // 最多低头几度
  pitchInvert: false,  // 上下拖的方向反了就改成 true
  inertia: 0.92,       // 松手后的惯性，0 = 立刻停，越接近 1 滑得越久
  smooth: 0.08,        // 0~1，越小越顺滑（越慢）

  // --- 摄像头（起始页选 "start with camera" 才会打开；鼠标一直都能用）---
  //   头左右移动 = 转身；头靠近摄像头 = 往前走，往后靠 = 后退。都是"摇杆"式：偏得越多越快，回到中间就停
  //   伸出一根食指 = 屏幕上出现小光标；光标停在反射面上 dwell 秒 = 点一下
  mode: "position",    // "position" = 头左右移动 | "yaw" = 头左右转
  invert: false,       // 头的方向反了就改成 true
  sensitivity: 1.5,    // 头偏多少算"到底"（越大越敏感；2026-12-02 别人试玩：太敏感，2.2 → 1.5）
  deadzone: 0.1,       // 中间多大范围不动（防抖；以为自己没动其实在轻轻晃 → 0.05 → 0.1）
  turnSpeed: 50,       // 头到底时每秒转几度（60 → 50）
  turnSmooth: 0.12,    // 转身速度的平滑（0~1，越小越稳；头的小抖动不会一下一下地转）
  leanSensitivity: 2.5,// 往前 / 往后靠多少算"到底"
  leanDeadzone: 0.08,  // 往前：不动的范围
  backSensitivity: 6,  // 往后靠多少算"到底"（比往前敏感很多：往后靠时脸只小一点点）
  backDeadzone: 0.04,  // 往后：不动的范围（比往前小）
  walkSpeed: 7,        // 靠到底时每秒走几米（2026-12-02 用户嫌太慢：3 → 7）
  dwell: 0.9,          // 手指光标在反射面上停几秒 = 点一下
  handMargin: 0.15,    // 摄像头画面四边留多少不用（手不用伸到画面最边上，光标就能到屏幕边上）
  cursorSmooth: 0.35,  // 光标跟手的平滑（0~1，越小越稳越慢）
  // 抬头 / 低头（2026-12-02 用户要）：头往上仰 / 往下点 → 视角跟着往上 / 往下看一点（直接对应，不是摇杆）
  //   读的是"鼻尖在额头和下巴之间的位置"，所以前后靠近不会影响它
  headPitch: 14,       // 头仰到底 / 低到底，视角最多上下几度（不用太明显）
  pitchSensitivity: 9, // 头仰多少算"到底"（越大越敏感）
  pitchDeadzone: 0.15, // 中间不动的范围（防抖）
  pitchHeadInvert: false, // 头上下的方向反了就改成 true
  // 防抖（2026-12-04 用户：抬头低头 + 左右时画面很抖）：One Euro 滤波 [不动时的平滑, 动起来跟多紧]
  //   第一个数越小越稳（但越"黏"），第二个数越大，头动得快时越跟得上
  headFilter: [1.0, 3],   // 左右、前后
  pitchFilter: [0.6, 4],  // 抬头 / 低头（脸上点的上下跳动最明显，平滑得更强）
  pitchWhileTurning: 0.6, // 头在左右转的时候，上下反应减弱多少（0 = 不减，1 = 转到底时完全不上下）
  pitchSmooth: 3,         // 抬头低头最后一步的平滑（每秒，越小越柔）
  // 旧的头部设定（现在不用，头只用"摇杆"方式）
  headTurn: 0, sway: 0, leanDistance: 0,

  // --- 楼（只在镜子里看得到）---
  model: "assets/circle.obj",   // 2026-12-23 用户重新建的模型（毫米，比例按真实的楼；旧的是 Untitled.obj）
  modelTurn: 180,     // 模型绕竖轴转几度：模型的 +Z 门 → 朝着街上的起点
  buildingDiameter: 20, // 楼的直径（米）。整体等比缩放，不变形（新模型高 ≈ 直径的 0.66 → 约 13 m 高）
  buildingDistance: 20, // 楼在你身后多远（米）。越小，盖好的楼离你越近
  buildingFill: "#9a9a9a", // 玻璃里楼的颜色
  buildingEdge: "#000000", // 玻璃里楼的轮廓线
  roofTiles: {
    rows: 7,           // 屋顶一共几排瓦（新模型屋顶矮，7 排）
    perRow: 36,        // 最下面一排有几块（越往上越少）
    band: [0.46, 0.78], // 屋顶在楼的哪个高度范围找（0 = 楼底，1 = 楼顶；新模型的锥形屋顶约 0.5–0.75）
  },
  // 窗下面那一圈实墙（2026-12-23 用户：除了门那块，窗下面应该是实砖）→ 像屋顶一样画上砖缝（也算进可以找的边）
  wallBricks: {
    y: [0.05, 1.8],    // 画在离地多高的范围（米；窗从 1.85 m 开始）
    course: 0.3,       // 每排砖多高（米）
    length: 0.9,       // 每块砖多长（米），上下排错开半块
    doorGap: 13,       // 门（90°、270°）左右各空出几度（门那块是镂空的）
  },

  // --- 镜子（反射点）---
  //   layer ：这一层里的绿色 = 这面镜子（被前面的层挡住的部分不算）
  //   part  ：路灯、水坑这种一层里有好几块的：第几块（从左往右数，1 开始）。不写 = 整层的绿色算一面
  //   sweet ：站在这一点（米；x 往右为正，z 往前为负），楼正好在玻璃中间。
  //           可以在能走到的范围外面：那样你只能走到边上，只看到楼的一角 → 找到的少
  //   aim   ：这面镜子对准楼的哪个高度（-1 = 楼底，0 = 中间，1 = 楼顶）
  //           每面镜子对准不同高度 → 合起来才能把整栋楼都找到
  //   moving：会动的（公交、Mini、手机），不算进"不动点合起来"的占比
  //   后面的 % = 这面镜子最多能找到楼的多少（carpark.coverage() 算的，2026-11-25）
  //   用户要"更简单"：每面都能找到更多，可以重叠（加起来超过 100% 没关系）；房窗站在起点就能点
  //   天气 / 时间不同，用不同的 sweet（下面的 MODE_SWEETS）：白天 / 晚上 × 有水坑 / 没水坑。没写的就用这里的 sweet
  mirrors: [
    // clicks：这块玻璃点几下就完成（用户 2026-12-01 定：房窗 4 下，其他 2 下）。
    //   整栋楼分给所有不动的玻璃，每块分到一份；每点一下拿走自己那份的一部分，点够次数就拿完
    //   → 所有不动的玻璃都点完 = 一定 100%
    // 房窗：4 扇 + 公交后面被挡住的 1 扇（公交开走以后才露出来）
    { name: "houses", layer: "building", sweet: [-12, 0, -5],  aim: 0.75, clicks: 4 },
    // 公交 4 扇窗：每扇单独一面镜子，对准楼的不同高度 → 站在同一个地方，4 扇窗里都有楼的不同部分（不追求真实）
    //   group：4 扇算同一组（点击次数一起算、一起开走）。每扇的 sweet spot 不一样 → 在不同的地方，亮的是不同的窗
    //   gap 1：窗之间只隔几像素，分块的时候不要连在一起
    { name: "bus1", group: "bus", layer: "bus", part: 1, gap: 1, sweet: [-5, 0, 30],  aim: -0.8, moving: true },
    { name: "bus2", group: "bus", layer: "bus", part: 2, gap: 1, sweet: [-15, 0, 6],  aim: -0.8, moving: true },
    { name: "bus3", group: "bus", layer: "bus", part: 3, gap: 1, sweet: [40, 0, 30],  aim: -0.8, moving: true },
    { name: "bus4", group: "bus", layer: "bus", part: 4, gap: 1, sweet: [60, 0, 15],  aim: 0.4, moving: true },
    // 停着的车：后窗、前窗各一面
    { name: "parked1", layer: "car", part: 1, gap: 1, sweet: [5, 0, 30], aim: 0, clicks: 2 },
    { name: "parked2", layer: "car", part: 2, gap: 1, sweet: [5, 0, 30], aim: 0, clicks: 2 },
    { name: "phone",  layer: "people", sweet: [15, 0, -4],   aim: -0.7, moving: true },
    { name: "mini",   layer: "mini",   sweet: [-40, 0, -10], aim: -0.3, moving: true }, // 只照到楼的一小块。不跟着天气变
    // 4 根路灯（从左往右）：第 3 根（房子旁边）在公交后面（单独一层 lampB）
    // 2026-12-02 别人试玩：水坑、路灯最后最难找 → 每个路灯 1 下；水坑只有最大的 water3 2 下，其他 1 下
    { name: "lamp1",  layer: "lights", part: 1, sweet: [-25, 0, -10], aim: 0.9, clicks: 1 },
    { name: "lamp2",  layer: "lights", part: 2, sweet: [5, 0, 15],    aim: 0.5, clicks: 1 },
    { name: "lamp3",  layer: "lampB",           sweet: [-40, 0, 0],   aim: 0.1, clicks: 1 },
    { name: "lamp4",  layer: "lights", part: 3, sweet: [-40, 0, 0],   aim: 0.1, clicks: 1 },
    // 3 个水坑（从左往右）
    // water2 = 中间那个小水坑：画得很小（潮湿时更是几乎没了）→ grow 往外扩，看得清、点得到
    { name: "water1", layer: "puddle", part: 1, sweet: [-40, 0, -4],  aim: -0.9, clicks: 1 },
    { name: "water2", layer: "puddle", part: 2, sweet: [-60, 0, -4],  aim: -0.5, clicks: 1, grow: 14 },
    { name: "water3", layer: "puddle", part: 3, sweet: [60, 0, -25],  aim: 0.2, clicks: 2 },
  ],
  partGap: 8,          // 同一块反射点里，离得这么近（像素）的绿色算同一块（被线隔开的也连起来）
  partMin: 60,         // 太小的绿点（像素数）不算一块
  glass: "#ffffff",    // 玻璃的颜色
  glassDark: "#dedede", // 底色很暗（晚上）的时候，玻璃压成这个很浅的灰 → 白色的高光才看得到
  // A：玻璃里的高光（一直在，斜的一宽一窄两道；你转身 / 走动的时候跟着滑）
  shine: {
    strength: 0.6,     // 多亮（0 = 没有）
    turn: 1.2,         // 转身的时候滑多快
    walk: 0.06,        // 走动的时候滑多快（每米）
  },
  // C2：楼还没照进来的时候，玻璃里隐约看得到左右反过来的街景线条
  streetReflect: {
    strength: 0.16,    // 多明显（用户要"一定要很淡"）
    zoom: 2.5,         // 玻璃里装下多大一片街景（越大看到的越多、线越细）
  },
  // D：光标停在玻璃上 → 玻璃亮一点 + 旁边一行小字
  //   第二行 = 这块玻璃还能点几次
  tip: {
    click: "CLICK",                  // 鼠标，这一下会算数
    hold: "HOLD YOUR FINGER STILL",  // 手指，这一下会算数
    angle: "TRY ANOTHER ANGLE",      // 还没完成，但这个角度看不到新的楼
    done: "DONE",                    // 这块玻璃点完了
    more: (n) => `${n} MORE FROM THIS GLASS`,
  },
  // 点了以后屏幕中间的一句话（半透明的框）
  msg: {
    angle: "TRY ANOTHER ANGLE",      // 这个角度看不到新的楼（同一个角度只能点一次）
    // 点错时说往哪边走（2026-12-23 用户：太近就说往后，太左就说往右）：按"你看向这块玻璃"的方向算
    angleDir: (d) => `TRY ANOTHER ANGLE — ${d}`,
    dir: { left: "MOVE LEFT", right: "MOVE RIGHT", closer: "MOVE CLOSER", back: "STEP BACK", andCloser: " AND CLOSER", andBack: " AND BACK" },
    helpNone: "NOTHING LEFT TO HELP WITH",
    done: "THIS GLASS IS DONE",      // 这块玻璃点完了
    more: (n) => `${n} MORE FROM THIS GLASS — FROM ANOTHER ANGLE`, // 有效点击以后：还剩几次
    complete: "THE ROTUNDA IS COMPLETE",
    cameraOff: "CAMERA OFF — DRAG TO LOOK, SCROLL TO MOVE, CLICK TO BUILD",
    cameraOn: "CAMERA ON — MOVE YOUR HEAD TO LOOK, HOLD ONE FINGER STILL TO BUILD",
    cameraFail: "CAMERA UNAVAILABLE — STILL USING THE MOUSE",
  },
  // 🪧 开场引导的黑色 Kingston 路牌上固定的字（2026-12-07；只有引导用，进游戏以后都是原来的样子）
  board: {
    place: "KINGSTON UPON THAMES",
    coords: "51°24'36.5\"N  0°18'01.4\"W",
    name: ["LEVEL", "G"],
    foot: "WELCOME",
  },
  minNew: 0.25,        // 一下至少要看到多少新的才算数（正常一下的几分之几）：挪一点点刷次数不算
  minAngle: 7,         // 同一块玻璃，这一下和之前每一下的角度至少差几度（玻璃在 45–70 m 外：7° ≈ 横着走 6–8 m）
  // --- 开场引导（2026-12-01，用户的草图 reference/introduction.jpg）---
  //   点 start 以后马上开始：画面变暗，只有房窗亮着、在闪 → 带你点第一下 → 告诉你换角度完成建筑
  //   鼠标一套、摄像头一套文字；随时可以 SKIP
  guide: {
    glass: "houses",   // 引导你点的第一块玻璃（站在起点就看得到楼）
    // 读的句子不按秒数自动翻页，等你点 NEXT（2026-12-07 用户：不是母语的人读不了那么快）
    minRead: 2,        // 要你动到位才换的句子，至少停几秒（读得完）
    turnNeed: 25,      // 摄像头：头往左 / 右转够多少度才换下一句（用户：轻轻一动就换太快）
    walkNeed: 1.5,     // 摄像头：往前 / 往后走够多少米才换下一句
    dim: 0.6,          // 画面变多暗（0~1），房窗那一圈不暗
    // 开场介绍（2026-12-07 用户定）：3 页；\n = 换行。地点、坐标、时间天气在路牌最上面一格（boardTop()）
    intro: [
      { text: "YOU ARE STANDING ON A STREET CORNER IN KINGSTON UPON THAMES." },
      { text: "A BUILDING STANDS HERE, BUT YOU CAN ONLY SEE IT IN THE REFLECTIONS.\nFIND EVERYTHING AROUND YOU THAT REFLECTS, AND PIECE IT BACK TOGETHER." },
      { text: "THE STREET FOLLOWS KINGSTON'S REAL TIME AND WEATHER —\nCOME BACK AT NIGHT, OR IN THE RAIN." },
    ],
    lookMouse: "DRAG TO LOOK AROUND · SCROLL TO MOVE CLOSER",
    lookCamera: "‹   MOVE YOUR HEAD LEFT OR RIGHT TO LOOK AROUND   ›",
    walkCamera: "LEAN CLOSER TO THE SCREEN TO WALK FORWARD · LEAN BACK TO STEP BACK",
    clickMouse: "CLICK THE WINDOW REFLECTION",
    clickCamera: "SHOW ONE FINGER — STOP ON THE WINDOW REFLECTION AND HOLD STILL TO BUILD",
    end: "CHANGE YOUR ANGLE TO COMPLETE THE BUILDING",
    ok: "OK",              // 最后一句的按钮：点了引导结束
    next: "NEXT",          // 只跳过这一句（2026-12-07 用户：原来 SKIP 一下跳过全部，很多人就错过了怎么玩）
    skipAll: "SKIP ALL",   // 小一点、淡一点：跳过整个引导（给玩过的人）
  },

  // --- 点击取出的碎片 ---
  revealTime: 2.4,     // 碎片飞到空地上用几秒（镜头会跟着转过去看）
  flyWide: 28,         // 碎片从旁边绕过去：弧线往外多少米
  flyHigh: 14,         // 弧线往上多少米
  cine: {
    hold: 0.4,         // 碎片贴到楼上以后，停在楼那边看几秒
    turn: 1.6,         // 没有碎片、直接转向楼（例如人走进门）用几秒
    back: 1.2,         // 转回原来的方向用几秒
    doorHeight: 2.5,   // 人走进门的时候，镜头看楼前面多高的地方（米；新模型约 13 m 高）
  },
  hint: {
    after: 30,         // 多少秒没找到任何碎片，就提示一下
    duration: 4,       // 提示闪几秒（闪完就结束，再过 after 秒还没找到会再提示）
    pulses: 4,         // 这几秒里闪几下
    strength: 1,       // 闪得多明显（0~1）：玻璃从白变灰再变回白
    fails: 3,          // 连着点错几下（TRY ANOTHER ANGLE / 点完的玻璃）就马上提示，不用等 after 秒（2026-12-23 用户）
  },
  // 左下角 HELP（2026-12-23 用户）：一局 uses 次，点了 → 镜头自己走到某块还没完成的玻璃最好的位置、
  //   转向它、帮你点一下（算那块玻璃正常的一下）→ 碎片照常飞。之后就留在那个位置（学到"换位置才看得到"）
  help: {
    uses: 3,
    label: "HELP",
    speed: 9,          // 走过去多快（米 / 秒），最短 1.2 秒、最长 4.5 秒
  },
  // --- 月亮（只有晚上 + 晴天才有；蓝调时刻慢慢升起来）---
  //   也是一个反射点：点它 = 月亮之旅（见下面的 trip）
  moon: {
    image: "assets/moon.jpg", // 用户画的月亮（白底会自动变透明）
    veil: { cloudy: 0.55, rain: 0.8 }, // 晚上都有月亮；阴天 / 潮湿发灰、被云遮一点，下雨遮得更多（0 = 晴天那样清楚）
    yaw: -20,          // 在正前方往左几度
    elev: 23,          // 升到最高时，比地平线高几度（画的上边大约在 20°：月亮只比画布高一点，不和楼叠在一起）
    riseFrom: [-10, -4], // 刚升起来的时候在哪（往左再偏几度、地平线下几度）
    size: 4.2,         // 月亮有多高（米，放在 radius 那么远）
    bright: 1.25,      // 画的灰色调亮多少（在黑天上像在发光）
    glow: 0.8,         // 光晕多亮（0 = 没有）
    fade: 2,           // 天气变了，出现 / 消失用几秒
    crater: [1767, 1452], // 月坑在原图上的哪个像素（中间那块最大的深色）
    craterR: 0.07,     // 月坑里的镜子多大（半径，月亮高度的几分之一）
  },
  // --- 月亮之旅：点月亮 → Kingston → 欧洲 → 地球 → 月坑 → 点镜子穿回来 ---
  trip: {
    home: [51.41005, -0.29976], // Cattle Market Car Park
    // 月亮在太空里有一个固定的位置：从 Kingston 看过去往左 20°（西北）、抬头 50°，离 22000 km（比真的近很多，每一级才看得出变大）
    moonDir: [-20, 50],
    moonDist: 22000,
    moonRadius: 2200,  // 月亮（画的那块）半高（km）
    alts: [2.4, 2800, 16000],   // 每一级飞多高（km，在 Kingston 正上方）：往下看 = Kingston / 大半个欧洲 / 整颗地球
    startAlt: 0.35,    // 一开始从多高往上飞
    landAlt: 0.25,     // 穿回来落到多高（然后白光一闪回到街上）
    glance: { down: -80, turn: 1.3, hold: 1.8 }, // 每到一级：自动往下看一眼（往下几度、转过去几秒、停几秒），再抬头看月亮。null = 不自动看
    dragSpeed: 180,    // 旅途中拖过整个屏幕转多少度
    fade: 0.6,         // 点月亮以后变黑用几秒
    zoomTime: 2.6,     // 每一级往上飞几秒
    craterTime: 2.4,   // 飞进月坑几秒
    returnTime: 1.8,   // 穿回来几秒
    flashTime: 0.9,    // 落地的白光褪掉几秒
    craterView: 0.38,  // 进到月坑以后，镜子占屏幕高的多少（外面一圈月坑大约是它的 2 倍）
    view: { from: [0, 16, -12], look: [0, 0.6, -9], fov: 11 }, // 月坑镜子从楼的哪里往下看（米，相对楼底中心 / 楼顶）
  },
  revealError: 0,      // 碎片位置随机偏多少米（0 = 完全准确；调大 = "猜错一点"）
  xray: true,          // true = 玻璃里那一块"前后都取"（包括被挡住的背面），这样才可能盖完整栋楼

  // --- 会动的东西（第 9 步）---
  //   有效点击 = 玻璃里看得到楼的时候点（点到空白玻璃不算）
  //   path：路线关键帧。t = 第几秒，x / y = 小图中心在画上的像素，s = 缩放，a = 透明度
  //         clip: true = 这一段开始，入口那条线（clip 两个点）以下的部分不画 → 像沉下去
  moves: {
    bus: {
      layer: "bus", mirror: "bus", clicks: 2,        // 点 2 下 → 沿着路开到尽头（右上角），越来越小，在尽头消失（用户 2026-12-01）
      // 2026-12-02：最后一下的碎片先留着（hold）→ 开到站台停住（stopAt，镜头跟着看）→ 历史木板（CONFIG.history）→ 再接着开
      stopAt: 4.4, watch: true, hold: true, then: "history",
      path: [                                        //   y = 车的中心：车底（中心 + 114 × s）踩在路上
        { t: 0.4, x: 800,  y: 318 },
        { t: 2.6, x: 1250, y: 303, s: 0.85 },        // 经过房子旁边的路灯（车挡住它），开到花坛后面
        { t: 4.4, x: 1700, y: 252, s: 0.6 },
        { t: 6.0, x: 2000, y: 104, s: 0.4 },
        { t: 7.0, x: 2150, y: 41,  s: 0.3, a: 0 },   // 路的尽头：淡出
      ],
    },
    mini: {
      layer: "mini", mirror: "mini", clicks: 1,      // 点 1 下 → 沿车道开到地下停车场入口
      stopAt: 4.2,   // 开到入口、刚要沉下去的时候停住 → 转到坡道画面（Slope）；之后的关键帧不用了
      then: "slope",
      watch: true,   // 开走的时候镜头锁定跟着车看，看完（停在入口）才能动（用户：不然快速转开没看见车走，Slope 突然出现很怪）
      clip: [[2036, 192], [2145, 215]],              // 入口的下边（carpark 右上角那个三角）
      path: [
        { t: 0.4, x: 1923, y: 501 },
        { t: 2.4, x: 2025, y: 320, s: 0.55 },
        { t: 4.2, x: 2092, y: 198, s: 0.28 },
        { t: 5.8, x: 2095, y: 260, s: 0.28, clip: true },
      ],
    },
  },
  person: {
    layer: "people", mirror: "phone", // 点到手机 → 眼前出现一个框，人走进去
    frame: [230, 358],   // 门的宽、高（像素；和原来的框一样的比例，大一点）
    frameImage: "assets/door.jpg",          // 门的图（白底会变成背景色，黑线变成线的颜色，彩色保留）
    openSound: "assets/sound/open-door.mp3", // 画面变黑时的开门声
    walkTime: 2.6,       // 走到门前用几秒
    standHeight: 0.62,   // 停在门前时，小人有门的多高
    pause: 0.4,          // 走到门前停几秒，再变黑
    fadeIn: 0.6,         // 变黑用几秒
    blackHold: 2.4,      // 黑多久（开门声在这时候响）
    fadeOut: 0.8,        // 亮回来用几秒
  },
  // Mini 停在入口 → 街景被背景色盖住（跟着天气 / 时间），坡道图（Slope）出现 → 开车声 →
  //   往黑色入口推近（声音慢慢有回声）→ 快到入口就全黑 → 黑里声音最空、最散 → 亮回街上（Mini 不在了）
  slope: {
    image: "assets/slope.jpg", // 黑线外面的留白 → 背景色；坡道两边的墙（留白）保留白色；没有边框
    sound: "assets/sound/driving-car.mp3",
    soundStart: 0,     // 从声音的第几秒开始放
    height: 1.0,       // 图高 = 屏幕高的多少
    fadeIn: 1.0,       // 盖上 + 图出现用几秒
    drive: 4.5,        // 往入口推近几秒（越来越快）
    zoom: 5,           // 推到最后放大几倍（入口约占屏幕 65% 高时就变黑，不贴上去）
    entrance: [0.569, 0.215], // 黑色入口在图上的位置（0–1）
    cut: 0.35,         // 变黑用几秒
    black: 4.5,        // 全黑几秒（声音最空、最散）
    volumeDb: [6, -12], // 往前开时：声音从多大一路变小到多小（分贝，0 = 原声）；差得越多，张力越大
    blackDb: [0, -12],  // 全黑时：空旷回声从多大慢慢变小到多小（再大一点就把第一个数调高）
    tail: 1.5,         // 最后几秒淡到没有声音
    fadeOut: 1.2,      // 亮回街上用几秒
  },
  // 人走进门以后，下一次有效点不动点：碎片飞到楼 → 镜头飞到楼的外墙边、升高、低头 →
  //   隔着楼的白线（像从窗子看进去）看到楼中间地上平躺着楼梯图（没有边框，四边淡掉）→ 脚步声 →
  //   图跟着脚步往下沉、变暗、轻轻旋转 → 变黑
  stairs: {
    image: "assets/staircase.jpg",                  // 偏白的空白全部变黑
    sound: "assets/sound/walking-up-the-stairs.mp3", // 原来 16 秒，只放 soundLen 秒，最后淡出
    width: 15,         // 地上那张图的宽（米），高按图的比例；在楼的正中间（楼直径 20 m）
    feather: 0.16,     // 四边淡掉的宽度（占图宽 / 高的比例）
    enter: 2.4,        // 镜头飞过去 + 升高 + 低头 用几秒（图在低头的时候就开始出现）
    height: 9,         // 镜头升到离地多高（米）
    back: 11,          // 镜头停在图中心往你来的方向几米（楼半径 10 m：11 = 刚好在外墙外面一点；越小越像正上方往下看）
    look: 0.8,         // 镜头停好以后几秒，开始脚步声
    // 脚步声开始以后一起往下沉（像往下走）：镜头沉 camDrop 米，图沉得更快（越沉越快）
    camDrop: 4,        // 镜头往下沉几米
    drop: 12,          // 图往地下沉几米
    turn: 50,          // 图一边沉一边转几度（螺旋楼梯的方向）
    dim: 0.7,          // 图沉的时候变暗多少（0 = 不变暗，1 = 全黑）
    blackAfter: 1.2,   // 脚步声开始以后几秒，开始变黑（图跟着淡掉）
    fadeIn: 1.0,       // 变黑用几秒
    soundLen: 5,       // 脚步声一共放几秒
    soundFade: 2,      // 最后几秒淡出
    fadeOut: 1,        // 亮回街上用几秒
  },
  // 木板（线索：这个地方的名字）：正式开始后，第一次有效点不动点（这一下没有触发楼梯间）→
  //   碎片飞到楼 → 木板弹到眼前停一下 → 全黑 + 玻璃碎掉的声音 → 亮回来：木板钉在楼的一扇窗上（代替玻璃）→ 转回去
  plank: {
    image: "assets/plank.png",
    sound: "assets/sound/broken-glass.mp3",   // 黑屏时玻璃碎掉（两块木板都用这个）
    title: "CATTLE MARKET STAIRWELL",
    sub: "Kingston upon Thames · c.1985 – 2020",
    font: "Caveat",      // 手写字体（Google Fonts，index.html 里加载）
    engrave: 0.6,        // 刻痕多深（字的深色有多浓，0–1）
    pop: 0.5,            // 弹到眼前用几秒
    show: 1.6,           // 在眼前停几秒
    fadeIn: 0.5,         // 变黑用几秒
    black: 1.8,          // 全黑几秒（玻璃碎掉的声音）
    fadeOut: 0.9,        // 亮回来用几秒
    look: 1.8,           // 亮回来以后看着窗上的木板几秒，再转回去
    width: 1.7,          // 钉在窗上：木板竖过来以后宽几米（新模型一圈落地窗约 4 m 高，一格约 1.1 m 宽 → 盖住一格半；长按图的比例）
    night: 0.72,         // 晚上颜色压暗到多少（1 = 不变）
    // 2026-12-23 新模型：一圈落地窗，每 12° 一个位置，已经去掉两扇门（90°、270°）前后各约 20°
    windows: [6, 18, 30, 42, 54, 66, 114, 126, 138, 150, 162, 174, 186, 198, 210, 222, 234, 246, 294, 306, 318, 330, 342, 354],
    windowY: [1.85, 5.87], // 窗的上下（离地米，新模型）
    stairsAway: 70,      // 楼梯间的镜头至少离木板这么多度，不会挡住往下看
  },
  // 第二块木板：这里的历史（公交开走时）。站台 → 看着楼 → 木板 + 牛叫 → FINISH → 黑屏 + 玻璃碎 → 钉到另一扇窗
  history: {
    image: "assets/plank2.png",   // 竖的木板（钉到窗上不用转）
    text: "This ground was once Kingston's cattle market. Later, a car park was built here, most of it underground, and this stairwell joined the street to the levels below.",
    font: "Caveat",
    textSize: 0.085,     // 字多大（占木板宽的比例）
    engrave: 0.82,       // 木板2 底色深、花纹多 → 字要深一点才读得清
    aimY: 4,             // 在站台时镜头看着楼的多高（离地米；新模型约 13 m 高）
    moo: "assets/sound/cow.mp3",  // 木板出现时背景里一声牛叫（这里以前是牛市）
    finish: "FINISH",
    height: 5,           // 镜头在站台离地多高（米，像坐在公交上层）
    toward: 0,           // 再往楼那边挪几米
    move: 3,             // 镜头移过去 / 移回来各用几秒
    pop: 0.5,            // 木板弹到眼前用几秒
    auto: 35,            // 不点 FINISH，几秒以后自动继续
    fadeIn: 0.5, black: 1.8, fadeOut: 0.9,
    look: 1.8,           // 亮回来以后看着窗上的木板几秒，再移回去
    width: 2.2,          // 钉在窗上的宽（米），高按图的比例（≈ 4 m，正好一扇落地窗高，盖两格）
    night: 0.72,
  },
  // 青苔和草：每有效点一下水坑，楼上长出一点（屋顶的瓦上青苔，楼脚下草 / 青苔），一直留着
  moss: {
    image: "assets/moss.png",   // 用户画的：最左边一块青苔 + 两丛草（白底会自动变透明）
    // 轮流：第 1、3、5 下长在屋顶，第 2、4、6 下长在楼脚下
    roof: 3,             // 屋顶那一下长几块青苔
    grass: 3,            // 楼脚下那一下长几丛草
    baseMoss: 1,         // 楼脚下那一下再长几块青苔
    roofY: [6.9, 7.9],   // 屋顶的高度范围（离地米；新模型屋顶斜面约 6.7–9.8 m；靠下的屋檐从街上看得到）
    roofSize: [1.5, 2.1],   // 新模型矮很多 → 都缩小一点
    grassSize: [1.3, 1.9],
    baseMossSize: [1.2, 1.7],
    spread: 45,          // 长在你看得到的这一边：左右各多少度
    stagger: 0.35,       // 一块接一块长出来，间隔几秒
    grow: 1.6,           // 每块长出来用几秒
    look: 2.8,           // 镜头看着它们长几秒
    night: 0.72,
  },
  // 路灯的线索：有效点到第 after 下路灯 → 楼里面亮起白炽灯光（看不到光源），从窗洞、门洞往外透，闪几下，灭掉
  //   （2026-12-02 用户：不要在楼外面套一圈更大的光；要从楼的内壁、窗里往外散）
  glow: {
    after: 2,
    color: "#ffd59a",    // 偏暖的白炽光
    fill: 0.45,          // 窗洞 / 门洞里多亮
    halo: 0.28,          // 洞外面那圈散光多亮
    inner: 0.1,          // 楼的内壁被照亮多少
    floor: 0.35,         // 楼里的地面多亮（不超出楼）
    height: 7,           // 光最高照到哪（离地米；新模型墙高约 6.3 m）
    doors: [84, 96, 264, 276], // 门的角度（新模型：90° 和 270° 两扇门，各两半）
    doorY: [0.38, 1.85], // 门下半截（窗下面）的上下（离地米）
    rise: 1.4, flicker: 2.6, fade: 1.0, // 从底下往上慢慢亮 / 闪 / 越闪越多然后灭 各几秒
    lookY: 3.5,          // 镜头看楼的多高（离地米）
  },
  // 电梯：楼拼到 at 以后点不动点（这一下没有别的效果）→ 碎片飞到楼 → 电梯门（黑框）出现在眼前 →
  //   左边的楼层从 G 往下跳（越跳越快）→ 全黑，电梯的声音整段在黑里放（一点点加速）→ 亮回来
  lift: {
    image: "assets/lift.png",
    sound: "assets/sound/lift.mp3",   // 约 25 秒，整段放
    at: 0.6,             // 楼拼到多少以后才会出现
    pop: 0.5,            // 电梯图出现用几秒（出现以后声音开始）
    floors: ["G", "-1", "-2", "-3"],
    // 声音：0–5 秒开门声 → 5–20 秒很安静 → 20–23 秒关门声（2026-12-02 用户：整段太拖，从出现到转回去 10 秒以内）
    //   画面出现就放开门声 → 楼层往下跳 → blackAt 秒变黑，一黑就直接跳到关门声（closeFrom）→ 关门声完（closeTo）就亮回来
    floorsAt: [0, 2.0, 3.0, 3.6], // 每个楼层从第几秒开始（越跳越快）
    blackAt: 4.0,        // 第几秒变黑
    closeFrom: 19.9,     // 一黑就从声音的第几秒接着放（关门声）
    closeTo: 23.2,       // 放到第几秒结束（关门那一下"咚"之后）
    rate: [1.0, 1.08],   // 播放速度从 1 慢慢加到 1.08（一点点加速）
    fadeIn: 0.35,        // 变黑用几秒
    fadeOut: 0.6,        // 亮回来用几秒
    panel: [0.159, 0.435, 0.208, 0.647], // 图上左边按钮板的范围（0–1），"G" 写在这里
  },
  // 背景音：很小声（像游戏背景音）。街道录音一直循环；风跟天气；下雨有雨声
  ambience: {
    street: "assets/sound/street.wav",
    rainSound: "assets/sound/rain.mp3",   // 用户的雨声录音（1 分 31 秒，循环）
    volume: 0.35,        // 整体多大
    duck: 0.25,          // 黑屏 / 坡道 / 楼梯间 / 月亮之旅时压到多少
    streetVol: 0.55,
    wind: { sunny: 0.10, cloudy: 0.22, humid: 0.18, rain: 0.28, night: 0.06 },
    rain: 0.07,          // 雨声多大（2026-12-02 用户：一定要小，换成录音以后 0.07）
    hum: 0.05,           // 路灯冒光时的电流嗡嗡声
  },
  // 大结局（2026-12-04）：拼完 → ENTER THE UNDERGROUND → 画面翻过来 → 黑暗里按你触发的顺序重播声音，
  //   每个声音像扔下悬崖的手电筒：一下子照出地下的一部分（用户 shape of sound 里的形状），马上又暗掉 → 感谢 + 重新开始
  ending: {
    enter: "ENTER THE UNDERGROUND",
    thanks: "THANK YOU FOR VISITING",
    again: "START AGAIN",
    wait: 2.5,           // 拼完、所有效果放完以后，等几秒出现入口
    // 进场（2026-12-04 用户：太着急、太抽象）：从原地慢慢走到楼的正中央 → 抬头看楼顶 → 翻过来 → 变黑
    // 第三版：面向街景往后退进楼中央 → 碎片飞回街上的窗子 → 看着街景往下沉 → 全黑
    approach: 4.5,       // 面向楼走到楼中央用几秒
    turnBack: 2.2,       // 在楼里转过来面向街景用几秒
    raise: 1.4,          // 在楼里站高一点（米；不要像躺在地上往外看）
    descend: 4.0,        // 往下沉用几秒（越沉越快）
    sink: 9,             // 沉多深（米）
    fade: 1.8,           // 沉到最后变黑用几秒
    dark: 1.8,           // 黑了以后先安静几秒
    turn: 2.0,           // 每个声音之前，镜头在黑里飞过去用几秒
    gap: 0.4,            // 一个声音结束到下一个之间
    minEcho: 4,          // 每个声音至少看几秒
    maxTail: 4,          // 声音放完以后，最多再等几秒让声线散完
    endHold: 2.5,        // 最后一个声音之后，再过几秒出感谢
    // 声线（像 Dark Echo）
    raySpeed: 24,        // 声线每秒走几米
    bounce: 0.72,        // 每碰一次墙剩下多少
    rayFade: 55,         // 声线走这么多米，亮度变成 1/e
    glowLife: 1.2,       // 墙被照亮以后，几秒暗下去（不留痕迹：用户不要一直有一个大框）
    memLife: 90,
    hitRadius: 1.8,      // 声线碰到墙，亮起来的那一块有多大（米）
    rayColor: "#ff3b2f", // 声线（移动的线）的颜色：红（这个地方的栏杆、扶手都是红的）；不要就改成 "#ffffff"
    stairBase: 0.28,     // 楼梯一直有多亮（不用等声音；让人知道这里有个旋转楼梯可以走下去）
    rewind: 7.5,         // 楼的线一块块飞回街上的玻璃用几秒（同时声音倒着、加速放）
    rewindEach: 1.8,     // 每一块飞回去用几秒（慢一点，看得清）
    watchCount: 4,       // 飞回去的时候，镜头跟着看几块（轮流：楼顶的、侧面的）
    thick: 0.9,          // 地下的线加粗一点：再错开这么多像素画一遍（0 = 原来的细线）
    rewindRate: 2.6,     // 倒放的声音快几倍
    fov: 60,
    depthFade: 26,       // 越往下越淡：每往下这么多米，亮度变成 1/e（不知道有多深）
    reverb: 3.2,         // 地下的回声多长（秒）
    wet: 0.55,           // 回声多大
    volume: 0.9,
    // 每个声音：用哪个文件、从第几秒放、放几秒（文件比这短就放到完）
    sounds: {
      door:  { src: "assets/sound/open-door.mp3", from: 0, len: 4 },
      steps: { src: "assets/sound/walking-up-the-stairs.mp3", from: 0, len: 7 },
      glass: { src: "assets/sound/broken-glass.mp3", from: 0, len: 6 },
      lift:  { src: "assets/sound/lift.mp3", from: 0, len: 5 },
      car:   { src: "assets/sound/driving-car.mp3", from: 0, len: 7 },
      bus:   { src: null, len: 6.5 },  // 还没有公交的录音：先用自己做的头顶轰鸣（有录音就填进来）
    },
  },
};

// 4 种情况下每面镜子的 sweet spot + aim（2026-12-01 换新图层以后自动搜出来的）。后面的 % = 这种情况下这面镜子最多能找到多少
//   规则（用户 2026-12-01 定）：任何一种天气 / 时间，只靠不动点就一定能拼到 100%（每隔 2 m 站一下验证过）
//   房窗站在起点就看得到楼；其他玻璃站在起点是空的。每面大约 12–40%，要找好几面才拼得完
//   公交 4 扇窗、手机、Mini 是额外的（不跟着天气变，见 CONFIG.mirrors）
const MODE_SWEETS = {
  // 2026-12-23 换成新模型 circle.obj 以后重新搜的（每面镜子 17 个 sweet x × 11 个 aim，能走的范围每隔 2 m 站一下）。
  //   房窗 + 车窗 + 路灯这 7 面在 4 种情况下都一样，而且它们合起来就已经 100%（2016 / 2016 条边）
  //   → 水坑大 / 小 / 没有都不影响能不能拼完；有水坑时水坑再分走一份
  dayDry: {
    houses:   { sweet: [12, 0, -5], aim: 1 },     // 51.9%（起点就看得到楼）
    parked1:  { sweet: [47, 0, -5], aim: -0.2 },  // 36.7%
    parked2:  { sweet: [-26, 0, -5], aim: 1 },    // 26.0%
    lamp1:    { sweet: [55, 0, -5], aim: -1 },    // 27.9%
    lamp2:    { sweet: [40, 0, -5], aim: 0.4 },   // 24.8%
    lamp3:    { sweet: [-40, 0, -5], aim: -0.8 }, // 38.1%
    lamp4:    { sweet: [-55, 0, -5], aim: 0 },    // 24.8%
  },
  nightDry: {
    houses:   { sweet: [12, 0, -5], aim: 1 },     // 51.9%（起点就看得到楼）
    parked1:  { sweet: [47, 0, -5], aim: -0.2 },  // 36.7%
    parked2:  { sweet: [-26, 0, -5], aim: 1 },    // 26.0%
    lamp1:    { sweet: [55, 0, -5], aim: -1 },    // 27.9%
    lamp2:    { sweet: [40, 0, -5], aim: 0.4 },   // 24.8%
    lamp3:    { sweet: [-40, 0, -5], aim: -0.8 }, // 38.1%
    lamp4:    { sweet: [-55, 0, -5], aim: 0 },    // 24.8%
  },
  dayWet: {
    houses:   { sweet: [12, 0, -5], aim: 1 },     // 51.9%（起点就看得到楼）
    parked1:  { sweet: [47, 0, -5], aim: -0.2 },  // 36.7%
    parked2:  { sweet: [-26, 0, -5], aim: 1 },    // 26.0%
    lamp1:    { sweet: [55, 0, -5], aim: -1 },    // 27.9%
    lamp2:    { sweet: [40, 0, -5], aim: 0.4 },   // 24.8%
    lamp3:    { sweet: [-40, 0, -5], aim: -0.8 }, // 38.1%
    lamp4:    { sweet: [-55, 0, -5], aim: 0 },    // 24.8%
    water1:   { sweet: [40, 0, -5], aim: -0.8 },  // 30.9%
    water2:   { sweet: [55, 0, -5], aim: -1 },    // 28.3%
    water3:   { sweet: [55, 0, -5], aim: -1 },    // 30.6%
  },
  nightWet: {
    houses:   { sweet: [12, 0, -5], aim: 1 },     // 51.9%（起点就看得到楼）
    parked1:  { sweet: [47, 0, -5], aim: -0.2 },  // 36.7%
    parked2:  { sweet: [-26, 0, -5], aim: 1 },    // 26.0%
    lamp1:    { sweet: [55, 0, -5], aim: -1 },    // 27.9%
    lamp2:    { sweet: [40, 0, -5], aim: 0.4 },   // 24.8%
    lamp3:    { sweet: [-40, 0, -5], aim: -0.8 }, // 38.1%
    lamp4:    { sweet: [-55, 0, -5], aim: 0 },    // 24.8%
    water1:   { sweet: [40, 0, -5], aim: -0.8 },  // 30.9%
    water2:   { sweet: [55, 0, -5], aim: -1 },    // 28.3%
    water3:   { sweet: [55, 0, -5], aim: -1 },    // 30.6%
  },
};

// ######################################################################
// 📱 手机版（一）：是不是手机 + 手机的参数（2026-12-06）
//   手机版的代码都标了 📱：这里（参数）、文件最后的「13. 📱 手机版」（主要逻辑），
//   其他地方只有几行小改动，每行后面都写了「📱」
//   电脑上模拟手机：index.html?phone=1（index.html 里的模拟器）；直接看手机模式：index.html?mobile=1
// ######################################################################
const MOBILE = (() => {
  const q = new URLSearchParams(location.search);
  if (q.get("mobile") === "1") return true;
  if (q.get("mobile") === "0") return false;
  return matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 0; // 触屏 = 手机 / 平板
})();
const MOBILE_CFG = {
  // 两种模式，走路和点击都一样（双指捏合走、直接点玻璃），只有"怎么看"不一样：
  //   touch  = 单指拖动看四周
  //   motion = 转动手机看四周（像 AR：人站着转身、手机往上抬 = 抬头），单指左右拖也能补一点转向
  pinchSpeed: 0.04,      // 双指张开 / 捏拢 1 像素 = 走多少米
  tapMove: 12,           // 手指动了几像素以内松开 = 点一下（手指比鼠标抖）
  portraitFov: 72,       // 竖屏时的上下视野（度）：电脑的视野放在竖屏里左右太窄
  pitchUp: 85,           // 手机可以几乎看正上方 / 正下方
  pitchDown: 85,
  motionSmooth: 0.35,    // 转手机时画面跟得多紧（0~1，越大越跟手，越小越稳）
  pitchSettle: 1.2,      // 镜头自动转回来以后，上下的差别几秒内慢慢对回手机真正的角度
  peekYaw: 25,           // 大结局（自动镜头）里手机最多能"偷看"左右几度
  peekPitch: 15,         //                               上下几度
  pixelRatio: 1.5,       // 画面清晰度上限（手机比电脑弱）
  mirrorRes: 0.4,        // 镜子反射图的分辨率（电脑 0.6）
  rayMax: 900,           // 大结局同时最多几条声线（电脑 1600）
  reachBudget: 2,        // 后台算"每面镜子能拿到什么"每帧最多几毫秒（电脑 3）
  text: {
    // 2026-12-07 用户：大家不明白 "motion" 是什么 → 都改成直接说"转手机"
    startMotion: "start · move your phone to look",
    lookTouch: "DRAG TO LOOK AROUND · PINCH OPEN TO WALK FORWARD",
    lookMotion: "HOLD UP YOUR PHONE AND TURN WITH IT TO LOOK AROUND",
    walkMotion: "PINCH OPEN TO WALK FORWARD · PINCH CLOSED TO STEP BACK",
    click: "TAP THE WINDOW REFLECTION",
    btnToDrag: "LOOK BY DRAGGING",          // 右下角按钮：现在是转手机 → 点了换成拖动
    btnToTurn: "LOOK BY MOVING PHONE",    //             现在是拖动 → 点了换成转手机
    motionOn: "TURN AND TILT YOUR PHONE TO LOOK AROUND",
    motionOff: "DRAG WITH ONE FINGER TO LOOK AROUND",
    motionFail: "THIS PHONE CAN'T TRACK TURNING — DRAG TO LOOK",
    recentred: "THE STREET IS NOW IN FRONT OF YOU",
  },
};
if (MOBILE) {
  CONFIG.pitchUp = MOBILE_CFG.pitchUp;
  CONFIG.pitchDown = MOBILE_CFG.pitchDown;
  document.documentElement.classList.add("mobile");
}

// 📱 声音（iPhone 只让"点了以后马上"放声音）：
//   所有 AudioContext 共用一个（第一次点 start 的时候建好、打开）；
//   所有 new Audio() 都记下来，点 start 的时候先"解锁"一遍，之后才放得出来
const mobileAudio = { ctx: null, els: [], pool: [] };
if (MOBILE) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) {
    const Shared = function () { return mobileAudio.ctx || (mobileAudio.ctx = new AC()); };
    window.AudioContext = window.webkitAudioContext = Shared;
  }
  const RealAudio = mobileAudio.Real = window.Audio;
  window.Audio = function (src) {
    const a = mobileAudio.pool.pop() || new RealAudio();
    if (src) a.src = src;
    mobileAudio.els.push(a);
    return a;
  };
}

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const FACE_MODEL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

const stage = document.getElementById("stage");
const video = document.getElementById("cam");
const dot = document.getElementById("dot");
const intro = document.getElementById("intro");
const startBtn = document.getElementById("start");
const statusEl = document.getElementById("status");
const debug = document.getElementById("debug");
const readout = document.getElementById("readout");

const ARC = THREE.MathUtils.degToRad(CONFIG.arc);
const R = CONFIG.radius;

// ======================================================
// 1. 场景、相机、渲染器
// ======================================================
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? MOBILE_CFG.pixelRatio : 2)); // 📱 手机清晰度低一点
renderer.setSize(innerWidth, innerHeight);
stage.appendChild(renderer.domElement);

// 主场景：你直接看到的（图层、镜子、地平线、取出来的碎片）
const scene = new THREE.Scene();
scene.background = new THREE.Color(CONFIG.startBackground);

// 隐藏场景：只有楼。只有镜子能"看到"它
const hidden = new THREE.Scene();
const HIDDEN_BG = new THREE.Color(CONFIG.glass);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 20000);
camera.rotation.order = "YXZ"; // 先左右转，再上下

// 颜色渐变：0 = 起始页（白底黑线），1 = 开始后（黑底白线）
const colors = {
  startBg: new THREE.Color(CONFIG.startBackground),
  playBg: new THREE.Color(CONFIG.playBackground),
  startLine: new THREE.Color(CONFIG.startLine),
  playLine: new THREE.Color(CONFIG.playLine),
};
let theme = 0;
let themeTarget = 0;
const paperColor = new THREE.Color(CONFIG.startBackground); // 卡片的"纸"（= 背景色）
const inkColor = new THREE.Color(CONFIG.startLine);         // 卡片的"线"
// 自己写的 shader 直接输出颜色，不会帮我们转成屏幕用的 sRGB → 另外存一份转好的给 shader 用
const paperOut = paperColor.clone(), inkOut = inkColor.clone(), glassOut = new THREE.Color(1, 1, 1);
const lineMaterials = []; // 其他跟着主题变色的材质（地平线）

// ======================================================
// 2. 弧面：画上的一点 (u, v) 在 3D 里的位置
//    从起点看过去，不管这一层站多前（f），都正好落在画上那个位置 → 站在起点 = 原画
// ======================================================
let panoHeight = 0;     // 画在墙上（radius 处）的高度
let IMG_W = 0, IMG_H = 0;

const VH = CONFIG.horizon;
const FAR = 3000;        // 地平线附近的地面最远放到多远
let groundDrop = 0;      // 地面在眼睛下面多少米（按 near 算出来：画的最下面一行正好离你 near 米）

// 地面上第 v 行离你多远（水平距离）。地平线以上 / 太靠近地平线的 = FAR
function floorDist(v) {
  if (v <= VH) return FAR;
  return Math.min(FAR, (groundDrop * R) / ((v - VH) * panoHeight));
}

// 平滑地取小的那个（两个距离接起来的地方不会有折痕）
function smin(a, b, k = 4) {
  return -k * Math.log(Math.exp(-a / k) + Math.exp(-b / k));
}

// 画上 (u, v) 这一点，放在离你水平距离 H 米的地方（从起点看过去，正好在那条视线上）
function pointAt(u, v, H, out = new THREE.Vector3()) {
  const phi = (u - 0.5) * ARC;              // 0 = 正前方，往右为正
  return out.set(H * Math.sin(phi), ((VH - v) * panoHeight * H) / R, -H * Math.cos(phi));
}

// 这一层在第 v 行离你多远
//   地面层：就在水平地面上
//   站着的层：站在 f × R；下半截如果地面比它还近，就贴到地面上（脚踩在地上）
function layerDist(Ly, v) {
  if (Ly.ground) return floorDist(v);
  return smin(layerF(Ly) * R, floorDist(v));
}

// 反过来：3D 里的一点，从起点看过去落在画的哪里（u, v）
function panoUV(p) {
  const hd = Math.hypot(p.x, p.z);
  return {
    u: Math.atan2(p.x, -p.z) / ARC + 0.5,
    v: VH - (p.y * R) / hd / panoHeight,
  };
}

const layerF = (Ly) => 1 - CONFIG.depth * (Ly.z || 0);

// 防滑：地面上离起点 D 米的一点，你走了 Δ 以后它要往反方向挪 Δ × holdK(D)
//   D < hold：0（真的平地）；D > hold：看起来像在 hold 米那么远
function holdK(D) {
  const b = CONFIG.holdSoft, x = (D - CONFIG.hold) / b;
  const soft = x > 20 ? x : Math.log(1 + Math.exp(x)); // 柔和的 max(0, x)
  return (b * soft) / CONFIG.hold;
}
// shader 里用的同一个公式（地面层和水坑镜子的顶点都要挪）
const holdGLSL = `
uniform vec2 camXZ;
uniform float hold, holdSoft, isGround;
vec3 holdShift(vec3 p) {
  if (isGround < 0.5) return p;
  float x = (length(p.xz) - hold) / holdSoft;
  float soft = x > 20.0 ? x : log(1.0 + exp(x));
  p.xz -= camXZ * (holdSoft * soft / hold);   // 往你走的反方向挪 → 看起来更近，不会滑
  return p;
}`;
const camXZ = new THREE.Vector2(); // 你离起点挪了多少（每一帧更新）
const holdUniforms = () => ({
  camXZ: { value: camXZ },
  hold: { value: CONFIG.hold },
  holdSoft: { value: CONFIG.holdSoft },
});

// 防滑挪过的点 q = p − Δ × holdK(|p|) → 反过来求原来的 p（迭代几次就够准）
function unshift(q, C) {
  const p = q.clone();
  for (let i = 0; i < 12; i++) {
    const k = holdK(Math.hypot(p.x, p.z));
    p.x = q.x + C.x * k;
    p.z = q.z + C.z * k;
  }
  return p;
}

// 从 C 往 dir 看，打到地面的哪里（返回地面上原来的位置，用来查是不是水坑）
function groundHit(C, dir) {
  if (dir.y >= -1e-6) return null;
  const t = (-groundDrop - C.y) / dir.y;
  return unshift(C.clone().addScaledVector(dir, t), C);
}

// ======================================================
// 3. 图层 → 弯卡片
// ======================================================
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("could not load " + src));
    img.src = src;
  });
}

const lumOf = (r, g, b) => (r + g + b) / 765;
// 绿色（反射点的标记）：绿和蓝都明显比红多
const isTeal = (r, g, b) => g - r > 60 && b - r > 50;

// 整块涂黑的"里面"：一个点周围 (2r+1)×(2r+1) 都是黑的
function fillInterior(dark, W, H, r) {
  const runH = new Uint8Array(W * H);
  const inside = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    let cnt = 0;
    for (let x = 0; x < W; x++) {
      cnt += dark[y * W + x];
      if (x - 2 * r - 1 >= 0) cnt -= dark[y * W + x - 2 * r - 1];
      if (x >= 2 * r && cnt === 2 * r + 1) runH[y * W + x - r] = 1;
    }
  }
  for (let x = 0; x < W; x++) {
    let cnt = 0;
    for (let y = 0; y < H; y++) {
      cnt += runH[y * W + x];
      if (y - 2 * r - 1 >= 0) cnt -= runH[(y - 2 * r - 1) * W + x];
      if (y >= 2 * r && cnt === 2 * r + 1) inside[(y - r) * W + x] = 1;
    }
  }
  return inside;
}

// 线条清理（2026-12-01 用户：抠出来以后毛毛躁躁、像草稿，框上会突然有个小黑点）
//   ?clean=0 = 不清理（对比用）
const CLEAN = new URLSearchParams(location.search).get("clean") !== "0";

// 去掉零散的小黑点：线（≥ th）连在一起的一块，像素少于 minSize 就擦掉
//   cover：如果这个小点四周是透明的（孤零零的点），连它下面的"纸"也擦掉
function removeSpecks(field, w, h, th, minSize, cover) {
  const seen = new Uint8Array(w * h), stack = [], blob = [];
  const lonely = () => {
    for (const k of blob) {
      const x = k % w, y = (k - x) / w;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (field[j] < th && cover[j]) return false;   // 旁边有纸：不是孤零零的
      }
    }
    return true;
  };
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || field[s] < th) continue;
    blob.length = 0;
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const k = stack.pop(); blob.push(k);
      const x = k % w, y = (k - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (!seen[j] && field[j] >= th) { seen[j] = 1; stack.push(j); }
      }
    }
    if (blob.length < minSize) {
      const clearCover = cover && lonely();
      for (const k of blob) { field[k] = 0; if (clearCover) cover[k] = 0; }
    }
  }
}

// 轻轻抹平（横竖各一次 1-2-1）：笔刷的毛边变顺，shader 切边的时候线就是光滑的
function blur121(src, w, h) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    tmp[k] = (src[x > 0 ? k - 1 : k] + 2 * src[k] + src[x < w - 1 ? k + 1 : k]) / 4;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    out[k] = (tmp[y > 0 ? k - w : k] + 2 * tmp[k] + tmp[y < h - 1 ? k + w : k]) / 4;
  }
  return out;
}

// 一层图 → 一张贴图（只裁出有东西的那一块）
//   R 通道 = 线有多黑；G = 这里有没有东西（纸）；B = 是不是反射点
//   img 已经是整张画那么大（loadLayers 里叠好了反射点、去掉了 keep 以外的部分）
function processLayer(L, img) {
  const W = IMG_W, H = IMG_H;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;

  // 有东西的范围
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (px[(y * W + x) * 4 + 3] > 128) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) { console.warn("empty layer", L.id); return null; }
  x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2);
  x1 = Math.min(W - 1, x1 + 2); y1 = Math.min(H - 1, y1 + 2);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;

  const line = new Float32Array(w * h);
  const cover = new Uint8Array(w * h);
  const teal = new Uint8Array(w * h);
  const dark = new Uint8Array(w * h);

  // 质感层（灰色路面、裂缝、墙上的字）：颜色原样保留，不跟着白天 / 晚上变；也不挡住反射点（cover 全是 0）
  if (L.tone) {
    const oc = document.createElement("canvas");
    oc.width = w; oc.height = h;
    oc.getContext("2d").drawImage(c, x0, y0, w, h, 0, 0, w, h);
    const tex = new THREE.CanvasTexture(oc);
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return {
      id: L.id, z: L.z || 0, tone: true, ground: !!L.ground, tex, cover, teal, x0, y0, w, h,
      rect: { u0: x0 / W, v0: y0 / H, u1: (x1 + 1) / W, v1: (y1 + 1) / H },
    };
  }

  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x, i = ((y + y0) * W + (x + x0)) * 4;
    const a = px[i + 3] / 255;
    if (a === 0) continue;
    const t = a > 0.5 && isTeal(px[i], px[i + 1], px[i + 2]);
    const l = lumOf(px[i], px[i + 1], px[i + 2]);
    cover[k] = a > 0.5 ? 1 : 0;
    teal[k] = t ? 1 : 0;
    if (!t) line[k] = Math.min(1, Math.max(0, (0.92 - l) / 0.57)) * a; // 绿色当成白纸
    dark[k] = a > 0.5 && !t && l < 0.55 ? 1 : 0;                       // 黑色和深灰都算
  }
  const inside = fillInterior(dark, w, h, CONFIG.fillOutline);
  for (let k = 0; k < w * h; k++) if (inside[k]) line[k] = 0;   // 整块涂黑的里面 → 纸，只留轮廓

  // 线条干净一点（CONFIG.clean）：去掉零散的小黑点 → 轻轻抹平（shader 里再用平滑的阈值切出干净的边）
  let R = line, G = cover;
  if (CLEAN) {
    removeSpecks(line, w, h, CONFIG.clean.ink, CONFIG.clean.speck, cover);
    R = blur121(line, w, h);
    G = blur121(Float32Array.from(cover), w, h);
  }

  const out = new ImageData(w, h);
  const ink = new Uint8Array(w * h);               // 线有多黑（玻璃里的街景倒影要用）
  for (let k = 0, i = 0; k < w * h; k++, i += 4) {
    out.data[i] = ink[k] = R[k] * 255;
    out.data[i + 1] = G[k] * 255;
    out.data[i + 2] = teal[k] * 255;
    out.data[i + 3] = 255;
  }
  const oc = document.createElement("canvas");
  oc.width = w; oc.height = h;
  oc.getContext("2d").putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(oc);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  return {
    id: L.id, z: L.z || 0, ground: !!L.ground, puddle: !!L.puddle, tex, ink, cover, teal, x0, y0, w, h,
    rect: { u0: x0 / W, v0: y0 / H, u1: (x1 + 1) / W, v1: (y1 + 1) / H },
  };
}

// 一块弯曲的面：画上 [u0..u1] × [v0..v1] 这一块，每一行按 layerDist 放（地面层 = 水平地面）
//   uv 属性 = 这一层自己的贴图坐标；uvG = 整张画上的坐标
function arcPatch(Ly, u0, v0, u1, v1) {
  const COLS = Math.max(4, Math.ceil((u1 - u0) * 360));
  const ROWS = Math.max(8, Math.ceil((v1 - v0) * (Ly.ground ? 500 : 200))); // 地面远近变化大，多分几行
  const pos = [], uv = [], uvG = [], index = [];
  const p = new THREE.Vector3();
  const r = Ly.rect;
  for (let j = 0; j <= ROWS; j++) {
    const v = v0 + ((v1 - v0) * j) / ROWS;
    for (let i = 0; i <= COLS; i++) {
      const u = u0 + ((u1 - u0) * i) / COLS;
      pointAt(u, v, layerDist(Ly, v), p);
      pos.push(p.x, p.y, p.z);
      uv.push((u - r.u0) / (r.u1 - r.u0), 1 - (v - r.v0) / (r.v1 - r.v0));
      uvG.push(u, 1 - v);
    }
  }
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const a = j * (COLS + 1) + i, b = a + 1, c = a + COLS + 1, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("uvG", new THREE.Float32BufferAttribute(uvG, 2));
  geo.setIndex(index);
  return geo;
}

const cardVert = holdGLSL + `
attribute vec2 uvG;
varying vec2 vUv;
varying vec2 vUvG;
void main() {
  vUv = uv;
  vUvG = uvG;
  vec3 p = holdShift((modelMatrix * vec4(position, 1.0)).xyz); // 地面：防滑
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const cardFrag = `
uniform sampler2D map;
uniform vec3 paper, ink;
uniform float isTone, alpha;
uniform float clean, soft, inkTh; // 线条清理：开 / 关、边缘柔和度、多黑算线
uniform vec3 clip;        // 开进入口时：画上这条线（v = a + b·u）以下的部分不画 → 像沉下去
varying vec2 vUv;
varying vec2 vUvG;
void main() {
  vec4 t = texture2D(map, vUv);
  if (clip.x > 0.5 && (1.0 - vUvG.y) > clip.y + clip.z * vUvG.x) discard;
  if (isTone > 0.5) {                        // 质感层：原来的灰，半透明的地方也照样半透明
    if (t.a < 0.02) discard;
    gl_FragColor = vec4(t.rgb, t.a * alpha);
    return;
  }
  if (clean < 0.5) {                         // 原来的样子（?clean=0）
    if (t.g < 0.5) discard;
    gl_FragColor = vec4(mix(paper, ink, t.r), alpha);
    return;
  }
  // 干净的边：按屏幕像素算一个很窄的过渡（走近、放大也是利落的线，边缘不会一格一格）
  float wg = max(fwidth(t.g), 1e-4) * soft;
  float cov = smoothstep(0.5 - wg, 0.5 + wg, t.g);           // 纸的外轮廓
  if (cov < 0.01) discard;                                   // 透明的地方：看得到后面的层
  float wr = max(fwidth(t.r), 1e-4) * soft;
  float k = smoothstep(inkTh - wr, inkTh + wr, t.r);         // 线：干净的墨线
  gl_FragColor = vec4(mix(paper, ink, k), alpha * cov);
}`;

// 卡片按 从远到近 的顺序画（renderOrder），后画的盖住先画的 → 前后关系永远和画里一样
function buildCard(Ly, order) {
  const { u0, v0, u1, v1 } = Ly.rect;
  const mat = new THREE.ShaderMaterial({
    vertexShader: cardVert,
    fragmentShader: cardFrag,
    side: THREE.DoubleSide,
    transparent: true,  // 全部都算"透明"，这样卡片和镜子在同一个列表里，按 renderOrder 一个一个画
    depthTest: false,
    depthWrite: false,
    uniforms: {
      map: { value: Ly.tex },
      paper: { value: paperOut },
      ink: { value: inkOut },
      alpha: { value: 1 },
      clip: { value: new THREE.Vector3(0, 0, 0) },
      isTone: { value: Ly.tone ? 1 : 0 },
      clean: { value: CLEAN ? 1 : 0 },
      soft: { value: CONFIG.clean.soft },
      inkTh: { value: CONFIG.clean.ink },
      isGround: { value: Ly.ground ? 1 : 0 },
      ...holdUniforms(),
    },
  });
  const mesh = new THREE.Mesh(arcPatch(Ly, u0, v0, u1, v1), mat);
  mesh.frustumCulled = false; // 顶点在 shader 里会挪，不让 three.js 按原来的位置裁掉
  mesh.renderOrder = order * 2; // 镜子 = order * 2 + 1，画在自己这层的上面、前面那层的下面
  return mesh;
}

const layers = [];

async function loadLayers() {
  const list = CONFIG.layers;
  const load = (name) => loadImage(CONFIG.layerPath + name + ".png");
  const imgs = await Promise.all(list.map((L) => load(L.file || L.id)));
  const refls = await Promise.all(list.map((L) => (L.refl ? load(L.refl) : null)));
  IMG_W = imgs[0].width; IMG_H = imgs[0].height; // 所有图层都是同一张画布的大小
  panoHeight = (ARC * R) / (IMG_W / IMG_H); // 按图片比例，画不变形
  groundDrop = (CONFIG.near * (1 - VH) * panoHeight) / R; // 画的最下面一行正好离你 near 米

  list.forEach((L, i) => {
    // 这一层 + 它的反射点（青色叠在上面）；keep 以外的部分擦掉
    const c = document.createElement("canvas");
    c.width = IMG_W; c.height = IMG_H;
    const ctx = c.getContext("2d");
    ctx.drawImage(imgs[i], 0, 0, IMG_W, IMG_H);
    if (refls[i]) ctx.drawImage(refls[i], 0, 0, IMG_W, IMG_H);
    if (L.keep) {
      let from = 0;
      for (const [a, b] of [...L.keep].sort((p, q) => p[0] - q[0])) { ctx.clearRect(from, 0, a - from, IMG_H); from = b; }
      ctx.clearRect(from, 0, IMG_W - from, IMG_H);
    }
    const Ly = processLayer(L, c);
    if (!Ly) return;
    Ly.img = c;
    // 会动的：路线的 x, y = 有东西的范围的中心
    Ly.anchor = L.sprite ? { x: Ly.x0 + Ly.w / 2, y: Ly.y0 + Ly.h / 2 } : null;
    Ly.baseRect = { ...Ly.rect };
    Ly.order = layers.length;
    layers.push(Ly);
    Ly.mesh = buildCard(Ly, Ly.order);
    scene.add(Ly.mesh);
  });
  buildStreetMap();
}

// 整条街的线（所有图层叠起来，前面的挡住后面的）→ 一张灰度图：玻璃里淡淡的街景倒影用（C2）
//   R = 线有多黑（0 = 纸 / 玻璃）。质感层不算（只要线）
let streetTex = null;
function buildStreetMap() {
  const W = IMG_W, H = IMG_H;
  const img = new ImageData(W, H);
  for (const Ly of layers) {
    if (Ly.tone || !Ly.ink) continue;
    for (let y = 0; y < Ly.h; y++) for (let x = 0; x < Ly.w; x++) {
      const k = y * Ly.w + x;
      if (!Ly.cover[k] && !Ly.teal[k]) continue;
      const i = ((y + Ly.y0) * W + x + Ly.x0) * 4;
      img.data[i] = Ly.teal[k] ? 0 : Ly.ink[k];
    }
  }
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  c.getContext("2d").putImageData(img, 0, 0);
  streetTex = new THREE.CanvasTexture(c);
  streetTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
}

// ======================================================
// 4. 反射点遮罩：每个像素属于第几面镜子（0 = 不是镜子）
//    只算"最上面那层"的绿色：被前面的层挡住的部分不算
// ======================================================
let maskData = null;

function makeMask() {
  const W = IMG_W, H = IMG_H, N = W * H;
  const owner = new Int16Array(N).fill(-1);   // 每个像素最上面是哪一层
  const tealTop = new Uint8Array(N);
  layers.forEach((Ly, li) => {
    if (Ly.gone || Ly.tone) return;            // 已经开走 / 走掉的、质感层：不挡住后面
    for (let y = 0; y < Ly.h; y++) for (let x = 0; x < Ly.w; x++) {
      const k = y * Ly.w + x;
      // 只有画了东西（或绿色）的地方才算"盖住"
      if (!Ly.cover[k] && !Ly.teal[k]) continue;
      const g = (y + Ly.y0) * W + x + Ly.x0;
      owner[g] = li;
      tealTop[g] = Ly.teal[k];
    }
  });

  // 一层里有好几块的（路灯、水坑）：分成一块一块，从左往右编号
  const parts = {};
  for (const cfg of CONFIG.mirrors) {
    if (cfg.part && !parts[cfg.layer]) {
      parts[cfg.layer] = splitParts(layers.findIndex((L) => L.id === cfg.layer), owner, tealTop, cfg.gap ?? CONFIG.partGap);
    }
  }

  let id = new Uint8Array(N);
  CONFIG.mirrors.forEach((cfg, mi) => {
    const li = layers.findIndex((L) => L.id === cfg.layer);
    if (li < 0) return;
    if (cfg.part) {
      const P = parts[cfg.layer][cfg.part - 1];
      if (!P) { if (!layers[li].gone) console.warn("no part", cfg.part, "in layer", cfg.layer); return; } // 开走了的（公交）不用警告
      for (const g of P) id[g] = mi + 1;
    } else {
      for (let g = 0; g < N; g++) if (tealTop[g] && owner[g] === li) id[g] = mi + 1;
    }
  });

  // 水坑跟着天气：none = 没有；small = 往里收一圈（HUMID）
  const isWater = CONFIG.mirrors.map((cfg) => layers.some((L) => L.id === cfg.layer && L.puddle));
  if (env.puddles === "none") {
    for (let g = 0; g < N; g++) if (id[g] && isWater[id[g] - 1]) id[g] = 0;
  } else if (env.puddles === "small") {
    for (let pass = 0; pass < CONFIG.env.smallPuddle; pass++) {
      const next = id.slice();
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const k = y * W + x, n = id[k];
        if (!n || !isWater[n - 1]) continue;
        if (id[k - 1] !== n || id[k + 1] !== n || id[k - W] !== n || id[k + W] !== n) next[k] = 0;
      }
      id = next;
    }
  }

  // 画得太小的玻璃（例如中间那个小水坑）：往外扩 grow 像素，只扩到地面上（2026-12-02 用户：小得根本看不清）
  CONFIG.mirrors.forEach((cfg, mi) => {
    if (!cfg.grow) return;
    const n = mi + 1;
    if (!id.some((v) => v === n)) return;   // 这时候没有这块玻璃（例如没下雨）
    for (let pass = 0; pass < cfg.grow; pass++) {
      const next = id.slice();
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const k = y * W + x;
        if (id[k] || !(id[k - 1] === n || id[k + 1] === n || id[k - W] === n || id[k + W] === n)) continue;
        const o = owner[k];
        if (o < 0 || layers[o].ground) next[k] = n;
      }
      id = next;
    }
  });

  // 往外扩 2 像素，玻璃和画上的边框之间不留缝
  for (let pass = 0; pass < 2; pass++) {
    const next = id.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const k = y * W + x;
      if (id[k]) continue;
      const n = id[k - 1] || id[k + 1] || id[k - W] || id[k + W];
      if (n) next[k] = n;
    }
    id = next;
  }

  // 每面镜子在画上的范围（0~1）
  const boxes = CONFIG.mirrors.map(() => ({ u0: 1, v0: 1, u1: 0, v1: 0, n: 0 }));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = id[y * W + x];
    if (!n) continue;
    const b = boxes[n - 1];
    b.n++;
    b.u0 = Math.min(b.u0, x / W); b.u1 = Math.max(b.u1, (x + 1) / W);
    b.v0 = Math.min(b.v0, y / H); b.v1 = Math.max(b.v1, (y + 1) / H);
  }

  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const img = new ImageData(W, H);
  for (let k = 0, i = 0; k < N; k++, i += 4) {
    img.data[i] = id[k] ? 255 : 0;
    img.data[i + 1] = id[k];
    img.data[i + 3] = 255;
  }
  canvas.getContext("2d").putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = tex.magFilter = THREE.NearestFilter; // 编号不能被插值
  tex.generateMipmaps = false;
  maskData = { tex, id, width: W, height: H, boxes, parts };
}

// 把一层里看得到的绿色分成一块一块（离得近于 partGap 的连在一起），按从左到右排好
function splitParts(li, owner, tealTop, gap) {
  const W = IMG_W, H = IMG_H, N = W * H;
  const mine = new Uint8Array(N);
  for (let g = 0; g < N; g++) if (tealTop[g] && owner[g] === li) mine[g] = 1;
  // 先扩大一点，让被线隔开的小块连起来
  const r = gap;
  const grown = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!mine[y * W + x]) continue;
    for (let dy = -r; dy <= r; dy += 2) for (let dx = -r; dx <= r; dx += 2) {
      const yy = y + dy, xx = x + dx;
      if (yy >= 0 && yy < H && xx >= 0 && xx < W) grown[yy * W + xx] = 1;
    }
  }
  const label = new Int32Array(N).fill(-1);
  const out = [];
  const stack = [];
  for (let s = 0; s < N; s++) {
    if (!grown[s] || label[s] >= 0) continue;
    const L = out.length, pix = [];
    let sx = 0;
    label[s] = L; stack.push(s);
    while (stack.length) {
      const k = stack.pop();
      const x = k % W;
      if (mine[k]) { pix.push(k); sx += x; }
      if (k >= W && grown[k - W] && label[k - W] < 0) { label[k - W] = L; stack.push(k - W); }
      if (k + W < N && grown[k + W] && label[k + W] < 0) { label[k + W] = L; stack.push(k + W); }
      if (x > 0 && grown[k - 1] && label[k - 1] < 0) { label[k - 1] = L; stack.push(k - 1); }
      if (x < W - 1 && grown[k + 1] && label[k + 1] < 0) { label[k + 1] = L; stack.push(k + 1); }
    }
    out.push({ pix, cx: pix.length ? sx / pix.length : 0 });
  }
  return out.filter((p) => p.pix.length >= CONFIG.partMin)
    .sort((a, b) => a.cx - b.cx)
    .map((p) => p.pix);
}

// ======================================================
// 5. 身后的空地：一条地平线
// ======================================================
function buildHorizon() {
  const pts = [];
  const far = 500;
  for (let a = 90; a <= 270; a += 1) {
    const r = THREE.MathUtils.degToRad(a);
    pts.push(new THREE.Vector3(far * Math.sin(r), -CONFIG.eyeHeight, -far * Math.cos(r)));
  }
  const mat = new THREE.LineBasicMaterial({ color: CONFIG.startLine });
  lineMaterials.push(mat);
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
}
scene.add(buildHorizon());

// ======================================================
// 6. 楼（隐藏场景）
// ======================================================
const buildingPos = new THREE.Vector3(0, -CONFIG.eyeHeight, CONFIG.buildingDistance); // 楼的底部中心
const buildingCenter = new THREE.Vector3();
let buildingHeight = 0;
let edges = null;       // 楼的所有边线（世界坐标）：每条 6 个数 [x1 y1 z1 x2 y2 z2]
let edgeFound = null;   // 每条边是不是已经被取出来了
let buildingMeshes = []; // 楼的面（找表面上的点用：青苔、草长在哪里）

async function loadBuilding() {
  // Rhino 导出的 obj 里混了曲线（cstype / curv / parm / deg / end）。
  // "parm" 会被当成点（p），整个模型就变成了点云 + NaN → 读取前先把这些行删掉
  const res = await fetch(CONFIG.model);
  if (!res.ok) throw new Error("could not load " + CONFIG.model);
  const text = (await res.text())
    .split("\n")
    .filter((line) => !/^\s*(cstype|curv|parm|deg|end|p)\b/.test(line))
    .join("\n");
  const obj = new OBJLoader().parse(text);
  dropGroundPlate(obj);

  // 缩放到 buildingDiameter 米宽，水平居中，底部贴地
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  obj.scale.setScalar(CONFIG.buildingDiameter / Math.max(size.x, size.z));
  box.setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  obj.position.set(-c.x, -box.min.y, -c.z);

  // 灰色实体 + 黑色轮廓（在白玻璃里最清楚）
  const fill = new THREE.MeshBasicMaterial({
    color: CONFIG.buildingFill,
    polygonOffset: true,      // 把实体往后推一点，线才不会被自己挡住
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const line = new THREE.LineBasicMaterial({ color: CONFIG.buildingEdge });

  // 放到你身后（+z 是身后），站在地面上
  const building = new THREE.Group();
  building.add(obj);
  building.position.copy(buildingPos);
  building.rotation.y = THREE.MathUtils.degToRad(CONFIG.modelTurn || 0); // 门朝着起点
  hidden.add(building);
  building.updateMatrixWorld(true);

  // 每个面：换材质，加边线；同时把边线换算成世界坐标存起来（点击时要用）
  const all = [];
  const meshes = [];
  obj.traverse((child) => { if (child.isMesh) meshes.push(child); });
  buildingMeshes = meshes;
  meshes.forEach((child) => {
    child.material = fill;
    const eg = new THREE.EdgesGeometry(child.geometry, 20);
    child.add(new THREE.LineSegments(eg, line));
    const p = eg.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(child.matrixWorld);
      all.push(v.x, v.y, v.z);
    }
  });

  buildingHeight = size.y * obj.scale.x;
  buildingCenter.set(0, -CONFIG.eyeHeight + buildingHeight / 2, CONFIG.buildingDistance);

  // 屋顶太光滑，EdgesGeometry 画不出线 → 自己在屋顶上画瓦片纹（也算进可以找的边）
  const tiles = makeRoofTiles(meshes).concat(makeWallBricks(meshes));
  if (tiles.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(tiles, 3));
    hidden.add(new THREE.LineSegments(g, line));
    all.push(...tiles);
  }

  edges = new Float32Array(all);
  edgeFound = new Uint8Array(edges.length / 6);
}

// 新模型（circle.obj）底下有一块方形的地板（四个角伸到圆墙外面）：圆楼外面不要方角 → 把贴地、伸出墙外的三角形去掉
function dropGroundPlate(obj) {
  const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()), R = Math.max(size.x, size.z) / 2, y0 = box.min.y, eps = size.y * 0.002;
  obj.traverse((m) => {
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position, keep = [];
    for (let i = 0; i + 2 < p.count; i += 3) {
      let flat = true, out = false;
      for (let k = 0; k < 3; k++) {
        if (p.getY(i + k) > y0 + eps) flat = false;
        if (Math.hypot(p.getX(i + k) - c.x, p.getZ(i + k) - c.z) > R * 1.02) out = true;
      }
      if (!(flat && out)) for (let k = 0; k < 3; k++) keep.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k));
    }
    if (keep.length / 3 === p.count) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(keep, 3));
    m.geometry.dispose();
    m.geometry = g;
  });
}

// ------------------------------------------------------
// 屋顶瓦片纹：一圈一圈的横线（每排瓦）+ 上下排错开的短竖线（瓦缝），像砌砖
//   1. 找出屋顶的面：斜的、在楼的 band 高度范围里
//   2. 从楼的中轴往外水平打射线，打到屋顶表面的那一点就是线要经过的地方
// ------------------------------------------------------
function makeRoofTiles(meshes) {
  const cfg = CONFIG.roofTiles;
  const bottom = buildingPos.y;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();

  // 1. 屋顶的三角面（世界坐标）
  const tri = [];
  meshes.forEach((mesh) => {
    const p = mesh.geometry.attributes.position; // OBJLoader 读出来的是不共用顶点的三角形
    for (let i = 0; i + 2 < p.count; i += 3) {
      a.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(p, i + 1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(p, i + 2).applyMatrix4(mesh.matrixWorld);
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize();
      const ny = Math.abs(n.y);                                  // 0 = 竖墙，1 = 平顶
      const f = ((a.y + b.y + c.y) / 3 - bottom) / buildingHeight; // 在楼的哪个高度（0~1）
      if (ny > 0.15 && ny < 0.97 && f > cfg.band[0] && f < cfg.band[1]) {
        tri.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
    }
  });
  if (!tri.length) { console.warn("roof not found"); return []; }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
  geo.computeBoundingBox();
  const roof = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  roof.updateMatrixWorld();
  const y0 = geo.boundingBox.min.y, y1 = geo.boundingBox.max.y;

  // 2. 屋顶表面上的一点：高度 y、角度 t（取最外面那一层）
  const ray = new THREE.Raycaster();
  const dir = new THREE.Vector3();
  function surfaceAt(y, t) {
    dir.set(Math.cos(t), 0, Math.sin(t));
    ray.set(new THREE.Vector3(buildingPos.x, y, buildingPos.z), dir);
    const hits = ray.intersectObject(roof);
    if (!hits.length) return null;
    return hits[hits.length - 1].point.addScaledVector(dir, 0.03); // 往外推一点，线不会被灰色实体挡住
  }

  const out = [];
  const seg = (p, q) => { if (p && q) out.push(p.x, p.y, p.z, q.x, q.y, q.z); };
  const RING = 96; // 每一圈分成多少段画
  const rows = cfg.rows;
  const rowY = (i) => y0 + (y1 - y0) * (0.03 + 0.94 * (i / rows)); // 上下各留一点边

  // 每一排的半径（取几个方向的平均），用来决定每排有几块瓦：越往上半径越小，块数越少
  const radius = [];
  for (let i = 0; i <= rows; i++) {
    let sum = 0, k = 0;
    for (let j = 0; j < 8; j++) {
      const p = surfaceAt(rowY(i), (j / 8) * Math.PI * 2);
      if (p) { sum += Math.hypot(p.x - buildingPos.x, p.z - buildingPos.z); k++; }
    }
    radius.push(k ? sum / k : 0);
  }
  const rMax = Math.max(...radius) || 1;

  for (let i = 0; i <= rows; i++) {
    // 横线：这一排的下边
    const y = rowY(i);
    let prev = surfaceAt(y, 0), first = prev;
    for (let k = 1; k <= RING; k++) {
      const p = k === RING ? first : surfaceAt(y, (k / RING) * Math.PI * 2);
      seg(prev, p);
      prev = p;
    }
    if (i === rows) break;

    // 竖线：这一排瓦之间的缝，和下一排错开半块
    const yTop = rowY(i + 1);
    const count = Math.max(8, Math.round((cfg.perRow * radius[i]) / rMax));
    for (let k = 0; k < count; k++) {
      const t = ((k + (i % 2) * 0.5) / count) * Math.PI * 2;
      seg(surfaceAt(y, t), surfaceAt(yTop, t));
    }
  }
  return out;
}

// ------------------------------------------------------
// 窗下面那一圈实墙的砖缝：横线（每排砖的上下）+ 上下排错开半块的竖线；门那块空出来
//   墙的外表面：按模型顶点量出来（再往外推一点，线不会被灰色实体挡住）
// ------------------------------------------------------
function makeWallBricks(meshes) {
  const cfg = CONFIG.wallBricks;
  if (!cfg) return [];
  // 墙外表面的半径：这个高度范围里离中轴最远的顶点
  let R = 0;
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      const y = v.y - buildingPos.y;
      if (y < cfg.y[0] - 0.1 || y > cfg.y[1] + 0.1) continue;
      R = Math.max(R, Math.hypot(v.x - buildingPos.x, v.z - buildingPos.z));
    }
  }
  if (R > CONFIG.buildingDiameter * 0.6) R = CONFIG.buildingDiameter / 2;   // 测出来不对就用一半直径
  if (!R) return [];
  R += 0.03;
  const gap = THREE.MathUtils.degToRad(cfg.doorGap);
  const inDoor = (t) => [Math.PI / 2, Math.PI * 1.5].some((d) => Math.abs(Math.atan2(Math.sin(t - d), Math.cos(t - d))) < gap);
  const P = (t, y) => [buildingPos.x + Math.cos(t) * R, buildingPos.y + y, buildingPos.z + Math.sin(t) * R];
  const out = [];
  const per = Math.max(24, Math.round((Math.PI * 2 * R) / cfg.length));   // 每排几块砖
  const rows = Math.max(1, Math.round((cfg.y[1] - cfg.y[0]) / cfg.course));
  const h = (cfg.y[1] - cfg.y[0]) / rows;
  for (let i = 0; i <= rows; i++) {      // 横线：一块砖一段
    const y = cfg.y[0] + i * h;
    for (let k = 0; k < per; k++) {
      const t0 = (k / per) * Math.PI * 2, t1 = ((k + 1) / per) * Math.PI * 2;
      if (inDoor(t0) || inDoor(t1)) continue;
      out.push(...P(t0, y), ...P(t1, y));
    }
  }
  for (let i = 0; i < rows; i++) {       // 竖线：砖缝，上下排错开半块
    const y = cfg.y[0] + i * h;
    for (let k = 0; k < per; k++) {
      const t = ((k + (i % 2) * 0.5) / per) * Math.PI * 2;
      if (inDoor(t)) continue;
      out.push(...P(t, y), ...P(t, y + h));
    }
  }
  return out;
}

// ======================================================
// 7. 镜子（和 Reflection Cube 一样的方法）
//    把你的相机按镜面翻过去 → 拍隐藏场景 → 贴回镜子上
//    镜子本身 = 它那一层卡片上的一小块（形状和位置永远贴着画，水坑也贴着地面）
//    反射用的是一块看不见的平面（pos + normal）
// ======================================================
const mirrors = [];

const mirrorVert = holdGLSL + `
attribute vec2 uvG;
varying vec2 vUv;
varying vec2 vUvG;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vUvG = uvG;
  vWorld = holdShift((modelMatrix * vec4(position, 1.0)).xyz); // 水坑：和地面一起防滑
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const mirrorFrag = `
uniform sampler2D map;    // 镜子拍到的隐藏场景（白底 + 灰楼）
uniform sampler2D mask;   // 反射点遮罩（整张画的坐标）
uniform sampler2D lines;  // 这一层的贴图（R = 线）
uniform vec3 glass;
uniform float myId;       // 这面镜子的编号：遮罩 G 通道里不是这个编号的地方不画
uniform mat4 texMat;      // 世界坐标 → 镜子拍到的画面
uniform vec3 eye, mPos, mN;
uniform float live, opacity, flash;
uniform float rain, time; // 下雨有多大（0~1）、现在几秒（水纹动画）
uniform vec2 imgSize;
uniform sampler2D street;   // 整条街的线（R = 线有多黑）
uniform vec2 boxC;          // 这块玻璃的中心（画上的 u, v；v 从上往下）
uniform float boxH;         // 这块玻璃有多高（像素）
uniform float shine, shineAmt, streetAmt, streetZoom, hover;
uniform float done;         // 这块玻璃点完了（0~1）：变暗，像熄灭了
uniform float clean, inkTh; // 线条清理（和图层一样）
varying vec2 vUv;
varying vec2 vUvG;
varying vec3 vWorld;
void main() {
  vec4 mk = texture2D(mask, vUvG);
  if (mk.r < 0.5 || abs(mk.g * 255.0 - myId) > 0.5) discard;

  // 这一点在玻璃里的位置（以玻璃高度为 1，中心 = 0）
  vec2 lp = vec2((vUvG.x - boxC.x) * imgSize.x, ((1.0 - vUvG.y) - boxC.y) * imgSize.y) / max(boxH, 1.0);

  vec3 col = glass;                                          // 一整块玻璃
  // C2：楼还没照进来的地方，隐约看得到左右反过来的街景线条（很淡）
  vec2 su = vec2(boxC.x - (vUvG.x - boxC.x) * streetZoom - shine * 0.02, (1.0 - boxC.y) + (vUvG.y - (1.0 - boxC.y)) * streetZoom);
  float sLine = texture2D(street, clamp(su, 0.0, 1.0)).r;
  vec3 glassSt = mix(glass, glass * 0.35, sLine * streetAmt);
  col = glassSt;
  if (live > 0.5) {
    // 你看向这一点的视线，打在反射平面上的哪里 → 那里照出来的是什么
    vec3 d = vWorld - eye;
    float s = dot(mPos - eye, mN) / dot(d, mN);
    vec4 p = texMat * vec4(eye + d * s, 1.0);
    vec2 st = p.xy / p.w;
    // 镜子拍到的楼：没有楼的地方是透明的（a = 0）→ 露出带街景倒影的玻璃
    vec4 tc;
    if (rain > 0.0) {
      // 下雨：隔着有雨水的玻璃 → 楼变柔、变模糊，还轻轻晃（雨越大越明显）
      st += vec2(sin(st.y * 60.0 + time * 1.7), cos(st.x * 50.0 + time * 1.3)) * 0.0025 * rain;
      float r = 0.009 * rain;
      vec4 acc = texture2D(map, st) * 2.0;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.7854;
        acc += texture2D(map, st + vec2(cos(a), sin(a)) * r);
        acc += texture2D(map, st + vec2(cos(a + 0.39), sin(a + 0.39)) * r * 0.5);
      }
      tc = acc / 18.0;
      tc.rgb /= max(tc.a, 0.001);
    } else {
      tc = texture2D(map, st);                               // 里面的楼
    }
    col = mix(glassSt, tc.rgb, tc.a);
  }
  // A：高光——一直在玻璃里，斜的一宽一窄两道；你转身 / 走动的时候跟着滑（shine 每帧按你的方向和位置算）
  float sd = lp.x * 0.55 + lp.y * 0.85 - shine;
  sd = mod(sd + 1.6, 3.2) - 1.6;
  float band = exp(-pow(sd / 0.16, 2.0)) + 0.7 * exp(-pow((sd - 0.38) / 0.05, 2.0));
  col = mix(col, vec3(1.0), clamp(band * (shineAmt + hover * 0.3), 0.0, 1.0));
  // D：光标停在这块玻璃上 → 整块亮一点
  col = mix(col, vec3(1.0), hover * 0.18);
  // 点完了：变暗（没有楼、没有高光，像熄灭了）；光标停上去还是会亮一点点
  col = mix(col, glass * 0.38 + hover * 0.08, done);
  // 下雨：玻璃上一圈一圈的小水纹（画上每 18 像素一格，每格随机一个水滴，一圈圈往外扩）
  if (rain > 0.0) {
    vec2 q = vec2(vUvG.x * imgSize.x, (1.0 - vUvG.y) * imgSize.y) / 18.0;
    vec2 cell = floor(q);
    float h1 = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
    float h2 = fract(sin(dot(cell, vec2(269.5, 183.3))) * 43758.5453);
    if (h1 < rain * 0.7) {
      vec2 c = cell + 0.3 + 0.4 * vec2(h1 / max(rain, 0.01), h2);
      float life = fract(time * 0.7 + h2);
      float ring = 1.0 - smoothstep(0.0, 0.07, abs(length(q - c) - life * 0.5));
      col = mix(col, col * 0.55, ring * (1.0 - life));
    }
  }
  // 画上的窗框线：黑色压在玻璃上（线条清理开着的时候，和图层一样切出干净的边）
  float lr = texture2D(lines, vUv).r;
  float wl = max(fwidth(lr), 1e-4) * 0.75;
  col = mix(col, vec3(0.0), clean > 0.5 ? smoothstep(inkTh - wl, inkTh + wl, lr) : lr);
  col = mix(col, vec3(0.55), flash);                         // 点击时闪一下
  gl_FragColor = vec4(col, opacity);
}`;

const rtSize = () => [
  Math.floor(innerWidth * Math.min(devicePixelRatio, 2) * (MOBILE ? MOBILE_CFG.mirrorRes : 0.6)),  // 📱
  Math.floor(innerHeight * Math.min(devicePixelRatio, 2) * (MOBILE ? MOBILE_CFG.mirrorRes : 0.6)),
];

// 现在这种天气 / 时间下，这面镜子的 sweet spot 和 aim（MODE_SWEETS 里没写的就用 CONFIG.mirrors 里的）
function modeFor(cfg) {
  const set = MODE_SWEETS[env.mode] || {};
  return set[cfg.name] || set[cfg.group] || {}; // 一组（例如公交的几扇窗）可以共用
}
const sweetFor = (cfg) => modeFor(cfg).sweet || cfg.sweet;
const aimFor = (cfg) => modeFor(cfg).aim ?? cfg.aim ?? 0;

// 镜子朝向：「镜子→目标点」和「镜子→sweet spot」的中间 → 站在 sweet spot 正好看到目标点
//   目标点 = 楼中心往上 / 往下挪 aim × 半个楼高
function mirrorNormal(cfg, M, sweet = sweetFor(cfg), aim = aimFor(cfg)) {
  const target = buildingCenter.clone();
  target.y += aim * buildingHeight / 2;
  return target.sub(M).normalize()
    .add(new THREE.Vector3(...sweet).sub(M).normalize()).normalize();
}

// 天气 / 时间变了以后，所有镜子按新的 sweet spot 重新转一下
function aimAll() {
  resetReach();   // 镜子转了：每面能拿到的边要重新算
  for (const m of mirrors) {
    m.normal.copy(mirrorNormal(CONFIG.mirrors[m.id - 1], m.pos));
    m.mat.uniforms.mN.value.copy(m.normal);
  }
}

function buildMirror(cfg, n) {
  const blob = maskData.boxes[n - 1];
  const Ly = layers.find((L) => L.id === cfg.layer);
  if (!blob.n || !Ly) {
    console.warn("no green reflector found for", cfg.name, cfg.layer);
    return null;
  }
  // 镜子中心：绿块中心在 3D 里的位置（和画上的玻璃在同一个深度；水坑在地面上）
  const cv = (blob.v0 + blob.v1) / 2;
  const M = pointAt((blob.u0 + blob.u1) / 2, cv, layerDist(Ly, cv));
  const N = mirrorNormal(cfg, M);

  const rt = new THREE.WebGLRenderTarget(...rtSize());
  rt.texture.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.ShaderMaterial({
    vertexShader: mirrorVert,
    fragmentShader: mirrorFrag,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      map: { value: rt.texture },
      mask: { value: maskData.tex },
      lines: { value: Ly.tex },
      glass: { value: glassOut },
      rain: { value: 0 },
      time: { value: 0 },
      imgSize: { value: new THREE.Vector2(IMG_W, IMG_H) },
      street: { value: streetTex },
      boxC: { value: new THREE.Vector2() },
      boxH: { value: 1 },
      shine: { value: 0 },
      shineAmt: { value: CONFIG.shine.strength },
      streetAmt: { value: CONFIG.streetReflect.strength },
      streetZoom: { value: CONFIG.streetReflect.zoom },
      hover: { value: 0 },
      done: { value: 0 },
      clean: { value: CLEAN ? 1 : 0 },
      inkTh: { value: CONFIG.clean.ink },
      myId: { value: n },
      texMat: { value: new THREE.Matrix4() },
      eye: { value: new THREE.Vector3() },
      mPos: { value: M.clone() },
      mN: { value: N.clone() },
      live: { value: 1 },
      opacity: { value: 0 },
      flash: { value: 0 },
      isGround: { value: Ly.ground ? 1 : 0 },
      ...holdUniforms(),
    },
  });

  // 镜子 = 这一层卡片上绿块那一小块（多留 2 像素）
  const pad = 2 / IMG_W;
  const geo = arcPatch(Ly, blob.u0 - pad, blob.v0 - pad, blob.u1 + pad, blob.v1 + pad);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = Ly.order * 2 + 1; // 画在自己这层上面，前面的层还是会盖住它
  scene.add(mesh);

  return {
    name: cfg.name, group: cfg.group || cfg.name, id: n, blob, pos: M, normal: N, mesh, mat, rt, ground: Ly.ground,
    vcam: new THREE.PerspectiveCamera(), flash: 0, hover: 0,
  };
}

// 把你的相机按镜面翻过去（照搬 Reflection Cube 的 updateReflection）
const _v = new THREE.Vector3(), _t = new THREE.Vector3(), _look = new THREE.Vector3();
const _rot = new THREE.Matrix4();
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

function updateReflection(m) {
  const M = m.pos, N = m.normal, cam = camera;
  _v.subVectors(M, cam.position);
  if (_v.dot(N) > 0) { m.mat.uniforms.live.value = 0; return false; } // 你在镜子背面
  m.mat.uniforms.live.value = 1;

  _v.reflect(N).negate().add(M);                        // 镜中的你的位置
  _rot.extractRotation(cam.matrixWorld);
  _look.set(0, 0, -1).applyMatrix4(_rot).add(cam.position);
  _t.subVectors(M, _look).reflect(N).negate().add(M);   // 镜中的你看向哪里

  const vc = m.vcam;
  vc.position.copy(_v);
  vc.up.set(0, 1, 0).applyMatrix4(_rot).reflect(N);
  vc.lookAt(_t);
  vc.far = cam.far;
  vc.updateMatrixWorld();
  vc.projectionMatrix.copy(cam.projectionMatrix);

  m.mat.uniforms.texMat.value.copy(BIAS)
    .multiply(vc.projectionMatrix)
    .multiply(vc.matrixWorldInverse);
  m.mat.uniforms.eye.value.copy(cam.position);
  return true;
}

// 镜子上的一点 X，是不是落在玻璃的形状里
function onGlass(m, X) {
  const { u, v } = panoUV(X);
  const b = m.blob;
  if (u < b.u0 || u > b.u1 || v < b.v0 || v > b.v1) return false;
  const x = Math.floor(u * maskData.width), y = Math.floor(v * maskData.height);
  return maskData.id[y * maskData.width + x] === m.id;
}

// ======================================================
// 8. 点击：取出"你此刻在玻璃里看到的那部分楼"
//    （和 Reflection Cube 的 visibleMask 同一个算法：
//      把楼上的点按镜面翻过去 → 从你眼睛连过去 → 看那条线是不是穿过玻璃）
// ======================================================
const fragments = [];
const clock = new THREE.Clock();
let timeShift = 0;                          // 检查用：carpark.advance() 可以让时间往前跳
const now = () => clock.elapsedTime + timeShift;
const _Pr = new THREE.Vector3(), _X = new THREE.Vector3(), _d = new THREE.Vector3();

// 楼上的一点 P，眼睛在 C 时，能不能在玻璃里看到
function seenInGlass(m, P, C) {
  const M = m.pos, N = m.normal;
  const dist = _t.subVectors(P, M).dot(N);
  if (dist <= 0) return false;                          // 在镜子背后
  _Pr.copy(P).addScaledVector(N, -2 * dist);            // 镜中的像
  _d.subVectors(_Pr, C);
  const den = _d.dot(N);
  if (Math.abs(den) < 1e-6) return false;
  const s = _t.subVectors(M, C).dot(N) / den;
  if (s <= 0 || s >= 1) return false;
  _X.copy(C).addScaledVector(_d, s);                    // 视线穿过镜面的那一点
  if (m.ground) {
    // 水坑：顺着这条视线打到地面（地面防滑挪过），再看那里是不是这个水坑
    const p = groundHit(C, _d);
    return !!p && onGlass(m, p);
  }
  return onGlass(m, _X);
}

// 这条边是不是朝着"镜中的你"（圆楼近似成圆柱：外墙朝外）
// 只在 CONFIG.xray = false 时用；xray = true 时玻璃里那一块前后都取
const _E = new THREE.Vector3();
function facesViewer(m, P, C) {
  if (CONFIG.xray) return true;
  const nx = P.x - buildingPos.x, nz = P.z - buildingPos.z;
  const len = Math.hypot(nx, nz);
  if (len < CONFIG.buildingDiameter * 0.15) return false; // 太靠中轴的当成内部
  _E.copy(C).addScaledVector(m.normal, -2 * _t.subVectors(C, m.pos).dot(m.normal)); // 镜中的你
  return (nx * (_E.x - P.x) + nz * (_E.z - P.z)) / len > 0;
}

// 眼睛在 C 时，第 i 条边能不能在这面镜子里看到
//   沿着这条边取 5 个点，任何一点落在玻璃里就算（小玻璃，比如手机屏、路灯，也能找到穿过它的线）
const _A = new THREE.Vector3(), _B = new THREE.Vector3(), _M = new THREE.Vector3();
const SAMPLES = [0.5, 0, 1, 0.25, 0.75];
function edgeSeen(m, i, C) {
  _A.fromArray(edges, i * 6);
  _B.fromArray(edges, i * 6 + 3);
  for (const s of SAMPLES) {
    _M.lerpVectors(_A, _B, s);
    if (facesViewer(m, _M, C) && seenInGlass(m, _M, C)) return true;
  }
  return false;
}

// ------------------------------------------------------
// 点玻璃（2026-12-01 用户定：每块不动的玻璃点固定几下就完成）
//   整栋楼（还没找到的边）分给所有不动的玻璃，每块分到一份（share），不重叠，合起来 = 全部
//   前面几下：这个角度在玻璃里看到什么就建什么（只取还没建的）；同一个角度只能一次（新的太少不算）
//   最后一下：看到的 + 这块玻璃那一份剩下的一起飞（看起来和平时一样）→ 完成（变暗）
//   所有不动的玻璃都点完 = 一定 100%
//   会动的（公交 / Mini / 手机）：额外的，看到的新边都给；被它们拿走的，从别的玻璃的份里扣掉（次数不变，每次拿得少一点）
// ------------------------------------------------------
const isMoving = (m) => !!CONFIG.mirrors[m.id - 1].moving;
const clicksOf = (m) => CONFIG.mirrors[m.id - 1].clicks || 2;
const glassUsed = {};        // 每块不动的玻璃点了几下（按名字记，天气变了也记得）
const usedOf = (m) => glassUsed[m.name] || 0;
const share = new Map();     // 玻璃名字 → 分到的边（编号）
const alloc = { ready: false, dirty: true };

// 这块玻璃是不是完成了
function isDone(m) {
  if (isMoving(m)) return false;
  if (usedOf(m) >= clicksOf(m)) return true;
  const s = share.get(m.name);
  return !!s && alloc.ready && !s.some((i) => !edgeFound[i]); // 分到的都被别的（会动的）拿走了
}

// 站在现在的位置，这面镜子里看得到哪些边
function seenNow(m) {
  const out = [];
  if (!edges || !updateReflection(m)) return out;
  for (let i = 0; i < edgeFound.length; i++) if (edgeSeen(m, i, camera.position)) out.push(i);
  return out;
}

// 不动的玻璃这一下怎么算（点之前先判断，悬停小字也用它）：
//   "last"  最后一下（或这块玻璃走到哪都已经看不到新的了）：看到的 + 这块玻璃负责的剩余部分一起飞 → 完成
//   "ok"    看到的新的够多（≥ 正常一下的 minNew）：看到什么就建什么
//   "angle" 看不到楼 / 看到的都建过了 / 新的太少（原地或只挪了一点点）→ 换个角度
function stillPlan(m, seen, soft = false) {
  if (!seen.length) return "angle";
  if (soft && (!alloc.ready || !share.has(m.name) || !(reach.get(m) || {}).done)) {
    return seen.some((i) => !edgeFound[i]) ? "ok" : "angle"; // 悬停：后台还没算完就先粗略判断，不卡
  }
  if (!alloc.ready || !share.has(m.name)) ensureAlloc();
  ensureReach(m);
  const left = clicksOf(m) - usedOf(m);
  const r = reach.get(m);
  let avail = 0;                                         // 这块玻璃走到哪还能看到多少新的
  for (let i = 0; i < r.bits.length; i++) if (r.bits[i] && !edgeFound[i]) avail++;
  if (left <= 1 || avail === 0) return "last";
  const mine = (share.get(m.name) || []).filter((i) => !edgeFound[i]).length;
  const need = Math.max(1, Math.min(avail, Math.ceil((mine / left) * CONFIG.minNew)));
  const fresh = seen.filter((i) => !edgeFound[i]).length;
  return fresh >= need ? "ok" : "angle";
}

// 同一个角度只能一次（2026-12-02 用户：原地点两下还是能拿到两片，不合理）
//   每块玻璃记住每次有效点击时你站的位置；这一次从玻璃看过去，和之前每一次都要差 minAngle 度以上
const glassSpots = {};   // 玻璃名字 → [你站的位置, ...]
function sameAngle(m, C = camera.position) {
  const list = glassSpots[m.name];
  if (!list || !m.pos) return false;
  const a = _t.subVectors(C, m.pos).normalize().clone();
  const lim = Math.cos(THREE.MathUtils.degToRad(CONFIG.minAngle));
  return list.some((P) => a.dot(P.clone().sub(m.pos).normalize()) > lim);
}

// 点一下：返回这一下算不算数（> 0 = 算）
function reveal(m) {
  if (!edges) return 0;
  if (isDone(m)) { centerMsg(CONFIG.msg.done); return 0; }
  if (sameAngle(m)) { angleMsg(m); return 0; }   // 这个角度已经点过了
  const seen = seenNow(m);
  if (!seen.length) { angleMsg(m); return 0; }   // 从这里看不到楼：换个角度
  const spot = () => (glassSpots[m.name] ||= []).push(camera.position.clone()); // 这一下算数时记下位置

  // 看到什么就建什么（只取还没建的）
  let pick = seen.filter((i) => !edgeFound[i]);
  if (!isMoving(m)) {
    const plan = stillPlan(m, seen);
    if (plan === "angle") { angleMsg(m); return 0; } // 同一个角度只能一次
    if (plan === "last") {
      // 最后一下：这块玻璃负责的、还没建的剩余部分一起飞（看起来和平时一样）
      const set = new Set(pick);
      for (const i of share.get(m.name) || []) if (!edgeFound[i] && !set.has(i)) pick.push(i);
      glassUsed[m.name] = clicksOf(m);
    } else {
      glassUsed[m.name] = usedOf(m) + 1;
    }
    const left = clicksOf(m) - usedOf(m);
    centerMsg(left > 0 ? CONFIG.msg.more(left) : CONFIG.msg.done, 2.4);
  }
  spot();

  const found = [];
  for (const i of pick) {
    edgeFound[i] = 1;
    // 存成相对于楼底中心的坐标（碎片飞的时候整体移动）
    for (let k = 0; k < 6; k++) found.push(edges[i * 6 + k] - buildingPos.getComponent(k % 3));
  }
  // 公交最后一下：碎片先留着，等车开到站台停住再飞（startHistory）
  const mv = Object.values(CONFIG.moves).find((v) => v.mirror === m.group);
  const holdIt = mv && mv.hold && (clicks[m.group] || 0) + 1 >= mv.clicks;
  if (found.length && holdIt) { hist.held = (hist.held || []).concat(found); m.flash = 1; }
  else if (found.length) { launchFragment(found, m.pos); m.flash = 1; }
  if (found.length && edgeFound.every((x) => x)) {
    setTimeout(() => centerMsg(CONFIG.msg.complete, 4), CONFIG.revealTime * 1000);
  }
  return isMoving(m) ? seen.length : 1;   // 会动的：看得到楼就算次数（就算都拼过了）
}

// 点玻璃（鼠标、手指共用）
function clickGlass(m) {
  if (guideBlocks(m)) return;   // 引导的时候：只能点房窗
  if (reveal(m) > 0) { help.fails = 0; validClick(m); return; }
  // 连着点错 hint.fails 下：马上提示（玻璃 + HELP 一起闪），不用等 30 秒（2026-12-23 用户）
  if (!guide.on && ++help.fails >= CONFIG.hint.fails) { help.fails = 0; if (hintStart === null) hintStart = now(); }
}

// ------------------------------------------------------
// HELP（左下角，一局 3 次）+ 点错时说往哪边走（2026-12-23 用户）
// ------------------------------------------------------
const help = { left: CONFIG.help.uses, fails: 0 };

// 这块不动玻璃"这一下算不算数"的门槛（和 stillPlan 同一套算法，只是可以换一个站的位置）
function planCtx(m) {
  if (!alloc.ready || !share.has(m.name)) ensureAlloc();
  ensureReach(m);
  const left = clicksOf(m) - usedOf(m), r = reach.get(m);
  let avail = 0;
  for (let i = 0; i < r.bits.length; i++) if (r.bits[i] && !edgeFound[i]) avail++;
  if (left <= 1 || avail === 0) return { last: true, need: 0 };
  const mine = (share.get(m.name) || []).filter((i) => !edgeFound[i]).length;
  return { last: false, need: Math.max(1, Math.min(avail, Math.ceil((mine / left) * CONFIG.minNew))) };
}
// 站在 C 点点这块玻璃：算数 → 返回能拿到几条新的；不算 → -1
function planAt(m, C, ctx) {
  if (_t.subVectors(m.pos, C).dot(m.normal) > 0) return -1;   // 在镜子背面
  if (sameAngle(m, C)) return -1;
  let fresh = 0;
  for (let i = 0; i < edgeFound.length; i++) if (!edgeFound[i] && edgeSeen(m, i, C)) fresh++;
  if (!ctx.last) return fresh >= ctx.need ? fresh : -1;
  if (fresh) return fresh;
  for (let i = 0; i < edgeFound.length; i++) if (edgeFound[i] && edgeSeen(m, i, C)) return 0; // 最后一下：看得到楼就行
  return -1;
}

// 点错时：离你最近、这块玻璃能算数的位置在哪边 → "MOVE LEFT" / "STEP BACK" …
function moveHint(m) {
  if (!edges || !m.pos || isMoving(m) || isDone(m)) return null;
  const ctx = planCtx(m), C = camera.position;
  const spots = reachSpots.slice().sort((a, b) => a.distanceToSquared(C) - b.distanceToSquared(C));
  const S = spots.find((P) => planAt(m, P, ctx) >= 0);
  if (!S) return null;
  const dx = S.x - C.x, dz = S.z - C.z;
  const gl = Math.hypot(m.pos.x - C.x, m.pos.z - C.z) || 1;
  const fx = (m.pos.x - C.x) / gl, fz = (m.pos.z - C.z) / gl;   // 你看向玻璃的方向（平的）
  const fwd = dx * fx + dz * fz, rgt = -dx * fz + dz * fx;
  const D = CONFIG.msg.dir;
  const side = rgt > 0 ? D.right : D.left, depth = fwd > 0 ? D.closer : D.back;
  const a = Math.abs(rgt), b = Math.abs(fwd);
  if (a >= 1 && b >= 1 && Math.min(a, b) >= 0.4 * Math.max(a, b)) return side + (fwd > 0 ? D.andCloser : D.andBack);
  return a >= b ? side : depth;
}
function angleMsg(m) {
  const d = moveHint(m);
  centerMsg(d ? CONFIG.msg.angleDir(d) : CONFIG.msg.angle, d ? 2.4 : 1.8);
}

// HELP 选哪块：还没完成的不动玻璃里，剩得最多的那块；
//   站在"拿到的量最接近正常一下"（这块玻璃那一份剩下的 ÷ 剩下的次数）的位置，一样近就挑离你近的
//   （不挑拿最多的：不然一下拿走三成，太像作弊）
function helpTarget() {
  if (!edges) return null;
  ensureAlloc();
  const ms = stillMirrors().filter((m) => m.pos && !isDone(m))
    .map((m) => ({ m, n: (share.get(m.name) || []).filter((i) => !edgeFound[i]).length }))
    .sort((a, b) => b.n - a.n);
  for (const { m, n: mine } of ms) {
    const ctx = planCtx(m);
    const want = mine / Math.max(1, clicksOf(m) - usedOf(m));
    let best = null, bestS = Infinity;
    for (const S of reachSpots) {
      const n = planAt(m, S, ctx);
      if (n < 0) continue;
      const score = (ctx.last ? 0 : Math.abs(n - want) / Math.max(1, want)) + Math.sqrt(S.distanceToSquared(camera.position)) * 0.004;
      if (score < bestS) { best = S; bestS = score; }
    }
    if (best) return { m, spot: best.clone() };
  }
  return null;
}
const effectsBusy = () => !!(cine || slope || stairs.cam || (stairs.t0 !== null && !stairs.ended) || hist.t0 !== null
  || plank.t0 !== null || lift.t0 !== null || walker);
const helpShown = () => started && !guide.on && !ending.phase && !trip.active && !trip.phase && edges && !edgeFound.every((x) => x);
const helpReady = () => helpShown() && help.left > 0 && !effectsBusy();

function useHelp() {
  if (!helpReady()) return;
  const h = helpTarget();
  if (!h) { centerMsg(CONFIG.msg.helpNone); return; }
  help.left--; help.fails = 0;
  hintStart = null; lastFound = now();
  zoomTarget = 1;
  const dist = Math.hypot(h.spot.x - walk.x, h.spot.z - walk.z);
  startCine([{ type: "goto", m: h.m, spot: h.spot, dur: THREE.MathUtils.clamp(dist / CONFIG.help.speed, 1.2, 4.5) }]);
}
// 走到了：站在那里、看着玻璃，帮你点一下；之后转回来 = 还是看着这块玻璃（不回原来的地方）
function helpArrive(step) {
  walkTarget.copy(step.spot); walk.copy(step.spot);
  camera.position.copy(step.spot);
  camera.updateMatrixWorld();
  const [fy, fp] = aimAt(step.m.pos);
  cine.from = { yaw: fy, pitch: fp };
  if (reveal(step.m) > 0) validClick(step.m);
  else help.left++;            // 万一没算数：这次不扣
}

// 左下角的按钮：HELP ●●○（● 还能用的）
const helpEl = document.createElement("button");
helpEl.id = "helpBtn";
helpEl.type = "button";
helpEl.setAttribute("aria-label", "Help: build one piece for me");
helpEl.title = "Build one piece for me";
document.body.appendChild(helpEl);
helpEl.addEventListener("click", useHelp);
let helpText = "";
function updateHelpBtn() {
  const shown = !!helpShown();
  helpEl.classList.toggle("shown", shown);
  if (!shown) return;
  const txt = `${CONFIG.help.label} ${"●".repeat(help.left)}${"○".repeat(CONFIG.help.uses - help.left)}`;
  if (txt !== helpText) helpEl.textContent = helpText = txt;
  helpEl.classList.toggle("used", help.left <= 0);
  helpEl.classList.toggle("wait", help.left > 0 && effectsBusy());
  helpEl.style.setProperty("--pulse", help.left > 0 ? hintPulse.toFixed(3) : 0); // 30 秒提示时一起闪
}
// 手指光标停在 HELP 上也能点（摄像头模式）
function overHelp(x, y) {
  if (!helpReady()) return false;
  const r = helpEl.getBoundingClientRect();
  return x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 12 && y <= r.bottom + 12;
}

// 把还没找到的边分给还没完成的不动玻璃
//   每条边优先给"走得到的地方看得到它"的玻璃；按剩下的次数分（房窗 4 下分得多）
//   难分的（只有很少玻璃看得到的）先分
function allocate() {
  const todo = [];
  for (let i = 0; i < edgeFound.length; i++) if (!edgeFound[i]) todo.push(i);
  let ms = mirrors.filter((m) => !m.gone && !m.off && !isMoving(m) && usedOf(m) < clicksOf(m));
  if (!ms.length && todo.length) {
    // 都点完了却还剩（例如水坑干了）：让看得到最多剩下部分的那块玻璃再多点一下
    const avail = mirrors.filter((m) => !m.gone && !m.off && !isMoving(m));
    const score = (m) => { const r = reach.get(m); return r ? todo.filter((i) => r.bits[i]).length : 0; };
    const best = avail.sort((a, b) => score(b) - score(a))[0];
    if (best) { glassUsed[best.name] = clicksOf(best) - 1; ms = [best]; }
  }
  share.clear();
  const cap = ms.map((m) => clicksOf(m) - usedOf(m));
  const load = ms.map(() => 0);
  const lists = ms.map(() => []);
  const cands = new Map(todo.map((i) => [i, ms.map((m, j) => ((reach.get(m) || {}).bits || [])[i] ? j : -1).filter((j) => j >= 0)]));
  const all = ms.map((_, j) => j);
  todo.sort((a, b) => (cands.get(a).length || 99) - (cands.get(b).length || 99));
  for (const i of todo) {
    const opts = cands.get(i).length ? cands.get(i) : all;
    let best = opts[0];
    for (const j of opts) if ((load[j] + 1) / cap[j] < (load[best] + 1) / cap[best]) best = j;
    if (best === undefined) continue;
    load[best]++;
    lists[best].push(i);
  }
  ms.forEach((m, j) => share.set(m.name, lists[j]));
  alloc.ready = true;
  alloc.dirty = false;
}
function stillMirrors() { return mirrors.filter((m) => !m.gone && !m.off && !isMoving(m)); }
function ensureAlloc() {
  if (!edges) return;
  for (const m of stillMirrors()) ensureReach(m);
  allocate();
}

// ------------------------------------------------------
// 每面镜子"走遍能走的地方，一共能看到哪些边"（reach）：用来分配每块玻璃那一份
//   在后台慢慢算（每帧几毫秒，站点每隔 2 m 一个；起始页的时候就开始算）
//   天气 / 时间变了、玻璃形状变了就重算，算完重新分配还没找到的边
// ------------------------------------------------------
const reach = new Map();   // m → { bits, k（算到第几个站点）, done }
const REACH_STEP = 2;
const reachSpots = [];
for (let x = -CONFIG.walk.side; x <= CONFIG.walk.side + 1e-6; x += REACH_STEP)
  for (let z = -CONFIG.walk.forward; z <= CONFIG.walk.back + 1e-6; z += REACH_STEP) reachSpots.push(new THREE.Vector3(x, 0, z));
const resetReach = () => { reach.clear(); alloc.dirty = true; };

function reachStep(m) {          // 算一个站点
  let r = reach.get(m);
  if (!r) reach.set(m, (r = { bits: new Uint8Array(edgeFound.length), k: 0, done: false }));
  if (r.done) return;
  const C = reachSpots[r.k++];
  if (_t.subVectors(m.pos, C).dot(m.normal) <= 0) {
    for (let i = 0; i < r.bits.length; i++) if (!r.bits[i] && edgeSeen(m, i, C)) r.bits[i] = 1;
  }
  if (r.k >= reachSpots.length) r.done = true;
}
function ensureReach(m) { if (edges) while (!(reach.get(m) || {}).done) reachStep(m); }
function updateReach() {
  if (!edges || !mirrors.length || trip.active) return;
  const t0 = performance.now(), budget = started ? (MOBILE ? MOBILE_CFG.reachBudget : 3) : 8; // 📱 // 起始页的时候多算一点
  for (const m of stillMirrors()) {
    while (!(reach.get(m) || {}).done) {
      reachStep(m);
      if (performance.now() - t0 > budget) return;
    }
  }
  if (alloc.dirty) allocate();   // 全部算完：重新分配
}

// ------------------------------------------------------
// 开场引导：① 欢迎 → ② 怎么看 / 怎么走 → ③ 点房窗（等你真的点到）→ 镜头跟碎片转一圈回来 → ④ 换角度完成建筑
//   ①–③：画面变暗，只有房窗那一圈亮着、在闪；只能点房窗（别的玻璃、月亮先不能点）
// ------------------------------------------------------
// 🪧 引导 = 黑色 Kingston 路牌（CSS 画的，徽章 = assets/signs/crest.png）：
//   上：地点 + 坐标 / 时间天气；中左：LEVEL G；中右：每一句引导（NEXT 换）；下：WELCOME + 徽章
const guideEl = document.createElement("div");
guideEl.id = "guide";
guideEl.className = "board";
guideEl.innerHTML = `<div class="bTop"></div><div class="bName"><span>${CONFIG.board.name[0]}</span><b>${CONFIG.board.name[1]}</b></div>` +
  `<div class="bBody"></div><div class="bFoot"><span>${CONFIG.board.foot}</span><i class="bCrest"></i></div>`;
const guideTop = guideEl.querySelector(".bTop"), guideBody = guideEl.querySelector(".bBody");
const guideText = document.createElement("div");
guideText.className = "guideText";
const guideBtns = document.createElement("nav");   // NEXT（跳过这一句）+ 小的 SKIP ALL（跳过全部）
const guideNextBtn = document.createElement("button");
const guideSkipAll = document.createElement("button");
guideNextBtn.type = guideSkipAll.type = "button";
guideNextBtn.textContent = CONFIG.guide.next;
guideSkipAll.textContent = CONFIG.guide.skipAll;
guideSkipAll.className = "skipAll";
guideBtns.append(guideNextBtn, guideSkipAll);
guideBody.append(guideText, guideBtns);

// 文字上面的小动画（2026-12-07 用户："向左向右"光看字不明白 → 配一个简单的、一直重复的线条小动画）
//   head  = 摄像头：从背后看你坐在屏幕前，头往左 / 往右挪，屏幕里的街往反方向滑
//   lean  = 摄像头：从侧面看，身体往屏幕靠近、再往后靠
//   phone = 手机：举着手机沿一道弧线往左 / 往右转，手机里的街跟着滑
//   动作在 style.css 的 @keyframes ga*；颜色跟着背景（线 = --fg）
const guideAnim = document.createElement("div");
guideAnim.className = "guideAnim";
guideBody.prepend(guideAnim);
// 一排高低不同的小房子（屏幕里的"街"），从 x0 画到 x1
function animSkyline(x0, x1, base, h) {
  let d = `M${x0} ${base}`, x = x0, i = 0;
  const hs = [0.45, 0.8, 0.3, 1, 0.55, 0.7, 0.35, 0.9];
  while (x < x1) {
    const w = 10 + (i * 7) % 9, top = base - h * hs[i % hs.length];
    d += ` L${x} ${top} L${x + w} ${top} L${x + w} ${base}`;
    x += w + 3; i++;
    d += ` L${x} ${base}`;
  }
  return d;
}
const GUIDE_ANIMS = {
  head: `<svg viewBox="0 0 200 124">
    <defs><clipPath id="gaScr1"><rect x="42" y="10" width="116" height="66"/></clipPath></defs>
    <rect x="40" y="8" width="120" height="70" rx="3"/>
    <g clip-path="url(#gaScr1)"><path class="gaSlide" d="${animSkyline(-60, 260, 62, 36)} M-60 62 L260 62"/></g>
    <path d="M100 78 L100 88 M86 88 L114 88"/>
    <g class="gaHead"><path class="gaFill" d="M60 124 Q100 100 140 124 Z"/>
      <path d="M95 108 L95 113 M105 108 L105 113"/><circle class="gaFill" cx="100" cy="96" r="13"/></g>
    <path class="gaArrow" d="M40 104 L30 104 M35 99 L30 104 L35 109 M160 104 L170 104 M165 99 L170 104 L165 109"/>
  </svg>`,
  lean: `<svg viewBox="0 0 200 124">
    <path d="M150 22 L158 22 L158 80 L150 80 Z M154 80 L154 98 M140 98 L170 98 M120 98 L190 98"/>
    <path d="M40 120 L86 120 M60 120 L60 106"/>
    <g class="gaLean"><circle class="gaFill" cx="70" cy="44" r="13"/><path d="M82 46 L86 49 L82 50"/>
      <path d="M70 57 L70 104 M70 66 L88 82 L96 76"/></g>
    <path class="gaArrow" d="M98 20 L134 20 M128 15 L134 20 L128 25 M104 15 L98 20 L104 25"/>
  </svg>`,
  // finger = 摄像头点击：伸出一根食指，屏幕上的小圆点跟着手移到窗上 → 停住 → 一圈慢慢画满 → 窗亮一下
  finger: `<svg viewBox="0 0 200 124">
    <rect class="gaGlass" x="58" y="8" width="84" height="46" rx="2"/>
    <path d="M100 8 L100 54"/>
    <g class="gaMove">
      <circle class="gaDot" cx="93" cy="30" r="3"/>
      <circle class="gaRing" cx="93" cy="30" r="11"/>
      <g><path class="gaFill" d="M86 122 L86 92 Q86 84 94 84 L116 84 Q122 84 122 92 L122 112 Q122 122 112 122 Z"/>
        <rect class="gaFill" x="89" y="58" width="9" height="32" rx="4.5"/>
        <path d="M99 84 Q99 77 105 77 Q110 77 110 84 M110 84 Q110 78 115 78 Q120 78 120 86 M86 100 Q78 98 76 90"/></g>
    </g>
  </svg>`,
  phone: `<svg viewBox="0 0 200 124">
    <path class="gaArrow" d="M14 52 A200 200 0 0 1 186 52 M14 44 L14 52 L22 55 M186 44 L186 52 L178 55" stroke-dasharray="4 5"/>
    <g class="gaPhone">
      <defs><clipPath id="gaScr2"><rect x="82" y="44" width="36" height="66"/></clipPath></defs>
      <rect class="gaFill" x="78" y="36" width="44" height="84" rx="7"/>
      <path d="M94 40 L106 40"/>
      <g clip-path="url(#gaScr2)"><path class="gaSlide" d="${animSkyline(40, 160, 92, 26)} M40 92 L160 92"/></g>
    </g>
  </svg>`,
};
function setGuideAnim(name) {
  if (guideAnim.dataset.anim === (name || "")) return;
  guideAnim.dataset.anim = name || "";
  guideAnim.innerHTML = name ? GUIDE_ANIMS[name] : "";
  guideAnim.className = "guideAnim" + (name ? " " + name : "");
}
const spotEl = document.createElement("div");
spotEl.id = "spot";
document.body.append(spotEl, guideEl);

// 每一句什么时候换：next = 等你点 NEXT；turn = 头转够 turnNeed 度；walk = 走够 walkNeed 米；
//   click = 点到房窗；end = 最后一句
const guide = { on: false, mode: "mouse", steps: [], step: 0, t0: 0, clicked: false, yaw0: 0, pos0: new THREE.Vector3() };
// 开场介绍的 3 页（每一套引导都从这里开始）
const introSteps = () => CONFIG.guide.intro.map((p, i) => ({ role: "intro" + i, text: p.text, until: "next" }));
// 电脑两套：mouse / camera（role = 这一句是干什么的，换模式时找同一句）
function deskSteps(mode) {
  const G = CONFIG.guide;
  return mode === "camera"
    ? [...introSteps(), { role: "look", text: G.lookCamera, until: "turn", anim: "head" }, { role: "walk", text: G.walkCamera, until: "walk", anim: "lean" },
       { role: "click", text: G.clickCamera, until: "click", anim: "finger" }, { role: "end", text: G.end, until: "end" }]
    : [...introSteps(), { role: "look", text: G.lookMouse, until: "next" },
       { role: "click", text: G.clickMouse, until: "click" }, { role: "end", text: G.end, until: "end" }];
}
// 中途换了一套（摄像头关掉 / 手机换拖动）：换成新的那套里同一句（没有同一句就到"怎么看"那句）
function guideSwitchTo(mode, steps) {
  const role = guide.steps[guide.step] && guide.steps[guide.step].role;
  guide.mode = mode;
  guide.steps = steps;
  let i = steps.findIndex((s) => s.role === role);
  if (i < 0) i = steps.findIndex((s) => s.role === "look");
  guideNext(i);
}
function startGuide(mode) {
  if (guide.on) return;
  const steps = MOBILE_GUIDE[mode] ? MOBILE_GUIDE[mode]() : deskSteps(mode);   // 📱 手机两套
  Object.assign(guide, { on: true, mode, steps, step: 0, clicked: false });
  guideNext(0);
}
function guideNext(i) {   // 换到第 i 句：记下这时的方向和位置（转了多少、走了多少从这里算）
  guide.step = i;
  guide.t0 = now();
  guide.yaw0 = yaw;
  guide.pos0.copy(camera.position);
}
function endGuide() {
  guide.on = false;
  guideEl.classList.remove("shown");
  spotEl.classList.remove("shown");
}
// NEXT = 只跳过这一句；"点房窗"那句跳过 = 直接到最后一句（换角度）；最后一句跳过 = 结束
guideNextBtn.addEventListener("click", () => {
  if (!guide.on) return;
  const st = guide.steps[guide.step], last = guide.steps.length - 1;
  if (st.until === "end") return endGuide();
  guideNext(st.until === "click" ? last : guide.step + 1);
});
guideSkipAll.addEventListener("click", endGuide);
// 手指光标停在 NEXT / SKIP ALL 上也能点（摄像头模式）
function overGuideBtn(x, y) {
  if (!guide.on || !guideEl.classList.contains("shown")) return null;
  for (const [b, name] of [[guideNextBtn, "guideNext"], [guideSkipAll, "guideSkipAll"]]) {
    const r = b.getBoundingClientRect();
    if (x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 12 && y <= r.bottom + 12) return name;
  }
  return null;
}
// 引导的时候（还没到最后一句）：只能点房窗
const guideEnding = () => guide.steps[guide.step] && guide.steps[guide.step].until === "end";
const guideBlocks = (m) => guide.on && !guideEnding() && m && m.name !== CONFIG.guide.glass;

const _gp = new THREE.Vector3();
function updateGuide(t) {
  if (!guide.on) return;
  const G = CONFIG.guide, s = t - guide.t0, st = guide.steps[guide.step];
  // 点到房窗了（前面几句的时候也可以提前点）→ 等镜头跟着碎片转回来 → 最后一句
  const last = guide.steps.length - 1;
  if (guide.clicked && guide.step < last) {
    if (cine) { guideEl.classList.remove("shown"); spotEl.classList.remove("shown"); return; }
    guideNext(last);
    return;
  }
  if (st.until === "turn" && s > G.minRead && Math.abs(yaw - guide.yaw0) > THREE.MathUtils.degToRad(G.turnNeed)) return guideNext(guide.step + 1);
  if (st.until === "walk" && s > G.minRead && camera.position.distanceTo(guide.pos0) > G.walkNeed) return guideNext(guide.step + 1);
  // 读的句子（介绍、怎么看、最后一句）不自动翻页，等你点 NEXT / OK（用户：不是母语的人读不了那么快）；
  //   只有"要你动到位"的句子（turn / walk）和"点房窗"会自己往下

  guideText.textContent = st.text;
  guideTop.innerHTML = boardTop();
  guideEl.classList.toggle("low", !st.role.startsWith("intro"));   // 要你动手的句子：牌子小一点、往下挪，让出房窗
  guideNextBtn.textContent = st.until === "end" ? G.ok : G.next;
  setGuideAnim(st.anim);
  guideEl.classList.add("shown");

  // 画面变暗，房窗那一圈不暗；房窗一直闪
  const m = mirrors.find((x) => x.name === G.glass);
  const dimOn = !guideEnding() && m && !m.gone;
  spotEl.classList.toggle("shown", !!dimOn);
  if (!dimOn) return;
  m.flash = Math.max(m.flash, 0.5 - 0.5 * Math.cos(s * Math.PI * 1.6));
  const Ly = layers.find((L) => L.id === CONFIG.mirrors[m.id - 1].layer);
  const b = m.blob;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, behind = false;
  for (const [u, v] of [[b.u0, b.v0], [b.u1, b.v0], [b.u0, b.v1], [b.u1, b.v1]]) {
    pointAt(u, v, layerDist(Ly, v), _gp).project(camera);
    if (_gp.z > 1) behind = true;
    const sx = (_gp.x + 1) / 2 * innerWidth, sy = (1 - _gp.y) / 2 * innerHeight;
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
  }
  const a = G.dim;
  if (behind) { spotEl.style.background = `rgba(0,0,0,${a})`; return; }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) * 0.9 + 30, ry = (y1 - y0) * 0.9 + 30;
  spotEl.style.background =
    `radial-gradient(ellipse ${rx}px ${ry}px at ${cx}px ${cy}px, rgba(0,0,0,0) 55%, rgba(0,0,0,${a}) 100%)`;
}

// 屏幕中间的一句话（半透明的框，过一会儿淡掉）
const centerEl = document.createElement("div");
centerEl.id = "centerMsg";
document.body.appendChild(centerEl);
let centerTimer = 0;
function centerMsg(text, sec = 1.8) {
  centerEl.textContent = text;
  centerEl.classList.add("shown");
  clearTimeout(centerTimer);
  centerTimer = setTimeout(() => centerEl.classList.remove("shown"), sec * 1000);
}

// 一块碎片（found = 相对楼底中心的边线）从 from 飞到身后的楼，镜头跟着看过去
function launchFragment(found, fromPos) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(found, 3));
  const mat = new THREE.LineBasicMaterial({ color: CONFIG.playLine, transparent: true, opacity: 0 });
  const obj = new THREE.LineSegments(geo, mat);
  obj.position.copy(fromPos);
  obj.scale.setScalar(0.05);
  obj.renderOrder = 1000;
  scene.add(obj);

  const err = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5)
    .multiplyScalar(CONFIG.revealError * 2);
  // 飞的路线：从镜子往旁边、往上绕一个大弧线到身后的楼（不从你头顶直直穿过去，镜头才好跟着转）
  const from = fromPos.clone(), to = buildingPos.clone().add(err);
  const side = Math.sign(from.x) || 1;
  const ctrl = from.clone().add(to).multiplyScalar(0.5);
  ctrl.x += side * CONFIG.flyWide;
  ctrl.y += CONFIG.flyHigh;
  geo.computeBoundingSphere();
  const frag = { obj, mat, from, ctrl, to, start: now(), mid: geo.boundingSphere.center.clone() }; // mid = 这块碎片自己的中心（相对位置）
  fragments.push(frag);
  cineFollow(frag); // 镜头跟着碎片飞过去
}

// ======================================================
// 8a. 镜头自动跟着看（点完玻璃以后）
//     ① 跟着碎片飞到身后的楼 → ② 停一下看楼（人走进门也在这时候）→ ③ 转回原来的方向
//     转的时候鼠标、滚轮暂时不能用
// ======================================================
let cine = null;   // { steps: [...], i, t0, from: { yaw, pitch } }

// 找不到的时候的小提示：太久（hint.after 秒）没找到任何碎片 → 所有玻璃一起闪几下，闪完就结束
let lastFound = 0, hintStart = null, hintPulse = 0;
function updateHint(t, dt) {
  hintPulse = 0;
  if (!started) return;
  if (cine || trip.phase || slope || guide.on) { lastFound += dt; hintStart = null; return; } // 镜头自动转 / 月亮之旅 / 引导的时候不算时间
  const h = CONFIG.hint;
  if (hintStart === null && t - lastFound > h.after) hintStart = t;
  if (hintStart === null) return;
  const k = (t - hintStart) / h.duration;
  if (k >= 1) { hintStart = null; lastFound = t; return; } // 闪完：重新计时
  hintPulse = h.strength * (0.5 - 0.5 * Math.cos(k * h.pulses * Math.PI * 2));
}

// 从现在的位置看向 P，要转到哪个 yaw / pitch（yaw 选离现在最近的那一圈，不会绕远路）
function aimAt(P) {
  const C = camera.position;
  let y = Math.atan2(P.x - C.x, -(P.z - C.z));
  while (y - yaw > Math.PI) y -= Math.PI * 2;
  while (y - yaw < -Math.PI) y += Math.PI * 2;
  const p = Math.atan2(P.y - C.y, Math.hypot(P.x - C.x, P.z - C.z)) - pitchBase;
  return [y, clampPitch(p)];
}

function startCine(steps) {
  if (!cine) {
    cine = { steps: [...steps, { type: "return", dur: CONFIG.cine.back }], i: 0, t0: now(), from: { yaw: yawTarget, pitch: pitchTarget } };
    velocity = pitchVelocity = 0;
    dragging = false;
    stage.classList.remove("dragging");
    stage.style.cursor = "";
  } else {
    // 正在转：插在"转回来"之前
    cine.steps.splice(cine.steps.length - 1, 0, ...steps);
  }
}
function cineFollow(frag) {
  startCine([{ type: "follow", frag, dur: CONFIG.revealTime }, { type: "hold", frag, dur: CONFIG.cine.hold }]);
}
// 在转回来之前做一件事（例如人走进门）；after = 转回来以后再做（例如车开走）
// aim（可以不给）= 这一段镜头看哪里：返回 [yaw, pitch]；不给就看楼脚下（门）
function cineAction(fn, dur, aim) {
  if (!cine) startCine([{ type: "look", dur: CONFIG.cine.turn }]);
  cine.steps.splice(cine.steps.length - 1, 0, { type: "action", fn, dur, aim });
}
function afterCine(fn) {
  if (!cine) return fn();
  (cine.after ||= []).push(fn);
}

const _P = new THREE.Vector3();
function updateCine(t, dt) {
  if (!cine) return;
  const step = cine.steps[cine.i];
  const k = (t - cine.t0) / step.dur;
  let target = null;
  // 跟着 / 停着看：看这块碎片自己的中心（不是楼底）
  const fragCenter = (f) => _P.copy(f.mid).multiplyScalar(f.obj.scale.x).add(f.obj.position);
  if (step.type === "goto") {
    // HELP：走到那块玻璃最好的位置，一边走一边转向它
    if (!step.p0) step.p0 = walk.clone();
    const e = Math.min(k, 1), sm = e * e * (3 - 2 * e);
    walkTarget.lerpVectors(step.p0, step.spot, sm);
    walk.copy(walkTarget);
    target = aimAt(step.m.pos);
  } else if (step.type === "follow") target = aimAt(fragCenter(step.frag));
  else if (step.type === "hold" && step.frag) target = aimAt(fragCenter(step.frag));
  else if (step.type === "action" && step.aim) {
    if (!step.started) { step.started = true; step.fn(); }
    target = step.aim();
  } else if (step.type === "look" || step.type === "hold" || step.type === "action") {
    // 看楼的下半截：门（框）出现在楼前面的地上
    target = aimAt(_P.copy(buildingPos).setY(buildingPos.y + CONFIG.cine.doorHeight));
    if (step.type === "action" && !step.started) { step.started = true; step.fn(); }
  } else if (step.type === "return") {
    target = [cine.from.yaw, cine.from.pitch];
  }
  // 平滑地转过去
  const a = 1 - Math.exp(-Math.min(dt, 0.1) * (step.type === "follow" ? 7 : 4)); // 按时间算，帧数不同也一样快
  yawTarget = yaw = yaw + (target[0] - yaw) * a;
  pitchTarget = pitch = pitch + (target[1] - pitch) * a;
  if (k >= 1) {
    if (step.type === "goto") helpArrive(step); // 到了：帮你点一下（碎片的镜头插在"转回来"之前）
    cine.i++;
    cine.t0 = t;
    if (cine.i >= cine.steps.length) {
      const after = cine.after || [];
      cine = null;
      after.forEach((fn) => fn());
    }
  }
}

// ======================================================
// 8b. 会动的东西（第 9 步）
//     有效点击（玻璃里看得到楼）数够了 → 公交开到路灯后面 / Mini 开进地下停车场入口沉下去
//     点到手机 → 眼前出现一个框，人走进框里
// ======================================================
const clicks = {};       // 每面镜子（或每一组，例如公交 4 扇窗算一组）有效点击了几下

function validClick(m) {
  lastFound = now();      // 找到了：提示的计时重新开始
  // 引导：第一块建好了（这一下是示范，不出木板）
  const demo = guide.on && !guide.clicked && m.name === CONFIG.guide.glass; // 引导里的示范那一下不算
  if (guide.on && m.name === CONFIG.guide.glass) guide.clicked = true;
  const g = m.group;
  clicks[g] = (clicks[g] || 0) + 1;
  for (const [key, mv] of Object.entries(CONFIG.moves)) {
    // 车等镜头转回来以后才开走（不然你正在看身后的楼，看不到车开走）
    if (mv.mirror === g && clicks[g] >= mv.clicks) { hideMirror(g); afterCine(() => driveAway(key)); }
  }
  if (g === CONFIG.person.mirror) personLeave();
  // 人已经走进门了：下一次有效点不动点 → 楼梯间（点公交 / Mini 不算，往后顺延）
  const still = !CONFIG.mirrors[m.id - 1].moving;
  let event = false;      // 这一下已经有别的效果了吗（电梯不和别的撞在一起）
  if (still && stairs.ready && !stairs.done) { startStairs(); event = true; }
  // 不然：正式开始后第一次有效点不动点 → 木板（排在楼梯间后面；点公交 / Mini / 手机不算）
  else if (still && !demo && !plank.done) { startPlank(); event = true; }
  // 水坑：楼上长出一点青苔和草（每一下都长）
  if (m.name.startsWith("water") && mossSprites.length) {
    cineAction(spawnGrowth, CONFIG.moss.look, () => aimAt(growth.focus));
    event = true;
  }
  // 路灯：点到第 after 下 → 地底下冒出灯光（只一次）
  if (m.name.startsWith("lamp") && ++glow.count >= CONFIG.glow.after && !glow.done) { startGlow(); event = true; }
  // 电梯：楼拼到 at（60%）以后，点不动点、而且这一下没有别的效果 → 电梯（撞上了就顺延到下一次点不动点）
  if (still && !demo && !event && !lift.done && edgeFound.filter((x) => x).length / edgeFound.length >= CONFIG.lift.at) startLift();
}

// 这面（这一组）镜子不能再点了（车开走 / 人走了）
function hideMirror(group) {
  for (const m of mirrors) {
    if (m.group !== group) continue;
    m.gone = true;
    m.mesh.visible = false;
  }
}

// 开走：按 CONFIG.moves 里的路线
function driveAway(key) {
  const mv = CONFIG.moves[key];
  const Ly = layers.find((L) => L.id === mv.layer);
  if (!Ly || Ly.leaving || Ly.gone) return;
  Ly.leaving = { mv, start: now() };
  hideMirror(mv.mirror);
  if (mv.watch) watchDrive(Ly, mv);
}

// 镜头锁定跟着开走的车看，直到它停住（这段时间鼠标、滚轮、头都不能动）；看完不转回去，接着就是 Slope
const _wp = new THREE.Vector3();
function watchDrive(Ly, mv) {
  const until = (mv.stopAt ?? mv.path[mv.path.length - 1].t) + 0.2;
  const aim = () => {
    const u = (Ly.rect.u0 + Ly.rect.u1) / 2, v = (Ly.rect.v0 + Ly.rect.v1) / 2;
    return aimAt(pointAt(u, v, layerDist(Ly, v), _wp));
  };
  const fresh = !cine;
  startCine([{ type: "action", fn: () => {}, dur: until, aim }]);
  if (fresh) cine.steps.pop(); // 不要"转回原来的方向"那一步
}

// 路线上 t 秒时在哪：{ x, y, s, a }（关键帧之间用 smoothstep 过渡）
function samplePath(path, t) {
  if (t <= path[0].t) return { ...path[0] };
  for (let i = 1; i < path.length; i++) {
    const A = path[i - 1], B = path[i];
    if (t > B.t) continue;
    const k = THREE.MathUtils.smoothstep(t, A.t, B.t);
    const lerp = (key, def) => (A[key] ?? def) + ((B[key] ?? def) - (A[key] ?? def)) * k;
    return { x: lerp("x"), y: lerp("y"), s: lerp("s", 1), a: lerp("a", 1), clip: !!B.clip, done: false };
  }
  return { ...path[path.length - 1], done: true };
}

// 把小图放到画上 (x, y)，缩放 s，透明度 a（每一帧重新做一次弯卡片）
function placeSprite(Ly, p) {
  const b = Ly.baseRect;
  const ax = Ly.anchor.x / IMG_W, ay = Ly.anchor.y / IMG_H;
  const cx = p.x / IMG_W, cy = p.y / IMG_H, s = p.s ?? 1;
  Ly.rect = {
    u0: cx + (b.u0 - ax) * s, u1: cx + (b.u1 - ax) * s,
    v0: cy + (b.v0 - ay) * s, v1: cy + (b.v1 - ay) * s,
  };
  const old = Ly.mesh.geometry;
  Ly.mesh.geometry = arcPatch(Ly, Ly.rect.u0, Ly.rect.v0, Ly.rect.u1, Ly.rect.v1);
  old.dispose();
  Ly.mesh.material.uniforms.alpha.value = p.a ?? 1;
}

function updateMoving(t) {
  for (const Ly of layers) {
    if (!Ly.leaving || Ly.gone) continue;
    const { mv, start, freeze } = Ly.leaving;
    const resumed = Ly.leaving.resumed;  // 停下来以后又接着开（公交看完历史木板）
    const sec0 = freeze ?? (resumed != null ? mv.stopAt + (t - resumed) : t - start); // freeze：检查用，停在第几秒（carpark.jump）
    const stopped = mv.stopAt != null && resumed == null && sec0 >= mv.stopAt;
    const sec = stopped ? mv.stopAt : sec0;
    const p = samplePath(mv.path, sec);
    // 开的时候轻轻上下颠
    if (!stopped && !p.done && sec > mv.path[0].t) p.y += Math.sin(sec * 14) * 1.5 * (p.s ?? 1);
    // 停住 → 等镜头看完 → Mini：坡道画面（盖住街景以后才把车藏起来）/ 公交：历史木板
    if (stopped && freeze == null && !Ly.leaving.stopped) {
      Ly.leaving.stopped = true;
      afterCine(() => (mv.then === "history" ? startHistory(Ly) : startSlope(Ly)));
    }
    placeSprite(Ly, p);
    // 开进入口：入口那条线以下的部分不画
    const c = Ly.mesh.material.uniforms.clip.value;
    if (p.clip && mv.clip) {
      const [[x1, y1], [x2, y2]] = mv.clip;
      const u1 = x1 / IMG_W, v1 = y1 / IMG_H, u2 = x2 / IMG_W, v2 = y2 / IMG_H;
      const slope = (v2 - v1) / (u2 - u1);
      c.set(1, v1 - slope * u1, slope);
    }
    if (p.done) {
      Ly.gone = true;
      Ly.mesh.visible = false;
      refreshMask(); // 车开走以后，后面被挡住的窗露出来，可以点了
    }
  }
}

// 重新算反射点遮罩（有东西开走 / 走掉以后）
function refreshMask() {
  const old = maskData.tex;
  makeMask();
  resetReach();   // 玻璃形状变了：每面能拿到的边要重新算
  const pad = 2 / IMG_W;
  for (const m of mirrors) {
    m.blob = maskData.boxes[m.id - 1];
    m.mat.uniforms.mask.value = maskData.tex;
    m.off = !m.blob.n;                         // 这面镜子现在没有玻璃（例如没下雨，水坑干了）
    m.mesh.visible = !m.gone && !m.off;
    if (m.gone || m.off) continue;
    const Ly = layers.find((L) => L.id === CONFIG.mirrors[m.id - 1].layer);
    m.mat.uniforms.lines.value = Ly.tex;       // 地面换了干 / 湿的贴图，水坑的轮廓线也跟着换
    m.mesh.geometry.dispose();
    m.mesh.geometry = arcPatch(Ly, m.blob.u0 - pad, m.blob.v0 - pad, m.blob.u1 + pad, m.blob.v1 + pad);
  }
  old.dispose();
}

// ------------------------------------------------------
// 人走进眼前的框（框以后会换成图片 / 亭子的门：CONFIG.person.frameImage）
// ------------------------------------------------------
const portal = document.createElement("div");
portal.id = "portal";
document.body.appendChild(portal);

function personLeave() {
  const cfg = CONFIG.person;
  const Ly = layers.find((L) => L.id === cfg.layer);
  if (!Ly || Ly.gone || Ly.leaving) return;
  Ly.leaving = true;
  hideMirror(cfg.mirror);
  stairs.ready = true; // 人走进去了：之后点不动点才会出现楼梯间

  // 1. 小图里真正画了东西的范围（去掉四周透明的边）
  const img = Ly.img;
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  let ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const full = ctx.getImageData(0, 0, img.width, img.height).data;
  let bx0 = img.width, by0 = img.height, bx1 = 0, by1 = 0;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    if (full[(y * img.width + x) * 4 + 3] > 20) {
      bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x + 1);
      by0 = Math.min(by0, y); by1 = Math.max(by1, y + 1);
    }
  }
  // 人现在在屏幕上的哪里（这个范围的四个角投到屏幕上）
  const left = 0, top = 0; // 图层和整张画一样大
  const u0 = (left + bx0) / IMG_W, u1 = (left + bx1) / IMG_W;
  const v0 = (top + by0) / IMG_H, v1 = (top + by1) / IMG_H;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const p = new THREE.Vector3();
  for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) {
    pointAt(u, v, layerDist(Ly, v), p).project(camera);
    const sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight;
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
  }

  // 2. 画上的小人 → 一张一样的平面图（绿色手机屏变白），放在同一个位置；3D 里的那张藏起来
  c.width = bx1 - bx0; c.height = by1 - by0;
  ctx = c.getContext("2d");
  ctx.drawImage(img, -bx0, -by0);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    if (isTeal(d.data[i], d.data[i + 1], d.data[i + 2])) d.data[i] = d.data[i + 1] = d.data[i + 2] = 255;
  }
  ctx.putImageData(d, 0, 0);
  c.className = "walker";
  Object.assign(c.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
  if (lumOfColor(skyNow) < 0.5) c.style.filter = "invert(1)"; // 暗的底色 = 白线
  document.body.appendChild(c);
  Ly.mesh.visible = false;
  Ly.gone = true;
  refreshMask();

  // 3. 小人先"站出画面"等着；镜头转向身后的楼以后，门（框）在楼前面打开，小人往楼那边走进去
  walker = { el: c, start: null, x0, y0, x1, y1 };
  cineAction(() => {
    portal.style.width = `${cfg.frame[0]}px`;
    portal.style.height = `${cfg.frame[1]}px`;
    const door = makeDoorImage();
    if (door) { portal.style.backgroundImage = `url(${door})`; portal.classList.add("door"); }
    portal.classList.add("open");
    if (walker) walker.start = now();
  }, 0.5 + cfg.walkTime + cfg.pause + cfg.fadeIn + cfg.blackHold + cfg.fadeOut);
}

// ------------------------------------------------------
// 门的图：白底 → 背景色（晚上 = 黑），黑线和字 → 线的颜色（晚上 = 白），绿色、红色这些彩色保留
// ------------------------------------------------------
let doorImg = null;
if (CONFIG.person.frameImage) loadImage(CONFIG.person.frameImage).then((img) => (doorImg = img)).catch(() => {});
const openSound = CONFIG.person.openSound ? new Audio(CONFIG.person.openSound) : null;
if (openSound) openSound.preload = "auto";

function makeDoorImage() {
  if (!doorImg) return null;
  const w = 540, h = Math.round((doorImg.height / doorImg.width) * w); // 缩小一点，处理快
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  ctx.drawImage(doorImg, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h);
  const bg = new THREE.Color(scene.background).convertLinearToSRGB(); // 页面上看到的颜色
  const fg = inkColor.clone().convertLinearToSRGB();
  const px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (sat > 45) continue;                                       // 彩色（绿、红）：保留
    const ink = THREE.MathUtils.clamp((0.82 - (r + g + b) / 765) / 0.5, 0, 1); // 越黑越像线
    px[i] = 255 * (bg.r + (fg.r - bg.r) * ink);
    px[i + 1] = 255 * (bg.g + (fg.g - bg.g) * ink);
    px[i + 2] = 255 * (bg.b + (fg.b - bg.b) * ink);
  }
  ctx.putImageData(d, 0, 0);
  return c.toDataURL("image/jpeg", 0.9);
}

// 整个画面变黑（开门的时候）
const blackout = document.createElement("div");
blackout.id = "blackout";
document.body.appendChild(blackout);

// 每一帧：小人走到门前停住 → 画面变黑 + 开门声 → 黑的时候门和小人消失 → 画面亮回来
//   等 0.5 秒 → 走 walkTime 秒 → 停 pause 秒 → fadeIn 秒变黑 → 黑 blackHold 秒 → fadeOut 秒亮回来
let walker = null;
function updateWalker(t) {
  // 门（框）站在楼前面的地上：楼脚下朝你这边的那一点投到屏幕上，框的底边就在那里
  if (portal.classList.contains("open")) {
    const C = camera.position;
    const P = _P.set(C.x - buildingPos.x, 0, C.z - buildingPos.z).setLength(CONFIG.buildingDiameter / 2).add(buildingPos);
    P.project(camera);
    if (P.z < 1) {
      const h = CONFIG.person.frame[1];
      portal.style.left = `${(P.x + 1) / 2 * innerWidth}px`;
      portal.style.top = `${(1 - P.y) / 2 * innerHeight - h / 2}px`;
    }
  }
  if (!walker || (walker.start === null && walker.freeze === undefined)) return; // 还在等镜头转过去
  const cfg = CONFIG.person, W = walker, walk = cfg.walkTime;
  const sec = (W.freeze ?? t - W.start) - 0.5;
  const k = THREE.MathUtils.clamp(sec / walk, 0, 1);
  const e = k * k * (3 - 2 * k);
  // 终点：站在门前，脚踩在门的下边，身高 = 门高的 standHeight
  const box = portal.getBoundingClientRect();
  const scale = (box.height * cfg.standHeight) / (W.y1 - W.y0);
  const tx = box.left + box.width / 2 - (W.x0 + W.x1) / 2, ty = box.bottom - box.height * 0.02 - W.y1;
  const bob = k > 0 && k < 1 ? -Math.abs(Math.sin(sec * 9)) * 8 * (1 - e) : 0; // 走路时上下颠
  W.el.style.transform = `translate(${tx * e}px, ${ty * e + bob}px) scale(${1 + (scale - 1) * e})`;

  const tBlack = walk + cfg.pause;                 // 开始变黑
  if (sec > tBlack && !W.black) {
    W.black = true;
    blackout.style.transitionDuration = `${cfg.fadeIn}s`;
    blackout.classList.add("on");
    if (openSound) { openSound.currentTime = 0; openSound.play().catch(() => {}); } // 开门声
    logSound("door");
  }
  if (sec > tBlack + cfg.fadeIn && !W.hidden) {    // 全黑了：门和小人在黑里消失
    W.hidden = true;
    W.el.style.opacity = "0";
    portal.classList.remove("open", "door");
    portal.style.transition = "none";
  }
  if (sec > tBlack + cfg.fadeIn + cfg.blackHold) { // 亮回来
    blackout.style.transitionDuration = `${cfg.fadeOut}s`;
    blackout.classList.remove("on");
    portal.style.transition = "";
    W.el.remove();
    walker = null;
  }
}

// ======================================================
// 8f. 坡道（Slope）+ 楼梯间（Staircase）（2026-11-30）
//   Slope：Mini 停在入口 → 街景被背景色盖住 → 坡道图（整屏高）+ 开车声 → 往入口推近 →
//          全黑（声音最空、最散）→ 亮回街上
//   Staircase：人走进门以后，下一次有效点不动点 → 碎片飞到楼 → 镜头推进楼里 →
//              楼里浮着一个方框（楼梯间）→ 脚步声 → 变黑 → 亮回街上
// ======================================================
const pageColor = (c) => `#${c.getHexString()}`; // 页面上看到的颜色（getHexString 已经转成屏幕颜色了，不要再转一次）

// --- 图的处理（载入时做一次）---
let slopeImg = null;   // 处理好的坡道图（原图大小的 canvas）

// 楼梯间的图：平躺在楼的地面上（没有边框，四边淡掉）
//   先画图（999），楼的白线（碎片 1000）压在上面 → 像隔着楼的外墙、窗框看进去
const holeMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
const stairsHole = new THREE.Group();
const holeBody = new THREE.Group();   // 宽 1、长 = 图的比例（载入图以后设 scale.z）；沉下去的时候转它
{
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), holeMat);
  sheet.rotation.x = -Math.PI / 2;           // 平躺；图的上边朝 -z（之后整组转向你看过去的方向）
  sheet.renderOrder = 999;
  holeBody.add(sheet);
  stairsHole.add(holeBody);
  stairsHole.visible = false;
  scene.add(stairsHole);
}

// Slope：从最上面一排往里灌，黑线外面的留白 → 透明（透出背景色）；墙上的留白被黑线围住，保留白色
loadImage(CONFIG.slope.image).then((img) => {
  const h = 1200, w = Math.round(img.width / img.height * h);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h), px = d.data;
  const light = (i) => {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
    return Math.min(r, g, b) > 175 && Math.max(r, g, b) - Math.min(r, g, b) < 45;
  };
  // 黑线是干笔刷，中间有白色的缝：先把黑线加粗 r 像素当"墙"，灌的时候才不会从缝里漏进墙面
  const r = Math.round(7 * h / 1200), N = w * h;
  const dark = new Uint8Array(N), tmp = new Uint8Array(N), wall = new Uint8Array(N);
  for (let i = 0; i < N; i++) dark[i] = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3 < 110 ? 1 : 0;
  const grow = (src, dst) => { // 横、竖各扩 r 像素
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r) && !v; k++) v = src[y * w + k];
      tmp[y * w + x] = v;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r) && !v; k++) v = tmp[k * w + x];
      dst[y * w + x] = v;
    }
  };
  grow(dark, wall);
  const out = new Uint8Array(N), stack = [];
  for (let x = 0; x < w; x++) if (light(x) && !wall[x]) { out[x] = 1; stack.push(x); }
  while (stack.length) {
    const i = stack.pop(), x = i % w;
    for (const j of [i - w, i + w, x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1]) {
      if (j < 0 || j >= N || out[j] || wall[j] || !light(j)) continue;
      out[j] = 1; stack.push(j);
    }
  }
  // 再往回扩 r 像素，贴到黑线边上（只扩到浅色的地方）
  const near = new Uint8Array(N);
  grow(out, near);
  for (let i = 0; i < N; i++) if (near[i] && light(i)) out[i] = 1;
  for (let i = 0; i < w * h; i++) {
    if (out[i]) { px[i * 4 + 3] = 0; continue; }
    // 贴着外面的那一圈：越浅越透明，边缘不会有一圈白边
    const x = i % w;
    if (out[i - w] || out[i + w] || (x > 0 && out[i - 1]) || (x < w - 1 && out[i + 1])) {
      const lum = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3;
      px[i * 4 + 3] = 255 * THREE.MathUtils.clamp((255 - lum) / 120, 0, 1);
    }
  }
  ctx.putImageData(d, 0, 0);
  // 上面是在小图上算"哪里透明"（快）；最后把这个透明度套回原图大小的图上（推近的时候才清楚）
  const F = document.createElement("canvas");
  F.width = img.width; F.height = img.height;
  const fx = F.getContext("2d");
  fx.drawImage(img, 0, 0);
  fx.globalCompositeOperation = "destination-in";
  fx.imageSmoothingQuality = "high";
  fx.drawImage(c, 0, 0, img.width, img.height);
  slopeImg = F;
}).catch(() => {});

// Staircase：整张图（长方形）；偏白的空白（不管白天晚上）全部变黑；彩色（红栏杆、黄线、黄牌子）和灰色台阶保留；
//   四边 feather 的宽度慢慢变透明（没有硬边框，像从地面里透出来）
let stairsTex = null;
loadImage(CONFIG.stairs.image).then((img) => {
  const w = Math.min(img.width, 2048), h = Math.round(img.height / img.width * w); // 原图大小（不缩小，不糊）
  holeBody.scale.z = h / w;                    // 地上那张图按原图比例
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h), px = d.data;
  const f = CONFIG.stairs.feather, sm = THREE.MathUtils.smoothstep;
  for (let i = 0; i < px.length; i += 4) {
    const x = (i / 4) % w, y = Math.floor(i / 4 / w);
    const u = x / (w - 1), v = y / (h - 1);
    px[i + 3] = 255 * sm(u, 0, f) * sm(1 - u, 0, f) * sm(v, 0, f) * sm(1 - v, 0, f); // 四边淡掉
    const r = px[i], g = px[i + 1], b = px[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 35) continue;       // 彩色：保留
    const k = 1 - sm((r + g + b) / 3, 150, 195); // 越白越黑（灰台阶大约 100–130，不受影响）
    px[i] = r * k; px[i + 1] = g * k; px[i + 2] = b * k;
  }
  ctx.putImageData(d, 0, 0);
  stairsTex = new THREE.CanvasTexture(c);
  stairsTex.colorSpace = THREE.SRGBColorSpace; // 颜色和原画一样
  stairsTex.anisotropy = renderer.capabilities.getMaxAnisotropy(); // 斜着看（低头看地上）也清楚
  holeMat.map = stairsTex;
  holeMat.needsUpdate = true;
}).catch(() => {});

// --- Slope ---
const slopeScreen = document.createElement("div");
slopeScreen.id = "slopeScreen";
// 用一张整屏的 canvas 画：每一帧都从原图大小的图里取，推近的时候不会被先缩小再放大（这样才不糊）
const slopeFrame = document.createElement("canvas");
slopeFrame.setAttribute("role", "img");
slopeFrame.setAttribute("aria-label", "Slope down into the car park");
slopeScreen.appendChild(slopeFrame);
document.body.appendChild(slopeScreen);

// 开车声：近（干、清楚）→ 慢慢有回声 → 全黑时最空、最散
//   声音 → 低通（越来越闷）→ 三路：干声 / 小空间回声 room / 大空间回声 hall → 总音量
let slopeAudio = null;
function makeImpulse(ctx, seconds, decay, pre = 0) { // 假的回声：越来越弱的噪声（左右声道不同 = 散开）
  const rate = ctx.sampleRate, len = Math.floor(rate * seconds), p0 = Math.floor(rate * pre);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = p0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - (i - p0) / (len - p0), decay);
  }
  return buf;
}
function slopeSound() {
  if (slopeAudio) return slopeAudio;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const el = new Audio(CONFIG.slope.sound);
    const src = ctx.createMediaElementSource(el);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    const dry = ctx.createGain(), room = ctx.createGain(), hall = ctx.createGain(), master = ctx.createGain();
    const rvRoom = ctx.createConvolver(), rvHall = ctx.createConvolver();
    rvRoom.buffer = makeImpulse(ctx, 1.2, 3);         // 小空间：短
    rvHall.buffer = makeImpulse(ctx, 7, 1.6, 0.12);   // 大空间：很长、有一点延迟（远、空）
    // 回声：一下一下弹回来（延迟 + 反馈，每弹一次更闷、更小）
    const delay = ctx.createDelay(2), feedback = ctx.createGain(), echoLp = ctx.createBiquadFilter(), echo = ctx.createGain();
    delay.delayTime.value = 0.42;
    feedback.gain.value = 0.55;
    echoLp.type = "lowpass"; echoLp.frequency.value = 2200;
    src.connect(lp);
    lp.connect(dry); lp.connect(rvRoom); lp.connect(rvHall); lp.connect(delay);
    delay.connect(echoLp); echoLp.connect(feedback); feedback.connect(delay);
    echoLp.connect(echo); echoLp.connect(rvHall);          // 回声也带一点大空间的混响 → 更散
    rvRoom.connect(room); rvHall.connect(hall);
    dry.connect(master); room.connect(master); hall.connect(master); echo.connect(master);
    // 开头放得比原声还大：最后加一个"压限"，太响的时候压住，不会破音
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -6; limit.knee.value = 4; limit.ratio.value = 12;
    limit.attack.value = 0.003; limit.release.value = 0.2;
    master.connect(limit);
    limit.connect(ctx.destination);
    slopeAudio = { ctx, el, lp, dry, room, hall, echo, master };
  } catch (e) { slopeAudio = null; }
  return slopeAudio;
}
// 每一帧把声音推向这组数值（平滑过去，不会咔嗒）
function setSlopeMix(A, v) {
  const at = A.ctx.currentTime, tc = 0.08;
  A.dry.gain.setTargetAtTime(v.dry, at, tc);
  A.room.gain.setTargetAtTime(v.room, at, tc);
  A.hall.gain.setTargetAtTime(v.hall, at, tc);
  A.echo.gain.setTargetAtTime(v.echo, at, tc);
  A.lp.frequency.setTargetAtTime(v.lp, at, tc);
  A.master.gain.setTargetAtTime(v.vol, at, tc);
}

let slope = null; // { t0, car, playing, hidden, black, off }
function hideCar(car) { // Mini 藏起来（街景被盖住以后），后面被挡住的东西可以点了
  if (!car || car.gone) return;
  car.gone = true;
  car.mesh.visible = false;
  refreshMask();
}
function startSlope(car) {
  if (slope) return;
  if (!slopeImg) { hideCar(car); return; } // 图还没处理好：直接让车消失
  const c = CONFIG.slope;
  slopeScreen.style.transitionDuration = `${c.fadeIn}s`;
  slopeScreen.classList.add("on");
  velocity = pitchVelocity = 0;
  dragging = false;
  slope = { t0: now(), car };
  logSound("car");
  const A = slopeSound();
  if (A) {
    A.ctx.resume();
    A.el.currentTime = c.soundStart;
    const at = A.ctx.currentTime;
    A.master.gain.setValueAtTime(0, at);
    A.dry.gain.setValueAtTime(1, at);
    A.room.gain.setValueAtTime(0, at);
    A.hall.gain.setValueAtTime(0, at);
    A.echo.gain.setValueAtTime(0, at);
    A.lp.frequency.setValueAtTime(18000, at);
  }
}
function updateSlope(t) {
  if (!slope) return;
  const c = CONFIG.slope, s = t - slope.t0, sm = THREE.MathUtils.smoothstep;
  const tDrive = c.fadeIn, tCut = tDrive + c.drive, tBlack = tCut + c.cut, tEnd = tBlack + c.black;
  slopeScreen.style.background = pageColor(scene.background); // 跟着天气 / 时间
  const A = slopeAudio;

  // 图出现一半时开始响
  if (A && !slope.playing && s > c.fadeIn * 0.5) { slope.playing = true; A.el.play().catch(() => {}); }
  // 盖住街景以后，把停在入口的 Mini 藏起来
  if (!slope.hidden && s > c.fadeIn) { slope.hidden = true; hideCar(slope.car); }

  // 往入口推近：越来越快；入口慢慢移到屏幕中间
  const k = THREE.MathUtils.clamp((s - tDrive) / c.drive, 0, 1);
  const e = k * k, S = 1 + (c.zoom - 1) * e, m = sm(k, 0, 1);
  const H = innerHeight * c.height, W = H * (slopeImg.width / slopeImg.height);
  const ox = (c.entrance[0] - 0.5) * W, oy = (c.entrance[1] - 0.5) * H;
  const bump = Math.sin(s * 13) * 2 * k * (1 - e);   // 开的时候轻轻颠
  // 图的中心 = 屏幕中心 + 往入口那边挪；大小 = 原来的 S 倍。按屏幕的真实像素画（高清屏也清楚）
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const cw = Math.round(innerWidth * dpr), ch = Math.round(innerHeight * dpr);
  if (slopeFrame.width !== cw || slopeFrame.height !== ch) { slopeFrame.width = cw; slopeFrame.height = ch; }
  const g = slopeFrame.getContext("2d");
  g.clearRect(0, 0, cw, ch);
  g.imageSmoothingQuality = "high";
  const cx = innerWidth / 2 - S * ox * m, cy = innerHeight / 2 - S * oy * m + bump;
  g.drawImage(slopeImg, (cx - S * W / 2) * dpr, (cy - S * H / 2) * dpr, S * W * dpr, S * H * dpr);

  // 声音：一开始非常大、很近 → 推近时越来越小、越来越闷、回声越来越多 →
  //   变黑那一下原声被"切掉"，换成又大又空的回声（一下一下弹回来）→ 慢慢变小 → 最后淡掉
  if (A) {
    const s0 = c.fadeIn * 0.5;                         // 开始响的时间
    const b = sm(s, tCut, tBlack + 0.4);               // 0 = 还在开，1 = 全黑
    const pd = THREE.MathUtils.clamp((s - s0) / (tCut - s0), 0, 1);     // 开车那段走到哪了
    const pb = THREE.MathUtils.clamp((s - tBlack) / (tEnd - tBlack), 0, 1); // 黑的那段走到哪了
    const lerp = (a, z, x) => a + (z - a) * x;
    const db = lerp(lerp(c.volumeDb[0], c.volumeDb[1], pd), lerp(c.blackDb[0], c.blackDb[1], pb), b);
    const start = sm(s, s0, s0 + 0.12);                // 一下子就很大
    const end = 1 - sm(s, tEnd - c.tail, tEnd);        // 最后淡到没有
    const logLerp = (a, z, x) => Math.exp(lerp(Math.log(a), Math.log(z), x));
    setSlopeMix(A, {
      dry: (1 - 0.5 * k) * (1 - b) + 0.02 * b,        // 变黑：原声几乎切掉
      room: 0.5 * k * (1 - b) + 0.15 * b,
      hall: 0.25 * k * (1 - b) + 1.3 * b,             // 黑的时候：大空间混响
      echo: 0.25 * k * (1 - b) + 0.8 * b,             // 黑的时候：回声
      lp: lerp(logLerp(18000, 2000, pd), logLerp(2000, 900, pb), b), // 越来越闷
      vol: Math.pow(10, db / 20) * start * end,
    });
  }

  // 快到入口 → 全黑
  if (s > tCut && !slope.black) {
    slope.black = true;
    blackout.style.transitionDuration = `${c.cut}s`;
    blackout.classList.add("on");
  }
  // 黑完 → 收起坡道画面 → 亮回街上
  if (s > tEnd && !slope.off) {
    slope.off = true;
    if (A) A.el.pause();
    slopeScreen.style.transitionDuration = "0s";
    slopeScreen.classList.remove("on");
    blackout.style.transitionDuration = `${c.fadeOut}s`;
    blackout.classList.remove("on");
  }
  if (s > tEnd + c.fadeOut) slope = null;
}

// --- Staircase ---
const stepsSound = new Audio(CONFIG.stairs.sound);
stepsSound.preload = "auto";

//   cam / rx：这一段由楼梯间控制镜头的位置和低头角度（tick 里用）
const stairs = { ready: false, done: false, t0: null, cam: null, rx: 0 };
function startStairs() {
  const c = CONFIG.stairs;
  stairs.done = true;
  stairs.t0 = null;
  stairs.ended = stairs.back = stairs.black = stairs.playing = false;
  cineAction(beginStairs, c.enter + c.look + c.soundLen + c.fadeOut,
    () => (stairs.back ? [cine.from.yaw, cine.from.pitch] : [stairs.yaw, 0]));
}
function beginStairs() {
  const c = CONFIG.stairs;
  stairs.t0 = now();
  stairs.p0 = camera.position.clone();
  stairs.rx0 = camera.rotation.x;
  // 你看过去的方向（水平）：从你这里到楼中心
  const d = buildingPos.clone().sub(stairs.p0).setY(0).normalize();
  // 窗上已经钉了木板：镜头换个方向靠过去，木板不挡住往下看
  const boards = [plank, hist].filter((b) => b.mesh && b.mesh.visible).map((b) => b.ang);
  const min = THREE.MathUtils.degToRad(CONFIG.plank.stairsAway);
  for (let k = 0; k < 3 && boards.length; k++) {   // 两块木板都要避开（挪一次可能碰到另一块，多试几次）
    let a = Math.atan2(-d.z, -d.x);   // 从楼中心看，镜头在哪个方向
    for (const b of boards) {
      const diff = Math.atan2(Math.sin(a - b), Math.cos(a - b));
      if (Math.abs(diff) < min) a = b + (Math.sign(diff) || 1) * min;
    }
    d.set(-Math.cos(a), 0, -Math.sin(a));
  }
  stairs.yaw = Math.atan2(d.x, -d.z);
  while (stairs.yaw - yaw > Math.PI) stairs.yaw -= Math.PI * 2;
  while (stairs.yaw - yaw < -Math.PI) stairs.yaw += Math.PI * 2;
  // 图在楼中心的地上；镜头停在它前面 back 米、离地 height 米，低头看着图的中心
  stairs.hole = buildingPos.clone().setY(buildingPos.y + 0.02);
  stairs.pin = stairs.hole.clone().addScaledVector(d, -c.back).setY(buildingPos.y + c.height);
  stairs.rx = Math.atan2(-c.height, c.back);
  stairs.cam = stairs.p0.clone();
  // 图转到上边朝前（离你远的那边）
  stairsHole.position.copy(stairs.hole);
  stairsHole.rotation.set(0, Math.atan2(-d.x, -d.z), 0);
  stairsHole.scale.setScalar(c.width);
  stairsHole.visible = true;
  holeBody.rotation.y = 0;
  holeMat.opacity = 0;
  holeMat.color.setScalar(1);
}
function updateStairs(t) {
  if (stairs.t0 === null || stairs.ended) return;
  const c = CONFIG.stairs, s = t - stairs.t0, sm = THREE.MathUtils.smoothstep;
  const tSteps = c.enter + c.look, tBlack = tSteps + c.blackAfter, tDark = tBlack + c.fadeIn, tEnd = tSteps + c.soundLen;
  if (!stairs.back) {
    // 1. 镜头飞到楼的外墙边，同时升高、慢慢低头
    const k = sm(s, 0, c.enter);
    stairs.cam.lerpVectors(stairs.p0, stairs.pin, k);
    stairs.rxNow = stairs.rx0 + (stairs.rx - stairs.rx0) * k;
    // 2. 低头的时候，地上的图慢慢出现；变黑的时候跟着淡掉
    holeMat.opacity = sm(s, c.enter * 0.35, c.enter * 0.85) * (1 - sm(s, tBlack, tDark));
    // 3. 脚步声开始以后一起往下沉：镜头往下沉，图沉得更快、一边转、一边变暗（越沉越快）
    const k2 = THREE.MathUtils.clamp((s - tSteps) / (tDark - tSteps), 0, 1);
    const down = k2 * k2;
    stairs.cam.y -= c.camDrop * down;
    stairsHole.position.y = stairs.hole.y - c.drop * down;
    holeBody.rotation.y = THREE.MathUtils.degToRad(c.turn) * down;
    holeMat.color.setScalar(1 - c.dim * down);
  }
  // 4. 脚步声（最后 soundFade 秒淡出）
  if (s > tSteps && !stairs.playing) {
    stairs.playing = true;
    logSound("steps");
    stepsSound.currentTime = 0;
    stepsSound.volume = 1;
    stepsSound.play().catch(() => {});
  }
  if (stairs.playing) stepsSound.volume = THREE.MathUtils.clamp((tEnd - s) / c.soundFade, 0, 1);
  // 4. 变黑
  if (s > tBlack && !stairs.black) {
    stairs.black = true;
    blackout.style.transitionDuration = `${c.fadeIn}s`;
    blackout.classList.add("on");
  }
  // 5. 全黑了：圆洞消失，人回到街上原来的位置和方向（黑着，看不到）
  if (s > tDark && !stairs.back) {
    stairs.back = true;
    stairsHole.visible = false;
    stairs.cam = null;
    if (cine) { yaw = yawTarget = cine.from.yaw; pitch = pitchTarget = cine.from.pitch; }
  }
  // 6. 脚步声放完 → 亮回来
  if (s > tEnd) {
    stairs.ended = true;
    stepsSound.pause();
    blackout.style.transitionDuration = `${c.fadeOut}s`;
    blackout.classList.remove("on");
  }
}

// ======================================================
// 8g. 木板：这个地方的名字（2026-12-02）
//   碎片飞到楼 → 木板弹到眼前（刻着手写的名字）→ 全黑 + 玻璃碎掉 → 亮回来：木板钉在楼的一扇窗上 → 转回去
//   木板一直留在楼上
// ======================================================
const plank = { done: false, canvas: null, mesh: null, ang: 0, t0: null, step: 0 };

// --- 两块木板共用 ---
// 木板的图：裁掉四周空白（透明或黑色），再用 write(ctx, W, H, carve) 把字"刻"上去
//   carve(text, size, x, y) = 深色的字 + 下面一条很细的亮边，只画在木头上
async function boardCanvas(c, write) {
  const img = await loadImage(c.image);
  // 等字体的样式表载入完，再等字体本身（没网就用备用字体）
  if (document.readyState !== "complete") await new Promise((r) => addEventListener("load", r, { once: true }));
  try { await document.fonts.load(`700 120px "${c.font}"`); } catch (e) { /* 用备用字体 */ }
  const w0 = img.width, h0 = img.height;
  const src = document.createElement("canvas");
  src.width = w0; src.height = h0;
  const sx = src.getContext("2d");
  sx.drawImage(img, 0, 0);
  const d = sx.getImageData(0, 0, w0, h0), px = d.data;
  // 有没有真的透明？没有的话，黑色的底当成透明
  let hasAlpha = false;
  for (let i = 3; i < px.length; i += 4 * 97) if (px[i] < 250) { hasAlpha = true; break; }
  let x0 = w0, y0 = h0, x1 = 0, y1 = 0;
  for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) {
    const i = (y * w0 + x) * 4;
    if (!hasAlpha) px[i + 3] = THREE.MathUtils.clamp((Math.max(px[i], px[i + 1], px[i + 2]) - 12) * 8, 0, 255);
    if (px[i + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    px[i + 3] = Math.min(255, px[i + 3] * 3);   // 木头本身有点半透明 → 变实心（只留边缘的抗锯齿），后面的线不会透过来
  }
  sx.putImageData(d, 0, 0);
  // c.scale：导出用（carpark.boardImages），木头放大，字按大尺寸重新刻，字才清楚
  const k = c.scale || 1;
  const W = Math.round((x1 - x0 + 1) * k), H = Math.round((y1 - y0 + 1) * k);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, -x0 * k, -y0 * k, w0 * k, h0 * k);

  ctx.globalCompositeOperation = "source-atop";   // 只画在木头上
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const font = (size) => `700 ${size}px "${c.font}", "Segoe Print", "Bradley Hand", cursive`;
  const carve = (text, size, x, y) => {
    ctx.font = font(size);
    const off = Math.max(1.5, size * 0.025);
    ctx.filter = `blur(${(off * 0.4).toFixed(1)}px)`;
    ctx.fillStyle = "rgba(255, 228, 170, 0.30)";        // 刻痕下沿反光
    ctx.fillText(text, x, y + off);
    ctx.filter = "none";
    ctx.fillStyle = `rgba(48, 26, 8, ${c.engrave})`;     // 刻进去的深色
    ctx.fillText(text, x, y);
  };
  ctx.font = font(100);
  write(ctx, W, H, carve, font);
  return cv;
}

// 钉在楼上的那张（3D）。turn = 竖过来（横的木板放进竖的窗）
function boardMesh(cv, width, turn) {
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide });
  const w = turn ? width * (cv.width / cv.height) : width;
  const h = turn ? width : width * (cv.height / cv.width);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  // 画在楼的白线（1000）后面：它后面的线被挡住，像真的钉在外墙上
  // （楼梯间往下看的时候木板在视野上面，而且镜头会避开它 stairsAway 度，不会挡住）
  mesh.renderOrder = 1001;
  mesh.visible = false;
  mesh.userData.turn = turn;
  scene.add(mesh);
  return mesh;
}

// 选一扇窗：从 C 看过去最正对的那一扇（门上的长洞已经排除；skip = 已经钉了木板的窗）
function windowFacing(C, skip = []) {
  const r = CONFIG.buildingDiameter / 2;
  let best = 0, bestS = -Infinity;
  for (const deg of CONFIG.plank.windows) {
    const a = THREE.MathUtils.degToRad(deg);
    if (skip.some((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.05)) continue;
    const nx = Math.cos(a), nz = Math.sin(a);
    const dx = C.x - (buildingPos.x + nx * r), dz = C.z - (buildingPos.z + nz * r);
    const s = (nx * dx + nz * dz) / Math.hypot(dx, dz);
    if (s > bestS) { bestS = s; best = a; }
  }
  return best;
}
function windowCenter(ang, out) {
  const [y0, y1] = CONFIG.plank.windowY;
  const r = CONFIG.buildingDiameter / 2 + 0.06;   // 贴在外墙外面一点
  return out.set(buildingPos.x + Math.cos(ang) * r, buildingPos.y + (y0 + y1) / 2, buildingPos.z + Math.sin(ang) * r);
}
// 钉上去：正面朝外，稍微歪一点点
// 检查用（快捷键 P，以后去掉）：不放动画，直接变成"全部拼好、两块木板钉上、屋顶和楼脚下都长了青苔和草"
function showFinished() {
  carpark.revealAll();
  fragments[fragments.length - 1].start = now() - 100;   // 楼直接出现（不慢慢淡入）
  const C0 = new THREE.Vector3(0, 0, 0);                       // 按起点那边选窗、长青苔
  if (plank.mesh) { plank.done = true; plank.ang = windowFacing(C0); nailBoard(plank.mesh, plank.ang); }
  if (hist.mesh) { hist.done = true; hist.ang = windowFacing(C0, plank.mesh ? [plank.ang] : []); nailBoard(hist.mesh, hist.ang); }
  if (!growth.items.length) for (let i = 0; i < 4; i++) spawnGrowth(); // 屋顶 2 次 + 楼脚下 2 次
  for (const g of growth.items) g.start = now() - 60;          // 直接长好
}
function nailBoard(mesh, ang) {
  windowCenter(ang, mesh.position);
  mesh.rotation.set(0, 0, 0);
  mesh.rotateY(Math.atan2(Math.cos(ang), Math.sin(ang)));
  mesh.rotateZ((mesh.userData.turn ? Math.PI / 2 : 0) + (Math.random() - 0.5) * 0.06);
  mesh.visible = true;
}
// 晚上稍微压暗一点
const boardLight = (night) => THREE.MathUtils.lerp(night, 1, THREE.MathUtils.clamp(lumOfColor(skyNow) * 1.6, 0, 1));

const shatterSound = new Audio(CONFIG.plank.sound);
shatterSound.preload = "auto";
function playShatter() { shatterSound.currentTime = 0; shatterSound.play().catch(() => {}); logSound("glass"); }

// --- 第一块：名字（横的，字两行）---
const plankEl = document.createElement("canvas");
plankEl.id = "plank";
document.body.appendChild(plankEl);
// 刻好字的木板图（c = CONFIG.plank；导出时多一个 scale）
const plankBoard = (c) => boardCanvas(c, (ctx, W, H, carve) => {
  const line = (text, size, y) => {
    ctx.font = `700 ${size}px "${c.font}"`;
    const fit = Math.min(1, (W * 0.8) / ctx.measureText(text).width); // 太长就缩小
    carve(text, size * fit, W / 2, y);
  };
  line(c.title, H * 0.21, H * 0.44);
  line(c.sub, H * 0.105, H * 0.67);
});
async function buildPlank() {
  const c = CONFIG.plank;
  const cv = await plankBoard(c);
  plank.canvas = cv;
  plankEl.width = cv.width; plankEl.height = cv.height;
  plankEl.getContext("2d").drawImage(cv, 0, 0);
  plank.mesh = boardMesh(cv, c.width, true);
}
buildPlank().catch((e) => console.warn("plank:", e.message));

function startPlank() {
  if (!plank.mesh) return;   // 图还没准备好
  const c = CONFIG.plank;
  plank.done = true;
  plank.ang = windowFacing(camera.position, hist.mesh && hist.mesh.visible ? [hist.ang] : []);
  plank.t0 = null;
  plank.step = 0;
  const _pc = new THREE.Vector3();
  cineAction(() => { plank.t0 = now(); },
    c.pop + c.show + c.fadeIn + c.black + c.fadeOut + c.look,
    () => aimAt(windowCenter(plank.ang, _pc)));   // 镜头看着那扇窗
}

function updatePlank(t) {
  const lit = boardLight(CONFIG.plank.night);
  if (plank.mesh) plank.mesh.material.color.setScalar(lit);
  plankEl.style.filter = `brightness(${Math.max(lit, 0.92).toFixed(2)})`; // 眼前那张要读字，只压暗一点点
  if (plank.t0 === null) return;
  const c = CONFIG.plank, s = t - plank.t0;
  const tBlack = c.pop + c.show, tDark = tBlack + c.fadeIn, tLight = tDark + c.black;
  if (plank.step === 0) {           // 1. 弹到眼前
    plank.step = 1;
    plankEl.style.transitionDuration = `${c.pop}s`;
    plankEl.classList.add("shown");
  }
  if (plank.step === 1 && s > tBlack) {   // 2. 变黑 + 玻璃碎掉
    plank.step = 2;
    blackout.style.transitionDuration = `${c.fadeIn}s`;
    blackout.classList.add("on");
    playShatter();
  }
  if (plank.step === 2 && s > tDark) {    // 3. 全黑：眼前的木板拿走，钉到窗上
    plank.step = 3;
    plankEl.style.transitionDuration = "0s";
    plankEl.classList.remove("shown");
    nailBoard(plank.mesh, plank.ang);
  }
  if (plank.step === 3 && s > tLight) {   // 4. 亮回来（看着窗上的木板，之后镜头自己转回去）
    plank.step = 4;
    blackout.style.transitionDuration = `${c.fadeOut}s`;
    blackout.classList.remove("on");
    plank.t0 = null;
  }
}

// ======================================================
// 8h. 第二块木板：这里的历史（公交开走的时候，2026-12-02）
//   公交最后一下：碎片先不飞 → 公交开到站台停住（镜头跟着看）→ 碎片从公交飞向楼 →
//   镜头移到站台（像坐在公交里）看着楼 → 木板弹到眼前 + 牛叫 → FINISH（或等 auto 秒）→
//   全黑 + 玻璃碎掉 → 亮回来：木板钉在另一扇窗上 → 镜头移回原来的地方 → 公交接着开到路的尽头
// ======================================================
const hist = { done: false, mesh: null, ang: 0, t0: null, step: 0, cam: null, held: null, bus: null };
const histEl = document.createElement("div");
histEl.id = "history";
const histCanvas = document.createElement("canvas");
const finishBtn = document.createElement("button");
finishBtn.type = "button";
finishBtn.textContent = CONFIG.history.finish;
histEl.append(histCanvas, finishBtn);
document.body.appendChild(histEl);
finishBtn.addEventListener("click", (e) => { e.stopPropagation(); finishHistory(); });
const mooSound = new Audio(CONFIG.history.moo);
mooSound.preload = "auto";

// 刻好字的历史木板图（c = CONFIG.history；导出时多一个 scale）
const historyBoard = (c) => boardCanvas(c, (ctx, W, H, carve) => {
  // 按木板宽度自动换行，整段在木板中间
  const size = W * c.textSize, lh = size * 1.18;
  ctx.font = `700 ${size}px "${c.font}"`;
  const lines = [];
  for (const para of c.text.split("\n")) {
    let cur = "";
    for (const word of para.split(" ")) {
      const test = cur ? cur + " " + word : word;
      if (ctx.measureText(test).width > W * 0.74 && cur) { lines.push(cur); cur = word; } else cur = test;
    }
    lines.push(cur);
  }
  const top = H * 0.5 - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => carve(l, size, W / 2, top + i * lh));
});
async function buildHistory() {
  const c = CONFIG.history;
  const cv = await historyBoard(c);
  histCanvas.width = cv.width; histCanvas.height = cv.height;
  histCanvas.getContext("2d").drawImage(cv, 0, 0);
  hist.mesh = boardMesh(cv, c.width, false);
}
buildHistory().catch((e) => console.warn("history:", e.message));

// 公交这一层现在在 3D 里的哪里（车身中心）
const _hb = new THREE.Vector3();
function busPoint(Ly, out = _hb) {
  const u = (Ly.rect.u0 + Ly.rect.u1) / 2, v = (Ly.rect.v0 + Ly.rect.v1) / 2;
  return pointAt(u, v, layerDist(Ly, v), out);
}

// 公交停在站台（updateMoving 里，等镜头看完车停住以后调用）
function startHistory(Ly) {
  const c = CONFIG.history;
  hist.bus = Ly;
  if (!hist.mesh || hist.done) { resumeBus(); return; }
  hist.done = true;
  // 1. 留着的碎片从公交飞向楼（镜头跟着看）
  if (hist.held) { launchFragment(hist.held, busPoint(Ly).clone()); hist.held = null; }
  // 2. 镜头要移到的地方：站台（公交停的地方）往上 height 米，再往楼那边挪 toward 米
  const p = busPoint(Ly).clone();
  p.y = -CONFIG.eyeHeight + c.height;
  const dir = buildingPos.clone().sub(p).setY(0).normalize();
  p.addScaledVector(dir, c.toward);
  hist.pView = p;
  hist.ang = windowFacing(p, plank.mesh && plank.mesh.visible ? [plank.ang] : []);
  hist.t0 = null;
  hist.step = 0;
  const _pc = new THREE.Vector3();
  cineAction(() => { hist.t0 = now(); hist.p0 = camera.position.clone(); hist.cam = hist.p0.clone(); },
    c.auto + 60, // 先给一个很长的时间；点 FINISH 以后再改成真正剩下的时间
    () => aimAt(hist.cam && hist.step < 6
      ? _pc.set(buildingPos.x, buildingPos.y + c.aimY, buildingPos.z)   // 在站台：看楼（低一点，地上也看得到）
      : windowCenter(hist.ang, _pc)));
  hist.cineStep = cine.steps[cine.steps.length - 2];
}

// 点 FINISH（或者等太久自动）→ 开始黑屏
function finishHistory() {
  if (hist.step !== 2) return;
  const c = CONFIG.history;
  hist.step = 3;
  hist.tf = now();
  finishBtn.blur();
  blackout.style.transitionDuration = `${c.fadeIn}s`;
  blackout.classList.add("on");
  playShatter();
  // 这一段镜头动作还要多久：变黑 + 黑 + 亮回来 + 看一下 + 移回去
  if (cine && hist.cineStep) hist.cineStep.dur = (hist.tf - cine.t0) + c.fadeIn + c.black + c.fadeOut + c.look + c.move + 0.2;
}

function resumeBus() {
  const Ly = hist.bus;
  if (Ly && Ly.leaving && Ly.leaving.resumed == null) Ly.leaving.resumed = now();
}

function updateHistory(t) {
  const lit = boardLight(CONFIG.history.night);
  if (hist.mesh) hist.mesh.material.color.setScalar(lit);
  histCanvas.style.filter = `brightness(${Math.max(lit, 0.92).toFixed(2)})`; // 眼前那张要读字，只压暗一点点
  if (hist.t0 === null) return;
  const c = CONFIG.history, s = t - hist.t0, sm = THREE.MathUtils.smoothstep;
  // 镜头移过去（前 move 秒）；最后移回来
  if (hist.step < 5) hist.cam.lerpVectors(hist.p0, hist.pView, sm(s, 0, c.move));
  if (hist.step === 0) hist.step = 1;
  if (hist.step === 1 && s > c.move) {           // 到了：木板弹到眼前 + 牛叫
    hist.step = 2;
    hist.ts = t;
    histEl.style.transitionDuration = `${c.pop}s`;
    histEl.classList.add("shown");
    mooSound.currentTime = 0;
    mooSound.play().catch(() => {});
  }
  if (hist.step === 2 && t - hist.ts > c.auto) finishHistory(); // 太久没点：自动继续
  if (hist.step === 3 && t - hist.tf > c.fadeIn) {               // 全黑：钉到窗上
    hist.step = 4;
    histEl.style.transitionDuration = "0s";
    histEl.classList.remove("shown");
    nailBoard(hist.mesh, hist.ang);
  }
  if (hist.step === 4 && t - hist.tf > c.fadeIn + c.black) {     // 亮回来，看着窗上的木板
    hist.step = 5;
    blackout.style.transitionDuration = `${c.fadeOut}s`;
    blackout.classList.remove("on");
  }
  if (hist.step === 5) {                                         // 看一下，然后移回原来的地方
    const k = sm(t - hist.tf, c.fadeIn + c.black + c.fadeOut + c.look, c.fadeIn + c.black + c.fadeOut + c.look + c.move);
    hist.cam.lerpVectors(hist.pView, hist.p0, k);
    if (k >= 1) {
      hist.step = 6;
      hist.cam = null;
      hist.t0 = null;
      afterCine(resumeBus);   // 镜头转回去以后，公交接着开到路的尽头
    }
  }
}

// FINISH 按钮在不在 (x, y)（手指光标用）
function overFinish(x, y) {
  if (hist.step !== 2) return false;
  const r = finishBtn.getBoundingClientRect();
  return x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 12 && y <= r.bottom + 12;
}

// ======================================================
// 8i. 青苔和草（点水坑，2026-12-02）
//   每有效点一下水坑：碎片飞到楼 → 镜头看着楼 → 屋顶的瓦上慢慢长出几块青苔、楼脚下长出几丛草 / 青苔
//   一直留着；越点越多（但每次只一点点）
// ======================================================
const mossSprites = [];   // 从用户的图里切出来的：{ tex, aspect, kind: "moss" | "grass" }
loadImage(CONFIG.moss.image).then((img) => {
  const w = img.width, h = img.height;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, w, h), px = d.data;
  // 有没有真的透明？没有的话，白底 → 透明（越白越透明）
  let hasAlpha = false;
  for (let i = 3; i < px.length; i += 4 * 97) if (px[i] < 250) { hasAlpha = true; break; }
  if (!hasAlpha) for (let i = 0; i < px.length; i += 4) {
    px[i + 3] = THREE.MathUtils.clamp((255 - Math.min(px[i], px[i + 1], px[i + 2]) - 12) * 4, 0, 255);
  }
  ctx.putImageData(d, 0, 0);
  // 按"哪几列有东西"切开：中间空 gap 列以上 = 下一块
  const col = new Uint8Array(w);
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y += 2) if (px[(y * w + x) * 4 + 3] > 40) { col[x] = 1; break; }
  const runs = [];
  for (let x = 0, s = -1, gap = 0; x <= w; x++) {
    if (x < w && col[x]) { if (s < 0) s = x; gap = 0; }
    else if (s >= 0 && (++gap > 25 || x === w)) { runs.push([s, x - gap]); s = -1; gap = 0; }
  }
  runs.filter(([a, b]) => b - a > 30).forEach(([x0, x1], i) => {
    let y0 = h, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = x0; x <= x1; x += 2) if (px[(y * w + x) * 4 + 3] > 40) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const cw = x1 - x0 + 9, ch = y1 - y0 + 9;
    const cc = document.createElement("canvas");
    cc.width = cw; cc.height = ch;
    cc.getContext("2d").drawImage(c, -x0 + 4, -y0 + 4);
    const tex = new THREE.CanvasTexture(cc);
    tex.colorSpace = THREE.SRGBColorSpace;
    mossSprites.push({ tex, aspect: ch / cw, kind: i === 0 ? "moss" : "grass" }); // 最左边那块是青苔，其他是草
  });
}).catch((e) => console.warn("moss:", e.message));

const growth = { items: [], focus: new THREE.Vector3() };
const _gr = new THREE.Raycaster();
// 楼表面上的一点：绕楼角度 t、离地 h 米，从外面水平往里打射线（屋顶是斜的，会打在斜面上）
function surfaceAt(t, h) {
  const dir = new THREE.Vector3(-Math.cos(t), 0, -Math.sin(t));
  const o = new THREE.Vector3(buildingPos.x + Math.cos(t) * 18, buildingPos.y + h, buildingPos.z + Math.sin(t) * 18);
  _gr.set(o, dir);
  const hit = _gr.intersectObjects(buildingMeshes, false)[0];
  if (!hit) return null;
  const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  if (n.dot(dir) > 0) n.negate();     // 朝外
  return { p: hit.point, n };
}

function addGrowth(kind, t, h, size) {
  const list = mossSprites.filter((s) => s.kind === kind);
  if (!list.length || !buildingMeshes.length) return null;
  const s = list[Math.floor(Math.random() * list.length)];
  const hit = surfaceAt(t, h);
  if (!hit) return null;
  const onRoof = h > 5;
  const geo = new THREE.PlaneGeometry(size, size * s.aspect);
  if (!onRoof) geo.translate(0, (size * s.aspect) / 2, 0);   // 楼脚下：从底边往上长
  const mat = new THREE.MeshBasicMaterial({ map: s.tex, transparent: true, alphaTest: 0.08, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1001;   // 和木板一样：压在楼的白线上
  if (onRoof) {
    // 长在屋檐上；从街上往上看斜面几乎是侧着的 → 长出来的时候正对着你（之后固定不动），像趴在屋檐上
    mesh.position.copy(hit.p).addScaledVector(hit.n, 0.3);
    mesh.lookAt(camera.position);
  } else {
    // 立在楼脚下的地上，朝外
    const out = new THREE.Vector3(hit.n.x, 0, hit.n.z).normalize();
    mesh.position.copy(hit.p).addScaledVector(out, 0.15);
    mesh.position.y = buildingPos.y;
    mesh.lookAt(mesh.position.clone().add(out));
    mesh.rotateZ((Math.random() - 0.5) * 0.25);
  }
  if (Math.random() < 0.5) mesh.scale.x = -1;   // 一半左右翻一下，看起来不重复
  mesh.userData.flip = mesh.scale.x;
  mesh.scale.set(0.001, 0.001, 1);
  scene.add(mesh);
  return mesh;
}

// 一次：屋顶几块青苔 + 楼脚下几丛草 / 青苔，都在你看得到的这一边
function spawnGrowth() {
  const c = CONFIG.moss, C = camera.position;
  const a0 = Math.atan2(C.z - buildingPos.z, C.x - buildingPos.x);
  const spread = THREE.MathUtils.degToRad(c.spread);
  const rnd = (a, b) => a + Math.random() * (b - a);
  // 从街上看，屋顶和楼脚下不会同时在画面里 → 轮流：这一下长在屋顶，下一下长在楼脚下
  const plan = [];
  growth.turn = (growth.turn || 0) + 1;
  if (growth.turn % 2) for (let i = 0; i < c.roof; i++) plan.push(["moss", rnd(...c.roofY), rnd(...c.roofSize)]);
  else {
    for (let i = 0; i < c.grass; i++) plan.push(["grass", 0.6, rnd(...c.grassSize)]);
    for (let i = 0; i < c.baseMoss; i++) plan.push(["moss", 0.6, rnd(...c.baseMossSize)]);
  }
  const start = now();
  growth.focus.set(0, 0, 0);
  let n = 0;
  plan.forEach(([kind, h, size], i) => {
    const mesh = addGrowth(kind, a0 + rnd(-spread, spread), h, size);
    if (!mesh) return;
    growth.items.push({ mesh, start: start + 0.3 + i * c.stagger, grass: kind === "grass" });
    growth.focus.add(mesh.position); n++;
  });
  if (n) growth.focus.multiplyScalar(1 / n);
  else growth.focus.copy(buildingPos).setY(buildingPos.y + 10);
}

function updateGrowth(t) {
  const lit = boardLight(CONFIG.moss.night), dur = CONFIG.moss.grow;
  for (const g of growth.items) {
    g.mesh.material.color.setScalar(lit);
    const k = THREE.MathUtils.clamp((t - g.start) / dur, 0, 1);
    if (k <= 0 || g.grown) continue;
    const e = k * k * (3 - 2 * k), f = g.mesh.userData.flip;
    // 草：从下往上长（先窄后宽）；青苔：慢慢铺开，最后轻轻弹一下
    if (g.grass) g.mesh.scale.set(f * (0.5 + 0.5 * e), Math.max(0.001, e), 1);
    else { const s = Math.max(0.001, e * (1 + 0.12 * Math.sin(k * Math.PI))); g.mesh.scale.set(f * s, s, 1); }
    if (k >= 1) g.grown = true;
  }
}

// ======================================================
// 8j. 路灯的线索：地下冒上来的光（2026-12-02）
//   有效点到第 after 下路灯：碎片飞到楼 → 楼脚下、地底下冒出偏暖的白炽灯光（看不到光源）→ 闪几下 → 灭掉 → 转回去
//   只一次
// ======================================================
const glow = { count: 0, done: false, t0: null, k: 0 };
const glowColor = new THREE.Color(CONFIG.glow.color); // sRGB（shader 直接输出）
const _gs = glowColor.clone().convertLinearToSRGB(); // shader 直接输出屏幕颜色
const glowUniforms = { k: { value: 0 }, time: { value: 0 }, lift: { value: 0 }, color: { value: new THREE.Vector3(_gs.r, _gs.g, _gs.b) } };
const glowGroup = new THREE.Group();
// 光从楼的里面发出来（看不到光源），从窗洞、门洞往外透：
//   ① 每个洞里一块发亮的"窗"（下面更亮）② 洞外面一圈柔和的散光 ③ 楼的内壁淡淡地被照亮 ④ 楼里的地面（不超出楼）
//   lift = 光从底部往上蔓延到多高（米）：门洞先亮，上面的窗后亮
{
  const g = CONFIG.glow, R = CONFIG.buildingDiameter / 2;
  const glowMat = (body) => new THREE.ShaderMaterial({
    uniforms: glowUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; varying float vY;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y - (${buildingPos.y.toFixed(3)});
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float k; uniform float time; uniform float lift; uniform vec3 color; varying vec2 vUv; varying float vY;
      void main(){
        float up = 1.0 - smoothstep(lift - 3.0, lift, vY);   // 还没蔓延到的高度不亮
        float a = 0.0;
        ${body}
        gl_FragColor = vec4(color, k * up * a);
      }`,
  });
  const fillMat = glowMat(`a = (0.55 + 0.45 * (1.0 - vUv.y)) * ${g.fill.toFixed(2)};`);
  const haloMat = glowMat(`vec2 d = (vUv - 0.5) * 2.0; a = pow(max(0.0, 1.0 - length(d)), 2.0) * ${g.halo.toFixed(2)};`);
  const innerMat = glowMat(`a = pow(max(0.0, 1.0 - vY / ${g.height.toFixed(1)}), 1.6) * ${g.inner.toFixed(2)};`);
  const floorMat = glowMat(`a = pow(max(0.0, 1.0 - length(vUv - 0.5) * 2.0), 1.4) * ${g.floor.toFixed(2)};`);

  const add = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = order; glowGroup.add(m); return m; };
  // 一个洞：角度 deg、宽（度）、上下（离地米）
  const opening = (deg, wDeg, y0, y1) => {
    const a = THREE.MathUtils.degToRad(deg);
    const w = 2 * R * Math.sin(THREE.MathUtils.degToRad(wDeg) / 2), h = y1 - y0;
    const place = (m, r) => {
      m.position.set(Math.cos(a) * r, (y0 + y1) / 2, Math.sin(a) * r);
      m.rotation.set(0, Math.atan2(Math.cos(a), Math.sin(a)), 0);   // 正面朝外
    };
    place(add(new THREE.PlaneGeometry(w, h), fillMat, 999), R - 0.1);               // 洞里发亮（在楼的白线下面）
    place(add(new THREE.PlaneGeometry(w * 2.4, h * 1.6), haloMat, 1002), R + 0.4);  // 洞外的散光
  };
  for (const deg of CONFIG.plank.windows) opening(deg, 12, ...CONFIG.plank.windowY);     // 一圈落地窗（每 12° 一块）
  for (const deg of g.doors) {                                                         // 门：上下都是长洞
    opening(deg, 12, ...CONFIG.plank.windowY);
    opening(deg, 12, ...g.doorY);
  }
  add(new THREE.CylinderGeometry(R - 0.3, R - 0.3, g.height, 72, 1, true).translate(0, g.height / 2, 0), innerMat, 998); // 内壁
  add(new THREE.PlaneGeometry(2 * (R - 0.3), 2 * (R - 0.3)).rotateX(-Math.PI / 2).translate(0, 0.05, 0), floorMat, 998); // 楼里的地面
  glowGroup.visible = false;
  scene.add(glowGroup);
}

function startGlow() {
  const g = CONFIG.glow;
  glow.done = true;
  const _ga = new THREE.Vector3();
  cineAction(() => { glow.t0 = now(); glowGroup.position.copy(buildingPos); glowGroup.visible = true; },
    g.rise + g.flicker + g.fade + 0.4,
    () => aimAt(_ga.copy(buildingPos).setY(buildingPos.y + g.lookY)));
}

// 亮度：慢慢亮起来 → 闪（像接触不良的白炽灯）→ 越闪越厉害 → 灭
const hash = (n) => { const s = Math.sin(n * 91.345) * 43758.5453; return s - Math.floor(s); };
function updateGlow(t) {
  if (glow.t0 === null) { glow.k = 0; return; }
  const g = CONFIG.glow, s = t - glow.t0;
  let k;
  if (s < g.rise) k = THREE.MathUtils.smoothstep(s, 0, g.rise) * (hash(Math.floor(s * 18)) < 0.3 ? 0.3 : 1);
  else if (s < g.rise + g.flicker) k = hash(Math.floor(s * 14) + 7) < 0.22 ? 0.12 + 0.3 * hash(s * 3) : 0.85 + 0.15 * Math.sin(s * 40);
  else {
    const f = (s - g.rise - g.flicker) / g.fade;   // 最后：越闪越多，然后灭
    k = f >= 1 ? 0 : (hash(Math.floor(s * 20) + 3) < 0.25 + f * 0.6 ? 0.05 : 1 - f);
  }
  glow.k = k;
  glowUniforms.k.value = k;
  glowUniforms.lift.value = THREE.MathUtils.smoothstep(s, 0, g.rise * 1.3) * (g.height + 4); // 从底下往上蔓延
  glowUniforms.time.value = s;
  if (s > g.rise + g.flicker + g.fade) { glow.t0 = null; glow.k = 0; glowGroup.visible = false; }
}

// ======================================================
// 8k. 背景音（2026-12-02）：很小声，像游戏的背景音
//   街道（用户的录音，一直循环）+ 风（自己做的噪声，跟天气）+ 雨（下雨时）+ 路灯冒光时一点电流嗡嗡声
//   坡道、楼梯间、黑屏、月亮之旅的时候压低
// ======================================================
let amb = null;
function startAmbience() {
  if (amb) return;
  try {
    const c = CONFIG.ambience;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const gain = () => { const g = ctx.createGain(); g.gain.value = 0; g.connect(master); return g; };

    // 街道录音
    const el = new Audio(c.street);
    el.loop = true;
    const gStreet = gain();
    ctx.createMediaElementSource(el).connect(gStreet);
    el.play().catch(() => {});

    // 白噪声（风、雨共用）
    const buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 4); return s; };

    // 风：低沉的噪声，频率慢慢起伏（一阵一阵）
    const windLp = ctx.createBiquadFilter();
    windLp.type = "lowpass"; windLp.frequency.value = 400; windLp.Q.value = 0.8;
    const gWind = gain();
    noise().connect(windLp).connect(gWind);

    // 雨：用户的雨声录音（2026-12-02 换掉原来自己做的噪声），一直循环，不下雨时音量是 0
    const rainEl = new Audio(c.rainSound);
    rainEl.loop = true;
    const gRain = gain();
    ctx.createMediaElementSource(rainEl).connect(gRain);
    rainEl.play().catch(() => {});

    // 路灯冒光时的电流声（白炽灯 100 Hz 嗡嗡）
    const hum = ctx.createOscillator();
    hum.type = "sawtooth"; hum.frequency.value = 100;
    const humLp = ctx.createBiquadFilter();
    humLp.type = "lowpass"; humLp.frequency.value = 450;
    const gHum = gain();
    hum.connect(humLp).connect(gHum);
    hum.start();

    amb = { ctx, el, master, gStreet, gWind, gRain, gHum, windLp, t: 0 };
  } catch (e) { console.warn("ambience:", e.message); }
}

function updateAmbience(dt) {
  if (!amb) return;
  const c = CONFIG.ambience, A = amb, T = A.ctx.currentTime;
  A.t += dt;
  // 黑屏、坡道、楼梯间、月亮之旅：压低
  const busy = slope || stairs.cam || stairs.black && !stairs.ended || blackout.classList.contains("on") || trip.phase;
  const set = (g, v, tc = 0.8) => g.gain.setTargetAtTime(v, T, tc);
  set(A.master, c.volume * (busy ? c.duck : 1), 0.4);
  set(A.gStreet, c.streetVol);
  // 风：按天气（晴 / 阴 / 潮湿 / 雨），晚上稍微大一点；一阵一阵
  const w = env.w || {};
  const kind = env.rain > 0 ? "rain" : (w.humidity >= 85 ? "humid" : (w.code ?? 3) <= 1 ? "sunny" : "cloudy");
  const gust = 0.65 + 0.35 * Math.sin(A.t * 0.23) * Math.sin(A.t * 0.071 + 1.3);
  set(A.gWind, (c.wind[kind] + c.wind.night * env.lit) * gust, 1.5);
  A.windLp.frequency.setTargetAtTime(300 + 350 * gust, T, 1.5);
  set(A.gRain, env.rain > 0 ? c.rain * (0.5 + 0.5 * env.rain) : 0, 2);
  set(A.gHum, glow.k * c.hum, 0.03);
}

// ======================================================
// 8l. 电梯（楼拼到 60% 以后，2026-12-02）
//   碎片飞到楼 → 镜头看着楼 → 电梯门（黑框）出现在眼前，楼层 G，电梯的声音开始（开门声）→
//   楼层往下跳 -1 → -2 → -3（越跳越快，跟着声音的时间）→ 全黑（电梯在往下走，很安静）→
//   黑里过一会儿听到关门声 → 声音放完亮回来 → 转回去。整局只一次
// ======================================================
const lift = { done: false, t0: null, step: 0, img: null, floor: 0 };
const liftEl = document.createElement("div");
liftEl.id = "lift";
const liftCanvas = document.createElement("canvas");
liftEl.appendChild(liftCanvas);
document.body.appendChild(liftEl);
const liftSound = new Audio(CONFIG.lift.sound);
liftSound.preload = "auto";
liftSound.preservesPitch = false;   // 加速的时候音调也跟着高一点（像电梯越走越快）

// 电梯图：白底 → 透明（透出背景色），只留电梯本身和按钮板
loadImage(CONFIG.lift.image).then((img) => {
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const lo = Math.min(px[i], px[i + 1], px[i + 2]);
    px[i + 3] = Math.min(px[i + 3], THREE.MathUtils.clamp((250 - lo) * 12, 0, 255)); // 越接近白越透明（边缘柔一点）
  }
  ctx.putImageData(d, 0, 0);
  lift.img = c;
  drawLift(0);
}).catch((e) => console.warn("lift:", e.message));

// 画电梯图 + 按钮板上的楼层（先用按钮板的灰色盖住原来写的 G，再写新的）
function drawLift(i) {
  const img = lift.img;
  if (!img) return;
  const c = CONFIG.lift, W = img.width, H = img.height;
  liftCanvas.width = W; liftCanvas.height = H;
  const ctx = liftCanvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const [x0, y0, x1, y1] = c.panel;
  const px = (x0 + x1) / 2 * W, py = y0 * H + (y1 - y0) * H * 0.3;   // "G" 在按钮板上面三分之一
  const p = ctx.getImageData(Math.round((x0 + (x1 - x0) * 0.2) * W), Math.round((y0 + (y1 - y0) * 0.12) * H), 1, 1).data; // 按钮板的灰色
  ctx.fillStyle = `rgb(${p[0]},${p[1]},${p[2]})`;
  ctx.fillRect((x0 + 0.006) * W, (y0 + 0.03) * H, (x1 - x0 - 0.012) * W, (y1 - y0) * H * 0.45);
  ctx.fillStyle = "#4a4a4a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${Math.round((x1 - x0) * W * 0.62)}px "${CONFIG.plank.font}", "Segoe Print", cursive`;
  ctx.fillText(c.floors[i], px, py);
}

const liftAvgRate = () => (CONFIG.lift.rate[0] + CONFIG.lift.rate[1]) / 2;
function startLift() {
  const c = CONFIG.lift;
  if (!lift.img || lift.done) return;
  lift.done = true;
  logSound("lift");
  lift.t0 = null;
  lift.step = 0;
  lift.floor = 0;
  drawLift(0);
  const _la = new THREE.Vector3();
  cineAction(() => { lift.t0 = now(); },
    c.pop + c.blackAt + (c.closeTo - c.closeFrom) + c.fadeOut + 2,  // 先给够时间；关门声放完再改成真正剩下的
    () => aimAt(_la.copy(buildingPos).setY(buildingPos.y + 6)));
  lift.cineStep = cine.steps[cine.steps.length - 2];
}

// 声音放到第几秒（声音的时间）：放不出来（被浏览器挡住）的时候按时间估算，画面照样走
function liftClock(t) {
  if (!liftSound.paused && liftSound.currentTime > 0) return liftSound.currentTime;
  return (t - lift.ts) * liftAvgRate();
}

function updateLift(t) {
  liftEl.style.backgroundColor = pageColor(scene.background);   // 图外面 = 背景色
  if (lift.t0 === null) return;
  const c = CONFIG.lift, s = t - lift.t0;
  if (lift.step === 0) {                         // 1. 电梯门出现在眼前（G）
    lift.step = 1;
    liftEl.style.transitionDuration = `${c.pop}s`;
    liftEl.classList.add("shown");
  }
  if (lift.step === 1 && s > c.pop) {            // 2. 出现以后，电梯的声音开始（开门声）
    lift.step = 2;
    lift.ts = t;
    liftSound.currentTime = 0;
    liftSound.playbackRate = c.rate[0];
    liftSound.play().catch(() => {});
  }
  if (lift.step >= 2 && lift.step < 5) {
    const a = liftClock(t);
    // 一点点加速（按整段大约的时间）
    const total = c.blackAt + (c.closeTo - c.closeFrom);
    liftSound.playbackRate = c.rate[0] + (c.rate[1] - c.rate[0]) * THREE.MathUtils.clamp((t - lift.ts) / total, 0, 1);
    // 3. 楼层往下跳
    if (lift.step === 2) {
      let i = 0;
      c.floorsAt.forEach((at, k) => { if (a >= at) i = k; });
      if (i !== lift.floor) { lift.floor = i; drawLift(i); }
    }
    // 4. 变黑：一黑就直接跳到关门声
    if (lift.step === 2 && a >= c.blackAt) {
      lift.step = 3;
      lift.tb = t;
      blackout.style.transitionDuration = `${c.fadeIn}s`;
      blackout.classList.add("on");
      try { liftSound.currentTime = c.closeFrom; } catch (e) { /* 还没载入 */ }
    }
    if (lift.step === 3 && t - lift.tb > c.fadeIn) { lift.step = 4; liftEl.style.transitionDuration = "0s"; liftEl.classList.remove("shown"); }
    // 5. 关门声放完 → 亮回来
    const closed = liftSound.currentTime >= c.closeTo || liftSound.ended || t - lift.tb > (c.closeTo - c.closeFrom) / c.rate[0] + 0.3;
    if (lift.step === 4 && closed) {
      lift.step = 5;
      liftSound.pause();
      blackout.style.transitionDuration = `${c.fadeOut}s`;
      blackout.classList.remove("on");
      lift.t0 = null;
      if (cine && lift.cineStep) lift.cineStep.dur = (t - cine.t0) + c.fadeOut + 0.1; // 镜头这一段还剩：亮回来
    }
  }
}

function updateFragments(t) {
  const ease = (x) => 1 - Math.pow(1 - x, 3);
  fragments.forEach((f) => {
    // 大结局的倒放：沿原来的路线飞回去（f.rw = 开始飞回去的时间）
    const k = f.rw !== undefined ? 1 - THREE.MathUtils.clamp((t - f.rw) / CONFIG.ending.rewindEach, 0, 1) : Math.min(1, (t - f.start) / CONFIG.revealTime);
    // 飞回到玻璃里了：那块玻璃重新亮起来（拼完时玻璃是灰的）
    if (f.rw !== undefined && k <= 0 && !f.home) {
      f.home = true;
      for (const m of mirrors) if (m.pos && m.pos.distanceTo(f.from) < 1) { m.relit = true; m.flash = 1; }
    }
    const e = ease(k);
    if (f.ctrl) {
      // 沿弧线飞（二次贝塞尔：from → ctrl → to）
      const a = (1 - e) * (1 - e), b = 2 * (1 - e) * e, c = e * e;
      f.obj.position.set(
        f.from.x * a + f.ctrl.x * b + f.to.x * c,
        f.from.y * a + f.ctrl.y * b + f.to.y * c,
        f.from.z * a + f.ctrl.z * b + f.to.z * c);
    } else {
      f.obj.position.lerpVectors(f.from, f.to, e);
    }
    f.obj.scale.setScalar(0.05 + 0.95 * e);
    f.mat.opacity = Math.min(1, k * 1.5);
  });
}

// 鼠标下面是不是玻璃
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
function glassUnder(e) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  // 站着的镜子（窗、车玻璃、路灯、手机）
  const standing = mirrors.filter((m) => !m.ground && !m.gone && !m.off);
  for (const hit of raycaster.intersectObjects(standing.map((m) => m.mesh))) {
    const m = standing.find((x) => x.mesh === hit.object);
    if (onGlass(m, hit.point)) return m;
  }
  // 地上的镜子（水坑）：打到地面（考虑防滑）再查
  const p = groundHit(camera.position, raycaster.ray.direction);
  if (p) for (const m of mirrors) if (m.ground && !m.gone && !m.off && onGlass(m, p)) return m;
  return null;
}

// 能走到的范围：往前 forward 米、左右 side 米、往后 back 米（z 往前为负）
function clampWalk(p) {
  const w = CONFIG.walk;
  p.x = THREE.MathUtils.clamp(p.x, -w.side, w.side);
  p.z = THREE.MathUtils.clamp(p.z, -w.forward, w.back);
  p.y = 0;
  return p;
}

// 检查用：在能走到的范围里每隔 step 米站一下，看每面镜子一共能找到多少条边
// （不会真的取出碎片，只是算一算）
function coverage(step = 2, only = null) {
  if (!edges) return "not loaded";
  const w = CONFIG.walk;
  const total = edgeFound.length;
  const any = new Uint8Array(total);
  const still = new Uint8Array(total); // 只算不动的点
  const result = {};
  const C = new THREE.Vector3();
  for (const m of mirrors) {
    if ((only && m.name !== only) || m.gone || m.off) continue;
    const moving = CONFIG.mirrors.find((c) => c.name === m.name).moving;
    const mine = new Uint8Array(total);
    for (let x = -w.side; x <= w.side + 1e-6; x += step) {
      for (let z = -w.forward; z <= w.back + 1e-6; z += step) {
        C.set(x, 0, z);
        if (_t.subVectors(m.pos, C).dot(m.normal) > 0) continue; // 在镜子背面
        for (let i = 0; i < total; i++) if (!mine[i] && edgeSeen(m, i, C)) mine[i] = any[i] = 1;
      }
    }
    if (!moving) for (let i = 0; i < total; i++) if (mine[i]) still[i] = 1;
    // 站在起点时能看到几条（应该是 0：起点时玻璃是空的）
    let atStart = 0;
    for (let i = 0; i < total; i++) if (edgeSeen(m, i, C.set(0, 0, 0))) atStart++;
    result[m.name] = `${Math.round((mine.reduce((a, b) => a + b, 0) / total) * 100)}% (at start: ${atStart})`;
  }
  const pct = (a) => `${Math.round((a.reduce((s, b) => s + b, 0) / total) * 100)}%`;
  result.still = pct(still); // 不动点合起来（目标 60–80%）
  result.all = pct(any);     // 全部合起来
  return result;
}

// ======================================================
// 8c. 天气 + 时间（第 11 步）
//     真实：Open-Meteo 的 Kingston 天气 + 日出日落，时间用伦敦时间
//     模拟：右上角 SIMULATE，自己拖时间、选天气
// ======================================================
const env = {
  mode: "nightDry",     // 用哪一套 sweet spot：dayDry / nightDry / dayWet / nightWet
  puddles: "none",      // 水坑：full / small / none
  rain: 0,              // 雨有多大（0 = 没下雨，1 = 大雨）
  lit: 1,               // 路灯亮了多少（0 = 白天，1 = 晚上）
  minutes: 0,           // 现在几点（一天里的第几分钟）
  sunrise: 7 * 60 + 40, sunset: 15 * 60 + 58, // 拿到数据之前先用 11 月底的伦敦
  label: "", humidity: null,
  sim: false, simMinutes: 12 * 60, simWeather: "cloudy", playing: false,
  real: null,           // 拿到的真实天气 { code, humidity, precip, recent }
};
const SIM_WEATHER = {   // 模拟的 4 种天气 = 假装 Open-Meteo 给了这些数
  sunny:  { code: 0,  humidity: 60, precip: 0,   recent: 0 },
  cloudy: { code: 3,  humidity: 72, precip: 0,   recent: 0 },
  humid:  { code: 3,  humidity: 92, precip: 0,   recent: 0 },
  rain:   { code: 63, humidity: 96, precip: 2.5, recent: 3 },
};
const sky = Object.fromEntries(Object.entries(CONFIG.env.sky).map(([k, v]) => [k, new THREE.Color(v)]));
const skyNow = new THREE.Color();
const glassColor = new THREE.Color(CONFIG.glass);
const WHITE = new THREE.Color(1, 1, 1), BLACK = new THREE.Color(0, 0, 0);
// 颜色看起来有多亮（0 = 黑，1 = 白；按屏幕上看到的 sRGB 算）
const lumOfColor = (c) => { const s = c.clone().convertLinearToSRGB(); return 0.299 * s.r + 0.587 * s.g + 0.114 * s.b; };

// Open-Meteo 的天气代码 → 一个英文词
function weatherWord(code) {
  if (code <= 1) return "CLEAR";
  if (code === 2) return "PARTLY CLOUDY";
  if (code === 3) return "OVERCAST";
  if (code === 45 || code === 48) return "FOG";
  if (code >= 51 && code <= 57) return "DRIZZLE";
  if (code >= 61 && code <= 67) return "RAIN";
  if (code >= 71 && code <= 77) return "SNOW";
  if (code >= 80 && code <= 82) return "SHOWERS";
  if (code >= 85 && code <= 86) return "SNOW SHOWERS";
  return "THUNDER";
}

async function fetchWeather() {
  const e = CONFIG.env;
  const url = "https://api.open-meteo.com/v1/forecast" +
    `?latitude=${e.lat}&longitude=${e.lon}&timezone=${encodeURIComponent(e.timeZone)}` +
    "&current=relative_humidity_2m,precipitation,weather_code" +
    "&hourly=precipitation&daily=sunrise,sunset&past_days=1&forecast_days=1";
  try {
    const d = await (await fetch(url)).json();
    const now = d.current.time;                       // 例如 "2026-11-26T21:15"（伦敦时间）
    const nowMs = Date.parse(now + "Z");
    let recent = 0;                                   // 最近几小时下了多少雨
    d.hourly.time.forEach((t, i) => {
      const age = (nowMs - Date.parse(t + "Z")) / 3600000;
      if (age >= 0 && age < e.rainHours) recent += d.hourly.precipitation[i] || 0;
    });
    const today = d.daily.time.indexOf(now.slice(0, 10));
    const toMin = (s) => +s.slice(11, 13) * 60 + +s.slice(14, 16);
    if (today >= 0) { env.sunrise = toMin(d.daily.sunrise[today]); env.sunset = toMin(d.daily.sunset[today]); }
    env.real = { code: d.current.weather_code, humidity: d.current.relative_humidity_2m, precip: d.current.precipitation, recent };
  } catch (err) {
    console.warn("weather unavailable", err); // 拿不到：当作干燥
  }
}
fetchWeather();
setInterval(fetchWeather, CONFIG.env.refresh * 60000);

// 伦敦现在几点（一天里的第几分钟）
// 🪧 路牌最上面一格：地点 + 坐标 / 此刻的时间 + 天气（跟着 SIMULATE）
function boardTop() {
  const B = CONFIG.board, m = Math.floor(env.minutes ?? londonMinutes());
  const time = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return `${B.place}&nbsp;&nbsp;${B.coords}<br>${env.sim ? "SIMULATED " : ""}${time} · ${env.label || ""}`;
}

// （旧）开场第一页的第二句：此刻的时间 + 天气；现在不用了（时间天气在路牌上），留着
function nowLine() {
  const m = Math.floor(env.minutes ?? londonMinutes());
  const time = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  if (!env.known || !env.w) return `IT IS ${time} HERE.`;
  const sky = env.rainingNow ? "IT IS RAINING"
    : env.humidity >= CONFIG.env.humid ? "THE AIR IS DAMP"
    : env.w.code <= 1 ? "THE SKY IS CLEAR" : "IT IS CLOUDY";
  return `IT IS ${time} HERE, AND ${sky}.`;
}

function londonMinutes() {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: CONFIG.env.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date());
  return +p.find((x) => x.type === "hour").value * 60 + +p.find((x) => x.type === "minute").value;
}

// 一天里第 m 分钟的背景色 + 路灯亮了多少
function skyAt(m, dayColor) {
  const [a0, a1, a2, a3] = CONFIG.env.dawn.map((x) => env.sunrise + x);
  const [b0, b1, b2, b3] = CONFIG.env.dusk.map((x) => env.sunset + x);
  const keys = [[a0, sky.night], [a1, sky.blue], [a2, sky.blue], [a3, dayColor],
                [b0, dayColor], [b1, sky.blue], [b2, sky.blue], [b3, sky.night]];
  if (m <= a0 || m >= b3) skyNow.copy(sky.night);
  else for (let i = 1; i < keys.length; i++) {
    if (m > keys[i][0]) continue;
    const k = (m - keys[i - 1][0]) / Math.max(1, keys[i][0] - keys[i - 1][0]);
    skyNow.copy(keys[i - 1][1]).lerp(keys[i][1], k);
    break;
  }
  // 路灯：日落前 20 分钟开始亮，日出后 20 分钟关
  const on = THREE.MathUtils.smoothstep(m, b0, b1), off = 1 - THREE.MathUtils.smoothstep(m, a2, a3);
  return m < 12 * 60 ? off : on;
}

// 月亮升到多高（0 = 还在地平线下，1 = 升到最高）：傍晚蓝调开始升，天全黑时升好；早上蓝调结束前落下去
function moonRiseAt(m) {
  const [a0, , a2] = CONFIG.env.dawn.map((x) => env.sunrise + x);
  const [, b1, , b3] = CONFIG.env.dusk.map((x) => env.sunset + x);
  return m < 12 * 60 ? 1 - THREE.MathUtils.smoothstep(m, a0, a2) : THREE.MathUtils.smoothstep(m, b1, b3);
}

// 每一帧：算出现在的天气 + 时间，有变化就更新水坑 / 镜子方向
function updateEnv(dt) {
  if (env.sim && env.playing) env.simMinutes = (env.simMinutes + (dt / CONFIG.env.dayLength) * 1440) % 1440;
  env.minutes = env.sim ? env.simMinutes : londonMinutes();
  const w = env.sim ? SIM_WEATHER[env.simWeather] : (env.real || SIM_WEATHER.cloudy);
  const known = env.sim || !!env.real;
  env.w = w;   // 背景音用（风有多大）

  const code = w.code;
  const rainingNow = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95 || w.precip > 0;
  env.rain = rainingNow ? THREE.MathUtils.clamp(w.precip / 4, 0.3, 1) : 0;
  env.puddles = !known ? "none"
    : rainingNow || w.recent > 0.1 ? "full"
    : w.humidity >= CONFIG.env.humid ? "small" : "none";
  env.humidity = w.humidity;
  env.known = known; env.rainingNow = rainingNow;   // 开场第一页那句用（nowLine）
  const sunnyDay = code <= 1 && !rainingNow;
  env.lit = skyAt(env.minutes, sunnyDay ? sky.sunny : sky.cloudy);
  env.clear = known && sunnyDay;             // 晴天（月亮最清楚）
  // 月亮被遮多少（2026-12-04 用户：阴天也有月亮，只是灰一点、被遮一点）：晴 0 / 阴、潮湿、没数据 cloudy / 下雨 rain
  env.moonVeil = env.clear ? 0 : rainingNow ? CONFIG.moon.veil.rain : CONFIG.moon.veil.cloudy;
  env.moonRise = moonRiseAt(env.minutes);

  const word = known ? weatherWord(code) + (env.sim ? "" : "") : "NO WEATHER DATA";
  env.label = known ? `${word} · ${Math.round(w.humidity)}%` : word;

  const mode = (env.lit > 0.5 ? "night" : "day") + (env.puddles === "none" ? "Dry" : "Wet");
  if (maskData && env.puddles !== env.appliedPuddles) applyPuddles();
  if (mirrors.length && mode !== env.mode) { env.mode = mode; aimAll(); }
  env.mode = mode;
}

// 水坑变了：重新算遮罩，水坑轮廓那层显示 / 藏起来，水坑镜子开 / 关
function applyPuddles() {
  env.appliedPuddles = env.puddles;
  for (const L of layers) if (L.puddle) L.mesh.visible = env.puddles !== "none";
  if (mirrors.length) refreshMask();
}

// ------------------------------------------------------
// 晚上路灯的光束：从灯头往下一束淡淡的光（画在路灯那层的后面）
//   路灯分在两层（lampB 在公交后面，lights 在前面）→ 每层一张光束
// ------------------------------------------------------
const beamMeshes = [];
function buildBeams() {
  const lampLayers = [...new Set(CONFIG.mirrors.filter((m) => /^lamp/.test(m.name)).map((m) => m.layer))];
  for (const id of lampLayers) {
    const lamps = layers.find((L) => L.id === id);
    if (!lamps) continue;
    // 这一层里每个灯头（绿色）的范围
    const boxes = CONFIG.mirrors.map((m, i) => (m.layer === id && /^lamp/.test(m.name) ? maskData.boxes[i] : null))
      .filter((b) => b && b.n);
    beamMeshes.push(buildBeamLayer(lamps, boxes));
  }
}
function buildBeamLayer(lamps, boxes) {
  const c = document.createElement("canvas");
  c.width = IMG_W; c.height = IMG_H;
  const ctx = c.getContext("2d");
  for (const b of boxes) {
    const x0 = b.u0 * IMG_W, x1 = b.u1 * IMG_W, y1 = b.v1 * IMG_H;
    const cx = (x0 + x1) / 2, hw = (x1 - x0) / 2;
    // 灯杆的底：在灯头左右一个灯头宽的范围里，找路灯层最下面画了东西的地方（灯杆不一定在灯头正中）
    let base = 0;
    for (let y = lamps.h - 1; y >= 0 && !base; y--) {
      for (let xx = Math.round(x0 - hw * 2) - lamps.x0; xx <= Math.round(x1 + hw * 2) - lamps.x0; xx++) {
        if (xx >= 0 && xx < lamps.w && lamps.cover[y * lamps.w + xx]) { base = y + lamps.y0; break; }
      }
    }
    if (base < y1 + 60) base = y1 + 360; // 没找到灯杆：给一个差不多的长度
    const grad = ctx.createLinearGradient(0, y1, 0, base);
    grad.addColorStop(0, "rgba(255,255,255,0.9)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.7, y1);
    ctx.lineTo(cx + hw * 0.7, y1);
    ctx.lineTo(cx + hw * 2.4, base);
    ctx.lineTo(cx - hw * 2.4, base);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const fake = { rect: { u0: 0, v0: 0, u1: 1, v1: 1 }, z: lamps.z, ground: false };
  const mesh = new THREE.Mesh(arcPatch(fake, 0, 0, 1, 1), new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = lamps.order * 2 - 0.5; // 在路灯杆后面、前面那些层的上面
  scene.add(mesh);
  return mesh;
}

// ------------------------------------------------------
// 下雨：屏幕上深蓝色的斜雨线（一张盖在画面上的 2D 画布）
// ------------------------------------------------------
const rainCanvas = document.createElement("canvas");
rainCanvas.id = "rain";
document.body.appendChild(rainCanvas);
const rainCtx = rainCanvas.getContext("2d");
const drops = [];
function updateRain(dt) {
  const W = (rainCanvas.width = innerWidth), H = (rainCanvas.height = innerHeight);
  rainCtx.clearRect(0, 0, W, H);
  const want = started && !trip.active ? Math.round(CONFIG.env.rainDrops * env.rain) : 0; // 太空里不下雨
  while (drops.length < want) drops.push({ x: Math.random() * W * 1.2, y: Math.random() * H, len: 14 + Math.random() * 16, v: 900 + Math.random() * 500 });
  drops.length = want;
  if (!want) return;
  rainCtx.strokeStyle = CONFIG.env.rainColor;
  rainCtx.lineWidth = 1.3;
  rainCtx.globalAlpha = 0.85;
  rainCtx.beginPath();
  for (const d of drops) {
    const step = Math.min(dt, 0.05);      // 卡了一下也不会一下子全掉出屏幕
    d.y += d.v * step; d.x -= d.v * step * 0.22;
    if (d.y > H + 30 || d.x < -30) { d.y = -30; d.x = Math.random() * W * 1.2; }
    rainCtx.moveTo(d.x, d.y);
    rainCtx.lineTo(d.x + d.len * 0.22, d.y - d.len);
  }
  rainCtx.stroke();
}

// ======================================================
// 8d. 月亮（晚上 + 晴天才有）
//     用户画的月亮（assets/moon.jpg：白底 → 透明）+ 一圈会呼吸的光晕
//     永远在天上同一个方向（像真的月亮一样，你走动它不会动）；画在地面层之后，所以会被房子、树挡住
// ======================================================
const D2R = Math.PI / 180;
const moonArt = { ready: false, tex: null, glow: null, w: 1, h: 1, crater: [0.5, 0.5] }; // w / h = 整张贴图是月亮高度的几倍

loadImage(CONFIG.moon.image).then((img) => {
  // 缩小到最长边 900 像素再处理
  const sc = 900 / Math.max(img.width, img.height);
  const W = Math.round(img.width * sc), H = Math.round(img.height * sc);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0, W, H);
  const id = ctx.getImageData(0, 0, W, H), d = id.data;
  // 从四条边往里灌：接近白色、而且和边连着的 = 背景 → 透明（月亮里面的浅色线不会被挖掉）
  const bg = new Uint8Array(W * H), stack = [];
  const white = (i) => d[i * 4] > 232 && d[i * 4 + 1] > 232 && d[i * 4 + 2] > 232;
  for (let x = 0; x < W; x++) stack.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
  while (stack.length) {
    const i = stack.pop();
    if (bg[i] || !white(i)) continue;
    bg[i] = 1;
    const x = i % W;
    if (x > 0) stack.push(i - 1);
    if (x < W - 1) stack.push(i + 1);
    if (i >= W) stack.push(i - W);
    if (i < W * (H - 1)) stack.push(i + W);
  }
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let i = 0; i < W * H; i++) {
    if (bg[i]) { d[i * 4 + 3] = 0; continue; }
    const x = i % W, y = (i - x) / W;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.min(255, d[i * 4 + k] * CONFIG.moon.bright); // 亮一点（在黑天上发光）
  }
  ctx.putImageData(id, 0, 0);
  // 裁到月亮的大小，四周留 pad 给光晕
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, pad = Math.round(ch * 0.55);
  const make = (draw) => {
    const o = document.createElement("canvas");
    o.width = cw + pad * 2; o.height = ch + pad * 2;
    draw(o.getContext("2d"));
    return new THREE.CanvasTexture(o); // 不标 sRGB：shader 原样输出，颜色和画的一样
  };
  moonArt.tex = make((g) => g.drawImage(c, x0, y0, cw, ch, pad, pad, cw, ch));
  // 光晕 = 月亮的剪影（纯白）模糊开
  const sil = document.createElement("canvas");
  sil.width = cw; sil.height = ch;
  const sg = sil.getContext("2d");
  sg.drawImage(c, x0, y0, cw, ch, 0, 0, cw, ch);
  sg.globalCompositeOperation = "source-in";
  sg.fillStyle = "#fff";
  sg.fillRect(0, 0, cw, ch);
  moonArt.glow = make((g) => {
    g.filter = `blur(${Math.round(ch * 0.16)}px)`;
    g.drawImage(sil, pad, pad);
    g.filter = `blur(${Math.round(ch * 0.05)}px)`;
    g.drawImage(sil, pad, pad);
  });
  moonArt.w = (cw + pad * 2) / ch;
  moonArt.h = (ch + pad * 2) / ch;
  // 月坑（原图上的像素）→ 贴图上的 uv（0~1，从左上角算）
  const [cx, cy] = CONFIG.moon.crater;
  moonArt.crater = [(cx * sc - x0 + pad) / (cw + pad * 2), (cy * sc - y0 + pad) / (ch + pad * 2)];
  moonArt.ready = true;
  for (const m of [moonMesh, tripMoon]) {
    m.material.uniforms.map.value = moonArt.tex;
    m.material.uniforms.glowMap.value = moonArt.glow;
  }
}).catch((e) => console.warn("moon image", e));

const moonFrag = `
  uniform sampler2D map, glowMap;
  uniform float opacity, glow, flash, time, veil;
  varying vec2 vUv;
  void main() {
    vec4 m = texture2D(map, vUv);
    float breathe = 0.85 + 0.15 * sin(time * 1.3);            // 光晕慢慢地呼吸
    float halo = texture2D(glowMap, vUv).a * glow * breathe * (1.0 + flash * 1.5);
    halo *= (1.0 - m.a) * (1.0 - veil * 0.8);                  // 阴天：光晕弱很多
    float a = m.a + halo;
    vec3 col = (m.rgb * m.a + vec3(1.0, 0.97, 0.9) * halo) / max(a, 0.001);
    // 阴天 / 下雨：月亮发灰，一层云慢慢飘过去（一块一块地遮住一点）
    col = mix(col, vec3(dot(col, vec3(0.333)) * 0.75), veil * 0.7);
    float cloud = 0.5 + 0.5 * sin(vUv.x * 5.0 + time * 0.18 + sin(vUv.y * 3.5 + time * 0.07) * 2.0);
    a *= 1.0 - veil * (0.35 + 0.45 * smoothstep(0.35, 0.9, cloud));
    col = mix(col, vec3(1.0), flash * 0.35 * m.a);             // 点到：亮一下
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * opacity);
  }
`;
function makeMoonMesh() {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, glowMap: { value: null }, opacity: { value: 0 }, glow: { value: CONFIG.moon.glow }, flash: { value: 0 }, time: { value: 0 }, veil: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: moonFrag,
      transparent: true, depthTest: false, depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}
const moonMesh = makeMoonMesh();
moonMesh.renderOrder = 0.6;    // 画在地面层（0，连天空一起涂满底色）之后、其他所有图层之前（被房子、树挡住）
scene.add(moonMesh);
const moon = { name: "moon", vis: 0, flash: 0, elev: 0, alpha: 0, dir: new THREE.Vector3() };

function updateMoon(t, dt) {
  const M = CONFIG.moon;
  // 晚上 → 慢慢出现（晴天清楚；阴天 / 下雨发灰、被云遮一点，见 env.moonVeil）；白天慢慢消失
  const want = started && env.moonRise > 0 ? 1 : 0;
  moon.vis += THREE.MathUtils.clamp(want - moon.vis, -dt / M.fade, dt / M.fade);
  const k = env.moonRise;
  const y = (M.yaw + M.riseFrom[0] * (1 - k)) * D2R;
  moon.elev = THREE.MathUtils.lerp(M.riseFrom[1], M.elev, k);
  const e = moon.elev * D2R;
  moon.dir.set(Math.sin(y) * Math.cos(e), Math.sin(e), -Math.cos(y) * Math.cos(e));
  // 永远在你前面 radius 那么远（跟着你走 = 看起来在无限远）
  moonMesh.position.copy(camera.position).addScaledVector(moon.dir, R);
  moonMesh.quaternion.copy(camera.quaternion);
  moonMesh.scale.set(M.size * moonArt.w, M.size * moonArt.h, 1);
  moon.alpha = moonArt.ready ? moon.vis * THREE.MathUtils.smoothstep(moon.elev, -3, 2) : 0; // 刚出地平线时淡一点
  moon.flash *= Math.exp(-dt * 3);
  // 30 秒没找到的提示：月亮也和玻璃一起闪（2026-12-07 用户）；月坑的碎片拿过了就不闪（和"完成的玻璃不闪"一样）
  if (hintPulse > 0 && !trip.used) moon.flash = Math.max(moon.flash, hintPulse);
  const u = moonMesh.material.uniforms;
  u.opacity.value = moon.alpha * theme;
  u.flash.value = moon.flash;
  u.time.value = t;
  u.veil.value += ((env.moonVeil || 0) - u.veil.value) * Math.min(1, dt * 0.8);   // 天气变了：慢慢变灰 / 变清楚
  moonMesh.visible = u.opacity.value > 0.002;
}

// 鼠标 / 手指光标是不是在月亮上（月亮够亮、镜头没在自动转、没在月亮之旅里的时候才算）
const _moonP = new THREE.Vector3();
function moonUnder(e) {
  if (!started || cine || trip.active || trip.phase || moon.alpha < 0.5) return false;
  _moonP.copy(moonMesh.position).project(camera);
  if (_moonP.z > 1) return false;                   // 在你身后
  const sx = (_moonP.x * 0.5 + 0.5) * innerWidth, sy = (-_moonP.y * 0.5 + 0.5) * innerHeight;
  const rPx = (CONFIG.moon.size * 0.5 / R) * (innerHeight / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  return Math.hypot(e.clientX - sx, e.clientY - sy) < rPx * 1.1;
}

// 点到月亮：闪一下，然后开始月亮之旅
function moonClick() {
  if (guide.on && !guideEnding()) return;    // 引导的时候：先点房窗
  moon.flash = 1;
  tripStart();
}

// ======================================================
// 8e. 月亮之旅
//     点月亮 → 往上飞，视线一直朝着月亮；往下看依次是 Kingston → 大半个欧洲 → 整颗地球
//     （每一级点一下月亮）→ 再点 = 整个视野是一个月坑，坑里一面镜子照到楼的一块
//     → 点镜子 = "哗"一下穿回地球表面，碎片从天上的月亮飞向身后的楼（只有第一次有碎片）
//     地图是真实数据画成的线：Kingston 的街道 = OpenStreetMap，欧洲 / 地球 = Natural Earth
//     单位：km。地心在 (0, -RE, 0)，Kingston（停车场）在原点正上方；北 = -z，东 = +x
// ======================================================
const RE = 6371;
const tripScene = new THREE.Scene();
tripScene.background = new THREE.Color(0, 0, 0);
const tripCam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 1e6);
tripScene.add(tripCam);

// 地球上 (lat, lon) → 地心方向（地理坐标系），再转到我们的世界方向（Kingston = +y）
const geoVec = (lat, lon) => new THREE.Vector3(
  Math.cos(lat * D2R) * Math.sin(lon * D2R), Math.sin(lat * D2R), Math.cos(lat * D2R) * Math.cos(lon * D2R));
const [KLAT, KLON] = CONFIG.trip.home;
const _K = geoVec(KLAT, KLON);
const _N = new THREE.Vector3(-Math.sin(KLAT * D2R) * Math.sin(KLON * D2R), Math.cos(KLAT * D2R), -Math.sin(KLAT * D2R) * Math.cos(KLON * D2R));
const _Ea = new THREE.Vector3().crossVectors(_N, _K);
const GEO2W = new THREE.Matrix3().set(_Ea.x, _Ea.y, _Ea.z, _K.x, _K.y, _K.z, -_N.x, -_N.y, -_N.z);
const W2GEO = GEO2W.clone().transpose();
// 欧洲那张平面图：以 Kingston 为中心的"等距方位投影"（离 Kingston 多远就画多远），和地球的顶上对得上
function azimuthal(lat, lon) {
  const w = geoVec(lat, lon).applyMatrix3(GEO2W);
  const c = Math.acos(THREE.MathUtils.clamp(w.y, -1, 1)), s = Math.sin(c) || 1e-9;
  return [(w.x / s) * c * RE, (w.z / s) * c * RE];
}

// 一张平铺的地图：画在 canvas 上（白线 + 透明），边上淡出，平放在地面上
const MAP_FONT = "ui-monospace, Menlo, monospace";
function mapPlane(ext, size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const px = (x, z) => [(x / ext * 0.5 + 0.5) * size, (z / ext * 0.5 + 0.5) * size];
  draw(g, px, size);
  // 边上慢慢淡掉（不要一个方框）
  g.globalCompositeOperation = "destination-in";
  const rg = g.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size * 0.5);
  rg.addColorStop(0, "#000");
  rg.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = rg;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const geo = new THREE.PlaneGeometry(ext * 2, ext * 2).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0 }));
  mesh.frustumCulled = false;
  tripScene.add(mesh);
  return mesh;
}
// 画一组折线（flat = [x1, y1, x2, y2, ...]）
function strokeLines(g, list, toPx) {
  g.beginPath();
  for (const f of list) {
    for (let i = 0; i < f.length; i += 2) {
      const [x, y] = toPx(f[i], f[i + 1]);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
  }
  g.stroke();
}
// 地图上的字：黑底白字（压在线上也看得清）
function label(g, text, x, y, px, align = "left", spacing = 0.25) {
  g.font = `${px}px ${MAP_FONT}`;
  g.letterSpacing = `${px * spacing}px`;
  g.textAlign = align;
  g.textBaseline = "middle";
  const w = g.measureText(text).width;
  const x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  g.fillStyle = "#000";
  g.fillRect(x0 - px * 0.4, y - px * 0.75, w + px * 0.8, px * 1.5);
  g.fillStyle = "#fff";
  g.fillText(text, x, y);
}
function homeMarker(g, x, y, r) {
  g.strokeStyle = "#fff";
  g.lineWidth = r * 0.22;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "#fff";
  g.beginPath(); g.arc(x, y, r * 0.35, 0, Math.PI * 2); g.fill();
}

let kingstonMap = null, europeMap = null, globe = null;
async function buildTripMaps() {
  const [kd, ed, wd] = await Promise.all(["kingston", "europe", "world"].map((n) => fetch(`assets/maps/${n}.json`).then((r) => r.json())));

  // Kingston：停车场周围 ±2 km 的街道（x 往东、y 往北，单位 km）
  kingstonMap = mapPlane(2, 2048, (g, px, S) => {
    const toPx = (x, y) => px(x, -y);
    g.lineCap = g.lineJoin = "round";
    g.strokeStyle = "rgba(255,255,255,0.75)"; g.lineWidth = 3; strokeLines(g, kd.water, toPx);
    g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 1.6; strokeLines(g, kd.minor, toPx);
    g.strokeStyle = "#fff"; g.lineWidth = 4; strokeLines(g, kd.major, toPx);
    g.setLineDash([14, 10]); g.lineWidth = 2.5; strokeLines(g, kd.rail, toPx); g.setLineDash([]);
    const [hx, hy] = toPx(0, 0);
    homeMarker(g, hx, hy, S * 0.012);
    label(g, "CATTLE MARKET CAR PARK", hx + S * 0.02, hy, S * 0.014);
    label(g, "KINGSTON UPON THAMES", S * 0.5, S * 0.2, S * 0.026, "center", 0.4);
    // 河的名字：放在水线上离 (-0.6, 0.8) km 最近的一点（停车场西北边，泰晤士河）
    let bx = 0, by = 0, bd = Infinity;
    for (const f of kd.water) for (let i = 0; i < f.length; i += 2) {
      const dd = Math.hypot(f[i] + 0.6, f[i + 1] - 0.8);
      if (dd < bd) { bd = dd; bx = f[i]; by = f[i + 1]; }
    }
    const [tx, ty] = toPx(bx, by);
    label(g, "RIVER THAMES", tx, ty, S * 0.013, "center");
  });

  // 欧洲：海岸线 + 国界（虚线），以 Kingston 为中心 ±2600 km
  europeMap = mapPlane(2600, 2048, (g, px, S) => {
    const proj = (list) => list.map((f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push(...azimuthal(f[i + 1], f[i])); return o; });
    g.lineCap = g.lineJoin = "round";
    g.strokeStyle = "rgba(255,255,255,0.45)"; g.lineWidth = 1.5; g.setLineDash([6, 6]);
    strokeLines(g, proj(ed.border), px); g.setLineDash([]);
    g.strokeStyle = "#fff"; g.lineWidth = 2.6; strokeLines(g, proj(ed.coast), px);
    const at = (lat, lon) => px(...azimuthal(lat, lon));
    const [hx, hy] = at(KLAT, KLON);
    homeMarker(g, hx, hy, S * 0.008);
    label(g, "KINGSTON", hx + S * 0.014, hy + S * 0.012, S * 0.012);
    label(g, "EUROPE", ...at(50.5, 16), S * 0.03, "center", 0.6);
    label(g, "ATLANTIC OCEAN", ...at(48, -16), S * 0.014, "center");
    label(g, "NORTH SEA", ...at(56, 3), S * 0.012, "center");
    label(g, "MEDITERRANEAN SEA", ...at(36.5, 17), S * 0.012, "center");
  });

  // 地球：海岸线画在一张经纬度展开图上，再在 shader 里按方向取（Kingston 朝上）
  const c = document.createElement("canvas");
  c.width = 4096; c.height = 2048;
  const g = c.getContext("2d");
  const ex = (lon, lat) => [(lon / 360 + 0.5) * 4096, (0.5 - lat / 180) * 2048];
  g.strokeStyle = "rgba(255,255,255,0.22)"; g.lineWidth = 2;
  for (let lon = -180; lon < 180; lon += 30) { g.beginPath(); g.moveTo(...ex(lon, -90)); g.lineTo(...ex(lon, 90)); g.stroke(); }
  for (let lat = -60; lat <= 60; lat += 30) { g.beginPath(); g.moveTo(...ex(-180, lat)); g.lineTo(...ex(180, lat)); g.stroke(); }
  g.strokeStyle = "#fff"; g.lineWidth = 4; g.lineJoin = "round";
  g.beginPath();
  for (const f of wd.coast) {
    for (let i = 0; i < f.length; i += 2) {
      const [x, y] = ex(f[i], f[i + 1]);
      if (i === 0 || Math.abs(f[i] - f[i - 2]) > 180) g.moveTo(x, y); else g.lineTo(x, y);
    }
  }
  g.stroke();
  g.fillStyle = "#fff";
  g.beginPath(); g.arc(...ex(KLON, KLAT), 9, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.generateMipmaps = false;          // 不然经线 180° 那里会有一条缝
  tex.minFilter = THREE.LinearFilter;
  globe = new THREE.Mesh(new THREE.SphereGeometry(RE, 128, 64), new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, w2geo: { value: W2GEO }, opacity: { value: 0 } },
    vertexShader: `
      varying vec3 vN; varying vec3 vView;
      void main() {
        vN = normalize(position);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vView = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform mat3 w2geo; uniform float opacity;
      varying vec3 vN; varying vec3 vView;
      void main() {
        vec3 n = normalize(vN);
        vec3 g = w2geo * n;
        vec2 uv = vec2(atan(g.x, g.z) / 6.2831853 + 0.5, asin(clamp(g.y, -1.0, 1.0)) / 3.1415927 + 0.5);
        float line = texture2D(map, uv).r;
        float rim = pow(1.0 - max(dot(n, normalize(vView)), 0.0), 3.0);   // 边上一圈亮（大气）
        vec3 col = vec3(0.04) + vec3(line) + vec3(0.85) * rim;
        gl_FragColor = vec4(min(col, vec3(1.0)), opacity);
      }`,
    transparent: true, depthTest: false, depthWrite: false,
  }));
  globe.position.set(0, -RE, 0);
  globe.frustumCulled = false;
  tripScene.add(globe);
  kingstonMap.renderOrder = 2; europeMap.renderOrder = 1; globe.renderOrder = 0;
}
buildTripMaps().catch((e) => console.warn("maps", e));

// 太空里的月亮：有一个固定的位置（Kingston 西北边的高空，moonDir），你是一点一点朝它飞过去的
const TC = CONFIG.trip;
const moonPos = new THREE.Vector3(
  Math.sin(TC.moonDir[0] * D2R) * Math.cos(TC.moonDir[1] * D2R),
  Math.sin(TC.moonDir[1] * D2R),
  -Math.cos(TC.moonDir[0] * D2R) * Math.cos(TC.moonDir[1] * D2R),
).multiplyScalar(TC.moonDist);
const tripMoon = makeMoonMesh();
tripMoon.renderOrder = 10;
tripMoon.frustumCulled = false;
tripScene.add(tripMoon);
// 月坑里的镜子（从楼的斜上方往下看）
const craterRT = new THREE.WebGLRenderTarget(512, 512);
const craterCam = new THREE.PerspectiveCamera(TC.view.fov, 1, 0.1, 500);
const craterMirror = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
  uniforms: { map: { value: craterRT.texture }, opacity: { value: 0 }, flash: { value: 0 }, time: { value: 0 } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `
    uniform sampler2D map; uniform float opacity, flash, time;
    varying vec2 vUv;
    void main() {
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p);
      // r = 1 是月坑的边，0.45 以内是镜子
      float glass = smoothstep(0.45, 0.44, r);                 // 圆形的镜面
      float bowl = smoothstep(0.98, 0.86, r) * 0.6;            // 坑里暗一点
      float rim = exp(-pow((r - 0.92) / 0.035, 2.0)) * 0.55;    // 坑边一圈亮
      float halo = exp(-max(r - 0.45, 0.0) * 14.0) * (0.75 + 0.25 * sin(time * 1.6)); // 镜子边上的光
      vec3 col = mix(texture2D(map, p / 0.45 * 0.5 + 0.5).rgb, vec3(0.55), flash); // 镜子里的楼
      float aOut = clamp(bowl + rim + halo, 0.0, 1.0);
      vec3 cOut = vec3(1.0) * (rim + halo) / max(aOut, 0.001);
      gl_FragColor = glass > 0.0 ? vec4(mix(cOut, col, glass), mix(aOut, 1.0, glass) * opacity) : vec4(cOut, aOut * opacity);
    }`,
  transparent: true, depthTest: false, depthWrite: false,
}));
craterMirror.renderOrder = 11;
craterMirror.frustumCulled = false;
tripScene.add(craterMirror);

// 旅途里的字（下面：怎么看 + 数据来源）+ 回去的按钮
const tripInfo = document.createElement("div");
tripInfo.id = "tripInfo";
tripInfo.innerHTML = `<button type="button" id="tripBack">BACK TO THE STREET</button><span><b class="tripHow">DRAG TO LOOK AROUND</b> · Map data © OpenStreetMap contributors · Natural Earth</span>`;
document.body.appendChild(tripInfo);
tripInfo.querySelector("#tripBack").addEventListener("click", () => tripReturn(false));
// 穿回来的时候一下子白光，再慢慢褪掉
const tripFlash = document.createElement("div");
tripFlash.id = "tripFlash";
document.body.appendChild(tripFlash);
// 穿回来时的速度线
const warp = document.createElement("canvas");
warp.id = "warp";
document.body.appendChild(warp);
const warpCtx = warp.getContext("2d");
const warpLines = Array.from({ length: 140 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random(), w: 0.5 + Math.random() * 2 }));

const trip = {
  active: false, phase: null,     // out（变黑）/ zoom（往上飞）/ glance（自动往下看一眼再抬头）/ idle（等你点月亮）
                                  // / crater（飞进月坑）/ mirror（等你点镜子）/ return（穿回来）
  stage: 0, t0: 0,
  pos: new THREE.Vector3(), p0: new THREE.Vector3(), p1: new THREE.Vector3(),
  yaw: 0, pitch: 0,               // 现在朝哪看（世界方向，度数用弧度）
  look: null,                     // 自动看哪里：[yaw, pitch]；null = 你自己拖
  lockQ: null, Q: new THREE.Vector3(), N: new THREE.Vector3(), rw: 1, // 进月坑以后：月亮不再转向你；Q = 月坑镜子的位置，N = 朝外，rw = 镜子半径
  crater: 0,
  used: false,                    // 月坑镜子是不是已经给过碎片了（只给一次）
  give: null,                     // 这次穿回来要带的碎片
  warp: 0,
  drag: null,
};
const ease = (x) => x * x * (3 - 2 * x);
const tripHeight = () => trip.pos.distanceTo(_earthC) - RE;   // 离地面多高（km）
const _earthC = new THREE.Vector3(0, -RE, 0);
const _dir = new THREE.Vector3();
// 从现在的位置看向 P：[yaw, pitch]（和街上一样：yaw 往右为正，pitch 往上为正）
function tripAim(P) {
  _dir.subVectors(P, trip.pos);
  return [Math.atan2(_dir.x, -_dir.z), Math.atan2(_dir.y, Math.hypot(_dir.x, _dir.z))];
}
const stagePos = (i) => new THREE.Vector3(0, TC.alts[i], 0); // 每一级：在 Kingston 正上方

function tripStart() {
  if (trip.active || trip.phase || !kingstonMap) return;
  trip.phase = "out";
  trip.t0 = now();
  blackout.classList.add("on");
  velocity = pitchVelocity = 0;
  dragging = false;
  stage.classList.remove("dragging");
}
// 往上飞到第 i 级（一边飞一边看着月亮）
function tripZoom(i) {
  trip.stage = i;
  trip.phase = "zoom";
  trip.t0 = now();
  trip.p0.copy(trip.pos);
  trip.p1.copy(stagePos(i));
}
function tripClick(what) {
  if (what === "moon" && (trip.phase === "idle" || trip.phase === "glance")) {
    tripMoon.material.uniforms.flash.value = 1;
    if (trip.stage + 1 < TC.alts.length) tripZoom(trip.stage + 1);
    else tripCraterStart();
  } else if (what === "mirror" && trip.phase === "mirror") {
    craterMirror.material.uniforms.flash.value = 1;
    tripReturn(true);
  }
}
// 进月坑：月亮停止转向你，算出月坑镜子在哪，往那里飞
function tripCraterStart() {
  trip.lockQ = tripMoon.quaternion.clone();
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(trip.lockQ);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(trip.lockQ);
  trip.N.set(0, 0, 1).applyQuaternion(trip.lockQ);
  const Hm = TC.moonRadius * 2;                       // 月亮（画的那块）有多高
  const [cu, cv] = moonArt.crater;
  trip.Q.copy(moonPos).addScaledVector(right, (cu - 0.5) * moonArt.w * Hm).addScaledVector(up, (0.5 - cv) * moonArt.h * Hm);
  trip.rw = CONFIG.moon.craterR * Hm;                 // 镜子的半径
  const dFinal = trip.rw / (TC.craterView * Math.tan((tripCam.fov / 2) * D2R)); // 停在多远，镜子刚好占 craterView 个屏幕高
  trip.p0.copy(trip.pos);
  trip.p1.copy(trip.Q).addScaledVector(trip.N, dFinal);
  trip.phase = "crater";
  trip.t0 = now();
}
// 穿回去；fromMirror = 点了月坑的镜子（第一次才有碎片）
function tripReturn(fromMirror) {
  if (!trip.active || trip.phase === "return") return;
  trip.give = null;
  if (fromMirror && !trip.used && edges) {
    trip.used = true;
    trip.give = craterEdges();
  }
  trip.phase = "return";
  trip.t0 = now();
  trip.p0.copy(trip.pos);
  trip.c0 = trip.crater;
}

// 月坑镜子：从楼的斜上方往下看（月亮看着地球）
function aimCraterCam() {
  const v = TC.view;
  craterCam.position.set(buildingPos.x + v.from[0], buildingPos.y + buildingHeight + v.from[1], buildingPos.z + v.from[2]);
  craterCam.lookAt(buildingPos.x + v.look[0], buildingPos.y + buildingHeight * v.look[1], buildingPos.z + v.look[2]);
  craterCam.updateMatrixWorld();
}
// 镜子里看得到的边（圆形镜面以内的）→ 相对楼底中心的坐标
const _cp = new THREE.Vector3();
function craterEdges() {
  aimCraterCam();
  const found = [];
  const before = edgeFound.reduce((a, b) => a + b, 0);
  for (let i = 0; i < edgeFound.length; i++) {
    let inside = false;
    for (const s of SAMPLES) {
      _A.fromArray(edges, i * 6); _B.fromArray(edges, i * 6 + 3);
      _cp.lerpVectors(_A, _B, s).project(craterCam);
      if (_cp.z < 1 && _cp.x * _cp.x + _cp.y * _cp.y < 0.92) { inside = true; break; }
    }
    if (!inside) continue;
    edgeFound[i] = 1;
    for (let k = 0; k < 6; k++) found.push(edges[i * 6 + k] - buildingPos.getComponent(k % 3));
  }
  if (before < edgeFound.length && edgeFound.every((x) => x)) {
    setTimeout(() => centerMsg(CONFIG.msg.complete, 4), CONFIG.revealTime * 1000);
  }
  return found.length ? found : null;
}

// 两点之间按"对数"飞：离得远的时候飞得快，靠近的时候慢下来（center = 按离哪一点的远近算）
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
function logFly(out, from, to, center, e, eDir = e) {
  _a.subVectors(from, center); _b.subVectors(to, center);
  const r = Math.exp(THREE.MathUtils.lerp(Math.log(Math.max(_a.length(), 1e-6)), Math.log(Math.max(_b.length(), 1e-6)), e));
  _a.normalize(); _b.normalize();
  return out.copy(_a).lerp(_b, eDir).normalize().multiplyScalar(r).add(center);
}

function updateTrip(t, dt) {
  if (!trip.phase) return;
  const k = (dur) => Math.min(1, (t - trip.t0) / dur);
  const G = TC.glance;
  if (trip.phase === "out" && k(TC.fade) >= 1) {
    // 全黑了：换到旅途，从很低的地方开始往上飞（看着月亮）
    trip.active = true;
    trip.pos.set(0, TC.startAlt, 0);
    trip.crater = 0;
    trip.lockQ = null;
    [trip.yaw, trip.pitch] = tripAim(moonPos);
    tripZoom(0);
    blackout.classList.remove("on");
  } else if (trip.phase === "zoom") {
    const e = ease(k(TC.zoomTime));
    trip.pos.set(0, Math.exp(THREE.MathUtils.lerp(Math.log(trip.p0.y), Math.log(trip.p1.y), e)), 0);
    trip.look = tripAim(moonPos);
    if (e >= 1) { trip.phase = G ? "glance" : "idle"; trip.t0 = t; }
  } else if (trip.phase === "glance") {
    // 到了：自动往下看一眼（下面是 Kingston / 欧洲 / 地球），再抬头看月亮
    const s = t - trip.t0;
    trip.look = s < G.turn + G.hold ? [tripAim(moonPos)[0], G.down * D2R] : tripAim(moonPos);
    if (s >= G.turn * 2 + G.hold) { trip.phase = "idle"; trip.look = null; }
  } else if (trip.phase === "crater") {
    trip.crater = ease(k(TC.craterTime));
    logFly(trip.pos, trip.p0, trip.p1, trip.Q, trip.crater);
    trip.look = tripAim(trip.Q);
    if (trip.crater >= 1) { trip.phase = "mirror"; trip.look = null; }
  } else if (trip.phase === "return") {
    // 越来越快地掉回 Kingston
    const x = k(TC.returnTime);
    logFly(trip.pos, trip.p0, _b.set(0, TC.landAlt, 0), new THREE.Vector3(), x * x * x, ease(Math.min(1, x * 1.5)));
    trip.crater = trip.c0 * (1 - Math.min(1, x * 3));
    trip.look = [trip.yaw, -88 * D2R];   // 脸朝下，往地面掉
    trip.warp = Math.sin(Math.min(1, x * 1.2) * Math.PI * 0.5) * (x < 1 ? 1 : 0);
    if (x >= 1) {
      // 落地：白光一闪，回到街上
      trip.active = false;
      trip.phase = null;
      trip.warp = 0;
      trip.lockQ = null;
      trip.look = null;
      tripFlash.style.transition = "none";
      tripFlash.style.opacity = 1;
      void tripFlash.offsetWidth;
      tripFlash.style.transition = `opacity ${TC.flashTime}s`;
      tripFlash.style.opacity = 0;
      // 碎片从天上的月亮飞向身后的楼（镜头跟过去）
      if (trip.give) { lastFound = t; launchFragment(trip.give, moonMesh.position); moon.flash = 1; }
      trip.give = null;
    }
  }
  if (!trip.active) return;

  // 朝向：自动看的时候平滑地转过去；没有的时候是你自己拖的
  if (trip.look) {
    let [ty, tp] = trip.look;
    while (ty - trip.yaw > Math.PI) ty -= Math.PI * 2;
    while (ty - trip.yaw < -Math.PI) ty += Math.PI * 2;
    const a = 1 - Math.exp(-Math.min(dt, 0.1) * (trip.phase === "glance" ? 3 : 5));
    trip.yaw += (ty - trip.yaw) * a;
    trip.pitch += (tp - trip.pitch) * a;
  } else mobileTripLook();   // 📱 转手机模式：自己看的时候跟着手机
  trip.pitch = THREE.MathUtils.clamp(trip.pitch, -89 * D2R, 89 * D2R);
  const h = Math.max(tripHeight(), 0.01);
  tripCam.aspect = innerWidth / innerHeight;
  tripCam.near = Math.max(1e-3, Math.min(h, trip.pos.distanceTo(moonPos) - TC.moonRadius) * 0.01);
  tripCam.far = 1e6;
  tripCam.position.copy(trip.pos);
  tripCam.rotation.set(trip.pitch, -trip.yaw, 0, "YXZ");
  tripCam.updateProjectionMatrix();
  tripCam.updateMatrixWorld();

  // 三张图按高度交替：Kingston → 欧洲 → 地球
  const L = Math.log(h);
  const sm = THREE.MathUtils.smoothstep;
  const gw = sm(L, Math.log(3500), Math.log(9000));
  if (kingstonMap) kingstonMap.material.opacity = 1 - sm(L, Math.log(6), Math.log(40));
  if (europeMap) europeMap.material.opacity = sm(L, Math.log(6), Math.log(40)) * (1 - gw);
  if (globe) globe.material.uniforms.opacity.value = gw;

  // 月亮：在它自己的位置；平时转过来对着你，进月坑以后不转了
  tripMoon.position.copy(moonPos);
  tripMoon.quaternion.copy(trip.lockQ || tripCam.quaternion);
  const Hm = TC.moonRadius * 2;
  tripMoon.scale.set(Hm * moonArt.w, Hm * moonArt.h, 1);
  const mu = tripMoon.material.uniforms;
  mu.opacity.value = moonArt.ready ? 1 : 0;
  mu.flash.value *= Math.exp(-dt * 3);
  mu.time.value = t;
  mu.glow.value = CONFIG.moon.glow * (1 - trip.crater * 0.8);
  tripMoon.visible = true;
  // 月坑镜子
  const cu = craterMirror.material.uniforms;
  cu.opacity.value = trip.lockQ ? sm(trip.crater, 0.55, 1) : 0;
  craterMirror.visible = cu.opacity.value > 0.001;
  if (craterMirror.visible) {
    craterMirror.position.copy(trip.Q).addScaledVector(trip.N, trip.rw * 0.01);
    craterMirror.quaternion.copy(trip.lockQ);
    craterMirror.scale.setScalar((trip.rw / 0.45) * 2);
  }
  cu.flash.value *= Math.exp(-dt * 3);
  cu.time.value = t;
}

// 速度线（穿回来的时候，从中间往外射）
function drawWarp() {
  const W = innerWidth, H = innerHeight;
  if (warp.width !== W || warp.height !== H) { warp.width = W; warp.height = H; }
  warpCtx.clearRect(0, 0, W, H);
  if (trip.warp <= 0.01) return;
  const R0 = Math.hypot(W, H) / 2;
  warpCtx.strokeStyle = "#fff";
  for (const l of warpLines) {
    l.r += 0.04 + trip.warp * 0.06;
    if (l.r > 1) { l.r = 0.05 + Math.random() * 0.2; l.a = Math.random() * Math.PI * 2; }
    const r1 = l.r * R0, r2 = r1 + trip.warp * R0 * 0.35 * l.r;
    warpCtx.globalAlpha = trip.warp * Math.min(1, l.r * 2);
    warpCtx.lineWidth = l.w;
    warpCtx.beginPath();
    warpCtx.moveTo(W / 2 + Math.cos(l.a) * r1, H / 2 + Math.sin(l.a) * r1);
    warpCtx.lineTo(W / 2 + Math.cos(l.a) * r2, H / 2 + Math.sin(l.a) * r2);
    warpCtx.stroke();
  }
  warpCtx.globalAlpha = 1;
}

// 太空里一点 P（半径 r km）在屏幕上的哪里、多大（像素）；在身后 = null
const _sp = new THREE.Vector3();
function tripScreen(P, r) {
  _sp.copy(P).applyMatrix4(tripCam.matrixWorldInverse);
  if (_sp.z >= 0) return null;
  const d = -_sp.z;
  _sp.copy(P).project(tripCam);
  const f = (innerHeight / 2) / Math.tan((tripCam.fov / 2) * D2R);
  return [(_sp.x * 0.5 + 0.5) * innerWidth, (-_sp.y * 0.5 + 0.5) * innerHeight, (r / d) * f];
}
// 旅途中：鼠标 / 手指在月亮上（"moon"）还是在月坑镜子上（"mirror"）
function tripUnder(e) {
  if (!trip.active) return null;
  if (trip.phase === "mirror") {
    const s = tripScreen(trip.Q, trip.rw);
    return s && Math.hypot(e.clientX - s[0], e.clientY - s[1]) < s[2] ? "mirror" : null;
  }
  if (trip.phase === "idle" || trip.phase === "glance") {
    const s = tripScreen(moonPos, TC.moonRadius);
    return s && Math.hypot(e.clientX - s[0], e.clientY - s[1]) < s[2] * 1.1 ? "moon" : null;
  }
  return null;
}
// 旅途中拖动 = 转头看（和街上一样：左右拖 = 转身，上下拖 = 抬头 / 低头）
function tripDrag(dx, dy) {
  if (trip.phase === "glance") trip.phase = "idle";   // 自己动了就不再自动看
  if (trip.phase === "idle" || trip.phase === "mirror") trip.look = null;
  if (trip.look) return;
  if (mobileDragYaw((-dx / innerWidth) * TC.dragSpeed * D2R)) return; // 📱 转手机模式
  trip.yaw += (-dx / innerWidth) * TC.dragSpeed * D2R;
  trip.pitch = THREE.MathUtils.clamp(trip.pitch + (dy / innerHeight) * TC.dragSpeed * D2R, -89 * D2R, 89 * D2R);
}

// 旅途里的高度（左上角小框）
function altText(km) {
  return km < 10 ? `${km.toFixed(1)} KM` : `${Math.round(km).toLocaleString("en-GB")} KM`;
}

// ======================================================
// 9. 载入全部东西
// ======================================================
async function init() {
  await Promise.all([loadLayers(), loadBuilding()]);
  updateProjection();
  // 先按"水坑都在"把 11 面镜子都做出来，再按现在的天气关掉不需要的
  env.puddles = "full";
  makeMask();
  CONFIG.mirrors.forEach((cfg, i) => {
    const m = buildMirror(cfg, i + 1);
    if (m) mirrors.push(m);
  });
  buildBeams();
  env.appliedPuddles = "full";
  updateEnv(0);
  aimAll();
  window.carpark.ready = true;
}
init().catch((err) => {
  console.error(err);
  statusEl.textContent = "could not load the scene";
});

// ======================================================
// 8m. 大结局：地下（声音的反射，2026-12-04 第二版）
//   用户：第一版太抽象、太着急。改成：
//   ① 点 ENTER THE UNDERGROUND → 镜头从原地慢慢走到楼的正中央 → 抬头看到楼顶 → 画面翻过来 → 变黑
//   ② 黑暗里按你这一局触发声音的顺序（endLog）一个一个重播。像 Dark Echo：
//      声音发出一圈"声线"，碰到墙就反弹，墙在被碰到的地方亮起来（瓷砖、灯板、柱子、车位线……），然后慢慢暗掉，
//      留下很淡的痕迹。声线发多少、走多远 = 声音此刻有多响（真的分析声音；没有声音时按大概的节奏）
//      没触发过的声音 = 那一块一直是黑的
//   ③ THANK YOU FOR VISITING + START AGAIN
//   地下的样子：用户的草图 reference/大小图地下.jpg（大小）+ 照片 reference/地下.png（贴瓷砖、顶上有灯的通道，尽头是电梯）
//     + reference/地下楼梯.png（圆形楼梯大厅，楼梯沿着圆墙下来，中间一圈栏杆）。只是参考，不是 100% 还原
// ======================================================
const endLog = [];                                   // 这一局触发过的声音（按顺序）
function logSound(kind) { if (!ending.phase) endLog.push(kind); }

const ending = { phase: null, t0: 0, ready: 0, list: [], i: -1, step: null, els: {}, playing: [], cam: null, from: null };
const endScene = new THREE.Scene();
endScene.background = new THREE.Color(0x000000);
const endCam = new THREE.PerspectiveCamera(CONFIG.ending.fov, innerWidth / innerHeight, 0.05, 3000);
const _ev = new THREE.Vector3();

// 按钮（入口 / 重新开始）+ 感谢
const endUI = document.createElement("div");
endUI.id = "endUI";
endUI.innerHTML = `<button id="enterBtn" type="button">${CONFIG.ending.enter}</button>` +
  `<div id="thanks"><p>${CONFIG.ending.thanks}</p><button id="againBtn" type="button">${CONFIG.ending.again}</button></div>`;
document.body.appendChild(endUI);
const enterBtn = endUI.querySelector("#enterBtn"), thanksEl = endUI.querySelector("#thanks"), againBtn = endUI.querySelector("#againBtn");
enterBtn.addEventListener("click", () => enterUnderground());
againBtn.addEventListener("click", () => location.reload());
// 手指光标在不在按钮上
function overEndButton(x, y) {
  const near = (el) => { const r = el.getBoundingClientRect(); return r.width && x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 12 && y <= r.bottom + 12; };
  if (ending.phase === "offer" && near(enterBtn)) return "enter";
  if (ending.phase === "thanks" && near(againBtn)) return "again";
  return null;
}

// ---------------- 地下的平面（米）----------------
//   地面 y = 0；x 往右（东），z 往南。原点 = 圆楼底下的楼梯大厅中心（半径 8）
//   大厅：西 → 短通道 → 停车场（600 个车位，约 86 × 76 m，柱子 + 车位线）→ 最西边是进出坡道（往南上到街上）
//         北 → 贴瓷砖、顶上有灯的通道 → 电梯（照片 地下.png）；停车场北边外面还有一个大电梯厅
//         东 → subway（马路底下，也贴瓷砖、有灯）→ 马路对面的楼梯
//   大厅中间一圈栏杆，往下是看不到底的楼梯井
const UG = { h: 2.8, park: [-100, -14, -38, 38] };
const ugWalls = [], wellWalls = [];   // 声线会反弹的墙（2D 线段 [x1, z1, x2, z2]）
const ugPos = [], ugAmp = [];          // 会被照亮的线（每 2 个点一段）
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const D = Math.PI / 180;
// 一条看得到的线：切成 step 米一小段（每一小段单独被照亮）
//   ugBaseNow > 0：这条线不用等声音，一直淡淡地在那里（楼梯：让人知道这里有个旋转楼梯可以走下去）
const ugBaseArr = [];
let ugBaseNow = 0;
function ugLine(a, b, amp = 1, step = 1) {
  const n = Math.max(1, Math.ceil(a.distanceTo(b) / step));
  for (let i = 0; i < n; i++) {
    const p = a.clone().lerp(b, i / n), q = a.clone().lerp(b, (i + 1) / n);
    ugPos.push(p.x, p.y, p.z, q.x, q.y, q.z);
    ugAmp.push(amp, amp);
    ugBaseArr.push(ugBaseNow, ugBaseNow);
  }
}
function ugRect(a, b, c, d, amp) { ugLine(a, b, amp); ugLine(b, c, amp); ugLine(c, d, amp); ugLine(d, a, amp); }
// 一面墙：反弹用的线段 + 看得到的线（地脚线、天花线、竖线）
//   tile = 贴瓷砖（密的横竖线）；lights = 墙顶上一块块灯板；door = [从墙头起第几米, 宽, 高] 门框
//   y0 / y1 = 墙两端的地面高度（坡道）；noWall = 只画线，声线不反弹；well = 楼梯井里的墙
function ugWall(x1, z1, x2, z2, o = {}) {
  const h = o.h ?? UG.h, y0 = o.y0 ?? 0, y1 = o.y1 ?? y0;
  if (!o.noWall) (o.well ? wellWalls : ugWalls).push([x1, z1, x2, z2]);
  const L = Math.hypot(x2 - x1, z2 - z1);
  const at = (d, y) => { const s = d / L; return v3(x1 + (x2 - x1) * s, y0 + (y1 - y0) * s + y, z1 + (z2 - z1) * s); };
  ugLine(at(0, 0), at(L, 0), 1);
  ugLine(at(0, h), at(L, h), 0.8);
  const vs = o.tile ? 0.45 : o.every ?? 4;
  for (let d = 0; d <= L + 1e-3; d += vs) ugLine(at(d, 0), at(d, h), o.tile ? 0.3 : 0.65, 0.7);
  if (o.tile) for (let y = 0.45; y < h - 0.6; y += 0.45) ugLine(at(0, y), at(L, y), 0.26);
  if (o.stripe) ugLine(at(0, o.stripe), at(L, o.stripe), 0.9);
  if (o.lights) for (let d = 1.5; d < L - 1.5; d += 4) ugRect(at(d, h - 0.55), at(d + 1.4, h - 0.55), at(d + 1.4, h - 0.15), at(d, h - 0.15), 1.6);
  if (o.door) { const [d, w, dh] = o.door; ugRect(at(d, 0), at(d + w, 0), at(d + w, dh), at(d, dh), 1.3); ugLine(at(d + w / 2, 0), at(d + w / 2, dh), 0.9); }
}
// 一圈圆墙（中心在原点）；gaps = [[角度°, 半宽°]] 开口；o.rings = 每隔几米一圈横线
function ugRing(r, y0, h, gaps, o = {}) {
  const n = o.n || 72;
  const inGap = (a) => gaps.some(([c, w]) => Math.abs(Math.atan2(Math.sin(a - c * D), Math.cos(a - c * D))) < w * D);
  const P = (a, y) => v3(Math.cos(a) * r, y, Math.sin(a) * r);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    if (inGap((a0 + a1) / 2)) continue;
    if (!o.noWall) (o.well ? wellWalls : ugWalls).push([Math.cos(a0) * r, Math.sin(a0) * r, Math.cos(a1) * r, Math.sin(a1) * r]);
    ugLine(P(a0, y0), P(a1, y0), 1);
    ugLine(P(a0, y0 + h), P(a1, y0 + h), 0.8);
    if (o.stripe) ugLine(P(a0, y0 + o.stripe), P(a1, y0 + o.stripe), 0.9);
    if (o.rings) for (let y = y0 + o.rings; y < y0 + h - 0.1; y += o.rings) ugLine(P(a0, y), P(a1, y), 0.35);
    if (i % (o.vEvery || 2) === 0) ugLine(P(a0, y0), P(a0, y0 + h), o.vAmp ?? 0.6, 0.8);
  }
}

(function buildUnderground() {
  // --- 楼梯大厅（照片 地下楼梯.png）：圆墙一直到街上（高 9 m），墙上一道红线（这里只是一条线）
  ugRing(8, 0, 9, [[180, 22], [-90, 15], [0, 18]], { stripe: 1.0 });
  // 楼梯（照片 地下楼梯.png + 用户画的 staircase.jpg）：一直淡淡地在那里，声音来的时候更亮
  ugBaseNow = CONFIG.ending.stairBase;
  // 上半段：沿着南边的圆墙，从街上的门（y 6）绕下来到大厅地面；里侧一道栏杆（竖杆很密）
  const stairA = [25, 155], stepsN = 46, PA = (a, r, y) => v3(Math.cos(a) * r, y, Math.sin(a) * r);
  for (let i = 0; i <= stepsN; i++) {
    const a = (stairA[0] + (stairA[1] - stairA[0]) * (i / stepsN)) * D, y = 6 - 6 * (i / stepsN);
    ugLine(PA(a, 5.4, y), PA(a, 7.8, y), 0.85, 0.8);
    if (i < stepsN) {
      const b = (stairA[0] + (stairA[1] - stairA[0]) * ((i + 1) / stepsN)) * D, y2 = 6 - 6 * ((i + 1) / stepsN);
      ugLine(PA(a, 5.4, y), PA(b, 5.4, y2), 0.6);           // 楼梯里侧的边
      ugLine(PA(a, 5.4, y + 1), PA(b, 5.4, y2 + 1), 0.9);   // 栏杆扶手
      ugLine(PA(a, 7.75, y + 0.9), PA(b, 7.75, y2 + 0.9), 0.7);   // 墙上的扶手（红线）
      ugLine(PA(a, 5.4, y), PA(a, 5.4, y + 1), 0.55);       // 栏杆竖杆
    }
  }
  // 大厅中间：一圈栏杆围着楼梯井（声线从栏杆上面过去，不反弹）
  ugRing(4.6, 0, 1.1, [], { n: 64, vEvery: 1, vAmp: 0.75, noWall: true });
  ugRing(4.6, 0.55, 0.01, [], { n: 64, vEvery: 999, noWall: true });
  // 井里：楼梯沿着井壁一圈一圈往下转，中间是空的（一圈红栏杆），看不到底（越往下越淡）
  const per = 13 * D, drop = 0.2;
  for (let i = 0; i < 250; i++) {
    const a = 90 * D + i * per, a2 = a + per, y = -i * drop, y2 = y - drop;
    ugLine(PA(a, 1.5, y), PA(a, 4.5, y), 0.85, 0.75);                 // 一级台阶
    ugLine(PA(a, 1.5, y), PA(a2, 1.5, y2), 0.5);                      // 台阶里侧的边
    ugLine(PA(a, 1.5, y + 1), PA(a2, 1.5, y2 + 1), 0.85);             // 中间的栏杆扶手
    if (i % 2 === 0) ugLine(PA(a, 1.5, y), PA(a, 1.5, y + 1), 0.5);   // 栏杆竖杆
    ugLine(PA(a, 4.45, y + 0.9), PA(a2, 4.45, y2 + 0.9), 0.6);        // 井壁上的扶手
  }
  ugBaseNow = 0;
  // 井壁（只有声音碰到才看得到）
  ugRing(4.6, -52, 52, [], { n: 40, vEvery: 4, rings: 3, well: true, vAmp: 0.35 });
  // 街上的门（楼梯顶上）
  const da = 18 * D;
  ugLine(v3(Math.cos(da) * 7.9, 6, Math.sin(da) * 7.9), v3(Math.cos(da) * 7.9, 8.3, Math.sin(da) * 7.9), 1.3);
  ugLine(v3(Math.cos(da + 0.17) * 7.9, 6, Math.sin(da + 0.17) * 7.9), v3(Math.cos(da + 0.17) * 7.9, 8.3, Math.sin(da + 0.17) * 7.9), 1.3);
  ugLine(v3(Math.cos(da) * 7.9, 8.3, Math.sin(da) * 7.9), v3(Math.cos(da + 0.17) * 7.9, 8.3, Math.sin(da + 0.17) * 7.9), 1.3);

  // --- 北边：贴瓷砖的通道 → 电梯（照片 地下.png）
  ugWall(-2, -7.7, -2, -26, { tile: true, lights: true, door: [15.6, 1.1, 2.1] });  // 左边墙上的红门（去楼梯）
  ugWall(2, -7.7, 2, -26, { tile: true, lights: true });
  ugWall(-2, -26, -0.9, -26, { tile: true });
  ugWall(0.9, -26, 2, -26, { tile: true });
  ugRect(v3(-0.9, 0, -26), v3(0.9, 0, -26), v3(0.9, 2.2, -26), v3(-0.9, 2.2, -26), 1.4);   // 电梯门
  ugLine(v3(0, 0, -26), v3(0, 2.2, -26), 1.0);
  ugWall(-1.6, -26, -1.6, -29, { every: 1.5 }); ugWall(1.6, -26, 1.6, -29, { every: 1.5 }); ugWall(-1.6, -29, 1.6, -29, { every: 1.6 });
  for (let y = 0; y > -48; y -= 2.8) ugRect(v3(-1.6, y, -26), v3(1.6, y, -26), v3(1.6, y, -29), v3(-1.6, y, -29), 0.5);  // 电梯井往下
  for (const [x, z] of [[-1.6, -26], [1.6, -26], [1.6, -29], [-1.6, -29]]) ugLine(v3(x, 0, z), v3(x, -48, z), 0.5, 1.5);

  // --- 西边：短通道 → 停车场
  ugWall(-7.4, -3, -14, -3); ugWall(-7.4, 3, -14, 3);
  const [px0, px1, pz0, pz1] = UG.park, ph = 2.6;
  ugWall(px1, pz0, px1, -3, { h: ph }); ugWall(px1, 3, px1, pz1, { h: ph });             // 东墙（中间是通道）
  ugWall(px0, pz0, -60, pz0, { h: ph }); ugWall(-30, pz0, px1, pz0, { h: ph });           // 北墙（中间是大电梯厅）
  ugWall(px0, pz1, px1, pz1, { h: ph });                                                  // 南墙
  ugWall(px0, pz0, px0, -24, { h: ph }); ugWall(px0, -12, px0, pz1, { h: ph });          // 西墙（中间通坡道）
  // 柱子 + 车位线
  for (let x = -92; x <= -22; x += 8) for (let z = -30; z <= 30; z += 7.5) {
    const s = 0.35;
    ugWall(x - s, z - s, x + s, z - s, { h: ph, every: 0.7 }); ugWall(x + s, z - s, x + s, z + s, { h: ph, every: 0.7 });
    ugWall(x + s, z + s, x - s, z + s, { h: ph, every: 0.7 }); ugWall(x - s, z + s, x - s, z - s, { h: ph, every: 0.7 });
  }
  for (let z = -30; z <= 30; z += 7.5) for (let x = -97; x <= -17; x += 2.5) {
    if ((((x + 92) % 8) + 8) % 8 < 0.6) continue;   // 柱子的位置不画
    ugLine(v3(x, 0.02, z - 2.4), v3(x, 0.02, z + 2.4), 0.45);
  }
  // 停着的车（2026-12-04 用户：放 1–2 辆，看得到一个车的轮廓就行）：车身、车顶、车窗、四个轮子；声线会被车挡住反弹
  const parkedCar = (cx, cz, flip) => {
    const W = 0.9, Lh = 2.15, f = flip ? -1 : 1;   // 半宽、半长（车头朝 +z 或 -z）
    const P = (x, y, z) => v3(cx + x, y, cz + z * f);
    ugWalls.push([cx - W, cz - Lh, cx + W, cz - Lh], [cx + W, cz - Lh, cx + W, cz + Lh], [cx + W, cz + Lh, cx - W, cz + Lh], [cx - W, cz + Lh, cx - W, cz - Lh]);
    for (const s of [-1, 1]) {
      const x = s * W;
      // 侧面：车身下沿、腰线、车顶（前后各收进去一点）、前后挡风玻璃的斜线
      ugLine(P(x, 0.35, -Lh), P(x, 0.35, Lh), 1);
      ugLine(P(x, 0.95, -Lh), P(x, 0.95, Lh), 1);
      ugLine(P(x, 0.35, -Lh), P(x, 0.95, -Lh), 1); ugLine(P(x, 0.35, Lh), P(x, 0.95, Lh), 1);
      ugLine(P(x * 0.92, 0.95, -1.15), P(x * 0.88, 1.45, -0.55), 1);   // 后窗
      ugLine(P(x * 0.88, 1.45, -0.55), P(x * 0.88, 1.45, 0.75), 1);    // 车顶
      ugLine(P(x * 0.88, 1.45, 0.75), P(x * 0.92, 0.95, 1.35), 1);     // 前挡风
      ugLine(P(x * 0.9, 1.2, 0.1), P(x * 0.9, 0.95, 0.1), 0.7);        // 车门之间
      // 轮子（一圈）
      for (const wz of [-1.35, 1.35]) for (let i = 0; i < 12; i++) {
        const a0 = (i / 12) * Math.PI * 2, a1 = ((i + 1) / 12) * Math.PI * 2;
        ugLine(P(x * 1.01, 0.32 + Math.sin(a0) * 0.32, wz + Math.cos(a0) * 0.32), P(x * 1.01, 0.32 + Math.sin(a1) * 0.32, wz + Math.cos(a1) * 0.32), 0.9);
      }
    }
    // 前后、车顶的横线
    for (const z of [-Lh, Lh]) { ugLine(P(-W, 0.35, z), P(W, 0.35, z), 1); ugLine(P(-W, 0.95, z), P(W, 0.95, z), 1); }
    ugLine(P(-W * 0.88, 1.45, -0.55), P(W * 0.88, 1.45, -0.55), 1); ugLine(P(-W * 0.88, 1.45, 0.75), P(W * 0.88, 1.45, 0.75), 1);
    ugLine(P(-W * 0.92, 0.95, 1.35), P(W * 0.92, 0.95, 1.35), 0.8); ugLine(P(-W * 0.92, 0.95, -1.15), P(W * 0.92, 0.95, -1.15), 0.8);
  };
  parkedCar(-80.75, -24.6, false);   // 你站的地方（停车场里）旁边那一排
  parkedCar(-65.75, -12.9, true);    // 车道对面

  // 大电梯厅（停车场北边外面）：两扇电梯门
  ugWall(-60, -47, -60, pz0, { h: ph }); ugWall(-30, -47, -30, pz0, { h: ph });
  ugWall(-60, -47, -30, -47, { h: ph, every: 2, door: [9, 1.8, 2.2] });
  ugRect(v3(-41, 0, -47), v3(-39.2, 0, -47), v3(-39.2, 2.2, -47), v3(-41, 2.2, -47), 1.3);
  // 坡道：从停车场西北角往南上到街上（两条车道：↑ ↓）
  ugWall(-114, -24, -100, -24, { h: ph });
  ugWall(-114, -24, -114, 0, { h: ph }); ugWall(-114, 0, -114, 30, { h: ph, y0: 0, y1: 4.5, every: 3 });
  ugWall(-100, 0, -100, 30, { h: ph, y0: 0, y1: 4.5, every: 3, noWall: true });
  ugWall(-107, -6, -107, 0, { h: 1.0, every: 2 }); ugWall(-107, 0, -107, 30, { h: 1.0, y0: 0, y1: 4.5, every: 2 });

  // --- 东边：subway（马路底下）→ 对面的楼梯
  ugWall(7.8, -2.5, 56, -2.5, { tile: true, lights: true });
  ugWall(7.8, 2.5, 56, 2.5, { tile: true, lights: true });
  ugWall(56, -8, 56, -2.5); ugWall(56, 2.5, 56, 8);
  ugWall(56, -8, 66, -8, { y1: 3.6, every: 2 }); ugWall(56, 8, 66, 8, { y1: 3.6, every: 2 });
  for (let i = 0; i <= 21; i++) { const x = 56.5 + i * 0.45, y = i * 0.17; ugLine(v3(x, y, -7.6), v3(x, y, 7.6), 0.8); }
})();

// 看得到的线：被声线碰到就亮（lit），慢慢暗掉；留一点很淡的记忆（mem），所以最后能看出走过哪里
const UGN = ugPos.length / 3;
const ugLit = new Float32Array(UGN), ugMem = new Float32Array(UGN), ugY = new Float32Array(UGN);
const ugBase = Float32Array.from(ugBaseArr);   // 一直在的亮度（楼梯）
ugLit.set(ugBase);
const ugGeo = new THREE.BufferGeometry();
ugGeo.setAttribute("position", new THREE.Float32BufferAttribute(ugPos, 3));
ugGeo.setAttribute("amp", new THREE.Float32BufferAttribute(ugAmp, 1));
const ugLitAttr = new THREE.BufferAttribute(ugLit, 1);
ugLitAttr.setUsage(THREE.DynamicDrawUsage);
ugGeo.setAttribute("lit", ugLitAttr);
const lineShader = (extra, color = "#ffffff") => new THREE.ShaderMaterial({
  uniforms: { fade: { value: CONFIG.ending.depthFade }, color: { value: new THREE.Color(color) } },
  vertexShader: `
    attribute float amp; attribute float lit; uniform float fade; varying float vA;
    void main() {
      vA = min(lit, 1.3) * amp * exp(min(position.y, 0.0) / fade);   // 越往下越淡
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `uniform vec3 color; varying float vA; void main() { gl_FragColor = vec4(color, clamp(vA, 0.0, 1.0)); }`,
  transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, ...extra,
});
const ugMesh = new THREE.LineSegments(ugGeo, lineShader());
ugMesh.frustumCulled = false;
endScene.add(ugMesh);
// 按 2 m 一格分好，照亮的时候只看附近几格
const UG_CELL = 2, ugGrid = new Map();
const cellKey = (ix, iz) => (ix + 2048) * 4096 + (iz + 2048);
for (let i = 0; i < UGN; i++) {
  const x = ugPos[i * 3], z = ugPos[i * 3 + 2];
  ugY[i] = ugPos[i * 3 + 1];
  const k = cellKey(Math.floor(x / UG_CELL), Math.floor(z / UG_CELL));
  if (!ugGrid.has(k)) ugGrid.set(k, []);
  ugGrid.get(k).push(i);
}
// 在 (x, y, z) 附近 R 米照亮：e = 多亮，memK = 留下多少记忆
function lightAt(x, y, z, e, R, memK) {
  for (let ix = Math.floor((x - R) / UG_CELL); ix <= Math.floor((x + R) / UG_CELL); ix++) {
    for (let iz = Math.floor((z - R) / UG_CELL); iz <= Math.floor((z + R) / UG_CELL); iz++) {
      const arr = ugGrid.get(cellKey(ix, iz));
      if (!arr) continue;
      for (const i of arr) {
        const dx = ugPos[i * 3] - x, dz = ugPos[i * 3 + 2] - z;
        const dy = Math.max(0, Math.abs(ugY[i] - y) - 2.4) * 0.8;   // 整面墙（地到天花）一起亮
        const d = Math.sqrt(dx * dx + dz * dz + dy * dy);
        if (d >= R) continue;
        const w = e * (1 - d / R);
        if (w > ugLit[i]) ugLit[i] = w;
        if (w * memK > ugMem[i]) ugMem[i] = w * memK;
      }
    }
  }
}

// 墙也按格子分好（声线每一帧只走不到 1 m，只看附近几格的墙）
const W_CELL = 4;
const wallGrid = [new Map(), new Map()];   // [普通, 楼梯井]
[ugWalls, wellWalls].forEach((list, g) => list.forEach((w) => {
  const L = Math.hypot(w[2] - w[0], w[3] - w[1]), n = Math.max(1, Math.ceil(L / 1));
  for (let i = 0; i <= n; i++) {
    const x = w[0] + (w[2] - w[0]) * (i / n), z = w[1] + (w[3] - w[1]) * (i / n);
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      const k = cellKey(Math.floor(x / W_CELL) + ox, Math.floor(z / W_CELL) + oz);
      if (!wallGrid[g].has(k)) wallGrid[g].set(k, new Set());
      wallGrid[g].get(k).add(w);
    }
  }
}));
// 射线 p + t·d 碰到线段 w 的距离 t（碰不到 = Infinity）
function segHit(px, pz, dx, dz, w) {
  const ex = w[2] - w[0], ez = w[3] - w[1];
  const den = dx * ez - dz * ex;
  if (Math.abs(den) < 1e-9) return Infinity;
  const ax = w[0] - px, az = w[1] - pz;
  const t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den;
  return u >= 0 && u <= 1 ? t : Infinity;
}

// ---------------- 声线（像 Dark Echo）----------------
const RAYMAX = MOBILE ? MOBILE_CFG.rayMax : 1600; // 📱 手机少一点
const rays = [];
let wallStamp = 0;
const rayPos = new Float32Array(RAYMAX * 6), rayA = new Float32Array(RAYMAX * 2);
const rayGeo = new THREE.BufferGeometry();
rayGeo.setAttribute("position", new THREE.BufferAttribute(rayPos, 3).setUsage(THREE.DynamicDrawUsage));
rayGeo.setAttribute("lit", new THREE.BufferAttribute(rayA, 1).setUsage(THREE.DynamicDrawUsage));
rayGeo.setAttribute("amp", new THREE.BufferAttribute(new Float32Array(RAYMAX * 2).fill(1), 1));
const rayMesh = new THREE.LineSegments(rayGeo, lineShader({}, CONFIG.ending.rayColor || "#ffffff"));   // 声线的颜色（用户：试试红色）
rayMesh.frustumCulled = false;
endScene.add(rayMesh);
// 发出 n 条声线：e = 多亮，range = 最多走多远，memK = 留下多少记忆
//   o（可以不给）：dir / spread = 只往某个方向（度，0 = 东）；sp = 速度倍数；dec = 慢下来（秒）；
//                   trail = 尾巴多长（米）；glow = 经过的地方也照亮（光束）；fade = 走多远变暗
function emitRays(p, n, e, range, memK = 0.12, o = {}) {
  for (let i = 0; i < n && rays.length < RAYMAX; i++) {
    const a = o.dir !== undefined ? (o.dir + (Math.random() - 0.5) * 2 * (o.spread || 0)) * D : Math.random() * Math.PI * 2;
    rays.push({ x: p.x, y: p.y + (o.dy0 ? (Math.random() - 0.5) * o.dy0 : 0), z: p.z, dx: Math.cos(a), dz: Math.sin(a), dy: 0, e,
      left: range * (0.75 + Math.random() * 0.5), tr: 0, g: p.y < -0.5 ? 1 : 0, memK,
      sp: o.sp || 1, dec: o.dec || 0, trMax: o.trail || 1.6, glow: o.glow || 0, fade: o.fade || 0 });
  }
}
// 一声在空中炸开（玻璃碎）：往四面八方（多半往下、往外），碰到墙、地面、通道天花板都会反弹（stepRays 里）
function emitBurst(p, n, e, range) {
  for (let i = 0; i < n && rays.length < RAYMAX; i++) {
    const v = 0.3 - 1.3 * Math.pow(Math.random(), 0.8), h = Math.sqrt(Math.max(0, 1 - v * v)), a = Math.random() * Math.PI * 2;
    rays.push({ x: p.x + (Math.random() - 0.5) * 0.6, y: p.y, z: p.z + (Math.random() - 0.5) * 0.6, dx: Math.cos(a) * h, dz: Math.sin(a) * h, dy: v || -0.01, e, left: range * (0.75 + Math.random() * 0.5), tr: 0, g: 0, memK: 0,
      sp: 1, dec: 0, trMax: 1.6, glow: 0, fade: 0 });
  }
}
function stepRays(dt) {
  const sp = CONFIG.ending.raySpeed * Math.min(dt, 0.05);
  for (const r of rays) {
    if (r.dec) r.sp *= Math.exp(-Math.min(dt, 0.05) / r.dec);   // 慢下来
    let s = Math.min(sp * (r.sp || 1), r.left);
    const grid = wallGrid[r.g];
    const stamp = ++wallStamp;   // 同一面墙这一步只算一次
    let best = s, bw = null;
    for (const [x, z] of [[r.x, r.z], [r.x + r.dx * s, r.z + r.dz * s]]) {
      const cell = grid.get(cellKey(Math.floor(x / W_CELL), Math.floor(z / W_CELL)));
      if (!cell) continue;
      for (const w of cell) {
        if (w._s === stamp) continue;
        w._s = stamp;
        const t = segHit(r.x, r.z, r.dx, r.dz, w);
        if (t > 1e-4 && t < best) { best = t; bw = w; }
      }
    }
    r.x += r.dx * best; r.z += r.dz * best; r.left -= best;
    r.tr = Math.min(r.tr + best, r.trMax || 1.6);
    if (r.glow) lightAt(r.x, r.y, r.z, r.e * r.glow, 2.9, 0);   // 光束：经过的通道两边的墙也亮
    if (r.dy) {
      // 有上下方向的声线（玻璃碎）：碰到地面、通道的天花板也会反弹，像真的回声
      r.y += r.dy * best;
      let rr = Math.hypot(r.x, r.z);
      // 大厅的开口只有通道那么高（2.8 m）：更高的地方是圆墙，声线弹回来
      if (r.g === 0 && rr >= 7.95 && rr < 8.6 && r.y > UG.h) {
        const nx = r.x / rr, nz = r.z / rr, dot = r.dx * nx + r.dz * nz;
        if (dot > 0) {
          r.dx -= 2 * dot * nx; r.dz -= 2 * dot * nz;
          r.x = nx * 7.9; r.z = nz * 7.9; rr = 7.9;
          lightAt(r.x, r.y, r.z, r.e, CONFIG.ending.hitRadius, 0);
          r.e *= CONFIG.ending.bounce; r.tr = 0;
        }
      }
      const inHall = rr < 8;
      if (r.g === 0 && r.dy < 0 && r.y <= 0.15) {
        if (rr < 4.4) { r.g = 1; }                                   // 掉进中间的楼梯井：接着往下
        else {
          r.y = 0.15; r.dy = -r.dy * 0.6;                            // 地面：弹起来（弱一点）
          lightAt(r.x, 0, r.z, r.e * 0.8, CONFIG.ending.hitRadius, 0);
          r.e *= 0.85; r.tr = 0;
        }
      } else if (r.dy > 0 && r.y >= (inHall ? 9.5 : UG.h - 0.1)) {
        if (inHall) r.e = 0;                                         // 大厅上面是开的（街上）：声音出去了
        else { r.y = UG.h - 0.1; r.dy = -r.dy; lightAt(r.x, UG.h, r.z, r.e * 0.8, CONFIG.ending.hitRadius, 0); r.e *= 0.85; r.tr = 0; }   // 通道的天花板
      } else if (r.g === 1 && r.y < -34) r.e = 0;                     // 井里太深了：听不到了
    }
    if (bw) {
      // 碰到墙：只有碰到的那一小块亮起来（不留下整个框），声线反弹（弱一点）
      lightAt(r.x, r.y, r.z, r.e, CONFIG.ending.hitRadius, 0);
      const ex = bw[2] - bw[0], ez = bw[3] - bw[1], L = Math.hypot(ex, ez), nx = -ez / L, nz = ex / L;
      const dot = r.dx * nx + r.dz * nz;
      r.dx -= 2 * dot * nx; r.dz -= 2 * dot * nz;
      r.x += r.dx * 0.01; r.z += r.dz * 0.01;
      r.e *= CONFIG.ending.bounce;
      r.tr = 0;
    }
    r.e *= Math.exp(-best / (r.fade || CONFIG.ending.rayFade));
    if (r.dec && r.sp < 0.08) r.e = 0;   // 慢到几乎停下来：消失
  }
  for (let i = rays.length - 1; i >= 0; i--) if (rays[i].e < 0.035 || rays[i].left <= 0) rays.splice(i, 1);
  // 画：每条声线 = 一小段亮线（头亮、尾巴淡）
  for (let i = 0; i < rays.length; i++) {
    const r = rays[i], o = i * 6;
    rayPos[o] = r.x - r.dx * r.tr; rayPos[o + 1] = r.y - r.dy * r.tr; rayPos[o + 2] = r.z - r.dz * r.tr;
    rayPos[o + 3] = r.x; rayPos[o + 4] = r.y; rayPos[o + 5] = r.z;
    rayA[i * 2] = 0; rayA[i * 2 + 1] = Math.min(1, r.e * 1.3);
  }
  rayGeo.setDrawRange(0, rays.length * 2);
  rayGeo.attributes.position.needsUpdate = true;
  rayGeo.attributes.lit.needsUpdate = true;
}
function fadeLines(dt) {
  const k = Math.exp(-dt / CONFIG.ending.glowLife), km = Math.exp(-dt / CONFIG.ending.memLife);
  for (let i = 0; i < UGN; i++) { ugMem[i] *= km; ugLit[i] = Math.max(ugBase[i], ugMem[i], ugLit[i] * k); }
  ugLitAttr.needsUpdate = true;
}

// ---------------- 每种声音：从哪里发出、发多少声线、镜头在哪看 ----------------
//   at(k) = 声音在哪（k = 开始后几秒，L = 声音多长）；burst = 一下响声发几条声线；flow = 持续的声音每秒发几条
//   range = 声线最远走多远（再乘上此刻有多响）；eye / look = 镜头（可以跟着 k 变）
//   synth = 没办法分析声音时，大概的响度节奏 [[第几秒, 多响]]
const doorPos = v3(Math.cos(21 * D) * 7.3, 7, Math.sin(21 * D) * 7.3);
// 你站在哪（2026-12-04 用户：像停车场一样站在一个固定的地方，往前、往左、往上、往下看）：
//   楼梯大厅北边，西边（停车场）和东边（subway）两个路口中间；楼梯在你前面，电梯在你身后
const UG_STAND = v3(0, 1.6, -5.2);
function stairWalk(k, L) {
  // 从门口沿着楼梯绕下来（前 35%）→ 走到中间的楼梯井 → 沿着井里的楼梯一圈圈往下（没有尽头）
  const s = k / Math.max(1, L);
  if (s < 0.35) { const f = s / 0.35, a = (25 + 130 * f) * D; return v3(Math.cos(a) * 6.6, 6 - 6 * f + 1.2, Math.sin(a) * 6.6); }
  const end = v3(Math.cos(155 * D) * 6.6, 1.2, Math.sin(155 * D) * 6.6), entry = v3(0, 1.2, 3.0);
  if (s < 0.42) return end.lerp(entry, (s - 0.35) / 0.07);
  const i = ((s - 0.42) / 0.58) * 110, a = 90 * D + i * 13 * D;   // 和井里台阶一样：每级 13°、低 0.2 m
  return v3(Math.cos(a) * 3.0, -i * 0.2 + 1.2, Math.sin(a) * 3.0);
}
const carPath = [v3(-110.5, 5.6, 30), v3(-110.5, 1.2, 1), v3(-110.5, 1.2, -18.75), v3(-100, 1.2, -18.75), v3(-40, 1.2, -18.75)];
function carAt(k, L) {
  const lens = []; let tot = 0;
  for (let i = 0; i < carPath.length - 1; i++) { lens.push(carPath[i].distanceTo(carPath[i + 1])); tot += lens[i]; }
  let d = THREE.MathUtils.clamp(k / Math.max(1, L * 0.9), 0, 1) * tot;
  for (let i = 0; i < lens.length; i++) { if (d <= lens[i]) return carPath[i].clone().lerp(carPath[i + 1], d / lens[i]); d -= lens[i]; }
  return carPath[carPath.length - 1].clone();
}
const pulses = (list) => (k) => list.reduce((m, [t, a]) => Math.max(m, k >= t ? a * Math.exp(-(k - t) * 9) : 0), 0);
const ECHO = {
  // 玻璃：镜头先贴近楼梯大厅，跟着声音散开慢慢往后、往上拉，最后看到整个地下有多大
  // 玻璃：站着不动；碎的那一下看着大厅，声音大了以后转向马路对面（东，subway），再转到另一边（西，停车场）—— 两条通道一下子出来
  //   2026-12-04 用户：玻璃的声音从上面传下来，再散到每条通道里。先抬头看碎的那一下，再跟着声音看过去，稍微拉远
  glass: { at: () => v3(0, 1.2, 0), burst: 300, range: 220,
    //   2026-12-04 第三次（用户：光束太极端，按真实的回声来做）：
    //   玻璃在大厅上方碎掉 → 声音像一个球一样往下、往外炸开 → 碰到大厅的圆墙、地面反弹（照亮墙的上上下下）→
    //   一部分掉进中间的楼梯井 → 剩下的从大厅的开口漏出去，在通道里地面和天花板之间来回弹着往两边走，越来越弱
    noOnset: true, minK: 8,
    custom: (k, S) => {
      if (!S.fell) { S.fell = true; emitBurst(v3(0, 8.5, 0), 600, 1, 230); }            // 碎的那一下
      if (k > 0.5 && !S.landed) { S.landed = true; emitBurst(v3(0, 8.5, 0), 200, 0.5, 120); } // 碎片落下来的第二声（小一点）
      // 2026-12-04 用户：声音一直在大厅里打转，到不了两边的隧道 → 不那么贴现实：一部分声音落地以后顺着两边的隧道走出去
      if (k > 0.4 && !S.tunnels) {
        S.tunnels = true;
        const o = { spread: 14, fade: 130, glow: 0.3, dy0: 1.6 };
        emitRays(v3(0, 1.4, 0), 170, 0.9, 115, 0, { ...o, dir: 0 });     // 东：subway → 马路对面
        emitRays(v3(0, 1.4, 0), 170, 0.9, 115, 0, { ...o, dir: 180 });   // 西：通道 → 停车场
      }
    },
    eye: (k) => UG_STAND.clone().lerp(v3(0, 5, -13), THREE.MathUtils.smootherstep(k, 1.2, 3.0)),
    look: (k) => {
      const sm = THREE.MathUtils.smootherstep;
      const p = v3(0, 8.5, 0.5).lerp(v3(0, 0, 0), sm(k, 0.25, 1.2));         // 抬头看碎 → 看着声音落到地上
      p.lerp(v3(40, 1, 0), sm(k, 1.4, 2.6));                                 // 声音传出去：看向马路对面
      return p.lerp(v3(-50, 1, -1), sm(k, 3.6, 4.8));                        // 再看另一边的停车场
    },
    synth: pulses([[0.05, 1], [0.45, 0.6], [1.0, 0.45], [1.7, 0.3]]) },
  // 门：抬头看楼梯顶上街上的门
  door: { at: () => doorPos, burst: 320, range: 70, eye: () => UG_STAND, look: () => doorPos.clone().setY(5.5),
    synth: pulses([[0.1, 0.9], [0.7, 0.5], [1.5, 0.4]]) },
  // 脚步：视线跟着脚步，从门口沿楼梯下来，再往下看进中间的楼梯井（走到栏杆边往下看）
  //   走到井里以后：镜头抬高、往后拉，从上面往下看进楼梯井（像用户画的 staircase），看着脚步一圈圈往下走远
  steps: { at: stairWalk, burst: 200, range: 40,
    eye: (k, L) => UG_STAND.clone().lerp(v3(0.3, 9, -6.8), THREE.MathUtils.smootherstep(k / Math.max(1, L), 0.33, 0.5)),
    look: (k, L) => { const p = stairWalk(k, L), s = k / Math.max(1, L); return s < 0.4 ? p : v3(0, Math.min(-4, p.y - 4), 0.3); },
    synth: (k) => (k % 0.5 < 0.06 ? 0.6 : 0.05) },   // 一步一步
  // 电梯：转身看身后的通道，尽头是电梯
  lift: { at: () => v3(0, 1.2, -25.4), burst: 260, range: 80, eye: () => UG_STAND, look: () => v3(0, 1.3, -27),
    synth: pulses([[0.2, 0.85], [1.2, 0.6], [2.3, 0.55], [3.4, 0.45]]),
    extra: (k) => lightAt(0, -k * 5, -27.5, 0.55, 3, 0) },   // 电梯往下：井里一层一层亮下去，看不到底
  bus: { at: (k) => v3(9 + k * 7.5, 2.4, 0), burst: 70, flow: 150, range: 70, eye: () => v3(9.5, 1.6, 0), look: () => v3(60, 1.3, 0),
    synth: (k) => 0.25 + 0.55 * Math.sin(Math.min(1, k / 6.5) * Math.PI) },
  // 车：你像一个人站在停车场里（固定不动），看着车从坡道开下来、从你面前开过去（头跟着车稍微转一点）
  car: { at: carAt, burst: 90, flow: 170, range: 95, grow: true, eye: () => v3(-84, 1.6, -31),
    look: (k, L) => v3(-107, 1.4, -2).lerp(carAt(k, L).setY(1.3), 0.35),
    synth: (k) => 0.2 + 0.6 * Math.min(1, k / 6) },
};

// ---------------- 声音 ----------------
//   地下的回声：干声 + 长长的回声（自己做的混响）；每个声音还接一个分析器（AnalyserNode），读它此刻有多响
let endAudio = null;
function endAudioInit() {
  if (endAudio !== null) return endAudio;
  endAudio = false;
  try {
    const ctx = amb ? amb.ctx : new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    const c = CONFIG.ending;
    const out = ctx.createGain(); out.gain.value = c.volume; out.connect(ctx.destination);
    const input = ctx.createGain();
    const dry = ctx.createGain(); dry.gain.value = 0.75;
    const wet = ctx.createGain(); wet.gain.value = c.wet;
    const conv = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * c.reverb), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    conv.buffer = ir;
    const send = ctx.createBiquadFilter(); send.type = "lowpass"; send.frequency.value = 2400;
    input.connect(dry).connect(out);
    input.connect(send);
    send.connect(conv).connect(wet).connect(out);
    endAudio = { ctx, input, send, out };
  } catch (e) { console.warn("ending audio:", e.message); }
  return endAudio;
}
// 先把要用的声音载入（按 ENTER 的时候）
function endPreload() {
  endAudioInit();
  for (const kind of new Set(ending.list)) {
    const s = CONFIG.ending.sounds[kind];
    if (!s || !s.src || ending.els[kind]) continue;
    const el = new Audio(s.src);
    el.preload = "auto";
    ending.els[kind] = el;
  }
}
// 公交：还没有录音 → 头顶压过去的低沉轰鸣（噪声 + 很低的嗡嗡，慢慢变大再变小）
function busRumble(len, dest) {
  const ctx = endAudio.ctx, T = ctx.currentTime;
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 1.2;
  lp.frequency.setValueAtTime(110, T); lp.frequency.linearRampToValueAtTime(260, T + len * 0.45); lp.frequency.linearRampToValueAtTime(90, T + len);
  const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(38, T); o.frequency.linearRampToValueAtTime(46, T + len * 0.45); o.frequency.linearRampToValueAtTime(34, T + len);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(1.1, T + len * 0.45); g.gain.linearRampToValueAtTime(0, T + len);
  const go = ctx.createGain(); go.gain.value = 0.6;
  n.connect(lp).connect(g); o.connect(go).connect(g); g.connect(dest);
  n.start(T); o.start(T); n.stop(T + len + 0.1); o.stop(T + len + 0.1);
}
// 放一个声音：返回 { an 分析器（没有就 null）}
function endPlay(kind, len) {
  const A = endAudio, s = CONFIG.ending.sounds[kind], el = ending.els[kind];
  const play = { an: null, data: null, el: null, end: now() + len };
  let node = null;
  if (A) {
    const ctx = A.ctx, T = ctx.currentTime;
    node = ctx.createGain();
    node.connect(A.input);
    // Mini：越来越大、越来越空（回声越来越多）
    if (ECHO[kind].grow) {
      node.gain.setValueAtTime(0.35, T); node.gain.linearRampToValueAtTime(1.3, T + len);
      const more = ctx.createGain(); more.gain.setValueAtTime(0.1, T); more.gain.linearRampToValueAtTime(1.6, T + len);
      node.connect(more).connect(A.send);
    }
    play.an = ctx.createAnalyser(); play.an.fftSize = 1024;
    play.data = new Float32Array(play.an.fftSize);
    node.connect(play.an);
  }
  if (kind === "bus" && !s.src) { if (A) busRumble(len, node); }
  else if (el) {
    if (A) { if (!el._src) el._src = A.ctx.createMediaElementSource(el); else el._src.disconnect(); el._src.connect(node); }
    try { el.currentTime = s.from || 0; } catch (e) { /* 还没载入 */ }
    el.volume = 1;
    el.play().catch(() => {});
    play.el = el;
  }
  ending.playing.push(play);
  return play;
}
// 这个声音放多久（文件比设定的短就按文件的长度）
function endLen(kind) {
  const s = CONFIG.ending.sounds[kind], el = ending.els[kind];
  let len = s.len;
  if (el && isFinite(el.duration) && el.duration > 0) len = Math.min(len, el.duration - (s.from || 0));
  return Math.max(2, len);
}
// 此刻有多响（0~1）：有分析器就真的读，没有就按 synth 的节奏
function loudness(S, k) {
  const p = S.play;
  if (p && p.an && endAudio && endAudio.ctx.state === "running") {
    p.an.getFloatTimeDomainData(p.data);
    let sum = 0;
    for (let i = 0; i < p.data.length; i++) sum += p.data[i] * p.data[i];
    return Math.min(1, Math.sqrt(sum / p.data.length) * 4.5);
  }
  return ECHO[S.kind].synth(k);
}

// ---------------- 流程 ----------------
// 每一帧（街上）：拼完了、没有效果在放 → 等 wait 秒 → 出现入口
function checkEnding(dt) {
  if (ending.phase || !started || !edgeFound || !edgeFound.length) return;
  const complete = edgeFound.every((x) => x);
  const busy = cine || slope || stairs.cam || (stairs.t0 !== null && !stairs.ended) || hist.t0 !== null || plank.t0 !== null ||
    lift.t0 !== null || walker || trip.phase || glow.k > 0 || (guide && guide.on);
  ending.ready = complete && !busy ? ending.ready + dt : 0;
  if (ending.ready >= CONFIG.ending.wait) {
    ending.phase = "offer";
    enterBtn.classList.add("shown");
  }
}

function enterUnderground() {
  if (ending.phase && ending.phase !== "offer") return;
  ending.phase = "approach";
  ending.t0 = now();
  ending.list = endLog.slice();
  enterBtn.classList.remove("shown");
  dragging = false; velocity = pitchVelocity = 0;
  tip.m = null;
  document.body.classList.add("ending");
  // 从哪里出发：现在镜头的位置和方向
  ending.from = { p: camera.position.clone(), ry: camera.rotation.y, rx: camera.rotation.x };
  endPreload();
  prepRewind();
}

// ---------------- 倒放 ----------------
//   走到楼中央以后：楼一块块飞回去（后拼的先走），一直到楼没了；
//   同时这一局听到过的声音倒着、加速一起放（像磁带倒带）
const rewindBufs = [];
function prepRewind() {
  const A = endAudio;
  if (!A) return;
  const kinds = [...new Set(ending.list.slice().reverse())];   // 后听到的先倒
  for (const kind of kinds) {
    const s = CONFIG.ending.sounds[kind];
    if (!s || !s.src) continue;
    fetch(s.src).then((r) => r.arrayBuffer()).then((ab) => A.ctx.decodeAudioData(ab)).then((buf) => {
      const sr = buf.sampleRate, a = Math.floor((s.from || 0) * sr), b = Math.min(buf.length, a + Math.floor(s.len * sr));
      const out = A.ctx.createBuffer(buf.numberOfChannels, b - a, sr);
      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        const src = buf.getChannelData(ch), dst = out.getChannelData(ch);
        for (let i = 0; i < b - a; i++) dst[i] = src[b - 1 - i];   // 倒过来
      }
      rewindBufs.push({ buf: out, order: kinds.indexOf(kind) });
    }).catch(() => {});
  }
}
function startRewind(dur) {
  const t = now(), n = fragments.length, each = CONFIG.ending.rewindEach;
  // 后拼的先飞走；每块慢慢沿原来的路线飞回它来的那块玻璃
  fragments.forEach((f, i) => { const r = (n - 1 - i) / Math.max(1, n - 1); f.rw = t + Math.pow(r, 0.85) * Math.max(0.5, dur - each); });
  // 挑几块来看着它飞回去（用户：往上、往左、往右看）：把这段时间分成几段，每段挑一块最高（楼顶）或最靠边（侧面）的
  ending.watch = [];
  const span = Math.max(0.5, dur - each), parts = CONFIG.ending.watchCount;
  for (let w = 0; w < parts; w++) {
    const a = t + (w / parts) * span, b = t + ((w + 1) / parts) * span;
    let best = null, bestV = -1e9;
    for (const f of fragments) {
      if (!f.mid || f.rw < a || f.rw >= b) continue;
      const v = (w % 2 === 0 ? f.mid.y * 1.2 : Math.abs(f.mid.x)) + Math.random() * 2;   // 轮流：楼顶的、侧面的
      if (v > bestV) { bestV = v; best = f; }
    }
    if (best) ending.watch.push(best);
  }
  const A = endAudio, c = CONFIG.ending;
  if (!A) return;
  const T = A.ctx.currentTime;
  rewindBufs.sort((a, b) => a.order - b.order).forEach((r, i, arr) => {
    const src = A.ctx.createBufferSource();
    src.buffer = r.buf;
    src.playbackRate.value = c.rewindRate;
    const at = T + (i / Math.max(1, arr.length)) * dur * 0.7, L = Math.min(r.buf.duration / c.rewindRate, dur);
    const g = A.ctx.createGain();
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.9, at + 0.15);
    g.gain.setValueAtTime(0.9, Math.max(at + 0.15, at + L - 0.3)); g.gain.linearRampToValueAtTime(0, at + L);
    src.connect(g).connect(A.input);
    src.start(at); src.stop(at + L + 0.05);
  });
}

// 进场的几步（还在街上画）：走到楼的正中央 → 抬头看楼顶 → 翻过来 → 变黑
//   每一帧在 tick 里调用，算好 ending.cam（镜头的位置和角度），tick 用它盖掉平常的镜头
function updateEndingIntro(t) {
  const c = CONFIG.ending, F = ending.from, s = t - ending.t0;
  if (amb) amb.master.gain.setTargetAtTime(0, amb.ctx.currentTime, 1.2);   // 街上的声音慢慢没了
  const target = v3(buildingPos.x, buildingPos.y + CONFIG.eyeHeight, buildingPos.z);
  const sm = THREE.MathUtils.smootherstep;
  // 2026-12-04 第三版（用户：倒放 + 翻转太怪）：
  //   一直面向你画的街景，往后退进楼的正中央 → 从楼里看着街景，碎片一块块飞回街上的窗子里 →
  //   整个人看着街景往下沉 → 全黑 → 开始
  // 第五版（用户：倒退着进去不知道自己进了楼）：
  //   ① 转身面向楼，看着楼走到正中间 → ② 在里面转过来，看街（站着的正常高度）→
  //   ③ 楼的线沿原来飞来的路线慢慢飞回去、贴回玻璃里，灰掉的玻璃重新亮起来 → ④ 看着街往下沉 → 全黑
  const dx = target.x - F.p.x, dz = target.z - F.p.z;
  let ryB = Math.atan2(-dx, -dz);
  ryB = F.ry + Math.atan2(Math.sin(ryB - F.ry), Math.cos(ryB - F.ry));   // 面向楼（转近的那一边）
  const ryS = ryB + Math.atan2(Math.sin(-ryB), Math.cos(-ryB));          // 再转过来面向街景
  const T1 = c.approach, T2 = T1 + c.turnBack, T3 = T2 + c.rewind, T4 = T3 + c.descend;
  const face = sm(s, 0, T1 * 0.4), go = sm(s, T1 * 0.2, T1), back = sm(s, T1, T2), rise = sm(s, T1 * 0.5, T2);
  const sink = Math.pow(THREE.MathUtils.clamp((s - T3) / c.descend, 0, 1), 1.6);
  if (s >= T2 - 0.3 && !ending.rewound) { ending.rewound = true; startRewind(c.rewind); }
  const pos = F.p.clone().lerp(target, go).add(v3(0, c.raise * rise - c.sink * sink, 0));
  const ryBase = F.ry + (ryB - F.ry) * face + (ryS - ryB) * back, rxBase = F.rx + (pitchBase - F.rx) * face;
  // 飞回去的时候：头跟着挑出来的那一块转（往上看楼顶的、往左右看侧面的），沉下去之前转回来看街
  const L = ending.look || (ending.look = { y: 0, p: 0, t: t });
  const step = Math.min(0.1, Math.max(0, t - L.t)); L.t = t;
  let wy = 0, wp = 0;
  if (s > T2 && s < T3 + 0.3 && ending.watch) {
    const each = c.rewindEach;
    const f = ending.watch.find((x) => t >= x.rw - 0.4 && t <= x.rw + each);
    if (f) {
      const P = f.mid.clone().multiplyScalar(f.obj.scale.x).add(f.obj.position).sub(pos);
      wy = THREE.MathUtils.clamp(Math.atan2(Math.sin(Math.atan2(-P.x, -P.z) - ryBase), Math.cos(Math.atan2(-P.x, -P.z) - ryBase)), -1.4, 1.4);
      wp = THREE.MathUtils.clamp(Math.atan2(P.y, Math.hypot(P.x, P.z)) - rxBase, -0.2, 1.0);
    }
  }
  const a = Math.min(1, step * 2.2);
  L.y += (wy - L.y) * a; L.p += (wp - L.p) * a;
  ending.cam = { p: pos, ry: ryBase + L.y - mobilePeek()[0], rx: rxBase + L.p + mobilePeek()[1], rz: 0 }; // 📱 手机可以偷看一点
  if (s >= T4 - c.fade && !blackout.classList.contains("on")) {   // 沉到最后慢慢变黑
    blackout.style.transitionDuration = `${c.fade}s`;
    blackout.classList.add("on");
  }
  if (s >= T4 + 0.2) {
    ending.phase = "dark";
    ending.t0 = t;
    ending.cam = null;
    endCam.position.copy(UG_STAND);
    ending.yaw = 0; ending.pitch = -0.2;
  }
}

// 每一帧（翻过来以后，只画地下）
function updateEnding(t, dt) {
  const c = CONFIG.ending;
  if (blackout.classList.contains("on")) { blackout.style.transitionDuration = "0s"; blackout.classList.remove("on"); }
  if (amb) amb.master.gain.setTargetAtTime(0, amb.ctx.currentTime, 0.5);

  // 下一个声音
  const startStep = (start) => {
    ending.i++;
    if (ending.i >= ending.list.length) { ending.phase = "outro"; ending.t0 = start; ending.step = null; return; }
    const kind = ending.list[ending.i];
    const len = endLen(kind);
    ending.step = { kind, at: start + c.turn, len, played: false, slow: 0, last: -9, acc: 0, play: null };
  };
  if (ending.phase === "dark" && t - ending.t0 >= c.dark) { ending.phase = "play"; ending.i = -1; startStep(t); }
  const S = ending.step;
  if (ending.phase === "play" && S) {
    const E = ECHO[S.kind];
    if (!S.played && t >= S.at) {
      S.played = true; S.t0 = t;
      S.play = endPlay(S.kind, S.len);
    }
    if (S.played) {
      const k = t - S.t0;
      if (E.custom) E.custom(k, S);   // 自己安排的（玻璃：掉下来 → 散开 → 两道光束），不受声音长短限制
      if (k <= S.len) {
        // 声音有多响 → 发多少声线、走多远
        const lvl = loudness(S, k), p = E.at(k, S.len);
        const onset = lvl > 0.06 && lvl > S.slow * 1.45 + 0.03 && t - S.last > 0.13;
        if ((onset && !E.noOnset && (!E.custom || S.landed)) || (k === 0 && !E.custom)) {
          S.last = t;
          emitRays(p, Math.round(Math.max(16, E.burst * Math.min(1, lvl * 1.2))), THREE.MathUtils.clamp(0.4 + lvl * 0.8, 0, 1), E.range * (0.45 + 0.55 * lvl), E.memK);
        }
        if (E.flow) {
          S.acc += E.flow * lvl * dt;
          const n = Math.floor(S.acc);
          if (n) { S.acc -= n; emitRays(p, n, 0.3 + lvl * 0.6, E.range * (0.4 + 0.6 * lvl), E.memK); }
        }
        S.slow += (lvl - S.slow) * Math.min(1, dt * 2.5);
        if (E.extra) E.extra(k);
      }
      // 声音放完 + 声线差不多都没了 → 下一个
      const minK = Math.max(S.len, c.minEcho, E.minK || 0);   // E.minK：这个声音的画面至少要多久（玻璃的光束要走完）
      if (k > minK && (rays.length < 25 || k > minK + c.maxTail)) startStep(t + c.gap);
    }
  }
  if (ending.phase === "outro" && t - ending.t0 >= c.endHold && rays.length < 10) {
    ending.phase = "thanks";
    thanksEl.classList.add("shown");
  }

  // 声音到时间就淡掉
  for (const p of ending.playing) {
    if (!p.el) continue;
    const left = p.end - t;
    p.el.volume = THREE.MathUtils.clamp(left / 1.2, 0, 1);
    if (left <= 0) p.el.pause();
  }
  ending.playing = ending.playing.filter((p) => p.end > t);

  stepRays(dt);
  fadeLines(dt);

  // 镜头：在黑里慢慢飞到这个声音的位置看
  const cur = ending.step;
  if (cur) {
    const E = ECHO[cur.kind], k = cur.played ? t - cur.t0 : 0;
    const a = Math.min(1, dt * (cur.played ? 1.6 : 2.0));
    endCam.position.lerp(E.eye(k, cur.len), a);
    // 像人转头：按左右 / 上下的角度慢慢转过去（转近的那一边）
    const d = E.look(k, cur.len).sub(endCam.position);
    const wy = Math.atan2(-d.x, -d.z), wp = Math.atan2(d.y, Math.hypot(d.x, d.z));
    ending.yaw += Math.atan2(Math.sin(wy - ending.yaw), Math.cos(wy - ending.yaw)) * a;
    ending.pitch += (THREE.MathUtils.clamp(wp, -1.45, 1.3) - ending.pitch) * a;
  }
  endCam.rotation.set((ending.pitch || 0) + mobilePeek()[1], (ending.yaw || 0) - mobilePeek()[0], 0, "YXZ"); // 📱 手机可以偷看一点
  endCam.aspect = innerWidth / innerHeight;
  endCam.updateProjectionMatrix();
  renderer.setRenderTarget(null);
  renderer.render(endScene, endCam);
  // 线稍微粗一点（用户：细线容易混在一起）：错开不到 1 个像素再画一遍，叠起来
  if (c.thick > 0) {
    const w = innerWidth, h = innerHeight;
    renderer.autoClear = false;
    endCam.setViewOffset(w, h, c.thick, c.thick * 0.6, w, h);
    renderer.render(endScene, endCam);
    endCam.clearViewOffset();
    renderer.autoClear = true;
  }
}


// 视角：刚好看到整张画的高度。画里的地平线（= 眼睛高度）不在正中，所以平常稍微低头一点
let pitchBase = 0;
let baseFov = 60;   // 不放大时的视野（度）
function updateProjection() {
  camera.aspect = innerWidth / innerHeight;
  if (panoHeight) {
    const up = Math.atan((VH * panoHeight) / R);          // 地平线到画顶
    const down = Math.atan(((1 - VH) * panoHeight) / R);  // 地平线到画底
    baseFov = THREE.MathUtils.radToDeg(up + down) / CONFIG.zoom;
    if (MOBILE && camera.aspect < 1) baseFov = Math.max(baseFov, MOBILE_CFG.portraitFov); // 📱 竖屏：上下看得多一点，左右才不会太窄
    camera.fov = baseFov / zoomNow;
    pitchBase = (up - down) / 2;
  }
  camera.updateProjectionMatrix();
}

// ======================================================
// 10. 控制：转身、走动、头
// ======================================================
let started = false;
let yawTarget = 0, yaw = 0;                       // 拖动的转向（弧度，往右为正）
let pitchTarget = 0, pitch = 0;                   // 抬头 / 低头（弧度，抬头为正）
let look = 0;                                     // 现在真正朝哪里（拖动 + 头）
const walkTarget = new THREE.Vector3();           // 滚轮走到哪
const walk = new THREE.Vector3();
let headTarget = 0, head = 0;                     // 头左右 -1 ~ 1
let headYTarget = 0, headY = 0;                   // 头上下 -1 ~ 1
let leanTarget = 0, lean = 0;                     // 往前倾 -1 ~ 1

// 抬头 / 低头的范围
const clampPitch = (p) => THREE.MathUtils.clamp(p,
  -THREE.MathUtils.degToRad(CONFIG.pitchDown), THREE.MathUtils.degToRad(CONFIG.pitchUp));

// 调试用：index.html?pos=-8,-6&yaw=55 → 一打开就站在那里、朝那个方向（还可以加 &pitch=30）
const params = new URLSearchParams(location.search);
if (params.has("pos")) {
  const [x, z] = params.get("pos").split(",").map(Number);
  walkTarget.set(x, 0, z);
  walk.copy(walkTarget);
}
if (params.has("yaw")) yawTarget = yaw = THREE.MathUtils.degToRad(Number(params.get("yaw")));
if (params.has("pitch")) pitchTarget = pitch = clampPitch(THREE.MathUtils.degToRad(Number(params.get("pitch"))));

// 10a. 鼠标：左右拖 = 转身；上下拖 = 抬头 / 低头；没怎么动就松手 = 点击
let dragging = false, lastX = 0, lastY = 0, velocity = 0, pitchVelocity = 0, downX = 0, downY = 0;

stage.addEventListener("pointerdown", (e) => {
  if (trip.phase) { downX = e.clientX; downY = e.clientY; trip.drag = { x: e.clientX, y: e.clientY }; return; } // 月亮之旅：拖 = 转头看，点 = 点月亮 / 镜子
  if (!started || cine || (ending.phase && ending.phase !== "offer")) return;      // 镜头在自动转的时候 / 大结局不能拖
  if (!tip.finger) tip.m = null;     // 拖动的时候不显示玻璃旁边的小字
  dragging = true;
  lastX = downX = e.clientX;
  lastY = downY = e.clientY;
  velocity = pitchVelocity = 0;
  stage.classList.add("dragging");
  try { stage.setPointerCapture(e.pointerId); } catch (err) { /* 📱 手指已经离开 */ }
});

stage.addEventListener("pointermove", (e) => {
  if (!dragging) {
    // 鼠标停在玻璃上 → 手指光标
    if (trip.active && trip.drag) { tripDrag(e.clientX - trip.drag.x, e.clientY - trip.drag.y); trip.drag = { x: e.clientX, y: e.clientY }; return; }
    if (trip.active) stage.style.cursor = tripUnder(e) ? "pointer" : "";
    else if (started && !cine) {
      const m = moonUnder(e) ? moon : glassUnder(e);
      stage.style.cursor = m ? "pointer" : "";
      if (!handCursor.classList.contains("shown")) setTip(m, e.clientX, e.clientY, false); // D：玻璃旁边的小字
    }
    return;
  }
  const dx = e.clientX - lastX;
  lastX = e.clientX;
  // 像抓住画面往一边拉：往左拖 → 看向右边
  let d = (-dx / innerWidth) * THREE.MathUtils.degToRad(CONFIG.dragSpeed) / zoomNow; // 放大的时候拖得慢一点
  if (CONFIG.dragInvert) d = -d;
  if (mobileDragYaw(d)) return;   // 📱 转手机模式：单指只左右补一点转向（上下由手机决定）
  yawTarget += d;
  velocity = d;

  // 上下：往下拖 → 画面往下走 → 抬头看到更上面
  const dy = e.clientY - lastY;
  lastY = e.clientY;
  let p = (dy / innerHeight) * THREE.MathUtils.degToRad(CONFIG.pitchSpeed);
  if (CONFIG.pitchInvert) p = -p;
  pitchTarget = clampPitch(pitchTarget + p);
  pitchVelocity = p;
});

function endDrag(e) {
  if (!dragging) return;
  dragging = false;
  stage.classList.remove("dragging");
  if (e && Math.hypot(e.clientX - downX, e.clientY - downY) < (MOBILE ? MOBILE_CFG.tapMove : 5)) { // 📱 手指抖得多
    velocity = pitchVelocity = 0;
    if (moonUnder(e)) return moonClick();
    const m = glassUnder(e);
    if (m) clickGlass(m); // 玻璃里有新的楼，这一下才算数
  }
}
stage.addEventListener("pointerup", (e) => {
  if (trip.phase) { trip.drag = null; if (trip.active && Math.hypot(e.clientX - downX, e.clientY - downY) < (MOBILE ? MOBILE_CFG.tapMove : 5)) tripClick(tripUnder(e)); return; }
  endDrag(e);
});
stage.addEventListener("pointercancel", () => endDrag(null));
stage.addEventListener("pointerleave", () => { if (!tip.finger) tip.m = null; }); // 鼠标离开画面：小字收起来

// 10b. 滚轮 / 触控板双指 = 往真正看的方向走（只能在 walk 的范围里）
stage.addEventListener("wheel", (e) => {
  e.preventDefault(); // 不让页面缩放
  if (!started || cine || trip.phase || slope) return; // 镜头在自动转 / 月亮之旅 / 坡道画面的时候不能走
  const k = e.ctrlKey ? 5 : 1; // 双指缩放的数值比较小，放大一点
  walkBy(-e.deltaY * CONFIG.wheelSpeed * k);
}, { passive: false });

// 往前 / 往后走 d 米（滚轮、头共用）
//   往前走到头（walk.forward）以后，再往前 = 镜头放大（最多 zoomMax 倍，不变形）；往回先缩小，再往后走
let zoomTarget = 1, zoomNow = 1;
if (params.has("zoom")) zoomTarget = Number(params.get("zoom")); // 调试：index.html?pos=0,-18&zoom=1.4
function walkBy(d) {
  const f = forward(look);
  if (d < 0 && zoomTarget > 1) { zoomTarget = Math.max(1, zoomTarget + d * CONFIG.zoomPerMeter); return; }
  const wantZ = walkTarget.z + f.z * d;
  walkTarget.addScaledVector(f, d);
  clampWalk(walkTarget);
  const over = walkTarget.z - wantZ;  // 被"最前面"挡住、没走成的距离
  if (d > 0 && over > 0 && -f.z > 0.5) zoomTarget = Math.min(CONFIG.zoomMax, zoomTarget + over * CONFIG.zoomPerMeter);
}

// 看向 a 方向时，"前"和"右"是哪边
function forward(a) { return new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)); }
function right(a) { return new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); }

// 10c. 摄像头：头 = 转身 / 前后走，一根手指 = 光标（起始页选 "start with camera"）
let landmarker = null;      // 脸
let handLandmarker = null;  // 手
let usingCamera = false;
let center = null, centerWidth = null, centerY = null;
let raw = 0, rawWidth = 0, rawY = 0;
let lastVideoTime = -1;
let turnRate = 0, walkRate = 0;   // 头给的"摇杆"：-1 ~ 1
const HAND_MODEL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

async function begin(withCamera) {
  startBtn.disabled = true;
  if (startCamBtn) startCamBtn.disabled = true;
  started = true;
  if (MOBILE) mobileBegin();   // 📱 解锁声音、打开转手机（要在点按钮的这一下做）
  startAmbience();   // 背景音（街道 + 风 + 雨），要在点按钮的这一下开始，浏览器才让放声音
  theme = themeTarget = 1;                  // 直接变成 Kingston 此刻的样子（不过渡）
  env.justStarted = true;
  lastFound = now();
  document.body.classList.add("play");
  simToggle.classList.add("shown");
  // 起始页淡掉以后马上开始引导（鼠标一套、摄像头一套）
  const go = (mode, ms) => setTimeout(() => { intro.classList.add("gone"); startGuide(mode); }, ms);
  if (!withCamera) {
    statusEl.textContent = "";
    go(MOBILE ? mobileGuideMode() : "mouse", 600);   // 📱 手机：touch / motion 两套引导
    return;
  }
  try {
    statusEl.textContent = "opening camera…";
    await initCamera();
    statusEl.textContent = "loading face and hand tracking…";
    await (trackerReady || (trackerReady = initTracker()));   // 看说明的时候已经在载入了
    usingCamera = true;
    setCamButton(true);   // 右下角：随时可以关掉摄像头（关掉以后可以再打开）
    statusEl.textContent = "";
    go("camera", 600);
  } catch (err) {
    console.warn(err);
    stopCamera();
    statusEl.textContent = "camera unavailable — using the mouse";
    go("mouse", 1800);
  }
}
const startCamBtn = document.getElementById("startCam");
startBtn.addEventListener("click", () => begin(false));
// 选了摄像头：先出说明（需要空间、随时可以关掉）；同时在后台先把人脸 / 手的识别载入，正式开始时不会卡那么久
const camNote = document.getElementById("camNote");
let trackerReady = null;   // 载入中的 Promise
if (startCamBtn) startCamBtn.addEventListener("click", () => {
  if (!camNote) return begin(true);
  intro.querySelector(".buttons").classList.add("hidden");
  camNote.classList.remove("hidden");
  trackerReady ||= initTracker().catch((e) => { trackerReady = null; throw e; });
});
document.getElementById("camGo")?.addEventListener("click", () => begin(true));
document.getElementById("camNo")?.addEventListener("click", () => begin(false));

// 右下角：随时关掉摄像头，换成鼠标（引导正在教摄像头的话，换成鼠标那一套）
const camOffBtn = document.getElementById("camOff");
function cameraOff() {
  if (!usingCamera) return;
  usingCamera = false;
  stopCamera();
  turnRate = walkRate = 0; headYTarget = 0;
  hand.seen = false; hand.fake = false;
  setCamButton(false);   // 按钮还在，变成 CAMERA ON（随时可以再打开）
  if (guide.on && guide.mode === "camera") guideSwitchTo("mouse", deskSteps("mouse")); // 摄像头那一句 → 鼠标那套同一句
  centerMsg(CONFIG.msg.cameraOff, 2.4);
}
// 关掉以后再打开（2026-12-04 用户：关了没有再开的选项）
let camBusy = false;
async function cameraOn() {
  if (usingCamera || camBusy) return;
  camBusy = true;
  camOffBtn.querySelector("span").textContent = "…";
  try {
    await initCamera();
    await (trackerReady || (trackerReady = initTracker()));
    center = null;                 // 下一次看到脸时重新校准"正中"
    euroX.reset(); euroY.reset();
    turnRate = walkRate = 0;
    usingCamera = true;
    setCamButton(true);
    centerMsg(CONFIG.msg.cameraOn, 2.4);
  } catch (err) {
    console.warn(err);
    stopCamera();
    setCamButton(false);
    centerMsg(CONFIG.msg.cameraFail, 2.4);
  }
  camBusy = false;
}
// 右下角按钮：开着 = CAMERA OFF（点了关掉），关着 = CAMERA ON（点了打开）
function setCamButton(on) {
  if (!camOffBtn) return;
  camOffBtn.classList.add("shown");
  camOffBtn.classList.toggle("off", !on);
  camOffBtn.querySelector("span").textContent = on ? "CAMERA OFF" : "CAMERA ON";
  const tip = on ? "Switch the camera off and use the mouse" : "Switch the camera back on";
  camOffBtn.title = tip; camOffBtn.setAttribute("aria-label", tip);
}
camOffBtn?.addEventListener("click", () => (usingCamera ? cameraOff() : cameraOn()));

async function initCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 640, height: 480, facingMode: "user" },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
}

function stopCamera() {
  const stream = video.srcObject;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
}

async function initTracker() {
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  landmarker = await FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: FACE_MODEL, delegate: "GPU" },
    runningMode: "VIDEO",
    numFaces: 1,
  });
  try {
    handLandmarker = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: HAND_MODEL, delegate: "GPU" },
      runningMode: "VIDEO",
      numHands: 1,
    });
  } catch (err) {
    console.warn("hand tracking unavailable", err); // 手不行就只用头
  }
}

function readHead(lm) {
  const nose = lm[1];
  if (CONFIG.mode === "yaw") {
    const l = lm[234], r = lm[454];
    return (nose.x - (l.x + r.x) / 2) / Math.abs(r.x - l.x);
  }
  return nose.x - 0.5;
}

// 死区：中间一小段不动，出了死区从 0 开始平滑增加
const dead = (v) => Math.sign(v) * Math.max(0, Math.abs(v) - CONFIG.deadzone);

// 每一帧读一次摄像头：脸和手轮流检测（省电脑）
let trackFrame = 0;
function track() {
  if (video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;
  trackFrame++;
  if (handLandmarker && trackFrame % 2 === 0) return trackHand();

  const res = landmarker.detectForVideo(video, performance.now());
  const lm = res.faceLandmarks[0];
  if (!lm) { turnRate = walkRate = 0; headYTarget = 0; return; } // 没看到脸就停住

  // 防抖（2026-12-04 用户：抬头低头 + 左右的时候画面很抖）：脸上的点每帧都在轻轻跳，
  //   用 One Euro 滤波——头几乎不动 / 慢慢动时平滑得很强，头动得快时平滑自动变少（不会慢半拍）
  const ts = performance.now() / 1000;
  raw = euroX.filter(readHead(lm), ts);
  rawWidth = Math.abs(lm[454].x - lm[234].x); // 脸的宽度：越靠近屏幕越宽（不过滤：用户试过，过滤以后前后靠近反应不对，改回原来的）
  // 鼻尖在额头（10）和下巴（152）之间的位置：仰头时鼻尖往上（变小），低头时往下（变大）
  rawY = euroY.filter((lm[1].y - lm[10].y) / Math.max(1e-3, lm[152].y - lm[10].y), ts);
  if (center === null) calibrate();           // 第一次看到脸时自动校准

  // 左右 → 转身的速度：摄像头画面没镜像，你往左，鼻子在画面里往右，所以取负号
  let x = dead(-(raw - center) * CONFIG.sensitivity);
  if (CONFIG.invert) x = -x;
  turnRate += (THREE.MathUtils.clamp(x, -1, 1) - turnRate) * CONFIG.turnSmooth; // 平滑：头的小抖动不会一下一下地转

  // 前后 → 走路的速度：脸变大 = 靠近 = 往前，脸变小 = 往后
  //   往后靠的时候脸只会小一点点，所以往后用更大的灵敏度、更小的死区（不然很难退）
  const r = rawWidth / centerWidth - 1;
  const d = r >= 0
    ? Math.max(0, r * CONFIG.leanSensitivity - CONFIG.leanDeadzone)
    : -Math.max(0, -r * CONFIG.backSensitivity - CONFIG.backDeadzone);
  walkRate = THREE.MathUtils.clamp(d, -1, 1);

  // 上下 → 抬头 / 低头（直接对应：头回到中间，视角也回来）
  let y = (centerY - rawY) * CONFIG.pitchSensitivity;
  y = Math.sign(y) * Math.max(0, Math.abs(y) - CONFIG.pitchDeadzone) / (1 - CONFIG.pitchDeadzone);
  if (CONFIG.pitchHeadInvert) y = -y;
  // 头在明显左右转的时候，上下的反应弱一点（转头时鼻尖的上下位置也会跟着变，两个一起动最抖）
  y *= 1 - CONFIG.pitchWhileTurning * Math.min(1, Math.abs(turnRate));
  if (!hand.dwellOn) headYTarget = THREE.MathUtils.clamp(y, -1, 1); // 手指正在"点"的时候不动
}

// One Euro 滤波（Casiez 2012）：minCutoff 越小，不动时越稳；beta 越大，动得快时跟得越紧
function oneEuro(minCutoff, beta) {
  let x = null, dx = 0, lastT = 0;
  const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
  return {
    filter(v, t) {
      if (x === null) { x = v; lastT = t; return v; }
      const dt = Math.max(1e-3, t - lastT); lastT = t;
      const d = (v - x) / dt;
      dx += alpha(1, dt) * (d - dx);
      x += alpha(minCutoff + beta * Math.abs(dx), dt) * (v - x);
      return x;
    },
    reset() { x = null; dx = 0; },
  };
}
const euroX = oneEuro(CONFIG.headFilter[0], CONFIG.headFilter[1]);
const euroY = oneEuro(CONFIG.pitchFilter[0], CONFIG.pitchFilter[1]);

// ------------------------------------------------------
// 手：伸出一根食指 → 光标；光标停在反射面上 dwell 秒 → 点一下
// ------------------------------------------------------
// 光标大一点、明显一点：中间一个点 + 一圈淡淡的光晕 + 停在玻璃上慢慢画满的一圈
const handCursor = document.createElement("div");
handCursor.id = "handCursor";
handCursor.innerHTML = '<svg viewBox="0 0 64 64"><circle class="halo" cx="32" cy="32" r="29"/>' +
  '<circle class="track" cx="32" cy="32" r="23"/><circle class="ring" cx="32" cy="32" r="23"/>' +
  '<circle class="dot" cx="32" cy="32" r="6"/></svg>';
document.body.appendChild(handCursor);
const ringEl = handCursor.querySelector(".ring");
const RING = 2 * Math.PI * 23;

// ------------------------------------------------------
// D：光标（鼠标或手指）停在玻璃上 → 玻璃亮一点 + 旁边一行小字
//   玻璃里看得到楼 → CLICK（鼠标）/ HOLD YOUR FINGER STILL（手指）
//   玻璃里还没有楼 → MOVE TO SEE IT（走动一下，楼会滑进来）
// ------------------------------------------------------
const tipEl = document.createElement("div");
tipEl.id = "glassTip";
document.body.appendChild(tipEl);
const tip = { m: null, x: 0, y: 0, finger: false, check: 0, state: "empty" };

// 站在现在的位置，这面镜子是什么状态："click" 这一下会算数 / "angle" 换个角度 / "done" 点完了
function glassState(m) {
  if (!edges || !m.pos) return "click";                  // 月亮：一直可以点
  if (isDone(m)) return "done";
  if (_t.subVectors(m.pos, camera.position).dot(m.normal) > 0) return "angle";
  if (sameAngle(m)) return "angle";                       // 这个角度已经点过了
  const seen = [];
  for (let i = 0; i < edgeFound.length; i++) if (edgeSeen(m, i, camera.position)) seen.push(i);
  if (isMoving(m)) return seen.length ? "click" : "angle";
  return stillPlan(m, seen, true) === "angle" ? "angle" : "click";
}
// 第二行：这块玻璃还能点几次（只有不动的、还没完成的玻璃有）
function glassLeft(m) {
  if (!m.pos || isMoving(m) || isDone(m)) return "";
  return "\n" + CONFIG.tip.more(clicksOf(m) - usedOf(m));
}
function setTip(m, x, y, finger) {
  if (m !== tip.m) tip.check = 0;                        // 换了一块玻璃：马上重新看
  tip.m = m; tip.x = x; tip.y = y; tip.finger = finger;
}
function updateTip(dt) {
  if (!started || cine || slope || trip.phase || stairs.cam) tip.m = null;
  const C = CONFIG.tip;
  if (tip.m) {
    tip.check -= dt;
    if (tip.check <= 0) { tip.check = 0.2; tip.state = glassState(tip.m); } // 每 0.2 秒看一次
    tipEl.textContent = (tip.state === "click" ? (tip.finger ? C.hold : C.click) : C[tip.state]) + glassLeft(tip.m);
    const off = tip.finger ? 40 : 20;
    tipEl.style.transform = `translate(${tip.x + off}px, ${tip.y + off * 0.6}px)`;
  }
  tipEl.classList.toggle("shown", !!tip.m);
}
const hand = { seen: false, x: 0, y: 0, tx: 0, ty: 0, dwellOn: null, dwellT: 0, locked: null };

function trackHand() {
  const res = handLandmarker.detectForVideo(video, performance.now());
  const lm = res.landmarks && res.landmarks[0];
  // 一根手指 = 食指伸直、中指弯着（指尖比第二个关节更靠近手腕）
  const far = (tip, pip) => {
    const w = lm[0];
    return Math.hypot(lm[tip].x - w.x, lm[tip].y - w.y) > Math.hypot(lm[pip].x - w.x, lm[pip].y - w.y) * 1.1;
  };
  hand.seen = !!lm && far(8, 6) && !far(12, 10);
  if (!hand.seen) return;
  // 摄像头画面是反的（像照镜子），所以 x 要翻过来；四边留一点，手不用伸到最边上
  const m = CONFIG.handMargin;
  hand.tx = THREE.MathUtils.clamp((1 - lm[8].x - m) / (1 - 2 * m), 0, 1) * innerWidth;
  hand.ty = THREE.MathUtils.clamp((lm[8].y - m) / (1 - 2 * m), 0, 1) * innerHeight;
}

function updateHand(dt) {
  const show = !!((usingCamera || hand.fake) && hand.seen && started); // !!：不然 undefined 会让 toggle 每帧切换
  handCursor.classList.toggle("shown", show);
  if (!show) {
    hand.dwellOn = null; hand.dwellT = 0; ringEl.style.strokeDashoffset = RING;
    if (tip.finger) tip.m = null;
    return;
  }
  hand.x += (hand.tx - hand.x) * CONFIG.cursorSmooth;
  hand.y += (hand.ty - hand.y) * CONFIG.cursorSmooth;
  handCursor.style.transform = `translate(${hand.x - 32}px, ${hand.y - 32}px)`;

  // 光标下面是哪块玻璃；镜头在自动转的时候不算
  const at = { clientX: hand.x, clientY: hand.y };
  const eb = overEndButton(hand.x, hand.y);                  // 结局的按钮：ENTER THE UNDERGROUND / START AGAIN
  const m = eb ? eb : ending.phase && ending.phase !== "offer" ? null
    : overFinish(hand.x, hand.y) ? "finish"            // 历史木板上的 FINISH
    : overGuideBtn(hand.x, hand.y) ? overGuideBtn(hand.x, hand.y)   // 引导的 NEXT / SKIP ALL
    : overHelp(hand.x, hand.y) ? "help"                // 左下角 HELP
    : trip.phase ? tripUnder(at) : cine || slope ? null : moonUnder(at) ? moon : glassUnder(at);
  handCursor.classList.toggle("over", !!m);
  if (!trip.phase && !eb && !ending.phase) setTip(m, hand.x, hand.y, true);      // D：玻璃旁边的小字
  if (m !== hand.locked) hand.locked = null;        // 离开刚点过的玻璃，才能再点它
  if (m && m !== hand.locked) {
    if (m !== hand.dwellOn) { hand.dwellOn = m; hand.dwellT = 0; }
    hand.dwellT += dt;
    if (hand.dwellT >= CONFIG.dwell) {
      hand.locked = m;
      hand.dwellOn = null;
      hand.dwellT = 0;
      if (m === "finish") finishHistory();
      else if (m === "guideNext") guideNextBtn.click();
      else if (m === "guideSkipAll") guideSkipAll.click();
      else if (m === "help") useHelp();
      else if (m === "enter") enterUnderground();
      else if (m === "again") location.reload();
      else if (typeof m === "string") tripClick(m);  // 月亮之旅里的月亮 / 月坑镜子
      else if (m === moon) moonClick();
      else clickGlass(m);
    }
  } else {
    hand.dwellOn = null;
    hand.dwellT = 0;
  }
  ringEl.style.strokeDashoffset = RING * (1 - hand.dwellT / CONFIG.dwell);
}

// 把现在头的位置当作"正中"
function calibrate() {
  center = raw;
  centerWidth = rawWidth;
  centerY = rawY;
}

// ======================================================
// 11. 颜色渐变
// ======================================================
// 起始页：白底黑线。点了 start：背景 = 此刻的天空颜色，线跟着背景自动黑 / 白
const _inkTarget = new THREE.Color();
function updateTheme(dt) {
  if (!started) {
    scene.background.copy(colors.startBg);
    inkColor.copy(colors.startLine);
  } else {
    scene.background.copy(skyNow);
    // 背景亮度过半：线在 lineSwitch 秒里黑白互换
    const light = lumOfColor(skyNow) > 0.5;
    _inkTarget.copy(light ? BLACK : WHITE);
    // 刚点 start：直接用此刻的颜色；之后背景亮度过半时，线在 lineSwitch 秒里黑白互换
    const k = env.justStarted ? 1 : Math.min(1, (Math.min(dt, 0.1) * 4) / CONFIG.env.lineSwitch);
    env.justStarted = false;
    inkColor.lerp(_inkTarget, k);
  }
  paperColor.copy(scene.background);
  lineMaterials.forEach((m) => m.color.copy(inkColor));

  // 玻璃：底色很亮的时候变浅灰，不然白玻璃看不见
  //       底色很暗（晚上）的时候压成很浅的灰，白色的高光才看得到
  const lum = lumOfColor(scene.background);
  const bright = THREE.MathUtils.smoothstep(lum, 0.7, 0.95);
  const dark = started ? 1 - THREE.MathUtils.smoothstep(lum, 0.15, 0.5) : 0;
  glassColor.copy(WHITE).lerp(new THREE.Color(CONFIG.glassDark), dark).lerp(new THREE.Color(CONFIG.env.glassLight), bright);
  HIDDEN_BG.copy(glassColor);
  paperOut.copy(paperColor).convertLinearToSRGB();
  inkOut.copy(inkColor).convertLinearToSRGB();
  glassOut.copy(glassColor).convertLinearToSRGB();

  // 页面上的文字（左上角小框、按钮）也跟着换颜色
  const css = (c) => `#${c.getHexString()}`;
  document.body.style.setProperty("--bg", css(scene.background));
  document.body.style.setProperty("--fg", css(inkColor));
  document.body.style.setProperty("--dim", css(inkColor.clone().lerp(scene.background, 0.45)));
  document.body.style.setProperty("--line", css(inkColor.clone().lerp(scene.background, 0.7)));
}

// ======================================================
// 12. 渲染循环 + 快捷键
// ======================================================
let showBuilding = false;

window.addEventListener("resize", () => {
  renderer.setSize(innerWidth, innerHeight);
  updateProjection();
  mirrors.forEach((m) => m.rt.setSize(...rtSize()));
});

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === "d") debug.classList.toggle("hidden");
  if (k === "c") calibrate();                                // 重新校准头的中心
  if (k === "b") showBuilding = !showBuilding;               // 直接显示楼（检查用）
  // E：直接出大结局的入口（不用拼完；这一局还没触发过声音的话，用全部 6 种声音试）
  if (k === "e" && !ending.phase) {
    if (!endLog.length) endLog.push("glass", "door", "steps", "car", "lift", "glass");
    // 楼还没拼完：先把楼拼完整（分成很多块、从各块玻璃来的），这样才看得到大结局里楼飞回玻璃
    if (edgeFound && !edgeFound.every((x) => x)) carpark.revealAll(20);
    ending.phase = "offer"; enterBtn.classList.add("shown");
  }
  if (k === "r") { yawTarget = pitchTarget = 0; velocity = pitchVelocity = 0; walkTarget.set(0, 0, 0); zoomTarget = 1; } // 回到起点
  // 检查动画用（不用点够次数）：1 = 公交开走，2 = Mini 开进入口，3 = 人走进框
  if (k === "1") { hideMirror("bus"); driveAway("bus"); }
  if (k === "2") { hideMirror("mini"); driveAway("mini"); }
  if (k === "3") personLeave();
  if (k === "4") tripStart();                                // 月亮之旅（不用等晚上 + 晴天）
  if (k === "5") startSlope();                               // 坡道画面（不用等 Mini 开走）
  if (k === "6" && !cine) { stairs.done = false; startStairs(); } // 楼梯间（不用先让人走进门）
  if (k === "8") cineAction(spawnGrowth, CONFIG.moss.look, () => aimAt(growth.focus)); // 青苔和草长一次（= 点一下水坑）
  if (k === "0" && !cine) { lift.done = false; startLift(); } // 电梯（不用等到 60%）
  if (k === "9" && !cine) startGlow();                       // 地底下冒光（= 点到第 2 下路灯）
  if (k === "7" && !cine) startPlank();                     // 木板（不用等第一次点不动点；再按 = 换到你这边的窗）
  if (k === "p" && !cine) showFinished();                   // 检查用（以后去掉）：一下子变成全部拼好 + 两块木板 + 青苔和草
  if (e.key === "Escape") tripReturn(false);                 // 月亮之旅：直接回街上（没有碎片）
});

// 调试用（在浏览器控制台里输入）：
//   carpark.reveal("bus")  = 点一下那面玻璃
//   carpark.coverage()     = 算一算每面镜子最多能找到楼的百分之几
//   carpark.revealAll()    = 一下子把整栋楼都放到空地上（预览用）
//   carpark.mirrors()      = 每面镜子在画上的位置、有多大
//   carpark.parts()        = 路灯、水坑各分成了几块
//   carpark.seenFrom("lamp1", x, z) = 站在 (x, z) 时，这面镜子里能看到几条边
window.carpark = {
  // 检查引导的小动画：showGuide("camera", 1) = 摄像头那套第 2 句（头左右）；("camera", 2) 往前靠；("motion", 1) 转手机
  showGuide: (mode = "camera", step = 1) => { endGuide(); startGuide(mode); guideNext(step); return guide.steps[step].text; },
  // 导出两块木板（连字）：放大 scale 倍重新刻字，返回 [名字木板, 历史木板] 两张 canvas
  boardImages: (scale = 1) => Promise.all([plankBoard({ ...CONFIG.plank, scale }), historyBoard({ ...CONFIG.history, scale })]),
  guideState: () => (guide.on ? `${guide.mode} ${guide.step}/${guide.steps.length - 1} ${guide.steps[guide.step].role}` : "off"),
  reveal: (name) => { const m = mirrors.find((x) => x.name === name) || mirrors[0]; if (m) reveal(m); },
  // revealAll(n)：分成 n 块、从各块玻璃飞来（像真的玩过一样，检查大结局的倒放用）
  revealAll: (n) => {
    if (!edges) return;
    if (n > 1) {
      const per = Math.ceil(edges.length / 6 / n), ms = mirrors.filter((m) => m.pos);
      for (let i = 0; i < n; i++) {
        const part = edges.slice(i * per * 6, (i + 1) * per * 6).map((v, j) => v - buildingPos.getComponent(j % 3));
        if (!part.length) break;
        launchFragment(part, ms[i % ms.length].pos);
        fragments[fragments.length - 1].start = now() - 100;
      }
      cine = null;
      edgeFound.fill(1);
      return;
    }
    const local = edges.map((v, i) => v - buildingPos.getComponent(i % 3));
    const mat = new THREE.LineBasicMaterial({ color: CONFIG.playLine, transparent: true, opacity: 0 });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(local, 3));
    const obj = new THREE.LineSegments(g, mat);
    obj.renderOrder = 1000; // 和真的碎片一样
    scene.add(obj);
    fragments.push({ obj, mat, from: buildingPos.clone(), to: buildingPos.clone(), start: now() });
    edgeFound.fill(1);
  },
  coverage,
  // 每块不动的玻璃：点了几下 / 一共几下、分到多少条边、还剩多少、是不是完成了
  progress: () => mirrors.filter((m) => !isMoving(m)).map((m) => {
    const s = share.get(m.name) || [];
    return { name: m.name, used: usedOf(m), clicks: clicksOf(m), share: s.length, left: s.filter((i) => !edgeFound[i]).length, done: isDone(m), off: !!m.off };
  }),
  // 检查用：把会动的东西直接放到出发后第 sec 秒的位置
  // 检查用：让时间往前走 sec 秒（一小步一小步地跑碎片、镜头、小人）
  advance: (sec) => {
    for (let k = 0; k < sec * 10; k++) { timeShift += 0.1; tick(0.1); } // 每 0.1 秒跑一帧（包括画面）
    paused = true;
    return cine ? `${cine.steps[cine.i].type} ${cine.i + 1}/${cine.steps.length}` : "no cine";
  },
  // 检查用：假装手指在屏幕 (x, y)
  glassAt: (x, y) => { if (moonUnder({ clientX: x, clientY: y })) return "moon"; const m = glassUnder({ clientX: x, clientY: y }); return m ? m.name : null; },
  // 月亮之旅：现在在哪一级；tripTo(3) = 直接跳到月坑（检查用）；craterCount() = 月坑镜子里有几条边
  trip: () => {
    const r = (a) => a && a.map((v) => Math.round(v));
    return { active: trip.active, phase: trip.phase, stage: trip.stage, height: Math.round(tripHeight() * 10) / 10, crater: +trip.crater.toFixed(2), used: trip.used,
      yaw: Math.round(trip.yaw / D2R), pitch: Math.round(trip.pitch / D2R),
      moon: r(tripScreen(moonPos, CONFIG.trip.moonRadius)), mirror: trip.lockQ ? r(tripScreen(trip.Q, trip.rw)) : null };
  },
  // 检查用：直接跳到第 st 级（3 = 月坑），pitch = 往上 / 往下看几度（不写 = 看着月亮）
  tripTo: (st, pitchDeg) => {
    trip.active = true; trip.phase = "idle"; trip.crater = 0; trip.lockQ = null; trip.look = null;
    trip.stage = Math.min(st, 2);
    trip.pos.copy(stagePos(trip.stage));
    [trip.yaw, trip.pitch] = tripAim(moonPos);
    if (pitchDeg !== undefined) trip.pitch = pitchDeg * D2R;
    updateTrip(now(), 0);
    if (st >= 3) { tripCraterStart(); trip.pos.copy(trip.p1); trip.crater = 1; trip.phase = "mirror"; [trip.yaw, trip.pitch] = tripAim(trip.Q); }
  },
  craterView: (v) => { Object.assign(CONFIG.trip.view, v); craterCam.fov = CONFIG.trip.view.fov; craterCam.updateProjectionMatrix(); return carpark.craterCount(); },
  craterCount: () => {
    aimCraterCam();
    let n = 0;
    for (let i = 0; i < edgeFound.length; i++) for (const s of SAMPLES) {
      _A.fromArray(edges, i * 6); _B.fromArray(edges, i * 6 + 3);
      _cp.lerpVectors(_A, _B, s).project(craterCam);
      if (_cp.z < 1 && _cp.x * _cp.x + _cp.y * _cp.y < 0.92) { n++; break; }
    }
    return `${n} / ${edgeFound.length} (${Math.round((n / edgeFound.length) * 100)}%)`;
  },
  // 月亮在屏幕的哪里、多亮
  moon: () => {
    const p = moonMesh.position.clone().project(camera);
    return { vis: +moon.vis.toFixed(2), alpha: +moon.alpha.toFixed(2), rise: +env.moonRise.toFixed(2), clear: env.clear,
      x: Math.round((p.x * 0.5 + 0.5) * innerWidth), y: Math.round((-p.y * 0.5 + 0.5) * innerHeight) };
  },
  plank: () => ({ done: plank.done, ready: !!plank.mesh, window: Math.round(THREE.MathUtils.radToDeg(plank.ang)), step: plank.step, onBuilding: !!(plank.mesh && plank.mesh.visible) }),
  hist: () => ({ done: hist.done, ready: !!hist.mesh, window: Math.round(THREE.MathUtils.radToDeg(hist.ang)), step: hist.step, onBuilding: !!(hist.mesh && hist.mesh.visible),
    cam: camera.position.toArray().map((v) => +v.toFixed(1)), view: hist.pView && hist.pView.toArray().map((v) => +v.toFixed(1)) }),
  finish: () => finishHistory(),
  // 自测用：站到 (x, z)；点一下某块玻璃（和真的点一样，会触发所有效果）；现在有没有在播效果；整局状态
  go: (x, z) => { walkTarget.set(x, 0, z); walk.copy(walkTarget); },
  click: (name) => { const m = mirrors.find((k) => k.name === name); if (m && !m.gone && !m.off) clickGlass(m); },
  state: (name, x, z) => { // 站在 (x, z) 的话这块玻璃是什么状态（不动镜头）
    const m = mirrors.find((k) => k.name === name);
    if (!m || m.gone || m.off) return null;
    const keep = camera.position.clone();
    if (x !== undefined) camera.position.set(x, 0, z);
    const s = glassState(m);
    camera.position.copy(keep);
    return s;
  },
  // 大结局：现在在哪一步、记下来的声音顺序；enter() = 点 ENTER THE UNDERGROUND
  ending: () => ({ phase: ending.phase, log: endLog.slice(), i: ending.i, step: ending.step && ending.step.kind,
    rays: rays.length, lines: UGN, cam: endCam.position.toArray().map((v) => +v.toFixed(1)) }),
  enter: (only) => { if (edgeFound && !edgeFound.every((x) => x)) carpark.revealAll(20);
    if (only) { endLog.length = 0; endLog.push(...[].concat(only)); } if (!endLog.length) endLog.push("glass", "door", "steps", "car", "lift", "glass"); if (!ending.phase) ending.phase = "offer"; enterUnderground(); },
  help: () => { useHelp(); return help.left; },   // = 点左下角 HELP
  helpState: () => ({ ...help, hintStart, hintPulse, t: now(), pos: [+walk.x.toFixed(1), +walk.z.toFixed(1)] }),
  busy: () => !!(cine || slope || stairs.cam || (stairs.t0 !== null && !stairs.ended) || hist.t0 !== null || plank.t0 !== null || lift.t0 !== null || walker),
  summary: () => ({
    found: +(edgeFound.filter((x) => x).length / edgeFound.length * 100).toFixed(1),
    plank: plank.done, history: hist.done, stairs: stairs.done, lift: lift.done, glow: glow.done, moss: growth.items.length,
    glass: mirrors.map((m) => `${m.name}:${m.gone ? "gone" : m.off ? "off" : isMoving(m) ? (clicks[m.group] || 0) : `${usedOf(m)}/${clicksOf(m)}`}`).join(" "),
  }),
  spots: () => reachSpots.map((v) => [v.x, v.z]),
  fakeHand: (x, y) => { Object.assign(hand, { fake: true, seen: true, tx: x, ty: y, x, y }); },
  face: (yDeg, pDeg) => { cine = null; yaw = yawTarget = THREE.MathUtils.degToRad(yDeg); pitch = pitchTarget = THREE.MathUtils.degToRad(pDeg); paused = false; },
  cam: () => ({ yaw: +yaw.toFixed(2), pitch: +pitch.toFixed(2), base: +pitchBase.toFixed(2), rx: +camera.rotation.x.toFixed(2), fov: +camera.fov.toFixed(1),
    ndc: fragments.map((f) => f.obj.position.clone().project(camera).toArray().map((v) => +v.toFixed(2))) }),
  frags: () => fragments.map((f) => ({ bs: (f.obj.geometry.computeBoundingSphere(), [f.obj.geometry.boundingSphere.radius, ...f.obj.geometry.boundingSphere.center.toArray()].map((v) => +v.toFixed(1))), v0: Array.from(f.obj.geometry.attributes.position.array.slice(0, 6)).map((v) => +v.toFixed(1)), ro: f.obj.renderOrder, col: f.mat.color.getHexString(), p: f.obj.position.toArray().map((v) => +v.toFixed(1)), s: +f.obj.scale.x.toFixed(2), o: f.mat.opacity, vis: f.obj.visible, inScene: !!f.obj.parent, n: f.obj.geometry.attributes.position.count })),
  jump: (sec) => {
    for (const L of layers) if (L.leaving && L.leaving.start !== undefined) L.leaving.freeze = sec;
    if (walker) walker.freeze = sec;
  },
  // 会动的东西现在在哪
  moving: () => layers.filter((L) => L.anchor).map((L) => ({
    id: L.id, gone: !!L.gone, leaving: !!L.leaving, visible: L.mesh.visible,
    rect: Object.values(L.rect).map((v) => +v.toFixed(3)), alpha: L.mesh.material.uniforms.alpha.value,
    t: +clock.elapsedTime.toFixed(2), start: L.leaving && L.leaving.start,
  })),
  // 试一个新的 sweet / aim（不改 CONFIG，刷新就还原），返回这面镜子的 coverage
  aimMirror: (name, sweet, aim) => {
    const m = mirrors.find((k) => k.name === name);
    m.normal.copy(mirrorNormal({ aim }, m.pos, sweet));
    m.mat.uniforms.mN.value.copy(m.normal);
    return coverage(2, name)[name];
  },
  // 模拟某个时间 / 天气：carpark.setEnv("20:30", "rain")
  setEnv: (time, weather) => { setSim(true, time, weather); updateEnv(0); return { mode: env.mode, puddles: env.puddles }; },
  env: () => ({ ...env, real: env.real }),
  mirrors: () => mirrors.map((m) => ({
    name: m.name, px: m.blob.n,
    u: +((m.blob.u0 + m.blob.u1) / 2).toFixed(3), v: +((m.blob.v0 + m.blob.v1) / 2).toFixed(3),
    pos: m.pos.toArray().map((v) => +v.toFixed(1)),
  })),
  parts: () => Object.fromEntries(Object.entries(maskData.parts).map(([k, P]) => [k, P.map((p) => {
    let sx = 0, sy = 0;
    for (const g of p) { sx += g % IMG_W; sy += Math.floor(g / IMG_W); }
    return `${p.length}px @ ${Math.round(sx / p.length)},${Math.round(sy / p.length)}`;
  })])),
  seenFrom: (name, x, z) => {
    const m = mirrors.find((k) => k.name === name);
    if (!m || !edges) return "not loaded";
    const C = new THREE.Vector3(x, 0, z);
    let n = 0;
    for (let i = 0; i < edgeFound.length; i++) if (edgeSeen(m, i, C)) n++;
    return n;
  },
};

// 左上角小框：时间、天气、湿度、找到了多少
const hud = document.createElement("div");
hud.id = "info";
document.body.appendChild(hud);

// ------------------------------------------------------
// 右上角 SIMULATE：拖时间、▶ 加速一天、选天气
// ------------------------------------------------------
const simToggle = document.getElementById("simToggle");
const simPanel = document.getElementById("sim");
const simTime = document.getElementById("simTime");
const simClock = document.getElementById("simClock");
const simPlay = document.getElementById("simPlay");
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.floor(m % 60)).padStart(2, "0")}`;

function setSim(on, time, weather) {
  if (trip.active || trip.phase) return; // 月亮之旅中不能改天气
  env.sim = on;
  if (time) { const [h, mm] = time.split(":").map(Number); env.simMinutes = h * 60 + (mm || 0); }
  else if (on && !time) env.simMinutes = env.minutes; // 打开时从现在的真实时间开始
  if (weather && SIM_WEATHER[weather]) env.simWeather = weather;
  if (!on) env.playing = false;
  simToggle.classList.toggle("on", on);
  simPanel.classList.toggle("hidden", !on);
  simTime.value = Math.round(env.simMinutes);
  simPanel.querySelectorAll("[data-w]").forEach((b) => b.classList.toggle("on", b.dataset.w === env.simWeather));
  simPlay.classList.toggle("on", env.playing);
}
simToggle.addEventListener("click", () => setSim(!env.sim));
simTime.addEventListener("input", () => { env.simMinutes = +simTime.value; });
simPlay.addEventListener("click", () => { env.playing = !env.playing; simPlay.classList.toggle("on", env.playing); });
simPanel.querySelectorAll("[data-w]").forEach((b) => b.addEventListener("click", () => setSim(true, null, b.dataset.w)));
// 网址：?time=20:30&weather=rain → 直接打开模拟
if (params.has("time") || params.has("weather")) {
  setSim(true, params.get("time") || "12:00", params.get("weather") || "cloudy");
  env.playing = false;
}

let paused = false; // 检查用：carpark.advance() 以后停住画面
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  if (paused) { timeShift -= dt; tick(0); } else tick(dt); // 停住：时间不走，但画面照样画
});

// 每一帧
function tick(dt) {
  const t = now();
  if (usingCamera && landmarker) {
    track();
    // 头 = 摇杆：转身、前后走（镜头自动转的时候不动）
    // 手指停在玻璃 / 按钮上正在"点"的时候：画面不转也不走（不然以为自己没动，其实头在晃，光标就滑走了）
    if (!cine && started && !trip.phase && !slope && !hand.dwellOn) {
      yawTarget += turnRate * THREE.MathUtils.degToRad(CONFIG.turnSpeed) * dt;
      if (walkRate) walkBy(walkRate * CONFIG.walkSpeed * dt);
    }
  }
  updateHand(dt);
  // 大结局：翻过来以后只画地下（黑暗 + 声音的线）
  if (["dark", "play", "outro", "thanks"].includes(ending.phase)) { updateEnding(t, dt); return; }
  checkEnding(dt);
  updateTip(dt);
  updateReach();   // 后台慢慢算每面镜子能拿到哪些边
  updateGuide(t);  // 开场引导

  // 松手后的惯性
  if (!dragging && velocity !== 0) {
    yawTarget += velocity;
    velocity *= CONFIG.inertia;
    if (Math.abs(velocity) < 0.00005) velocity = 0;
  }
  if (!dragging && pitchVelocity !== 0) {
    pitchTarget = clampPitch(pitchTarget + pitchVelocity);
    pitchVelocity *= CONFIG.inertia;
    if (Math.abs(pitchVelocity) < 0.00005) pitchVelocity = 0;
  }

  // 平滑
  const s = CONFIG.smooth;
  const sLook = mobileMotionLook(dt) ? MOBILE_CFG.motionSmooth : s;   // 📱 转手机：方向跟着手机，跟得紧一点
  yaw += (yawTarget - yaw) * sLook;
  pitch += (pitchTarget - pitch) * sLook;
  headY += (headYTarget - headY) * (1 - Math.exp(-dt * CONFIG.pitchSmooth));   // 按时间平滑（不跟帧数走）
  walk.lerp(walkTarget, s);
  head += (headTarget - head) * s;
  lean += (leanTarget - lean) * s;
  updateEnv(dt);
  updateTheme(dt);
  updateRain(dt);
  updateFragments(t);
  updateCine(t, dt);
  updateHint(t, dt);
  updateHelpBtn();
  updateTrip(t, dt);
  drawWarp();
  tripInfo.classList.toggle("shown", trip.active && trip.phase !== "return");
  dot.parentElement.style.visibility = trip.active ? "hidden" : "";   // 旅途中不要下面的方向条
  // 点了月亮以后（整段月亮之旅）不能改天气 / 时间：右上角 SIMULATE 藏起来，▶ 加速播放也停住
  const inTrip = !!(trip.active || trip.phase);
  simToggle.style.visibility = simPanel.style.visibility = inTrip ? "hidden" : "";
  if (inTrip && env.playing) { env.playing = false; simPlay.classList.remove("on"); }
  // 晚上路灯的光束（底色越暗越明显）
  for (const b of beamMeshes) b.material.opacity = started ? CONFIG.env.beam * env.lit * (1 - lumOfColor(skyNow)) : 0;
  for (const f of fragments) f.mat.color.copy(inkColor); // 飞出来的碎片和线一个颜色
  if (glow.k > 0) for (const f of fragments) f.mat.color.lerp(glowColor, glow.k * 0.7); // 冒光时楼的线也被照暖
  updateMoving(t);
  updateWalker(t);
  updateSlope(t);
  updateStairs(t);
  updatePlank(t);
  updateHistory(t);
  updateGrowth(t);
  updateGlow(t);
  updateLift(t);
  updateAmbience(dt);

  // 相机：拖动的方向 + 头（头到底 = 再转 headTurn 度）
  look = yaw + head * THREE.MathUtils.degToRad(CONFIG.headTurn);
  camera.rotation.y = -look; // Three.js 里正数是往左转，所以取负
  // 抬头 / 低头：拖动 + 头上下（Three.js 里 rotation.x 正数 = 抬头）
  //   镜头自动转（看碎片等）的时候头的上下先不算，不然对不准
  if (cine || slope || trip.phase) headYTarget = 0;
  camera.rotation.x = pitchBase + clampPitch(pitch + headY * THREE.MathUtils.degToRad(CONFIG.headPitch));
  camera.rotation.z = 0;
  // 位置：走到的地方 + 头往旁边挪一点 + 往前倾（也不能走出范围）
  camera.position.copy(walk)
    .addScaledVector(right(look), THREE.MathUtils.clamp(head * 4, -1, 1) * CONFIG.sway)
    .addScaledVector(forward(look), lean * CONFIG.leanDistance);
  clampWalk(camera.position);
  if (stairs.cam) { // 楼梯间：镜头推进楼里、升高、低头（不受走动范围和低头角度限制）
    camera.position.copy(stairs.cam);
    camera.rotation.x = stairs.rxNow;
  }
  if (hist.cam) camera.position.copy(hist.cam); // 历史木板：镜头移到站台（不受走动范围限制）
  // 大结局的进场：走到楼的正中央 → 抬头 → 翻过来（不受走动范围限制）
  if (ending.phase === "approach") updateEndingIntro(t);
  if (ending.cam) { camera.position.copy(ending.cam.p); camera.rotation.set(ending.cam.rx, ending.cam.ry, ending.cam.rz); }
  // 放大：镜头自动转（看碎片、楼梯间、Slope）的时候先回到不放大
  const zWant = cine || stairs.cam || hist.cam || slope || ending.cam ? 1 : zoomTarget;
  const zNext = zoomNow + (zWant - zoomNow) * Math.min(1, dt * 6);
  if (Math.abs(zNext - zoomNow) > 1e-4) { zoomNow = zNext; camera.fov = baseFov / zoomNow; camera.updateProjectionMatrix(); }
  camXZ.set(camera.position.x, camera.position.z); // 防滑用：你离起点挪了多少
  camera.updateMatrixWorld();
  updateMoon(t, dt);

  // 镜子：开始后慢慢出现；先拍隐藏场景，再画主画面
  //   拍镜子的时候背景是透明的：shader 里没有楼的地方露出玻璃（和街景倒影）
  hidden.background = HIDDEN_BG;
  const shineNow = yaw * CONFIG.shine.turn + (camera.position.x - camera.position.z) * CONFIG.shine.walk;
  if (trip.active) {
    // 月亮之旅：不画街景，只画天上（月坑镜子要先拍楼）
    if (trip.crater > 0) { aimCraterCam(); renderer.setRenderTarget(craterRT); renderer.render(hidden, craterCam); }
    renderer.setRenderTarget(null);
    renderer.render(tripScene, tripCam);
  } else {
    hidden.background = null;
    renderer.setClearColor(0x000000, 0);
    for (const m of mirrors) {
      if (m.gone || m.off) continue;
      const u = m.mat.uniforms;
      m.flash *= 0.9;
      // 找不到的时候：还有东西可以拿的玻璃一起闪（已经拿完的不闪）
      if (hintPulse > 0 && !isMoving(m) && !isDone(m)) m.flash = Math.max(m.flash, hintPulse);
      m.doneK = (m.doneK || 0) + ((isDone(m) && !m.relit ? 1 : 0) - (m.doneK || 0)) * Math.min(1, dt * 2); // 完成：慢慢变暗（大结局碎片飞回来：重新亮）
      m.hover += ((m === tip.m ? 1 : 0) - m.hover) * Math.min(1, dt * 10); // D：光标停在上面 → 慢慢亮
      u.flash.value = m.flash;
      u.hover.value = m.hover;
      u.done.value = m.doneK;
      u.opacity.value = theme;
      u.rain.value = env.rain;   // 下雨：玻璃上的小水纹
      u.time.value = t;
      u.shine.value = shineNow + m.id * 0.9;  // 每块玻璃的高光位置错开一点
      u.boxC.value.set((m.blob.u0 + m.blob.u1) / 2, (m.blob.v0 + m.blob.v1) / 2);
      u.boxH.value = (m.blob.v1 - m.blob.v0) * IMG_H;
      if (theme > 0 && updateReflection(m)) {
        renderer.setRenderTarget(m.rt);
        renderer.render(hidden, m.vcam);
      }
    }
    renderer.setClearColor(0x000000, 1);
    hidden.background = HIDDEN_BG;
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }

  // 按 B：把楼直接叠在画面上（只是检查位置用）
  if (showBuilding) {
    hidden.background = null;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(hidden, camera);
    renderer.autoClear = true;
  }

  // 指示条：现在朝哪个方向（-180° ~ 180°）
  const deg = THREE.MathUtils.radToDeg(Math.atan2(Math.sin(look), Math.cos(look)));
  dot.style.left = `calc(${50 + (deg / 180) * 50}% - 6px)`;   // 按百分比：电脑上（160 宽）和原来一样，📱 手机上短的方向条也对
  const total = edgeFound ? edgeFound.length : 0;
  const got = edgeFound ? edgeFound.reduce((a, b) => a + b, 0) : 0;
  const pct = total ? Math.round((got / total) * 100) : 0;
  hud.innerHTML =
    `${env.sim ? "SIMULATED" : "KINGSTON"}&nbsp;&nbsp;${hhmm(env.minutes)}<br>` +
    `${env.label}<br>FOUND ${pct}%` +
    (trip.active ? `<br>ALTITUDE ${altText(tripHeight())}` : "");
  hud.classList.toggle("shown", started);
  if (env.sim) {
    simClock.textContent = hhmm(env.simMinutes);
    if (env.playing) simTime.value = Math.round(env.simMinutes);
  }
  readout.innerHTML =
    `${usingCamera ? "head + drag" : "drag"} · facing ${deg.toFixed(0)}°<br>` +
    `pos ${camera.position.x.toFixed(1)}, ${camera.position.z.toFixed(1)} m · lean ${lean.toFixed(2)}<br>` +
    `found ${pct}%`;
}


// ######################################################################
// 13. 📱 手机版（二）：转手机看（AR）、双指捏合走、声音解锁、按钮（2026-12-06）
//   两种模式（起始页选）：start = 单指拖动看；start with motion = 转动手机看
//   两种都一样：双指张开往前走 / 捏拢往后退，直接点玻璃
//   参数在文件前面的 MOBILE_CFG；电脑上模拟：index.html?phone=1
// ######################################################################
const motion = {
  want: false,   // 起始页选了 start with motion
  on: false,     // 现在是不是用手机方向看
  listening: false,
  got: false,    // 收到过手机方向的数据
  yaw: 0,        // 手机朝哪边（弧度，往右为正，连续的，不会在 ±180° 跳）
  pitch: 0,      // 手机抬头多少（弧度，抬头为正，平视 = 0）
  rawYaw: null,
  anchors: {},   // 每个"使用者"（街上 / 月亮之旅）自己的对齐：画面方向 = 手机方向 + 差
  frame: 0, dt: 0,
  peek: null,    // 大结局：开始偷看时手机的方向
  failTimer: 0,
};
const motionActive = () => MOBILE && motion.on && motion.got;

// --- 手机方向 → 朝哪边、抬头多少（和 three.js 以前的 DeviceOrientationControls 同一个算法）---
const _mq = new THREE.Quaternion(), _mq0 = new THREE.Quaternion(), _me = new THREE.Euler();
const _mq1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);   // 绕 X 轴 -90°：手机竖着拿 = 平视
const _mf = new THREE.Vector3(), _mu = new THREE.Vector3(), _mz = new THREE.Vector3(0, 0, 1);
function onOrientation(e) {
  if (e.alpha == null || e.beta == null) return;
  const r = THREE.MathUtils.degToRad;
  const orient = r((screen.orientation && screen.orientation.angle) || window.orientation || 0);
  _me.set(r(e.beta), r(e.alpha), -r(e.gamma || 0), "YXZ");
  _mq.setFromEuler(_me).multiply(_mq1).multiply(_mq0.setFromAxisAngle(_mz, -orient));
  _mf.set(0, 0, -1).applyQuaternion(_mq);   // 屏幕背面朝哪（= 你看向哪）
  _mu.set(0, 1, 0).applyQuaternion(_mq);    // 屏幕上边朝哪
  // 水平方向：平视时看 forward；快看正上 / 正下时 forward 是竖的 → 用屏幕上边补，看天看地也不会乱转
  const hx = _mu.y * _mf.x - _mf.y * _mu.x, hz = _mu.y * _mf.z - _mf.y * _mu.z;
  const y = Math.atan2(hx, -hz);
  if (motion.rawYaw === null) motion.yaw = y;
  else { let d = y - motion.rawYaw; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; motion.yaw += d; }
  motion.rawYaw = y;
  motion.pitch = Math.asin(THREE.MathUtils.clamp(_mf.y, -1, 1));
  motion.got = true;
}

// 打开传感器（iPhone 要先问权限，而且一定要在"点按钮的这一下"里问）
function listenMotion() {
  const DOE = window.DeviceOrientationEvent;
  const add = () => {
    if (!motion.listening) window.addEventListener("deviceorientation", onOrientation);
    motion.listening = true;
    return true;
  };
  if (DOE && typeof DOE.requestPermission === "function") {
    return DOE.requestPermission().then((r) => r === "granted" && add()).catch(() => false);
  }
  return Promise.resolve(!!DOE && add());
}

// 打开 / 关掉"转手机看"
function setMotion(on, quiet) {
  motion.on = on;
  motion.anchors = {};          // 重新对齐：从现在的画面接着看，不会跳
  motionBtn.textContent = on ? MOBILE_CFG.text.btnToDrag : MOBILE_CFG.text.btnToTurn;   // 📱
  motionBtn.classList.toggle("off", !on);
  recentreBtn.classList.toggle("shown", on && started);
  const how = document.querySelector(".tripHow");
  if (how) how.textContent = on ? "TURN YOUR PHONE TO LOOK AROUND" : "DRAG TO LOOK AROUND";
  clearTimeout(motion.failTimer);
  if (on) {
    // 2 秒还没有数据 = 这台设备没有方向传感器（或者不让用）→ 退回拖动
    motion.failTimer = setTimeout(() => { if (motion.on && !motion.got) { setMotion(false, true); centerMsg(MOBILE_CFG.text.motionFail, 2.6); } }, 2000);
  }
  mobileGuideSwitch();
  if (!quiet && started) centerMsg(on ? MOBILE_CFG.text.motionOn : MOBILE_CFG.text.motionOff, 2.2);
}

// 每个使用者：画面方向 = 手机方向 + 差（第一次用 / 中间断开过 = 按现在的画面重新对齐 → 不跳）
//   上下的差慢慢回到 pitchZero（= 画面的抬头和手机真正的抬头一样，像 AR）
function motionUse(who, curYaw, curPitch, pitchZero) {
  let a = motion.anchors[who];
  if (!a || a.frame < motion.frame - 1) a = motion.anchors[who] = { yaw: curYaw - motion.yaw, pitch: curPitch - motion.pitch };
  a.frame = motion.frame;
  a.pitch += (pitchZero - a.pitch) * Math.min(1, motion.dt / MOBILE_CFG.pitchSettle * 3);
  return [motion.yaw + a.yaw, motion.pitch + a.pitch];
}

// 街上：每一帧（tick 里平滑之前调用）。返回 true = 这一帧方向跟着手机
function mobileMotionLook(dt) {
  if (!MOBILE) return false;
  motion.frame++;
  motion.dt = dt;
  const free = started && !cine && !slope && !trip.phase && !stairs.cam && !hist.cam && !ending.cam
    && !(ending.phase && ending.phase !== "offer");
  if (!motionActive() || !free) return false;
  const [y, p] = motionUse("street", yawTarget, pitchTarget, -pitchBase);   // 画面的抬头 = pitchBase + pitch
  yawTarget = y;
  pitchTarget = clampPitch(p);
  velocity = pitchVelocity = 0;
  return true;
}

// 月亮之旅：自己看的时候（不是自动看）跟着手机
function mobileTripLook() {
  if (!motionActive()) return;
  const [y, p] = motionUse("trip", trip.yaw, trip.pitch, 0);
  const k = MOBILE_CFG.motionSmooth;
  trip.yaw += (y - trip.yaw) * k;
  trip.pitch += (p - trip.pitch) * k;
}

// 转手机模式下单指左右拖：给所有使用者的方向补一点（上下不管，上下由手机决定）
function mobileDragYaw(d) {
  if (!motionActive()) return false;
  for (const a of Object.values(motion.anchors)) a.yaw += d;
  return true;
}

// 大结局（自动镜头）：手机可以小幅"偷看"四周。返回 [左右, 上下]（弧度，往右 / 往上为正）
//   转过头了不会卡住：偷看的中心跟着慢慢挪
const NO_PEEK = [0, 0];
function mobilePeek() {
  if (!motionActive() || !ending.phase) { motion.peek = null; return NO_PEEK; }
  if (!motion.peek) motion.peek = { yaw: motion.yaw, pitch: motion.pitch };
  const P = motion.peek, my = THREE.MathUtils.degToRad(MOBILE_CFG.peekYaw), mp = THREE.MathUtils.degToRad(MOBILE_CFG.peekPitch);
  let dy = motion.yaw - P.yaw, dp = motion.pitch - P.pitch;
  if (Math.abs(dy) > my) { P.yaw += dy - Math.sign(dy) * my; dy = Math.sign(dy) * my; }
  if (Math.abs(dp) > mp) { P.pitch += dp - Math.sign(dp) * mp; dp = Math.sign(dp) * mp; }
  return [dy, dp];
}

// --- 双指捏合 = 往前走 / 往后退（两种模式都一样）---
//   在原来的鼠标 / 手指处理之前先截住（capture）：第二根手指放下 → 取消拖动和点击
const touchPts = new Map();
let pinch = null;
const pinchDist = () => { const [a, b] = [...touchPts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
if (MOBILE) {
  stage.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touchPts.size < 2) return;
    e.stopImmediatePropagation();
    if (!pinch) {
      dragging = false;                    // 第一根手指的拖动 / 点击不算了
      stage.classList.remove("dragging");
      velocity = pitchVelocity = 0;
      trip.drag = null;
      pinch = { d: pinchDist() };
    }
  }, { capture: true });
  stage.addEventListener("pointermove", (e) => {
    if (!touchPts.has(e.pointerId)) return;
    touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!pinch) return;
    e.stopImmediatePropagation();
    if (touchPts.size < 2) return;
    const d = pinchDist();
    const canWalk = started && !cine && !trip.phase && !slope && !(ending.phase && ending.phase !== "offer");
    if (canWalk) walkBy((d - pinch.d) * MOBILE_CFG.pinchSpeed);
    pinch.d = d;
  }, { capture: true });
  const up = (e) => {
    if (!touchPts.has(e.pointerId)) return;
    touchPts.delete(e.pointerId);
    if (!pinch) return;
    e.stopImmediatePropagation();          // 捏合结束时松开的手指不算"点一下"
    if (touchPts.size === 0) pinch = null;
  };
  stage.addEventListener("pointerup", up, { capture: true });
  stage.addEventListener("pointercancel", up, { capture: true });
  // 不让浏览器自己缩放 / 滚动页面（iPhone 的双指缩放）
  for (const ev of ["gesturestart", "gesturechange"]) document.addEventListener(ev, (e) => e.preventDefault());
}

// --- 引导：手机两套（touch / motion），中途换模式就换成另一套的同一步 ---
const MOBILE_GUIDE = {
  touch: () => {
    const G = CONFIG.guide, T = MOBILE_CFG.text;
    return [...introSteps(), { role: "look", text: T.lookTouch, until: "next" },
      { role: "click", text: T.click, until: "click" }, { role: "end", text: G.end, until: "end" }];
  },
  motion: () => {
    const G = CONFIG.guide, T = MOBILE_CFG.text;
    return [...introSteps(), { role: "look", text: T.lookMotion, until: "turn", anim: "phone" },
      { role: "walk", text: T.walkMotion, until: "walk" }, { role: "click", text: T.click, until: "click" },
      { role: "end", text: G.end, until: "end" }];
  },
};
const mobileGuideMode = () => (motion.on || motion.want ? "motion" : "touch");
function mobileGuideSwitch() {
  const mode = motion.on ? "motion" : "touch";
  if (!guide.on || guide.mode === mode || !MOBILE_GUIDE[guide.mode]) return;
  guideSwitchTo(mode, MOBILE_GUIDE[mode]());
}

// --- 声音解锁（点 start 的这一下）---
let silentUrl = null;
function silentWav() {   // 0.1 秒的静音（用来"解锁"每个声音）
  const n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
}
function unlockAudio(a) {
  if (!a.paused) return;
  silentUrl ||= silentWav();
  const real = a.getAttribute("src");
  a.src = silentUrl;
  const p = a.play();
  const back = () => {
    if (a.src !== silentUrl) return;     // 这段时间里已经被用上了（换了别的声音）→ 不动它
    a.pause();
    if (real) a.src = real; else a.removeAttribute("src");
  };
  if (p && p.then) p.then(back, back); else back();
}
function mobileBegin() {
  try { const ctx = new AudioContext(); if (ctx.resume) ctx.resume(); } catch (e) { /* 没有 Web Audio */ } // 共用的那个（见文件前面）
  if (mobileAudio.Real) for (let i = 0; i < 8; i++) mobileAudio.pool.push(new mobileAudio.Real()); // 之后才建的声音用这些
  for (const a of [...mobileAudio.els, ...mobileAudio.pool]) unlockAudio(a);
  if (motion.want) setMotion(true, true);
  motionBtn.classList.add("shown");
  recentreBtn.classList.toggle("shown", motion.on);
}
if (MOBILE) {
  // 手机切到后台再回来，声音会被暂停 → 下一次点屏幕的时候接着放
  window.addEventListener("touchend", () => {
    const c = mobileAudio.ctx;
    if (c && c.state !== "running") c.resume();
  }, { passive: true });
}

// --- 按钮：起始页 start with motion；右下角 MOTION ON/OFF、RECENTRE ---
const startMotionBtn = document.getElementById("startMotion");
const motionBtn = document.getElementById("motionBtn");
const recentreBtn = document.getElementById("recentreBtn");
startMotionBtn.textContent = MOBILE_CFG.text.startMotion;
if (MOBILE) {
  startMotionBtn.addEventListener("click", () => {
    motion.want = true;
    listenMotion();                     // iPhone：在这一下问权限
    begin(false);
  });
  motionBtn.addEventListener("click", () => {
    if (motion.on) return setMotion(false);
    listenMotion().then((ok) => (ok ? setMotion(true) : centerMsg(MOBILE_CFG.text.motionFail, 2.6)));
  });
  // 重新对准：手机现在朝的方向 = 画的正前方
  recentreBtn.addEventListener("click", () => {
    if (!motionActive()) return;
    const a = motion.anchors.street;
    if (a) a.yaw = -motion.yaw;
    else motion.anchors.street = { yaw: -motion.yaw, pitch: -pitchBase - motion.pitch, frame: motion.frame };
    centerMsg(MOBILE_CFG.text.recentred, 1.6);
  });
}

// 月亮之旅、坡道、楼梯间这些时候：RECENTRE 藏起来（只在街上用得到）
if (MOBILE) setInterval(() => {
  if (!started) return;
  recentreBtn.classList.toggle("shown", motion.on && !trip.phase && !slope && !cine && !ending.phase);
}, 250);

// 📱 排版：SIMULATE 面板永远排在左上角小框下面（小框几行、多高，每个手机不一样，量出来）
if (MOBILE) {
  const infoEl = document.getElementById("info");
  const placeSim = () => document.documentElement.style.setProperty("--infoB", `${Math.ceil(infoEl.getBoundingClientRect().bottom)}px`);
  new ResizeObserver(placeSim).observe(infoEl);
  addEventListener("resize", placeSim);
  placeSim();
}

// 检查用（电脑上）：carpark.phone() 看手机模式的状态
carpark.phone = () => ({ mobile: MOBILE, motion: motion.on, got: motion.got,
  phoneYaw: Math.round(THREE.MathUtils.radToDeg(motion.yaw)), phonePitch: Math.round(THREE.MathUtils.radToDeg(motion.pitch)),
  yaw: Math.round(THREE.MathUtils.radToDeg(yaw)), pitch: Math.round(THREE.MathUtils.radToDeg(pitch + pitchBase)),
  fov: +camera.fov.toFixed(1), pos: [+walk.x.toFixed(1), +walk.z.toFixed(1)], guide: guide.on ? guide.steps[guide.step].role : null });
