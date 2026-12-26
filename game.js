/* 洛奇mabinogi禁忌炼金术士模拟器 — 2D pixel auto-battle */
(() => {
"use strict";

const simInstances = {};
// 克隆出右侧「第二套」完整界面：所有 id 加 _2 后缀，四维预设 = 第一套 火+240 / 水-240
function cloneSecondApp() {
  const src = document.getElementById("app");
  if (!src || !src.cloneNode || document.getElementById("app2")) return;
  const clone = src.cloneNode(true);
  const walk = node => {
    if (node.id) node.id = node.id + "_2";
    for (const c of node.children || []) walk(c);
  };
  walk(clone);
  clone.id = "app2";
  clone.setAttribute("data-dual", "1");
  clone.classList.add("sim-side", "sim-side-2");
  src.classList.add("sim-side", "sim-side-1");
  const num = id => { const n = parseFloat(document.getElementById(id) && document.getElementById(id).value); return isFinite(n) ? n : 0; };
  const preset = {
    stFire_2: num("stFire") + 240,
    stWater_2: num("stWater") - 240,
    stWind_2: num("stWind"),
    stEarth_2: num("stEarth"),
  };
  const holder = document.getElementById("dualWrap") || document.body;
  holder.appendChild(clone);
  // cloneNode 只复制初始 HTML 属性，不复制当前 value / checked：先把第一套当前输入状态同步过去
  for (const inp of src.querySelectorAll("input, select, textarea")) {
    if (!inp.id) continue;
    const dst = document.getElementById(inp.id + "_2");
    if (!dst) continue;
    if (inp.type === "checkbox" || inp.type === "radio") dst.checked = inp.checked;
    else dst.value = inp.value;
  }
  for (const k in preset) {
    const n = document.getElementById(k);
    if (n) n.value = preset[k];
  }
  const badge = clone.querySelector(".topbar .badge");
  if (badge) badge.textContent = "第二套 · SIDE 2";
  // 第二套不重复显示「开启/关闭对比」按钮（仅第一套页头保留）
  const dupBtn = clone.querySelector("#compareToggle_2");
  if (dupBtn) {
    if (dupBtn.parentNode && dupBtn.parentNode.removeChild) dupBtn.parentNode.removeChild(dupBtn);
    else if (dupBtn.remove) dupBtn.remove();
  }
  const h3 = clone.querySelector("#statSet1_2");
  if (h3) {
    const title = clone.querySelector(".cfg-box h3");
    if (title) title.textContent = "第二套四维 / 加成";
    const sub = h3.querySelector(".sub-h");
    if (sub) sub.textContent = "第二套四维";
  }
}

function bootSim(sfx) {
const W = 480, H = 270;
const $ = id => document.getElementById(id + sfx);
const scopeEl = () => document.getElementById(sfx ? "app2" : "app");
const qsa = sel => (scopeEl() && scopeEl().querySelectorAll ? scopeEl().querySelectorAll(sel) : []);
const canvas = $("game");
const ctx = canvas.getContext("2d");
const popLayer = $("popLayer");
ctx.imageSmoothingEnabled = false;

const GROUND_Y = 214;
const HERO_X = 104;
const BOSS_X = 356;
const BOSS_CENTER = { x: BOSS_X, y: GROUND_Y - 52 };

const CFG = {
  // 水炮实测：每发 蓄力 0.67s + 后摇 0.10s = 0.77s（每发都需蓄力）；螺旋爆裂 = 0.9s 出伤（动作共 1.0s）；化学狂欢 = 0.95s 出伤、第二段 1.10s（动作共 1.2s）；召唤梦魇 = 0.65s 出伤（动作共 0.85s）
  waterCharge: 0.67, waterRecover: 0.10, spikeCast: 1.0, alchCast: 1.2, nightmareCast: 0.85,
  // 出伤时点（2026-12-26 晚调整，动作总时长不变）：化学狂欢第一段 0.95s、第二段（高温部分）+0.15s = 1.10s；螺旋爆裂 0.9s；召唤梦魇 0.65s
  alchHit: 0.95, alchHit2Gap: 0.15, spikeHit: 0.9, nightmareHit: 0.65,
  // 高温爆发：水炮页 S4 单段公式，每次施放 3 段；蓄力 0.14s + 后摇 1.28s = 1.42s（命中在蓄力结束 0.14s 结算），无冷却
  hotCharge: 0.14, hotRecover: 1.28, hotCast: 1.42, hotHits: 3,
  // 黄金时刻不再单独开关，作为「梦金瓶 / 瓶金梦」合体技能的一环：梦金瓶 = 梦魇→（金好则）黄金时刻→化学狂欢；瓶金梦 = 爆花→（金梦同好）黄金时刻→召唤梦魇
  goldenCast: 0.3, goldenOn: true,
  rotMode: "normal", condenseMult: 3.7, warpCondenseMult: 1.7, condenseCd: 15, tailWaterNormal: 5, tailWaterCondense: 6,
  // 螺旋爆裂·凝聚（2026-12-26 晚改为需蓄力，和水炮一样「蓄力 + 后摇」）：蓄力 0.43s + 后摇 0.9s = 1.33s，出伤在蓄力结束后 0.83s（即 1.26s）
  condenseCharge: 0.43, condenseRecover: 0.9, condenseCast: 1.33, condenseHitGap: 0.83,
  // 螺旋爆裂·凝聚：普通凝聚 = 正常伤害 × condenseMult(3.7)；被时间扭曲重置施放的「扭曲凝聚」伤害降低 = 正常伤害 × warpCondenseMult(1.7)
  // 螺旋爆裂·内化：不改施法/冷却，只改 4 水元素组合乘区（V11×1.2）与属性球回复（火43 水64.5 风21.5 土43）
  internalMult: 1.2, internalNightmareCd: 47,   // 内化体系：元素组合倍率 ×1.2，召唤梦魇冷却 47s
  internalWater: 4,          // 内化循环里水炮的次数（3 发刚好把风补满；可调）
  // 化学狂欢爆花：丢出后 8 秒内使用阿尔卡纳技能，回复 10 点所有属性球；冷却 6s
  burstCast: 1.2, burstCd: 6, burstBoostDur: 8, burstBoostGain: 10,
  // 催化协同：1 秒施法，冷却 15s，回 100 火属性 + 其他属性各 21.5（纯回复，无伤害）
  catCast: 1, catCd: 15, catFire: 100, catOther: 21.5,
  // 时间扭曲：开局瞬发，40 秒内可无视冷却额外使用 6 次技能（共享次数；当前只用于螺旋爆裂），仅开局触发一次
  warpOn: false, warpDur: 40, warpResets: 6, warpCd: 900, warpOnce: true,
  // 螺旋爆裂冷却池：连按（严格按循环序列施放）——本次施放把池顶到/超过 13s → 施放照常结算后进入 15s 大冷却（例：连续不停用 5 次）
  bossHp: 1967880064,
  stats: { fire: 2733, water: 2982, wind: 2727, earth: 2737 },
  alchWater: true, fusion: true, support: true, perform: 0.7,
  arcTalentEx: 0.03,   // 水炮页 I62：阿尔卡纳额外伤害，仅进螺旋爆裂/化学狂欢/召唤梦魇的 (1+I44+I62)
  protect: 295.1, hydraPct: 0.11, pierceLv: 9, pierceResist: 2,
  pen: { hydra: 41, cat: 15, beast: 10, sword: 15, kart: 3 },
  // 铳炮精灵武器实体化：才能伤害 +25%（施法 / 持续 / 冷却 秒）
  emb: { on: false, cast: 3, dur: 78, cd: 720 },
  // 圣歌队友辅助：音波洗礼 / 魔法阵 常驻，崩坏波动与万钧之力为限时技能；performOn 控制「演奏额外 = 演奏×10%」是否生效
  ally: { on: false, performOn: false, dps: 200000, sound: 25, circle: 10, hanged: 0.05,
    wavePts: 40, waveCast: 1, waveDur: 15, waveCd: 180,
    power: 15, wqCast: 1, wqDur: 10 },
  ampLock: 0.61, ampRabbit: 0.15, gaia: 0.05,
  // 自建循环：体系（普通/凝聚/爆花，三者技能池不混搭）+ 步骤序列 [{k, n, condense?}]
  customFamily: "normal", customSteps: [], customFullStart: false, customWaitMax: 3,   // 自建循环：某步冷却剩余 ≤ 该值（秒）→ 原地等待；> 该值跳过等下一轮；0 = 一律跳过
  combo: [0, 0.10, 0.22, 0.37, 0.57, 0.87],
  critMode: "random",
  bonus: { swordTalent: true, embTalent: false, farm: 0.05, totem: 0.04, performEx: 0.098, dog: 0.03, tasha: 0.01, fourFire: 0.08, classDmg: 1.12, vip: 0.01, oil: 0.03, darkErg: 0.06 },
  crit: { base: 0.30, sword: 0.05, talent: 0.075, arcana: 0.12 },
  critDmg: { base: 2.5, sword: 0.15, talent: 0.10, conflict: 0.07, farm: 0.15, totem: 0.05, r7: 0.89, pack: 0.05 },
  iden: { wpBig: 25, wp3a: 3, wp3b: 3, htBig: 25, ht3a: 0, ht3b: 0, fireBig: 10, fire3a: 0, fire3b: 0, fireDur: 15, rain: 25,
    fireMastery: 20, waterMastery: 20, windMastery: 20, earthMastery: 0, waterMystic: 0.1, fireMystic: 0.1, windMystic: 0.1, earthMystic: 0.1, cannonEff: 0.3, magicCircleWp: 0.09, magicCircleHt: 0.10 },
  relic: { spike: 10, alch: 10, nightmare: 10 },
  rune: { wp: 80, ht: 0, fire: 0 },
  arcRune: { spike: 30, alch: 0, nightmare: 0 },
};
let calc = null;
// 螺旋爆裂冷却池（实测口径）：冷却池上限 13s；每次施放 +3.8s；每秒 -1s。
// 池值 P 必须满足 P + 3.8 ≤ 13（即 P ≤ 9.2s，剩余等待 = P − 9.2s）才能施放；不再有 5 层充能 / 15s 冷却。
const COOL = { spikeCost: 3.8, spikePoolMax: 13, spikeLock: 15, alchCd: 8, nightmareCd: 55, goldenCd: 180, skipOver: 3, burstCd: 6, catCd: 15 };
function nightmareCd() {
  return (CFG.rotMode === "internal" || CFG.rotMode === "internal2" || CFG.rotMode === "internalHot" || (CFG.rotMode === "custom" && CFG.customFamily === "internal")) ? CFG.internalNightmareCd : COOL.nightmareCd;
}
const ORB_KEYS = ["fire", "water", "wind", "earth"];
const ORB_MAX = 100;
const ORB_GAIN = {
  water: { water: 43.5, wind: 21.5 },
  spike: { water: 100, fire: 21.5, wind: 21.5, earth: 21.5 },
  // 螺旋爆裂·3水1风（自建·爆花体系）：火 +21.5 / 水 +86 / 风 +43 / 土 +21.5（4 水按 3 水计，风不计元素组合）
  spike3w1f: { fire: 21.5, water: 86, wind: 43, earth: 21.5 },
  // 螺旋爆裂·内化水水火土：火 +43 / 水 +64.5 / 风 +21.5 / 土 +43
  internal: { fire: 43, water: 64.5, wind: 21.5, earth: 43 },
  // 螺旋爆裂·内化水水风风：火 +21.5 / 水 +64.5 / 风 +64.5 / 土 +21.5（同一技能，仅回球不同）
  internalWind: { fire: 21.5, water: 64.5, wind: 64.5, earth: 21.5 },
  // 高温爆发：每次施放 恢复火 +65、土 +32.5
  hot: { fire: 65, earth: 32.5 },
};
function freshOrbs() { return { fire: 0, water: 0, wind: 0, earth: 0 }; }
function addOrbGain(o, k) {
  const g = ORB_GAIN[k];
  if (!g) return;
  for (const key in g) o[key] = Math.min(ORB_MAX, o[key] + g[key]);
}
function fullOrbCount(o) {
  let n = 0;
  for (const key of ORB_KEYS) if (o[key] >= ORB_MAX - 1e-6) n++;
  return n;
}
function consumeFullIn(o) {
  let n = 0;
  for (const key of ORB_KEYS) if (o[key] >= ORB_MAX - 1e-6) { o[key] = 0; n++; }
  return n;
}
function freshSkills() {
  return {
    spike: { pool: 0, lock: 0 }, alch: { cd: 0 }, nightmare: { cd: 0 }, golden: { cd: 0 },
    cond: { cd: 0 },                            // 螺旋爆裂·凝聚：只能用 1 次，用完直接进 15s 冷却
    burst: { cd: 0 }, cat: { cd: 0 },        // 化学狂欢爆花 / 催化协同
    emb: { cd: 0, active: 0, cast: 0 },      // 铳炮精灵武器实体化
    wave: { cd: 0, active: 0, cast: 0 },     // 圣歌·崩坏波动
    wq: { cast: 0, active: 0, used: false }, // 万钧之力（开局一次；先施法 1s 再生效 10s）
    warp: { active: 0, resets: 0, used: false, cd: 0 },   // 时间扭曲（开局一次，40s 内 6 次无视冷却）
    hot: {},                                 // 高温爆发（无冷却）
  };
}

const SK = {
  water:     { name: "水炮",       short: "炮", color: "#4cc9f0", chip: "#7fe3ff" },
  hot:       { name: "高温爆发",   short: "热", color: "#ff7a45", chip: "#ff9d5c" },
  spike:     { name: "螺旋爆裂",   short: "刺", color: "#e0a458", chip: "#ffd166" },
  alch:      { name: "化学狂欢",   short: "瓶", color: "#7bd34f", chip: "#b7f26a" },
  nightmare: { name: "召唤梦魇",   short: "蛇", color: "#e0559a", chip: "#ff8fc0" },
  golden:    { name: "黄金时刻",   short: "金", color: "#ffd166", chip: "#ffe066" },
  burst:     { name: "化学狂欢爆花", short: "花", color: "#ff9f43", chip: "#ffb066" },
  cat:       { name: "催化协同",   short: "催", color: "#7bd34f", chip: "#b7f26a" },
  warp:      { name: "时间扭曲",   short: "扭", color: "#b48cff", chip: "#d0b3ff" },
};

// 自建循环：各体系的可用技能（互不混搭）
const CUSTOM_FAMILIES = ["normal", "condense", "burst", "internal"];
const CUSTOM_POOLS = {
  normal: [
    { k: "water", name: "水炮", icon: "water" },
    { k: "hot", name: "高温爆发", icon: "hot" },
    { k: "spike", name: "螺旋爆裂", icon: "spike" },
    { k: "alch", name: "化学狂欢", icon: "alch" },
    { k: "alch", name: "梦金瓶合体（决策位）", icon: "combo", nmSlot: true },
    { k: "nightmare", name: "召唤梦魇", icon: "nightmare" },
  ],
  condense: [
    { k: "water", name: "水炮", icon: "water" },
    { k: "hot", name: "高温爆发", icon: "hot" },
    { k: "spike", name: "螺旋爆裂·凝聚", icon: "spike", condense: true },
    { k: "alch", name: "化学狂欢", icon: "alch" },
    { k: "alch", name: "梦金瓶合体（决策位）", icon: "combo", nmSlot: true },
    { k: "nightmare", name: "召唤梦魇", icon: "nightmare" },
  ],
  burst: [
    { k: "water", name: "水炮", icon: "water" },
    { k: "hot", name: "高温爆发", icon: "hot" },
    { k: "spike", name: "螺旋爆裂", icon: "spike" },
    { k: "spike", name: "螺旋爆裂·3水1风", icon: "spike", orb: "spike3w1f" },
    { k: "burst", name: "化学狂欢爆花", icon: "alch" },
    { k: "cat", name: "催化协同", icon: "cat" },
    { k: "burst", name: "瓶金梦合体（决策位）", icon: "combo", nmSlot: true },
    { k: "nightmare", name: "召唤梦魇", icon: "nightmare" },
  ],
  internal: [
    { k: "water", name: "水炮", icon: "water" },
    { k: "hot", name: "高温爆发", icon: "hot" },
    { k: "spike", name: "螺旋爆裂·内化水水火土", icon: "spike", internal: true, orb: "internal" },
    { k: "spike", name: "螺旋爆裂·内化水水风风", icon: "spike", internal: true, orb: "internalWind" },
    { k: "alch", name: "化学狂欢", icon: "alch" },
    { k: "alch", name: "梦金瓶合体（决策位）", icon: "combo", nmSlot: true },
    { k: "cat", name: "催化协同", icon: "cat" },
    { k: "nightmare", name: "召唤梦魇", icon: "nightmare" },
  ],
};
const CUSTOM_FAMILY_NAMES = { normal: "普通", condense: "螺旋爆裂凝聚", burst: "化学狂欢爆花", internal: "螺旋爆裂内化" };
function findPoolDef(pool, g) {
  return pool.find(x => x.k === g.k && !!x.condense === !!g.condense && !!x.internal === !!g.internal
    && (x.orb || "internal") === (g.orb || "internal") && !!x.nmSlot === !!g.nmSlot);
}

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = n => Math.round(n).toLocaleString("en-US");
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function px(x, y, w, h, c) {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function pxEllipse(x, y, rx, ry, c) {
  ctx.fillStyle = c;
  for (let dy = -ry; dy <= ry; dy++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))));
    ctx.fillRect(Math.round(x) - half, Math.round(y) + dy, half * 2, 1);
  }
}
function hpFor() { return CFG.bossHp; }

function computeAll(forceIntMult) {
  const st = CFG.stats;
  // 内化（内置「内化·水炮 / 内化·水炮2 / 内化·高温」模式或自建·内化体系）：元素组合乘区 ×1.2
  // forceIntMult 供单次伤害预览按体系对照时固定取 1 或 CFG.internalMult，不受当前循环模式影响
  const intMult = forceIntMult !== undefined ? forceIntMult
    : (CFG.rotMode === "internal" || CFG.rotMode === "internal2" || CFG.rotMode === "internalHot" || (CFG.rotMode === "custom" && CFG.customFamily === "internal")) ? CFG.internalMult : 1;
  const c3 = CFG.alchWater ? 0.2 : 0;
  const c5 = CFG.fusion ? 0.03 : 0;
  const c7 = CFG.support ? 0.12 : 0;
  const b7 = CFG.perform;
  const sk = state.skills || { emb: {}, wave: {}, wq: {} };
  const embActive = !!(CFG.emb.on && sk.emb.active > 0);       // 铳炮精灵武器实体化生效中
  const waveActive = !!(CFG.ally.on && sk.wave.active > 0);     // 圣歌·崩坏波动生效中
  const wqActive = !!(CFG.ally.on && sk.wq.active > 0);         // 万钧之力生效中
  const rd = Math.floor;
  // 圣歌·万钧之力（表格 C9）：基础 %，随炼金水/元素融合放大，属四维融合乘区
  const c9 = wqActive ? CFG.ally.power / 100 : 0;
  const fuse = v => {
    let a = rd((v - 230) * (1 + c5));
    a = rd(a * (1 + c3)) + 230;
    a = rd(a * (1 + b7 * (1 + c3) * (1 + c5)));
    return rd(a * (1 + c7 * (1 + c3) * (1 + c5)) * (1 + c9 * (1 + c3) * (1 + c5)));
  };
  const A17 = fuse(st.fire), B17 = fuse(st.water);
  const A18 = fuse(st.wind), B18 = fuse(st.earth);
  const C17 = (A17 + B17 + A18 + B18) / 4;

  const B = CFG.bonus, CR = CFG.crit, CD = CFG.critDmg;
  const F44 = 0.10 + (embActive ? 0.25 : 0);
  const F48 = B.fourFire * intMult;   // 内化：催化协同 4火 元素组合 F48 ×1.2（F49~F52 同步）
  const F49 = F48 * 0.1, F50 = F48 * 0.1, F51 = F48 * 0.15;
  const F52 = F48 + F49 + F50 + F51;
  const F53 = Math.floor(C17 / 500 * 0.01 * 100) / 100;
  const F54 = F52 + F53;
  const performEx = CFG.ally.performOn ? b7 * 0.10 : 0;   // 演奏额外 = 演奏×10%，仅在「启动圣歌演奏」勾选后生效
  const I44 = B.farm + B.totem + performEx + F54 + B.dog + B.tasha;
  const I62 = CFG.arcTalentEx;   // 阿尔卡纳额外伤害（水炮页 I62）：仅进 3 个阿尔卡纳技能的 (1+I44+I62)
  const I54 = B.oil;
  const L42 = B.classDmg, L44 = B.vip, L54 = B.darkErg;
  const O44 = CR.base + CR.sword + CR.talent + CR.arcana;
  const R44 = CD.base + CD.sword + CD.talent + CD.conflict + CD.farm + CD.totem + CD.r7 + CD.pack;
  const comboAvg = CFG.combo.reduce((a, b) => a + b, 0) / CFG.combo.length;

  const I = CFG.iden, RL = CFG.relic, RN = CFG.rune, AR = CFG.arcRune;
  const F2 = 0.607, F6 = I.magicCircleWp;
  const F3 = 0.006 * I.wpBig, F4 = 0.006 * I.wp3a, F5 = 0.006 * I.wp3b;
  const F7 = RN.wp * 0.001;
  const F8 = F2 + F3 + F4 + F5 + F6 + F7;
  const I2 = 0.2 + 0.05 * I.rain, I3 = 0.15, I4 = 6.25;
  const I8 = I4 * (1 + I3) * (1 + I2);
  const L2 = I.waterMystic, L3 = 0.005 * I.waterMastery, L8 = (L2 + L3) / 2;
  const O8 = I.cannonEff;
  const F9 = F8 * I8 * (1 + L8) * (1 + O8);
  const F10 = F9;

  const F13 = 1.305, F17 = I.magicCircleHt;
  const F14 = 0.01 * I.htBig, F15 = 0.01 * I.ht3a, F16 = 0.01 * I.ht3b;
  const F18 = RN.ht * 0.0025;
  const F20 = F13 + F14 + F15 + F16 + F17 + F18;
  const I13 = 3, I14 = 0.25, I20 = (1 + I13) * (1 + I14);
  const L13 = I.fireMystic, L14 = 0.005 * I.fireMastery, L20 = (L13 + L14) / 2;
  const O20 = I.cannonEff;
  const F21 = F20 * I20 * (1 + L20) * (1 + O20);
  const F22 = F20 * (1 + I13) * (1 + L20) * (1 + O20);

  const F25 = 0.335;
  const F26 = 0.003 * I.fireBig, F27 = 0.003 * I.fire3a, F28 = 0.003 * I.fire3b;
  const F29 = RN.fire * 0.001;
  const F30 = F25 + F26 + F27 + F28 + F29;
  const I25 = 5, I26 = 0.15, I27 = 5 + 0.2 * I.fireDur, I30 = I25 * (1 + I26) * I27;
  const L25 = I.earthMystic, L26 = 0.005 * I.fireMastery, L30 = (L25 + L26) / 2;
  const O30 = I.cannonEff;
  const F31 = F30 * I25 * (1 + I26) * (1 + L30) * (1 + O30);
  const F32 = F30 * I30 * (1 + L30) * (1 + O30);

  const C51 = AR.spike * 0.001, C52 = AR.alch * 0.0002, C53 = AR.nightmare * 0.0002;
  const V11 = 0.8 + C51 * 4, V12 = V11 * L2, V13 = V11 * L3, V14 = V11 * 0.15;
  const V15 = V11 + V12 + V13 + V14;
  // 自建·爆花「螺旋爆裂·3水1风」：V11 = (60% + C51×4)，风不计入元素组合
  const V11_3w = 0.6 + C51 * 4, V15_3w = V11_3w * (1 + L2 + L3 + 0.15);
  const V18 = 0.15 + C52 * 4, V19 = V18 * L13, V20 = V18 * L14, V21 = V18 * 0.15;
  const V22 = V18 + V19 + V20 + V21;
  const V25 = 0.2 + C53 * 4, V26 = V25 * 0.1, V27 = 0, V28 = V25 * 0.15;
  const V29 = V25 + V26 + V27 + V28;
  // 内化：地刺 4水 V15、化学狂欢 4火 V22、召唤梦魇 4土 V29 各 ×1.2
  const V15i = V15 * intMult;
  const V22x = V22 * intMult;
  // 内化化学狂欢新增风属性元素组合（水炮页 W17:W22，W18 ×1.2）；仅内化化学狂欢适用，其他模式/爆花不加
  const F58 = I.windMystic, F59 = 0.005 * I.windMastery;   // 风炼金精通 10% / 风炼金鉴定 0.5%×20
  const W18 = 0.05 * intMult;
  const W19 = W18 * F58, W20 = W18 * F59, W21 = W18 * 0.05;
  const W22 = W18 + W19 + W20 + W21;
  const V22alch = V22x + (intMult > 1 ? W22 : 0);
  const V29x = V29 * intMult;

  const Q12 = RL.spike * 0.2, Q19 = RL.alch * 0.3, O50 = RL.nightmare * 0.3;
  const O52 = 0.0065 * (1 + 0.2 + O50);

  const S1 = B17 * F9 * (1 + F44 + I44) * (1 + L42) * (1 + L44) * (1 + I54) * (1 + L54);
  // 高温爆发（水炮页 Q4:T6 · S4）：单段伤害；每次施放 3 段，合计 S4×3
  const S4 = A17 * F21 * (1 + F44 + I44) * (1 + L42) * (1 + L44) * (1 + I54) * (1 + L54);
  const S10 = C17 * (10.8 + Q12);
  const S11 = B17 * F9 * (1 + F44);
  const S13 = (S10 + S11) * (1 + V15) * (1 + I44 + I62) * (1 + L44) * (1 + L42) * (1 + I54);
  const S17 = C17 * (9 + Q19);
  const S18 = F22 * A17 * (1 + F44);
  const S21 = (S17 + S18) * (1 + V22alch) * (1 + I44 + I62) * (1 + L44) * (1 + L42) * (1 + I54);
  const S22 = ((S17 * 0.5 + S18) * (1 + V22alch) * (1 + I44 + I62) * (1 + L44)) * (1 + L42) * (1 + I54);
  const big = k => ((S17 * k + S18) * (1 + V22x) * (1 + I44 + I62) * (1 + L44)) * (1 + L42) * (1 + I54);
  const S60 = big(4), S61 = big(6), S62 = big(8), S63 = big(10);   // 爆花 1/2/3/4 球
  const S24 = C17;
  const S25 = A17 * F32 * (1 + F44);
  const S29 = (S25 + S24) * 6 * (1 + V29x) * (1 + I44 + I62) * (1 + L44) * (1 + L42) * (1 + O52) * (1 + I54);
  const allyPower = c9 * (1 + c3) * (1 + c5);   // 万钧之力的实际增幅（基础% × 炼金水 × 元素融合，仅生效期间）
  // 独立伤害加成乘区（表格 AA44 威光 / AB44 倒吊，与死亡锁定、兔子并列）
  const hangedP = CFG.ally.on ? CFG.ally.hanged : 0;   // 倒吊人：圣歌辅助增益
  const amp = (1 + CFG.ampLock) * (1 + CFG.ampRabbit) * (1 + CFG.gaia) * (1 + hangedP);
  // 圣歌队友的减保护是「固定破防点」，不吃海德拉 11% 比例破保
  const allyPen = CFG.ally.on ? (CFG.ally.sound + CFG.ally.circle + (waveActive ? CFG.ally.wavePts : 0)) : 0;
  const penTotal = CFG.pen.hydra + CFG.pen.cat + CFG.pen.beast + CFG.pen.sword + CFG.pen.kart + allyPen;
  const piercePts = Math.max(0, (CFG.pierceLv - CFG.pierceResist)) * 5;
  const pierceRaw = CFG.pierceLv * 5;
  const pierceResPts = CFG.pierceResist * 5;
  const X53 = CFG.protect * (1 - CFG.hydraPct) - piercePts - penTotal;
  const X55 = X53 - piercePts;
  const red = x => { const k = 10 * Math.SQRT2; return (100 / Math.SQRT2) * Math.log10((x + k) / k) / 100; };
  const Y53 = X53 > 0 ? red(X53) : 0;
  const Y55 = X55 > 0 ? red(X55) : 0;
  const K = (1 + V15) * (1 + I44 + I62) * (1 + L44) * (1 + L42) * (1 + I54) * amp;
  const spikeSelfN = S10 * (1 - Y53) * K;
  const spikeWaterN = S11 * (1 - Y55) * K;
  const spikeN = spikeSelfN + spikeWaterN;
  const Ki = (1 + V15i) * (1 + I44 + I62) * (1 + L44) * (1 + L42) * (1 + I54) * amp;
  const spikeInN = (S10 * (1 - Y53) + S11 * (1 - Y55)) * Ki;   // 螺旋爆裂·内化（仅元素组合乘区 ×1.2）
  const K3w = (1 + V15_3w) * (1 + I44 + I62) * (1 + L44) * (1 + L42) * (1 + I54) * amp;
  const spike3w1fN = (S10 * (1 - Y53) + S11 * (1 - Y55)) * K3w;
  const spike3w1fC = spike3w1fN * R44;
  const waterN = S1 * (1 - Y53) * amp;
  // 高温爆发：单段 = S4 × (1−Y53) × 增伤乘区；每次施放 3 段（逐段组合卡轮转在 hitHot 内结算）
  const hotN = S4 * (1 - Y53) * amp;
  const hotC = hotN * R44;
  // 化学狂欢：自身倍率(S21=S17+S18，吃基础保护 Y53) + 高温部分(S22×3，吃二次保护 Y55＝双倍穿刺)
  const alch2SelfN = S21 * (1 - Y53) * amp, alch2HotN = S22 * 3 * (1 - Y55) * amp;
  const alch2N = alch2SelfN + alch2HotN;
  const alch4SelfN = S21 * (1 - Y53) * amp, alch4HotN = S22 * 5 * (1 - Y55) * amp;
  const alch4N = alch4SelfN + alch4HotN;
  // 自建循环用：按实际满球数（1/2/3/4 属）结算，高温段系数按球数 +1 递增
  const alchSelfN = S21 * (1 - Y53) * amp;
  const alchHotOf = v => S22 * (v + 1) * (1 - Y55) * amp;
  const alch1N = alchSelfN + alchHotOf(1), alch3N = alchSelfN + alchHotOf(3);
  // 化学狂欢爆花：自身倍率(S21，吃 Y53) + 高温部分(S60~S63＝S17×k+S18，吃二次保护 Y55＝双倍穿刺)
  const big1SelfN = S21 * (1 - Y53) * amp, big1HotN = S60 * (1 - Y55) * amp;
  const big2SelfN = S21 * (1 - Y53) * amp, big2HotN = S61 * (1 - Y55) * amp;
  const big3SelfN = S21 * (1 - Y53) * amp, big3HotN = S62 * (1 - Y55) * amp;
  const big4SelfN = S21 * (1 - Y53) * amp, big4HotN = S63 * (1 - Y55) * amp;
  const big1N = big1SelfN + big1HotN, big2N = big2SelfN + big2HotN, big3N = big3SelfN + big3HotN, big4N = big4SelfN + big4HotN;
  const nmK = 6 * (1 + V29x) * (1 + I44 + I62) * (1 + L44) * (1 + L42) * (1 + I54) * (1 + O52) * amp;
  const nightmareSelfN = S24 * (1 - Y53) * nmK;
  const nightmareWaterN = S25 * (1 - Y55) * nmK;
  const nightmareN = nightmareSelfN + nightmareWaterN;
  const ret = { A17, B17, A18, B18, C17, S1, S4, S10, S11, S13, S21, S22, S29, X53, X55, Y53, Y55, penTotal, piercePts, pierceRaw, pierceResPts, amp, allyPen, allyPower, allyPowerBase: c9, gaia: CFG.gaia, hanged: hangedP,
    F2, F3, F4, F5, F6, F7, F8, F9, F10, F13, F14, F15, F16, F17, F18, F20, F21, F22, F25, F26, F27, F28, F29, F30, F31, F32,
    I2, I3, I4, I8, I13, I14, I20, I25, I26, I27, I30, L2, L3, L8, L13, L14, L20, L25, L26, L30, O8, O20, O30, Q12, Q19, O50, O52, C51, C52, C53,
    V11, V12, V13, V14, V15, V15i, V18, V19, V20, V21, V22, V22x, V22alch, V25, V26, V27, V28, V29, V29x, intMult,
    F48, F49, F50, F51, F52, F53, F54, F58, F59, W18, W19, W20, W21, W22,
    F44, I44, performEx, I62, I54, L42, L44, L54, O44, R44, comboAvg,
    V11_3w, V15_3w, waterN, hotN, spikeN, spikeInN, spike3w1fN, spike3w1fC, alch1N, alch2N, alch3N, alch4N, big1N, big2N, big3N, big4N, nightmareN,
    spikeSelfN, spikeWaterN, alch2SelfN, alch2HotN, alch4SelfN, alch4HotN,
    big2SelfN, big2HotN, big3SelfN, big3HotN, big4SelfN, big4HotN,
    nightmareSelfN, nightmareWaterN };
  ret.waterC = ret.waterN * R44;
  ret.hotC = ret.hotN * R44;
  ret.spikeC = ret.spikeN * R44;
  ret.spikeInC = ret.spikeInN * R44;
  ret.alch1C = ret.alch1N * R44;
  ret.alch2C = ret.alch2N * R44;
  ret.alch3C = ret.alch3N * R44;
  ret.alch4C = ret.alch4N * R44;
  ret.big1C = ret.big1N * R44;
  ret.big2C = ret.big2N * R44;
  ret.big3C = ret.big3N * R44;
  ret.big4C = ret.big4N * R44;
  ret.nightmareC = ret.nightmareN * R44;
  return ret;
}
function expectedDmg(n, c) {
  if (CFG.critMode === "always") return c;
  return n + (c - n) * calc.O44;
}
// 出伤时点（2026-12-26 晚）：水炮/高温 = 蓄力结束；螺旋爆裂 = 0.9s；螺旋爆裂·凝聚 = 蓄力 0.43s 结束后 0.83s（即 1.26s，动作共 1.33s）；
// 化学狂欢第一段 = 0.95s（第二段高温 +0.15s = 1.10s）；召唤梦魇 = 0.65s；化学狂欢爆花 / 催化协同 / 黄金时刻 = 动作结束
function hitAtOf(step) {
  if (!step) return 0;
  if (step.k === "water") return Math.min(step.cast, CFG.waterCharge);
  if (step.k === "hot") return Math.min(step.cast, CFG.hotCharge);
  if (step.k === "spike") return step.condense ? Math.min(step.cast, CFG.condenseCharge + CFG.condenseHitGap) : Math.min(step.cast, CFG.spikeHit);
  if (step.k === "alch") return Math.min(step.cast, CFG.alchHit);
  if (step.k === "nightmare") return Math.min(step.cast, CFG.nightmareHit);
  return step.cast;
}
// 化学狂欢第二段（高温部分）出伤时点 = 第一段 + 0.15s
function alchHit2Of(step) {
  return Math.min(step.cast, CFG.alchHit + CFG.alchHit2Gap);
}
/* 自建循环：把用户编排的步骤序列展开成可执行步骤 */
function buildCustomRotation() {
  const rot = [];
  const push = (k, cast, norm, crit, variant, extra) => rot.push(Object.assign({ k, cast, norm, crit, variant: variant || "" }, extra || {}));
  const pool = CUSTOM_POOLS[CFG.customFamily] || CUSTOM_POOLS.normal;
  const valid = new Set(pool.map(x => customKey(x)));
  const steps = (CFG.customSteps || []).filter(g => g && g.n > 0 && valid.has(customKey(g)));
  for (const g of steps) {
    const def = findPoolDef(pool, g);
    if (!def) continue;
    for (let i = 0; i < g.n; i++) {
      if (g.k === "water") {
        push("water", CFG.waterCharge + CFG.waterRecover, calc.waterN, calc.waterC, "", { firstInBurst: i === 0 });
      } else if (g.k === "hot") {
        // 高温爆发：蓄力 0.14s + 后摇 1.28s = 1.42s、无冷却，每次 3 段（S4 单段 × 3），组合卡逐段轮转；命中在蓄力结束 0.14s
        push("hot", CFG.hotCast, calc.hotN * CFG.hotHits, calc.hotC * CFG.hotHits, CFG.hotHits + "段", { hot: true });
      } else if (g.k === "spike" && g.condense) {
        push("spike", CFG.condenseCast, calc.spikeN * CFG.condenseMult, calc.spikeC * CFG.condenseMult, "凝聚", { condense: true });
      } else if (g.k === "spike" && g.internal) {
        // 螺旋爆裂·内化（水水火土 / 水水风风）：同一技能、共享充能与伤害，仅回球不同
        const orbKey = def.orb || "internal";
        push("spike", CFG.spikeCast, calc.spikeInN, calc.spikeInC, orbKey === "internalWind" ? "内化·风风" : "内化·火土", { internal: true, orb: orbKey });
      } else if (g.k === "spike") {
        if (def.orb === "spike3w1f") push("spike", CFG.spikeCast, calc.spike3w1fN, calc.spike3w1fC, "3水1风", { orb: "spike3w1f" });
        else push("spike", CFG.spikeCast, calc.spikeN, calc.spikeC);
      } else if (g.k === "alch") {
        // 化学狂欢：单独图标 = 纯化学狂欢（不参与梦魇/黄金时刻决策）；
        // 合体图标（nmSlot）= 4属 / 召唤梦魇 / 黄金时刻组合 决策位（与内置内化循环的化学狂欢位一致）
        push("alch", CFG.alchCast, calc.alch4N, calc.alch4C, "4属", { nmSlot: !!g.nmSlot });
      } else if (g.k === "burst") {
        // 爆花：单独图标 = 纯化学狂欢爆花；带 nmSlot = 瓶金梦合体决策位（爆花照放，随后黄金时刻+召唤梦魇同时就绪则接「黄金时刻 → 召唤梦魇」）
        push("burst", CFG.burstCast, calc.big4N, calc.big4C, "爆花", { burst: true, nmSlot: !!g.nmSlot });
      } else if (g.k === "cat") {
        push("cat", CFG.catCast, 0, 0, "催化协同", { cat: true });
      } else if (g.k === "nightmare") {
        push("nightmare", CFG.nightmareCast, calc.nightmareN, calc.nightmareC, "大蛇", { dream: true });
      } else if (g.k === "golden") {
        push("golden", CFG.goldenCast, 0, 0, "满4球", { goldenStep: true });
      }
    }
  }
  return rot;
}
/* 自建循环：某一步当前能否释放
   - 冷却没好 → 跳过等冷却（返回 false）
   - 化学狂欢/爆花/召唤梦魇 能量（满属性球）不够 → 跳过等下一轮 */
function customStepReady(step) {
  const sk = state.skills;
  if (step.k === "spike" && step.condense) { if (sk.cond.cd > 0) return !!warpResetAvailable(step); }
  else if (step.k === "spike") { if (spikePoolWait() > 0) return !!warpResetAvailable(step); }
  else if (step.k === "alch") { if (sk.alch.cd > 0) return false; if (fullOrbCount(state.orbs) < 1) return false; }
  else if (step.k === "burst") { if (sk.burst.cd > 0) return false; if (fullOrbCount(state.orbs) < 1) return false; }
  else if (step.k === "cat") { if (sk.cat.cd > 0) return false; }
  else if (step.k === "nightmare") { if (sk.nightmare.cd > 0) return false; if (fullOrbCount(state.orbs) < 4) return false; }
  else if (step.k === "golden") { if (sk.golden.cd > 0) return false; }
  return true;
}
/* 自建循环：某一步「冷却只差一点」→ 原地等它，不跳过。
   阈值 = CFG.customWaitMax（秒，默认 3，与内置循环的 skipOver 一致；页面可改，0 = 冷却没好一律跳过）。
   - 只看冷却：剩余冷却 0 < rem ≤ customWaitMax → 等；rem > customWaitMax → 跳过等下一轮；
   - 能量/属性球条件（化学狂欢/爆花 ≥1 球、召唤梦魇需 4 球满）不满足时仍然跳过，不原地干等；
   - 自建复刻内置循环时，爆花 6s 冷却在 3 刺 + 2 水后只剩 0.2s，默认 3s 阈值下会等 0.2s 再放而不会被整步跳过。 */
function customStepWaitShort(step) {
  const lim = CFG.customWaitMax;
  if (!(lim > 0)) return false;
  const sk = state.skills;
  let rem;
  if (step.k === "spike" && step.condense) rem = sk.cond.cd;
  else if (step.k === "spike") rem = spikePoolWait();
  else if (step.k === "alch") rem = sk.alch.cd;
  else if (step.k === "burst") rem = sk.burst.cd;
  else if (step.k === "cat") rem = sk.cat.cd;
  else if (step.k === "nightmare") rem = sk.nightmare.cd;
  else if (step.k === "golden") rem = sk.golden.cd;
  else rem = 0;
  if (!(rem > 0 && rem <= lim + 1e-9)) return false;
  if (step.k === "alch" || step.k === "burst") return fullOrbCount(state.orbs) >= 1;
  if (step.k === "nightmare") return fullOrbCount(state.orbs) >= 4;
  return true;
}
// 时间扭曲：40 秒内共享 6 次「无视冷却」；当前全部分配给螺旋爆裂（含凝聚 / 内化变体）。
// 触发条件：技能当前确实处于冷却中（螺旋爆裂 = 15s 大冷却中；凝聚 = 15s 冷却中），且时间扭曲生效中、剩余重置次数 > 0。
// 技能可用时（冷却池未满）照常施放，不消耗扭曲层数。
// 注意：扭曲重置施放后该技能照常重新开始冷却（螺旋爆裂重新进入 15s 大冷却、池清零；凝聚 15s），见 consumeSkill。
function warpResetAvailable(step) {
  const w = state.skills.warp;
  if (!CFG.warpOn || !w || w.active <= 0 || w.resets <= 0) return false;
  if (!step || step.k !== "spike") return false;    // 召唤梦魇等暂不重置；后续要加黄金时刻/化学狂欢时在此扩展
  if (step.condense) return state.skills.cond.cd > 0;
  return state.skills.spike.lock > 0;
}
function buildRotation() {
  const rot = [];
  const push = (k, cast, norm, crit, variant, extra) => rot.push(Object.assign({ k, cast, norm, crit, variant: variant || "" }, extra || {}));
  const sim = freshOrbs();
  if (CFG.rotMode === "custom") return buildCustomRotation();
  const simAlch = (nmSlot) => {
    const full = fullOrbCount(sim);
    consumeFullIn(sim);
    const v = full >= 4 ? 4 : 2;
    push("alch", CFG.alchCast, v === 4 ? calc.alch4N : calc.alch2N, v === 4 ? calc.alch4C : calc.alch2C, v + "属", { nmSlot: !!nmSlot });
  };
  // 水炮连发：每发 蓄力 0.67s + 后摇 0.10s = 0.77s（每发都重新蓄力）
  const pushWaterBurst = n => {
    for (let i = 0; i < n; i++) {
      const cast = CFG.waterCharge + CFG.waterRecover;
      push("water", cast, calc.waterN, calc.waterC, "", { firstInBurst: i === 0 });
      addOrbGain(sim, "water");
    }
  };
  // 高温爆发（每次 3 段，无冷却；结算时回火 +65 / 土 +32.5，模拟球数时也计入）
  const pushHot = () => {
    push("hot", CFG.hotCast, calc.hotN * CFG.hotHits, calc.hotC * CFG.hotHits, CFG.hotHits + "段", { hot: true });
    addOrbGain(sim, "hot");
  };
  // 螺旋爆裂·内化（水水火土 / 水水风风）：同一技能、共享冷却池与伤害，仅回球不同
  const pushInternalSpike = (orbKey) => {
    push("spike", CFG.spikeCast, calc.spikeInN, calc.spikeInC, orbKey === "internalWind" ? "内化·风风" : "内化·火土", { internal: true, orb: orbKey });
    addOrbGain(sim, orbKey);
  };
  // 时间扭曲额外次数（当前全部给螺旋爆裂）：仅在开局 40s 窗口内可执行，冷却未好时消耗 1 次重置立即施放
  const pushWarpSpikes = (n, kind) => {
    if (!CFG.warpOn) return;   // 未勾选「启用时间扭曲」时，循环列表不加入扭曲技能图标
    for (let i = 0; i < n; i++) {
      if (kind === "condense") {
        push("spike", CFG.condenseCast, calc.spikeN * CFG.warpCondenseMult, calc.spikeC * CFG.warpCondenseMult, "扭·凝聚", { condense: true, warpExtra: true });
      } else if (kind === "internal") {
        push("spike", CFG.spikeCast, calc.spikeInN, calc.spikeInC, "扭·内化", { internal: true, orb: "internal", warpExtra: true });
      } else {
        push("spike", CFG.spikeCast, calc.spikeN, calc.spikeC, "扭刺", { warpExtra: true });
      }
    }
  };
  if (CFG.rotMode === "internal") {
    // 内化·水炮：5×螺旋爆裂·内化水水火土（5 连刺溢出入 15s 大冷却）→ 化学狂欢·4属(决策位) → 8×水炮 → 化学狂欢·2属 → 5×水炮
    // 时间扭曲开局：5 连刺后再额外 6 次内化刺（每次重置后重新进入 15s 冷却）
    for (let i = 0; i < 5; i++) pushInternalSpike("internal");
    pushWarpSpikes(6, "internal");
    simAlch(true);
    pushWaterBurst(8);
    simAlch(false);
    pushWaterBurst(5);
    return rot;
  }
  if (CFG.rotMode === "internal2") {
    // 内化·水炮2：2×螺旋爆裂·内化水水火土 → 4×水炮 → 1×高温爆发 → 化学狂欢/召唤梦魇(决策位) →（接回开头）
    // 一轮 2×1.0 + 4×0.77 + 1.42 + 1.2 = 7.7s；2 连刺冷却池 2×3.8−2 = 5.6s < 13s，不进 15s 大冷却，
    // 因此开局时间扭曲没有可重置的冷却槽位（不产生额外扭刺）。稳态四球满 → 化学狂欢 4属/梦魇决策位。
    for (let i = 0; i < 2; i++) pushInternalSpike("internal");
    pushWaterBurst(4);
    pushHot();
    push("alch", CFG.alchCast, calc.alch4N, calc.alch4C, "4属", { nmSlot: true });
    return rot;
  }
  if (CFG.rotMode === "internalHot") {
    // 内化·高温：2×螺旋爆裂·内化水水风风 → 3×高温爆发 → 化学狂欢/召唤梦魇(决策位) →（接回开头）
    // 一轮 2×1.0 + 3×1.42 + 1.2 = 7.46s（约 7.5s）；2 连刺冷却池 2×3.8−2 = 5.6s 远低于 13s 上限，不进 15s 大冷却，
    // 因此开局时间扭曲没有可重置的冷却槽位（不产生额外扭刺）。
    for (let i = 0; i < 2; i++) pushInternalSpike("internalWind");
    for (let i = 0; i < 3; i++) pushHot();
    simAlch(true);
    return rot;
  }
  if (CFG.rotMode === "burst2") {
    // 爆花2（2026-12-26 搜索最优）：以「2×螺旋爆裂 + 2×水炮 + 高温爆发」为基本单元卡爆花 6s 冷却，
    // 穿插 1 刺短段给冷却池泄压 + 召唤梦魇，全程不进 15s 大冷却；首段爆花为瓶金梦决策位
    const pushBurst = (nmSlot) => push("burst", CFG.burstCast, calc.big4N, calc.big4C, "爆花", { burst: true, nmSlot: !!nmSlot });
    const pushSpikes = n => { for (let i = 0; i < n; i++) push("spike", CFG.spikeCast, calc.spikeN, calc.spikeC); };
    const pushWater = n => { for (let i = 0; i < n; i++) push("water", CFG.waterCharge + CFG.waterRecover, calc.waterN, calc.waterC, "", { firstInBurst: i === 0 }); };
    const pushHot = () => push("hot", CFG.hotCast, calc.hotN * CFG.hotHits, calc.hotC * CFG.hotHits, CFG.hotHits + "段", { hot: true });
    const pushN = () => push("nightmare", CFG.nightmareCast, calc.nightmareN, calc.nightmareC, "大蛇", { dream: true });
    // BSSWWH | BSSWWH | N | BSSWWH | BSWWWH | BWWSWH（31 步 / 31.2s）
    pushBurst(true); pushSpikes(2); pushWater(2); pushHot();
    pushBurst();     pushSpikes(2); pushWater(2); pushHot();
    pushN();
    pushBurst();     pushSpikes(2); pushWater(2); pushHot();
    pushBurst();     pushSpikes(1); pushWater(3); pushHot();
    pushBurst();     pushWater(2);  pushSpikes(1); pushWater(1); pushHot();
    return rot;
  }
  if (CFG.rotMode === "burst") {
    // 化学狂欢爆花循环：满能量开打
    const pushBurst = (nmSlot) => { push("burst", CFG.burstCast, calc.big4N, calc.big4C, "爆花", { burst: true, nmSlot: !!nmSlot }); };
    const pushSpikes = n => { for (let i = 0; i < n; i++) { push("spike", CFG.spikeCast, calc.spikeN, calc.spikeC); addOrbGain(sim, "spike"); } };
    // 爆花：爆花 → 3×螺旋爆裂 → 2×水炮 → 爆花 → 3×螺旋爆裂 → 2×水炮 → 爆花 → 6×水炮
    // → 爆花 → 催化协同 → 5×水炮 → 爆花 → 3×螺旋爆裂（回到循环开头）
    pushBurst(true); pushSpikes(3); pushWaterBurst(2);   // 首段爆花 = 黄金时刻/召唤梦魇决策位
    pushWarpSpikes(6);                                   // 时间扭曲开局：首爆花后额外 6 刺
    pushBurst(); pushSpikes(3); pushWaterBurst(2);
    pushBurst(); pushWaterBurst(6);
    pushBurst();
    push("cat", CFG.catCast, 0, 0, "催化协同", { cat: true });
    pushWaterBurst(5);                                   // 循环末尾：5×水炮，之后直接接回第一套
    return rot;
  }
  if (CFG.rotMode === "condense") {
    // 螺旋爆裂·凝聚：1.2s 施放，370% 伤害，直接充满 4 属性球
    push("spike", CFG.condenseCast, calc.spikeN * CFG.condenseMult, calc.spikeC * CFG.condenseMult, "凝聚", { condense: true });
    pushWarpSpikes(6, "condense");                       // 时间扭曲开局：额外 6 次凝聚
    for (const key of ORB_KEYS) sim[key] = ORB_MAX;
  } else {
    for (let i = 0; i < 5; i++) { push("spike", CFG.spikeCast, calc.spikeN, calc.spikeC); addOrbGain(sim, "spike"); }
    pushWarpSpikes(6);                                   // 时间扭曲开局：5 连刺之后再额外 6 刺
  }
  simAlch(true);
  pushWaterBurst(8);
  simAlch(false);
  const tailWater = CFG.rotMode === "condense" ? CFG.tailWaterCondense : CFG.tailWaterNormal;
  pushWaterBurst(tailWater);
  return rot;
}

const state = {
  combo: 0, orbs: freshOrbs(), skills: null,
  running: false, speed: 1, time: 0, anim: 0, rot: [], idx: 0, loops: 0, totalDmg: 0, hits: 0, kills: 0, firstHitT: null,
  recent: [], shake: 0, boss: { lvl: 1, hp: 0, max: 0, flash: 0, dying: 0, spawn: 0 }, cur: null, chips: [], petalTimer: 0,
  allyDmg: 0, allyRecent: [], allyTimer: 0,
  queue: [], sim: false, orbBoost: 0,
};
const fx = { particles: [], proj: [], rings: [], spikes: [], portals: [], blasts: [], hotStrikes: [] };
function clearFx() { for (const k in fx) fx[k].length = 0; }
/* static background pre-render */
const bg = document.createElement("canvas");
bg.width = W; bg.height = H;
const bctx = bg.getContext("2d");
function bp(x, y, w, h, c) { bctx.fillStyle = c; bctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function bpoly(pts, c) {
  bctx.fillStyle = c; bctx.beginPath();
  bctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) bctx.lineTo(pts[i][0], pts[i][1]);
  bctx.closePath(); bctx.fill();
}
function bcircle(cx, cy, r, c) {
  bctx.fillStyle = c;
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)));
    bctx.fillRect(cx - half, cy + dy, half * 2, 1);
  }
}
function buildBG() {
  const rng = mulberry32(20261223);
  const bands = ["#070513", "#0c0820", "#120c2c", "#19113a", "#221649", "#2c1b58", "#382066", "#452672"];
  bands.forEach((c, i) => bp(0, i * 26, W, 27, c));
  bcircle(384, 52, 34, "rgba(244,235,201,0.05)");
  bcircle(384, 52, 29, "rgba(244,235,201,0.08)");
  bcircle(384, 52, 23, "#f4ebc9");
  bcircle(390, 58, 20, "#e8dcb4");
  bp(374, 44, 8, 6, "#d9cca0"); bp(382, 58, 10, 7, "#d9cca0");
  bp(392, 42, 6, 5, "#e2d6ac"); bp(370, 58, 5, 4, "#e2d6ac");
  bpoly([[0, 200], [0, 158], [38, 122], [66, 150], [106, 108], [146, 150], [186, 128], [224, 160], [268, 118], [308, 150], [348, 132], [398, 156], [440, 126], [480, 150], [480, 200]], "#171034");
  bpoly([[0, 200], [0, 176], [48, 152], [96, 178], [142, 160], [190, 180], [240, 162], [300, 182], [342, 166], [392, 182], [432, 162], [480, 178], [480, 200]], "#110a28");
  const trees = [[28, 150, 10], [448, 146, 12], [70, 164, 7], [414, 166, 7]];
  for (const [tx, ty, th] of trees) {
    bp(tx, ty, 3, th + 40, "#0d0820");
    bp(tx - 8, ty + 4, 8, 2, "#0d0820"); bp(tx + 3, ty - 2, 8, 2, "#0d0820");
    bp(tx - 11, ty - 2, 2, 6, "#0d0820"); bp(tx + 11, ty - 6, 2, 7, "#0d0820");
  }
  for (const p0 of [26, 430]) {
    bp(p0 - 6, 118, 36, 6, "#302352");
    bp(p0 - 2, 124, 28, 6, "#241a44");
    bp(p0, 130, 24, 68, "#2a1e4d");
    bp(p0, 130, 4, 68, "#3f316e");
    bp(p0 + 20, 130, 4, 68, "#1b1335");
    for (let y = 142; y < 196; y += 16) {
      bp(p0 + 5 + Math.floor(rng() * 10), y, 2, 6, "#1c1438");
      bp(p0 + 4, y + 8, 16, 1, "#1c1438");
    }
    bp(p0 - 4, 110, 32, 8, "#3a2b63");
    bp(p0 - 2, 108, 28, 4, "#4d3a80");
  }
  bp(0, 195, W, H - 195, "#171b2c");
  bp(0, 196, W, 4, "#54b184");
  bp(0, 200, W, 3, "#2b6a55");
  for (let i = 0; i < 46; i++) {
    const gx = Math.floor(rng() * W), gw = 2 + Math.floor(rng() * 5);
    bp(gx, 195, gw, 2, "#6fd3a0");
    bp(gx, 201, 1, 2 + Math.floor(rng() * 3), "#3b8a6c");
  }
  for (let y = 204; y < H; y += 15) bp(0, y, W, 1, "#0e1120");
  for (let row = 0; row < 5; row++) {
    const y = 204 + row * 15, off = row % 2 ? 0 : 26;
    for (let x = off; x < W; x += 52) {
      bp(x, y, 1, 15, "#0e1120");
      if (rng() < 0.5) bp(x + 6 + Math.floor(rng() * 30), y + 4, 8 + Math.floor(rng() * 14), 1, "#1f2539");
      if (rng() < 0.3) bp(x + 4, y + 1, 20, 1, "#20273c");
    }
  }
  for (let i = 0; i < 14; i++) bp(Math.floor(rng() * W), 202 + Math.floor(rng() * 8), 6 + Math.floor(rng() * 14), 2, "#1d4038");
  bp(0, H - 14, W, 14, "rgba(7,5,19,0.5)");
}
buildBG();

const STARS = (() => { const r = mulberry32(77), a = []; for (let i = 0; i < 70; i++) a.push({ x: Math.floor(r() * W), y: Math.floor(r() * 120), s: r() < 0.25 ? 2 : 1, ph: r() * 6.28 }); return a; })();
const MOTES = (() => { const r = mulberry32(99), a = []; for (let i = 0; i < 26; i++) a.push({ x: r() * W, y: r() * H, sp: 6 + r() * 14, ph: r() * 6.28, c: r() < 0.5 ? "#6fe6ff" : "#ff8fc0" }); return a; })();
const RUNES = [{ x: 232, y: 242, c: "#6fe6ff" }, { x: 300, y: 258, c: "#ff6b9d" }, { x: 168, y: 256, c: "#b48cff" }];
const TORCHES = [38, 442];

function drawBG(t) {
  ctx.drawImage(bg, 0, 0);
  for (const s of STARS) { ctx.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(t * 0.7 + s.ph)); px(s.x, s.y, s.s, s.s, "#fff6d8"); }
  ctx.globalAlpha = 1;
  for (const tx of TORCHES) {
    const hgt = 12 + Math.sin(t * 11 + tx * 2) * 2 + Math.sin(t * 17) * 1;
    px(tx - 8, 80, 24, 26, "rgba(255,150,70,0.06)");
    px(tx - 4, 86, 16, 18, "rgba(255,170,80,0.08)");
    px(tx, 108 - hgt, 8, hgt, "#ff8a3d");
    px(tx + 1, 108 - hgt * 0.75, 6, hgt * 0.75, "#ffc857");
    px(tx + 2, 108 - hgt * 0.45, 4, hgt * 0.45, "#fff3b0");
    px(tx + 2, 108 - hgt - 2 - Math.sin(t * 13) * 2, 2, 3, "#ffb347");
  }
  for (let i = 0; i < RUNES.length; i++) {
    const r = RUNES[i], a = 0.25 + 0.3 * Math.sin(t * 2 + i * 2.1);
    ctx.globalAlpha = a;
    px(r.x - 8, r.y, 16, 1, r.c); px(r.x - 6, r.y - 3, 12, 1, r.c); px(r.x - 6, r.y + 3, 12, 1, r.c);
    px(r.x - 2, r.y - 6, 4, 12, r.c); px(r.x - 10, r.y + 1, 2, 2, r.c);
  }
  ctx.globalAlpha = 1;
  for (const m of MOTES) {
    const yy = (((m.y - t * m.sp) % (H + 20)) + H + 20) % (H + 20) - 10;
    ctx.globalAlpha = 0.35 + 0.3 * Math.sin(t * 2 + m.ph);
    px(m.x + Math.sin(t * 0.8 + m.ph) * 6, yy, 1, 2, m.c);
  }
  ctx.globalAlpha = 1;
}
/* hero sprite: forbidden alchemist */
/* ---- character sprites (忍界余烬画风 · 1120×960 图集同风格重绘) ---- */
/* 主角四个姿势：铳炮统一绑在右手臂（靠近镜头的右臂），动作也全部用右手 */
const HERO_POSES = {
  idle:  { src: "img/hero_idle.png",   w: 41, h: 74, ax: 22, muzzle: { x: 16, y: 64 } },
  water: { src: "img/hero_attack.png", w: 42, h: 74, ax: 22, muzzle: { x: 41, y: 43 } },
  spike: { src: "img/hero_spike.png",  w: 41, h: 74, ax: 20, hand: { x: 22, y: 73 } },
  alch:  { src: "img/hero_alch.png",   w: 44, h: 74, ax: 20, hand: { x: 43, y: 36 } },
};
const heroImgs = {};
for (const key in HERO_POSES) {
  const im = new Image();
  im.src = HERO_POSES[key].src;
  heroImgs[key] = im;
}
const bossSprite = new Image(); bossSprite.src = "img/boss.png";
const bossFlashSprite = new Image(); bossFlashSprite.src = "img/boss_flash.png";
const BOSS_SPR = { w: 113, h: 128, ax: 56 };

/* 当前应显示的姿势：蓄势阶段用待机，出手瞬间切到动作帧 */
function heroPoseKey() {
  const cur = state.cur;
  if (!cur) return "idle";
  const k = cur.step.k, cast = cur.step.cast;
  if (k === "water") return "water";
  if (k === "hot") return (cur.t >= Math.max(0, CFG.hotCharge - 0.08) && cur.t <= CFG.hotCharge + 0.28) ? "water" : "idle";
  if (k === "spike") return cur.t >= (cur.step.condense ? Math.max(0, hitAtOf(cur.step) - 0.5) : cast - 0.5) ? "spike" : "idle";
  if (k === "alch") return cur.t >= cast - 0.55 ? "alch" : "idle";
  return "idle";
}
function heroMotion(t) {
  const cur = state.cur;
  const k = cur ? cur.step.k : "idle";
  const p = cur ? clamp(cur.t / cur.step.cast, 0, 1) : 0;
  let rec = 0;
  if (k === "water") rec = -Math.round(Math.max(0, 1 - p * 6) * 3);
  else if (k === "hot") rec = -Math.round(Math.max(0, 1 - p * 6) * 3);
  else if (k === "spike") rec = 0;
  else if (k === "alch") rec = Math.round(Math.sin(p * Math.PI) * 2);
  else if (k === "nightmare") rec = -2;
  return { rec, bob: Math.round(Math.sin(t * 3.2)) };
}
/* 姿势上的某个点（炮口 / 手）换算成场景坐标 */
function heroPoint(poseKey, which, t) {
  const p = HERO_POSES[poseKey];
  const pt = p[which] || p.muzzle || { x: p.ax, y: p.h };
  const m = heroMotion(t === undefined ? state.anim : t);
  return {
    x: HERO_X - p.ax + pt.x + m.rec,
    y: GROUND_Y - p.h + pt.y + m.bob,
  };
}

function drawHero(t) {
  const key = heroPoseKey();
  const p = HERO_POSES[key];
  const m = heroMotion(t);
  const hx = HERO_X, gy = GROUND_Y + m.bob;
  pxEllipse(hx - 2, GROUND_Y + 4, 18, 4, "rgba(0,0,0,0.42)");
  // 圣歌队友光环（金色符文圈，随呼吸脉动）
  if (CFG.ally.on) {
    const pr = 20 + Math.sin(t * 2.2) * 2;
    ctx.globalAlpha = 0.30;
    pxEllipse(hx - 6, GROUND_Y + 2, pr, pr * 0.34, "#ffe066");
    ctx.globalAlpha = 0.55;
    pxEllipse(hx - 6, GROUND_Y + 2, pr - 5, (pr - 5) * 0.34, "#fff3b0");
    ctx.globalAlpha = 1;
    for (let i = 0; i < 3; i++) {
      const ang = t * 1.1 + i * Math.PI * 2 / 3;
      const rx = hx - 6 + Math.cos(ang) * (pr - 3), ry = GROUND_Y + 2 + Math.sin(ang) * (pr - 3) * 0.34;
      pxEllipse(rx, ry, 1.6, 1.6, "#ffe066");
    }
  }
  const im = heroImgs[key];
  if (im && im.complete && im.naturalWidth) {
    ctx.drawImage(im, hx - p.ax + m.rec, gy - p.h, p.w, p.h);
  }
  // 炮口蓄光（按当前技能配色）
  const cur = state.cur;
  const k = cur ? cur.step.k : "idle";
  const cols = { water: "#6fe6ff", hot: "#ff9d5c", spike: "#ffd166", alch: "#ffd23f", nightmare: "#ff6b9d" };
  const gc = cols[k];
  if (gc) {
    const mp = heroPoint(key, k === "spike" || k === "alch" ? "hand" : "muzzle", t);
    const r = 1 + Math.round((0.5 + 0.5 * Math.sin(t * 18)) * 2);
    ctx.globalAlpha = 0.3;
    pxEllipse(mp.x, mp.y, r + 5, r + 4, gc);
    ctx.globalAlpha = 1;
    pxEllipse(mp.x, mp.y, r + 1, r + 1, gc);
    pxEllipse(mp.x, mp.y, Math.max(1, r - 1), Math.max(1, r - 1), "#ffffff");
  }
}

function drawBoss(t) {
  const b = state.boss;
  if (b.spawn > 0.35) return;
  const bx = BOSS_X;
  const bob = Math.round(Math.sin(t * 1.8) * 2);
  const bottom = GROUND_Y - 1 + bob;
  const alpha = b.dying > 0 ? clamp(b.dying, 0, 1) : (b.spawn > 0 ? 1 - b.spawn / 0.35 : 1);
  ctx.globalAlpha = alpha;
  pxEllipse(bx, GROUND_Y + 5, 38, 5, "rgba(0,0,0,0.42)");
  const x = bx - BOSS_SPR.ax;
  const y = bottom - BOSS_SPR.h;
  if (bossSprite.complete && bossSprite.naturalWidth) {
    ctx.drawImage(bossSprite, x, y, BOSS_SPR.w, BOSS_SPR.h);
    if (b.flash > 0 && bossFlashSprite.complete && bossFlashSprite.naturalWidth) {
      ctx.globalAlpha = alpha * Math.min(1, b.flash / 0.13) * 0.9;
      ctx.drawImage(bossFlashSprite, x, y, BOSS_SPR.w, BOSS_SPR.h);
    }
  }
  ctx.globalAlpha = 1;
}
function popup(gx, gy, text, color, size) {
  if (state.sim) return;
  const el = document.createElement("div");
  el.className = "dmg";
  el.textContent = text;
  el.style.left = (gx / W * 100) + "%";
  el.style.top = (gy / H * 100) + "%";
  el.style.color = color;
  el.style.fontSize = (size || 18) + "px";
  el.addEventListener("animationend", () => el.remove());
  popLayer.appendChild(el);
}
function addParticles(x, y, n, cols, opt) {
  if (state.sim) return;
  opt = opt || {};
  const sp = opt.speed || 60, g = opt.g === undefined ? 120 : opt.g;
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), v = rand(sp * 0.3, sp);
    fx.particles.push({
      x: x + rand(-3, 3), y: y + rand(-3, 3),
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - (opt.up || 0),
      g: g, life: rand((opt.life || 0.5) * 0.65, opt.life || 0.5), max: opt.life || 0.5,
      c: cols[Math.floor(Math.random() * cols.length)], s: opt.size || 2,
    });
  }
}
function addRing(x, y, r, c, dur) {
  if (state.sim) return;
  fx.rings.push({ x: x, y: y, r0: r * 0.25, r: r * 0.25, rt: r, life: dur, max: dur, c: c });
}
function updateFx(dt) {
  for (let i = fx.particles.length - 1; i >= 0; i--) {
    const p = fx.particles[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.life -= dt;
    if (p.life <= 0) fx.particles.splice(i, 1);
  }
  for (let i = fx.rings.length - 1; i >= 0; i--) {
    const r = fx.rings[i];
    r.life -= dt;
    if (r.life <= 0) { fx.rings.splice(i, 1); continue; }
    const k = 1 - r.life / r.max;
    r.r = r.r0 + (r.rt - r.r0) * k;
  }
}
function drawParticles() {
  for (const p of fx.particles) {
    ctx.globalAlpha = clamp(p.life / p.max * 1.6, 0, 1);
    px(p.x, p.y, p.s, p.s, p.c);
  }
  ctx.globalAlpha = 1;
}
function drawRings() {
  for (const r of fx.rings) {
    ctx.globalAlpha = clamp(r.life / r.max, 0, 1) * 0.85;
    ctx.strokeStyle = r.c;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.r, r.r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function updateProj(dt) {
  for (let i = fx.proj.length - 1; i >= 0; i--) {
    const p = fx.proj[i];
    p.t += dt;
    if (p.t >= p.dur) {
      if (p.type === "water" || p.type === "waterball") addParticles(p.x1, p.y1, p.type === "waterball" ? 22 : 5, ["#6fe6ff", "#b8f4ff", "#3aa8d8"], { speed: p.type === "waterball" ? 140 : 70, life: 0.5, g: 160, size: 2 });
      else if (p.type === "hot") explodeHot(p);
      else if (p.type === "flask") explodeFlask(p);
      fx.proj.splice(i, 1);
    }
  }
}
/* 蓝色旋涡水球（水炮弹体）：深蓝球体 + 旋转的 5 条白青色螺旋水流，类似技能图标 */
function drawWaterOrb(x, y, r, spin) {
  // 外圈水光晕
  ctx.globalAlpha = 0.24;
  pxEllipse(x, y, r + 5, r + 4, "#6fe6ff");
  ctx.globalAlpha = 0.32;
  pxEllipse(x, y, r + 2, r + 1.5, "#b8f4ff");
  ctx.globalAlpha = 1;
  // 深蓝球体底色（保留明显暗部让螺旋水流对比出来）
  pxEllipse(x, y, r + 1, r, "#082742");
  pxEllipse(x, y, r, r - 0.5, "#0f4478");
  pxEllipse(x - 0.6, y - 0.8, r - 2, r - 2, "#145a96");
  pxEllipse(x - 0.8, y - 1.2, r - 3.4, r - 3.4, "#1b6cb2");
  // 旋转螺旋水流（5 条臂，白青相间）
  const arms = 5;
  for (let a = 0; a < arms; a++) {
    const base = spin + a * Math.PI * 2 / arms;
    for (let s = 1; s <= 16; s++) {
      const f = s / 16;
      const ang = base + f * 3.55;
      const rr = (0.12 + 0.82 * f) * r;
      const sx = x + Math.cos(ang) * rr, sy = y + Math.sin(ang) * rr * 0.96;
      const sz = Math.max(1, Math.round(2.5 - f * 1.3));
      const col = a % 2 === 0
        ? (f < 0.46 ? "#f2ffff" : (f < 0.78 ? "#c2f6ff" : "#7fe3ff"))
        : (f < 0.46 ? "#bff5ff" : (f < 0.78 ? "#6fe6ff" : "#3fb6ee"));
      px(sx - sz / 2, sy - sz / 2, sz, sz, col);
    }
  }
  // 球心小高光 + 左上反光点
  pxEllipse(x - 1.5, y - 1.8, r * 0.2, r * 0.17, "#ffffff");
  px(x - 3, y - 4, 1.5, 1.5, "#ffffff");
}
function drawProj() {
  for (const p of fx.proj) {
    const k = clamp(p.t / p.dur, 0, 1);
    if (p.type === "waterball") {
      // 水炮：直线发射（无抛物线），弹体为类似图标的蓝色旋涡水球
      const x = p.x0 + (p.x1 - p.x0) * k;
      const y = p.y0 + (p.y1 - p.y0) * k;
      const dx = p.x1 - p.x0, dy = p.y1 - p.y0, len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      // 末尾气泡拖尾（沿直线方向后退）
      for (let b = 0; b < 5; b++) {
        const back = 9 + b * 6.5;
        const bx = x - ux * back + Math.sin(state.anim * 15 + b * 2.1) * 2.2;
        const by = y - uy * back + Math.cos(state.anim * 12 + b * 1.7) * 2.2;
        ctx.globalAlpha = 0.55 - b * 0.09;
        pxEllipse(bx, by, Math.max(1.5, 4.2 - b * 0.6), Math.max(1.2, 3.7 - b * 0.55), b % 2 ? "#6fe6ff" : "#3aa8d8");
        if (b < 2) pxEllipse(bx - 0.8, by - 0.8, 1.5 - b * 0.4, 1.1, "#e8fdff");
      }
      ctx.globalAlpha = 1;
      drawWaterOrb(x, y, 10, state.anim * 10);
    } else if (p.type === "water") {
      const x = p.x0 + (p.x1 - p.x0) * k;
      const y = p.y0 + (p.y1 - p.y0) * k - Math.sin(k * Math.PI) * 6;
      ctx.globalAlpha = 0.5;
      px(x - 6, y + 1, 6, 3, "#3aa8d8");
      ctx.globalAlpha = 1;
      px(x - 2, y - 2, 6, 6, "#3aa8d8");
      px(x - 1, y - 1, 5, 5, "#6fe6ff");
      px(x, y, 3, 2, "#d9faff");
    } else if (p.type === "hot") {
      const x = p.x0 + (p.x1 - p.x0) * k;
      const y = p.y0 + (p.y1 - p.y0) * k - Math.sin(k * Math.PI) * 5;
      ctx.globalAlpha = 0.45;
      pxEllipse(x - 10, y + 2, 8, 4, "#ff6b3d");
      pxEllipse(x - 5, y + 1, 6, 4, "#ffb347");
      ctx.globalAlpha = 1;
      pxEllipse(x, y, 9, 8, "#c9382c");
      pxEllipse(x, y - 1, 8, 7, "#ff6b3d");
      pxEllipse(x - 1, y - 2, 6, 5, "#ffb347");
      pxEllipse(x - 2, y - 3, 4, 3, "#ffe066");
      pxEllipse(x - 3, y - 4, 2, 2, "#ffffff");
    } else if (p.type === "flask") {
      const x = p.x0 + (p.x1 - p.x0) * k;
      const y = p.y0 + (p.y1 - p.y0) * k - Math.sin(k * Math.PI) * p.arc;
      // 黄色锥形瓶（同技能图标）
      px(x - 3, y - 4, 7, 9, "#2a1a10");        // 瓶身描边
      px(x - 2, y - 3, 5, 7, "#ffb31e");        // 瓶身黄
      px(x - 1, y - 2, 3, 5, "#ffe066");        // 亮黄液体
      px(x - 1, y - 1, 1, 3, "#fff5b0");        // 高光
      px(x - 2, y - 7, 5, 3, "#9a9a9a");        // 瓶塞
      px(x - 1, y - 7, 3, 2, "#d8d8d8");
    }
  }
}
/* spikes */
function spawnSpikes() {
  if (state.sim) return;
  const slots = [-54, -40, -27, -14, 14, 27, 40, 54];
  slots.forEach((off, i) => {
    const x = BOSS_X + off + rand(-3, 3);
    fx.spikes.push({
      x, t: 0,
      delay: Math.abs(off) * 0.0016 + (i % 2) * 0.02,
      dur: 0.85, h: rand(32, 62), w: rand(8, 12),
      tipX: BOSS_X + off * 0.10 + rand(-5, 5), // 尖端指向 Boss 中心
    });
    addParticles(x, GROUND_Y + 2, 4, ["#8a5a2f", "#c98a4b", "#6a4a32"], { speed: 55, life: 0.4, g: 180, up: 30 });
  });
}
function updateSpikes(dt) {
  for (let i = fx.spikes.length - 1; i >= 0; i--) {
    const s = fx.spikes[i];
    s.t += dt;
    if (s.t > s.delay + s.dur) fx.spikes.splice(i, 1);
  }
}
function drawSpikes() {
  for (const s of fx.spikes) {
    const local = s.t - s.delay;
    if (local < 0 || local > s.dur) continue;
    let rise;
    if (local < 0.09) rise = local / 0.09;
    else if (local > s.dur - 0.22) rise = (s.dur - local) / 0.22;
    else rise = 1;
    rise = 1 - Math.pow(1 - clamp(rise, 0, 1), 3);
    const h = Math.max(1, Math.round(s.h * rise)), baseY = GROUND_Y + 6;
    const lean = (s.tipX === undefined ? BOSS_X : s.tipX) - s.x;
    for (let i = 0; i < h; i++) {
      const f = i / s.h;
      const w = Math.max(1, Math.round(s.w * (1 - f)));
      const cx = Math.round(s.x + lean * f);
      const x = cx - Math.floor(w / 2), y = baseY - i;
      px(x, y, w, 1, "#b9783f");
      if (w > 1) { px(x, y, 1, 1, "#ffd166"); px(x + w - 1, y, 1, 1, "#7a4a2a"); }
      if (i === h - 1) px(cx - Math.floor((w - 1) / 2), y - 1, Math.max(1, w - 1), 1, "#ffe9a8");
    }
  }
}
/* 高温爆发：直接命中目标的火焰特效（无弹道），一次施放 3 次 */
function updateHotStrikes(dt) {
  for (let i = fx.hotStrikes.length - 1; i >= 0; i--) {
    const s = fx.hotStrikes[i];
    const prev = s.t;
    s.t += dt;
    if (prev < 0 && s.t >= 0) {
      addParticles(s.x, s.y, 16, ["#fff3b0", "#ffd166", "#ff8a3d", "#ff4d1a"], { speed: 125 + s.i * 25, life: 0.48, g: 70, up: 35, size: 2 });
      addRing(s.x, s.y + 12, 26 + s.i * 5, s.i % 2 ? "#ff6b3d" : "#ffb347", 0.28);
      state.shake = Math.max(state.shake, 3 + s.i);
    }
    if (s.t > s.dur) fx.hotStrikes.splice(i, 1);
  }
}
function drawHotStrikes() {
  for (const s of fx.hotStrikes) {
    if (s.t < 0) continue;
    const k = clamp(s.t / s.dur, 0, 1);
    const burst = Math.sin(Math.min(1, k * 1.55) * Math.PI * 0.5);
    const fade = 1 - clamp((k - 0.35) / 0.65, 0, 1);
    if (fade <= 0) continue;
    const H = (48 + s.i * 5) * burst;
    const cx = s.x, by = s.y + 12;
    ctx.globalAlpha = clamp(fade, 0, 1);
    // 主火焰柱（由下往上白黄→橙→红，顶部收细并摆动）
    const segs = 13;
    for (let j = 0; j < segs; j++) {
      const f = j / (segs - 1);
      const yy = by - f * H;
      const wob = Math.sin(state.anim * 24 + j * 1.35 + s.i * 1.7) * (1.5 + f * 4.5);
      const w = Math.max(1, Math.round((11 - f * 8) * (0.65 + 0.35 * burst)));
      const col = f < 0.24 ? "#fff6c0" : f < 0.48 ? "#ffd166" : f < 0.74 ? "#ff8a3d" : "#ff4d1a";
      px(cx + wob - w / 2, yy - 4, w, 5, col);
      if (w > 3) px(cx + wob - w / 2 + 1, yy - 3, Math.max(1, w - 3), 2, f < 0.5 ? "#ffffff" : "#ffe066");
    }
    // 两侧小火舌
    for (const side of [-1, 1]) {
      const h2 = H * (0.56 + 0.12 * Math.sin(s.i * 1.3 + side));
      for (let j = 0; j < 6; j++) {
        const f = j / 5;
        const yy = by - f * h2;
        const xx = cx + side * (6 + f * 5) + Math.sin(state.anim * 19 + j * 1.4 + side * 1.2 + s.i) * 2.2;
        const w = Math.max(1, Math.round(5 - f * 3.4));
        px(xx - w / 2, yy - 4, w, 4, f < 0.4 ? "#ffb347" : "#ff4d1a");
      }
    }
    // 命中瞬间的白热闪光
    if (k < 0.42) {
      const fl = 1 - k / 0.42;
      ctx.globalAlpha = clamp(fl * 0.9, 0, 1);
      pxEllipse(cx, s.y, 12 + k * 16, 12 + k * 14, "#fff6c0");
      pxEllipse(cx, s.y, 6 + k * 9, 7 + k * 9, "#ffffff");
    }
    ctx.globalAlpha = 1;
  }
}
/* alchemy flask — 黄色爆炸，不再是绿色毒素 */
function explodeFlask(p) {
  const ex = p.x1, ey = p.y1;
  fx.blasts.push({ x: ex, y: ey, t: 0, dur: 0.55 });
  addRing(ex, ey, 66, "#fff2a8", 0.38);
  addRing(ex, ey, 46, "#ffb31e", 0.3);
  addRing(ex, ey, 30, "#ff7a18", 0.24);
  addParticles(ex, ey, 34, ["#fff6c0", "#ffe066", "#ffb31e", "#ff7a18", "#ff4d1a"], { speed: 165, life: 0.7, g: 150, up: 40, size: 2 });
  addParticles(ex, ey, 12, ["#ffffff", "#fff2a8"], { speed: 100, life: 0.4, g: 90, up: 20, size: 3 });
  state.shake = Math.max(state.shake, 5);
}
/* 高温爆发：橙红色火焰爆炸（与化学狂欢的黄色爆炸区分） */
function explodeHot(p) {
  const ex = p.x1, ey = p.y1;
  fx.blasts.push({ x: ex, y: ey, t: 0, dur: 0.5, hot: true });
  addRing(ex, ey, 72, "#ffe066", 0.4);
  addRing(ex, ey, 50, "#ff8a3d", 0.32);
  addRing(ex, ey, 32, "#ff4d1a", 0.26);
  addParticles(ex, ey, 36, ["#fffbe0", "#ffe066", "#ffb347", "#ff7a18", "#ff4d1a"], { speed: 185, life: 0.75, g: 130, up: 55, size: 2 });
  addParticles(ex, ey, 14, ["#ffffff", "#fff3b0"], { speed: 110, life: 0.45, g: 80, up: 25, size: 3 });
  state.shake = Math.max(state.shake, 6);
}
function updateBlasts(dt) {
  for (let i = fx.blasts.length - 1; i >= 0; i--) {
    const b = fx.blasts[i];
    b.t += dt;
    if (b.t > b.dur) fx.blasts.splice(i, 1);
  }
}
function drawBlasts() {
  for (const b of fx.blasts) {
    const k = clamp(b.t / b.dur, 0, 1);
    const grow = 1 - Math.pow(1 - k, 2);       // 快速膨胀
    const r = 6 + 40 * grow;
    const hot = !!b.hot;
    ctx.globalAlpha = clamp(1 - k * 0.9, 0, 1);
    // 放射状火舌（从火球边缘向外、逐段变细）
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5 + 0.1;
      const len = r * (0.16 + 0.12 * Math.abs(Math.sin(i * 2.7)));
      for (let j = 0; j < 4; j++) {
        const f = j / 3, rr = r * 0.82 + len * f;
        const s = Math.max(1, Math.round(4 - f * 3));
        px(b.x + Math.cos(a) * rr - s / 2, b.y + Math.sin(a) * rr * 0.9 - s / 2, s, s, j < 2 ? (hot ? "#ff6b2a" : "#ff9a1e") : (hot ? "#ff3d1a" : "#ff6a12"));
      }
    }
    pxEllipse(b.x, b.y, r, r * 0.92, hot ? "#ff5a1e" : "#ff8a1e");
    pxEllipse(b.x, b.y - 1, r * 0.78, r * 0.7, hot ? "#ff9a1e" : "#ffb31e");
    pxEllipse(b.x, b.y - 2, r * 0.5, r * 0.45, hot ? "#ffd166" : "#ffe066");
    if (k < 0.55) pxEllipse(b.x, b.y - 2, r * 0.26 * (1 - k), r * 0.24 * (1 - k), "#fffbe0");
    ctx.globalAlpha = 1;
  }
}
/* nightmare portal */
function updatePortals(dt) {
  for (let i = fx.portals.length - 1; i >= 0; i--) {
    const p = fx.portals[i];
    p.t += dt;
    if (p.t > p.dur) fx.portals.splice(i, 1);
  }
}
/* nightmare：地下钻出 4 个蛇头（每个带轻微旋转 / 摆动），使用后缩回地下 */
const SNAKE_STYLES = [
  { body: "#4a4560", mid: "#8a829e", light: "#d9def0", belly: "#f4f6ff", dark: "#201c2e", eye: "#b48cff" }, // 银紫
  { body: "#8a5a12", mid: "#cf9420", light: "#ffe066", belly: "#fff0b8", dark: "#3d2506", eye: "#ff4d1a" }, // 金
  { body: "#154a7a", mid: "#2f86d6", light: "#6fe6ff", belly: "#d7f8ff", dark: "#0a233a", eye: "#ffe066" }, // 蓝
  { body: "#701820", mid: "#c9343f", light: "#ff6b5a", belly: "#ffc0a8", dark: "#36080c", eye: "#ffe066" }, // 红
];
function drawSnake(bx, by, H, rise, sway, style, idx, t) {
  ctx.save();
  // 只显示地面以上的部分，形成「从地下钻出」的效果
  ctx.beginPath();
  ctx.rect(0, 0, W, GROUND_Y + 4);
  ctx.clip();
  ctx.translate(bx, by + (1 - rise) * (H + 10));
  ctx.rotate(sway);
  const headH = 30;
  const bodyTop = -(H - headH);
  const segH = 5;
  // 蛇颈 / 身体：一节节鳞片向上堆叠，带左右明暗与腹部浅色纹
  for (let yy = 2; yy > bodyTop; yy -= segH) {
    const f = clamp((-yy) / Math.max(1, H - headH), 0, 1);
    const half = Math.round(5.2 + f * 1.6 + Math.sin(f * Math.PI) * 1.4);
    const band = Math.round((-yy) / segH);
    px(-half - 1, yy - segH, half * 2 + 2, segH, style.dark);
    px(-half, yy - segH + 1, half * 2, segH - 1, style.mid);
    px(-half, yy - segH + 1, 3, segH - 1, style.light);
    px(half - 3, yy - segH + 1, 3, segH - 1, style.body);
    px(-2, yy - segH + 1, 4, segH - 1, style.belly);
    if (band % 2 === 0) px(-half, yy - segH + 1, half * 2, 2, style.body);
    if (band % 2 === 1) {
      px(half + 1, yy - segH + 2, 2, 2, style.light);
      px(-half - 3, yy - segH + 2, 2, 2, style.light);
    }
  }
  // 蛇头：宽颈兜 + 向上收尖的吻部
  const hy = -(H - 14);
  pxEllipse(0, bodyTop + 2, 7.5, 5.5, style.dark);
  pxEllipse(0, bodyTop + 2, 6, 4, style.mid);
  pxEllipse(0, hy + 4, 10.5, 12.5, style.dark);
  pxEllipse(0, hy + 4, 8.8, 10.8, style.mid);
  pxEllipse(-1.6, hy + 3.6, 6, 8.4, style.light);
  // 吻部
  pxEllipse(0, -(H - 5), 5.2, 6.2, style.dark);
  pxEllipse(0, -(H - 5), 3.9, 4.9, style.mid);
  pxEllipse(-0.8, -(H - 6), 2.4, 3.1, style.light);
  px(-3, -(H - 4), 1.5, 1.5, style.dark);
  px(2, -(H - 4), 1.5, 1.5, style.dark);
  // 眉骨 + 发光竖瞳
  px(-7, hy - 2, 5, 2, style.dark);
  px(2, hy - 2, 5, 2, style.dark);
  px(-7, hy - 1, 4, 3, style.eye);
  px(3, hy - 1, 4, 3, style.eye);
  px(-5.5, hy, 1.5, 2.2, "#2a0810");
  px(4, hy, 1.5, 2.2, "#2a0810");
  px(-6.5, hy - 1, 1.4, 1, "#ffffff");
  px(3.5, hy - 1, 1.4, 1, "#ffffff");
  // 嘴缝 + 尖牙
  px(-4, hy + 10, 8, 1.5, style.dark);
  px(-3, hy + 11, 1.5, 2.5, "#fff6d8");
  px(2, hy + 11, 1.5, 2.5, "#fff6d8");
  // 蛇信子（轻微吐信）
  const tw = Math.sin(t * 8 + idx * 2.1);
  if (tw > 0.45) {
    px(-1, -(H - 1), 2, 5, "#ff4d6d");
    px(-2.6, -(H - 3.4), 2, 2.4, "#ff4d6d");
    px(0.6, -(H - 3.4), 2, 2.4, "#ff4d6d");
  }
  ctx.restore();
}
function drawPortals(t) {
  const OFFS = [-56, -20, 18, 52];
  const HS = [86, 96, 88, 82];
  const ROTS = [-0.24, -0.07, 0.08, 0.22];
  for (const p of fx.portals) {
    const dur = p.dur;
    const riseDur = p.riseDur || 0.34;
    const stagger = p.stagger === undefined ? 0.035 : p.stagger;
    const fadeOut = clamp((dur - p.t) / 0.26, 0, 1);
    if (fadeOut <= 0) continue;
    // 地面暗影与紫黑色裂隙
    ctx.globalAlpha = 0.82 * fadeOut;
    pxEllipse(p.x, p.y, 66, 16, "#140a24");
    pxEllipse(p.x, p.y, 56, 12, "#24103a");
    pxEllipse(p.x, p.y, 38, 7, "#4a1e6b");
    ctx.globalAlpha = 1;
    // 4 个地洞
    for (let i = 0; i < 4; i++) {
      const local = p.t - i * stagger;
      const rise0 = clamp(local / riseDur, 0, 1);
      const hx = p.x + OFFS[i], hy = p.y + 2;
      ctx.globalAlpha = 0.9 * fadeOut;
      pxEllipse(hx, hy, 12 + rise0 * 3, 4.2 + rise0, "#07030f");
      pxEllipse(hx, hy, 8 + rise0 * 2, 2.6 + rise0 * 0.5, "#3a1657");
      ctx.globalAlpha = 1;
    }
    // 4 个蛇头依次钻出、轻微旋转/摆动，末尾缩回
    for (let i = 0; i < 4; i++) {
      const local = p.t - i * stagger;
      let rise = clamp(local / riseDur, 0, 1);
      rise = 1 - Math.pow(1 - rise, 3);
      const outStart = dur - 0.26;
      if (p.t > outStart) rise *= clamp(1 - (p.t - outStart) / 0.26, 0, 1);
      if (rise <= 0.012) continue;
      const sway = ROTS[i] + Math.sin(t * 2.6 + i * 1.7) * 0.11;
      drawSnake(p.x + OFFS[i], p.y + 2, HS[i], rise, sway, SNAKE_STYLES[i], i, t);
      if (rise > 0.3) {
        // 洞口碎屑
        const pr = 1 - rise;
        if (pr < 0.6) {
          for (let q = 0; q < 3; q++) {
            const a = t * 5 + q * 2.1 + i;
            px(p.x + OFFS[i] + Math.cos(a) * (9 + q * 3), p.y - 1 + Math.sin(a) * 2, 2, 2, i % 2 ? "#a45fe0" : "#ff6b9d");
          }
        }
      }
    }
  }
}
/* cast flow */
function tickSkills(dt) {
  const sk = state.skills, sp = sk.spike;
  // 螺旋爆裂冷却池：每秒 -1s（最低 0）；15s 大冷却倒计时
  sp.lock = Math.max(0, sp.lock - dt);
  sp.pool = Math.max(0, sp.pool - dt);
  sk.alch.cd = Math.max(0, sk.alch.cd - dt);
  sk.nightmare.cd = Math.max(0, sk.nightmare.cd - dt);
  sk.golden.cd = Math.max(0, sk.golden.cd - dt);
  sk.burst.cd = Math.max(0, sk.burst.cd - dt);
  sk.cat.cd = Math.max(0, sk.cat.cd - dt);
  sk.cond.cd = Math.max(0, sk.cond.cd - dt);
}
/* 限时技能：铳炮精灵武器实体化（玩家）、圣歌·崩坏波动、万钧之力（开局一次） */
function refreshBuffCalc() {
  if (!calc) { calc = computeAll(); return; }
  const nc = computeAll();
  if (!state.rot || !state.rot.length) { calc = nc; return; }
  const rw = calc.waterN ? nc.waterN / calc.waterN : 1;
  const rh = calc.hotN ? nc.hotN / calc.hotN : 1;
  const rs = calc.spikeN ? nc.spikeN / calc.spikeN : 1;
  const rn = calc.nightmareN ? nc.nightmareN / calc.nightmareN : 1;
  for (const st of state.rot) {
    if (st.k === "water") { st.norm *= rw; st.crit *= rw; }
    else if (st.k === "hot") { st.norm *= rh; st.crit *= rh; }
    else if (st.k === "spike") { st.norm *= rs; st.crit *= rs; }
    else if (st.k === "nightmare") { st.norm *= rn; st.crit *= rn; }   // 自建循环中的独立召唤梦魇步
  }
  for (const st of state.queue) if (st.k === "nightmare") { st.norm *= rn; st.crit *= rn; }
  if (state.cur && state.cur.step && state.cur.step.k === "nightmare") { state.cur.step.norm *= rn; state.cur.step.crit *= rn; }
  calc = nc;
  if (!state.sim) renderDmgPreview();
}
function tickBuffSkills(dt) {
  const sk = state.skills;
  let dirty = false;
  // ① 铳炮精灵武器实体化：施法 3s → 持续 78s → 冷却 720s（冷却从施放起算，全程递减）
  const e = sk.emb;
  if (e.cd > 0) e.cd = Math.max(0, e.cd - dt);
  if (e.cast > 0) {
    e.cast -= dt;
    if (e.cast <= 0) { e.cast = 0; e.active = CFG.emb.dur; dirty = true; }
  } else if (e.active > 0) {
    e.active = Math.max(0, e.active - dt);
    if (e.active === 0) dirty = true;
  } else if (e.cd <= 0 && CFG.emb.on && !state.cur) {
    e.cast = CFG.emb.cast; e.cd = CFG.emb.cd;   // 开局先施放实体化再开始战斗；之后冷却好了继续用
  }
  // ② 圣歌·崩坏波动：施法 1s → 持续 15s → 冷却 180s（圣歌独立施放，不打断角色）
  const w = sk.wave;
  if (w.cd > 0) w.cd = Math.max(0, w.cd - dt);
  if (w.cast > 0) {
    w.cast -= dt;
    if (w.cast <= 0) {
      w.cast = 0; w.active = CFG.ally.waveDur; dirty = true;
      // ③ 万钧之力：紧接崩坏波动（生效/启动）后施法一次，1s 施法完成后生效 10s，之后不再使用
      if (!sk.wq.used) {
        sk.wq.used = true;
        if (CFG.ally.wqCast > 0) sk.wq.cast = CFG.ally.wqCast;
        else sk.wq.active = CFG.ally.wqDur;
      }
    }
  } else if (w.active > 0) {
    w.active = Math.max(0, w.active - dt);
    if (w.active === 0) dirty = true;
  } else if (w.cd <= 0 && CFG.ally.on) {
    // 开局对齐实体化：让「崩坏波动施法 + 万钧之力施法」正好在实体化施法结束时全部走完——
    // 默认实体化 3s、崩坏波动 1s、万钧 1s → 实体化开始 1s 后崩坏波动起手（第 1 秒），第 2 秒崩坏波动生效（2–17s）
    // 并立刻开始万钧施法，第 3 秒万钧生效（3–13s）；此时实体化刚生效（3–81s），崩坏波动剩 14s、万钧 10s，三轴对齐。
    // 其余时间（实体化没在施法）冷却好了立即施放。
    const waveStartAfter = Math.max(0, CFG.emb.cast - CFG.ally.waveCast - CFG.ally.wqCast);   // 实体化准备多久后起手崩坏波动
    if (!CFG.emb.on || e.cast <= 0) {
      w.cast = CFG.ally.waveCast; w.cd = CFG.ally.waveCd;
    } else if (CFG.emb.cast - e.cast >= waveStartAfter - 1e-9) {
      w.cast = CFG.ally.waveCast; w.cd = CFG.ally.waveCd;
    }
  }
  // ③ 万钧之力：施法 1s → 持续 10s
  const q = sk.wq;
  if (q.cast > 0) {
    q.cast -= dt;
    if (q.cast <= 0) { q.cast = 0; q.active = CFG.ally.wqDur; dirty = true; }
  } else if (q.active > 0) {
    q.active = Math.max(0, q.active - dt);
    if (q.active === 0) dirty = true;
  }
  // ④ 时间扭曲：开局瞬发（不占动作），40 秒内可无视冷却额外使用 6 次技能；仅开局触发一次，之后不再重开
  const wp = sk.warp;
  if (wp.cd > 0) wp.cd = Math.max(0, wp.cd - dt);
  if (wp.active > 0) wp.active = Math.max(0, wp.active - dt);
  if (CFG.warpOn && !wp.used) {
    wp.used = true; wp.active = CFG.warpDur; wp.resets = CFG.warpResets; wp.cd = CFG.warpCd;
    if (!state.sim) popup(HERO_X + 22, GROUND_Y - 100, "时间扭曲 · 40s / 重置" + CFG.warpResets + "次", "#d0b3ff", 16);
  }
  if (dirty) refreshBuffCalc();
}
function consumeSkill(k, step, warpCast) {
  const sk = state.skills;
  if (k === "spike" && step && step.condense) {
    // 螺旋爆裂·凝聚：独立技能，1 次用完直接进 15 秒冷却（不走冷却池）
    sk.cond.cd = CFG.condenseCd;
  } else if (k === "spike") {
    const sp = sk.spike;
    if (warpCast) {
      // 时间扭曲重置：无视冷却额外施放一次，施放后该技能照常重新开始 15s 大冷却（池清零）
      sp.pool = 0;
      sp.lock = COOL.spikeLock;
    } else if (spikeOverflowRisk()) {
      // 本次施放会把冷却池顶到/超过 13s 上限 → 本次施放照常结算，随后进入 15s 大冷却，池清零
      sp.pool = 0;
      sp.lock = COOL.spikeLock;
      if (!state.sim) popup(HERO_X + 22, GROUND_Y - 130, "冷却池超限 · " + COOL.spikeLock + "s 大冷却", "#ff7b7b", 14);
    } else {
      // 冷却池：每次施放 +3.8s，封顶 13s
      sp.pool = Math.min(COOL.spikePoolMax, sp.pool + COOL.spikeCost);
    }
  } else if (k === "alch") sk.alch.cd = COOL.alchCd;
  else if (k === "nightmare") sk.nightmare.cd = nightmareCd();
  else if (k === "golden") sk.golden.cd = COOL.goldenCd;
  else if (k === "burst") sk.burst.cd = COOL.burstCd;
  else if (k === "cat") sk.cat.cd = COOL.catCd;
}
// 冷却池溢出判定：本次施放 +3.8s 后达到/超过上限 13s（即当前池值 ≥ 9.2s）→ 触发 15s 大冷却
function spikeOverflowRisk() {
  return state.skills.spike.pool + COOL.spikeCost >= COOL.spikePoolMax - 1e-9;
}
// 螺旋爆裂还需等待多久才能再次施放（含 15s 大冷却）
// 连按口径：只要不在 15s 大冷却中就直接施放，本次溢出（池值 ≥ 9.2s）即触发大冷却（如连按 5 次）
function spikePoolWait() {
  const sp = state.skills.spike;
  return sp.lock > 0 ? sp.lock : 0;
}
function rawReadyIn(k, step) {
  const sk = state.skills;
  if (k === "water") return 0;
  if (k === "spike" && step && step.condense) return sk.cond.cd;   // 凝聚：冷却中就等
  if (k === "spike") return spikePoolWait();
  if (k === "alch") return sk.alch.cd;
  if (k === "nightmare") return sk.nightmare.cd;
  if (k === "golden") return sk.golden.cd;
  if (k === "burst") return sk.burst.cd;
  if (k === "cat") return sk.cat.cd;
  return 0;
}
function readyIn(k, step) {
  if (warpResetAvailable(step)) return 0;
  return rawReadyIn(k, step);
}
// 梦金瓶合体决策位（化学狂欢位）：召唤梦魇最高优先级，梦→金→瓶
function nmCanSwap(step) {
  // 只有「化学狂欢」合体位（梦金瓶）允许梦魇顶替；爆花位是「瓶金梦」，单独走插队逻辑
  return !!(step && step.nmSlot && step.k === "alch"
    && state.skills.nightmare.cd <= 0 && fullOrbCount(state.orbs) >= 4);
}
function stepReadyIn(idx) {
  const s = state.rot[idx];
  if (nmCanSwap(s)) return 0;
  return readyIn(s.k, s);
}
function startStep() {
  let step, fromQueue;
  if (state.queue.length) {
    fromQueue = true;
    step = state.queue.shift();
  } else {
    fromQueue = false;
    step = state.rot[state.idx];
    // 梦金瓶合体决策位（化学狂欢位）：召唤梦魇最高优先级，梦→金→瓶
    if (nmCanSwap(step)) {
      step = { k: "nightmare", cast: CFG.nightmareCast, norm: calc.nightmareN, crit: calc.nightmareC, variant: "大蛇", dream: true, swappedNm: true };
      // 梦魇放完后：黄金时刻冷却好 → 插队「黄金时刻 → 化学狂欢」，后续水炮照常全部打出（不再少打 1 发）；
      //             黄金时刻没好 → 跳过黄金时刻与化学狂欢（idx 在梦魇施放结束后自然前进）
      if (CFG.goldenOn && state.skills.golden.cd <= 0) {
        state.queue.push(
          { k: "golden", cast: CFG.goldenCast, variant: "满4球", goldenStep: true },
          { k: "alch", cast: CFG.alchCast, norm: calc.alch4N, crit: calc.alch4C, variant: "4属" }
        );
      }
    } else if (step.nmSlot && step.k === "burst" && CFG.goldenOn
        && state.skills.nightmare.cd <= 0 && state.skills.golden.cd <= 0) {
      // 瓶金梦决策位（爆花位）：化学狂欢爆花优先照放，之后若黄金时刻与召唤梦魇同时就绪 → 插队「黄金时刻 → 召唤梦魇」
      state.queue.push(
        { k: "golden", cast: CFG.goldenCast, variant: "满4球", goldenStep: true },
        { k: "nightmare", cast: CFG.nightmareCast, norm: calc.nightmareN, crit: calc.nightmareC, variant: "大蛇", dream: true, swappedNm: true }
      );
    }
  }
  // 时间扭曲重置：本次施放是「无视冷却」额外次数，消耗 1 次共享重置（每次重置后该技能照常重新进入冷却）
  let warpCast = false;
  if (warpResetAvailable(step)) {
    warpCast = true;
    state.skills.warp.resets = Math.max(0, state.skills.warp.resets - 1);
    // 扭曲凝聚：伤害降低为正常伤害 × warpCondenseMult（170%），普通凝聚为 × condenseMult（370%）
    // 内置凝聚循环的额外槽位在建表时已按 warpCondenseMult 算好；这里处理自建循环里「普通凝聚步骤因冷却被扭曲重置放出」的情况（只改本次施放，不动原步骤）
    if (step.k === "spike" && step.condense && !step.warpExtra) {
      const ratio = CFG.warpCondenseMult / CFG.condenseMult;
      step = Object.assign({}, step, { norm: step.norm * ratio, crit: step.crit * ratio, variant: "扭·凝聚", warpCast: true });
    }
    if (!state.sim) popup(HERO_X + 22, GROUND_Y - 116, "时间扭曲 · 重置" + (step.condense ? "凝聚" : "螺旋爆裂") + " 余" + state.skills.warp.resets, "#d0b3ff", 13);
  }
  consumeSkill(step.k, step, warpCast);
  state.cur = { step, fromQueue, t: 0, fShot: false, fSpike: false, fFlask: false, fPortal: false, fGolden: false };
}
function castFx(cur, dt) {
  if (state.sim) return;
  const s = cur.step, cast = s.cast;
  if (s.k === "water") {
    // 每发都在蓄力结束时发射（蓄力 0.67s → 后摇 0.10s）
    const fireAt = CFG.waterCharge;
    if (!cur.fShot && cur.t >= fireAt) {
      cur.fShot = true;
      const mp = heroPoint("water", "muzzle");
      fx.proj.push({ type: "waterball", t: 0, dur: 0.16, x0: mp.x, y0: mp.y, x1: BOSS_X + rand(-8, 8), y1: BOSS_CENTER.y + rand(-10, 10) });
    }
  } else if (s.k === "hot") {
    // 高温爆发：蓄力 0.14s 后直接命中目标（无弹道），后续 1.28s 为后摇；在蓄力末尾/命中前后连续触发 3 次火焰特效
    const chargeAt = Math.min(cast, CFG.hotCharge);
    if (!cur.fFlask && cur.t >= Math.max(0, chargeAt - 0.12)) {
      cur.fFlask = true;
      const strikes = Math.max(1, CFG.hotHits || 3);
      for (let i = 0; i < strikes; i++) {
        fx.hotStrikes.push({
          x: BOSS_X + rand(-12, 12),
          y: BOSS_CENTER.y + rand(-10, 8),
          t: -i * 0.11, dur: 0.38, i,
        });
      }
    }
  } else if (s.k === "spike") {
    // 普通 / 内化 / 3水1风刺：出伤前 0.1s 开始冒刺；凝聚：蓄力结束（0.43s）时角色聚气，出伤前 0.5s（0.76s）起地面冒刺
    if (s.condense && !cur.fCharge && cur.t >= CFG.condenseCharge) {
      cur.fCharge = true;
      const hp0 = heroPoint("spike", "hand");
      addRing(hp0.x, GROUND_Y + 4, 22, "#ffe066", 0.32);
      addParticles(hp0.x, GROUND_Y + 2, 8, ["#ffe066", "#ffd166"], { speed: 55, life: 0.35, g: 120, up: 70, size: 2 });
    }
    if (!cur.fSpike && cur.t >= Math.max(0, hitAtOf(s) - (s.condense ? 0.5 : 0.1))) {
      cur.fSpike = true;
      const hp = heroPoint("spike", "hand");
      addRing(hp.x, GROUND_Y + 4, 26, "#ffd166", 0.3);
      addParticles(hp.x, GROUND_Y + 2, 12, ["#ffd166", "#c98a4b", "#8a5a2f"], { speed: 80, life: 0.45, g: 190, up: 50, size: 2 });
      spawnSpikes();
      addRing(BOSS_X, GROUND_Y + 4, 62, "#ffd166", 0.42);
      state.shake = Math.max(state.shake, 3);
    }
  } else if (s.k === "alch") {
    // 药瓶飞行约 0.45s，在 0.95s 出伤时正好砸到 Boss
    const fly = 0.45, landAt = hitAtOf(s);
    if (!cur.fFlask && cur.t >= Math.max(0, landAt - fly)) {
      cur.fFlask = true;
      const hp = heroPoint("alch", "hand");
      fx.proj.push({ type: "flask", t: 0, dur: Math.max(0.2, landAt - cur.t), x0: hp.x, y0: hp.y, x1: BOSS_X + rand(-8, 8), y1: GROUND_Y - 26, arc: 64 });
    }
  } else if (s.k === "burst") {
    if (!cur.fFlask && cur.t >= cast - 0.55) {
      cur.fFlask = true;
      const hp = heroPoint("alch", "hand");
      fx.proj.push({ type: "flask", t: 0, dur: Math.max(0.2, cast - cur.t), x0: hp.x, x1: BOSS_X + rand(-8, 8), y1: BOSS_CENTER.y - 26, arc: 74, big: true });
    }
  } else if (s.k === "cat") {
    if (!cur.fFlask && cur.t >= cast - 0.5) {
      cur.fFlask = true;
      addRing(HERO_X, GROUND_Y + 4, 42, "#b7f26a", 0.45);
      addParticles(HERO_X, GROUND_Y - 20, 16, ["#b7f26a", "#e2f0a0", "#ffe066"], { speed: 80, life: 0.6, g: -30, up: 50, size: 2 });
    }
  } else if (s.k === "nightmare") {
    // 出伤 0.65s：蛇头在出伤前约 0.45s 开始依次钻出，全部钻出时正好结算
    const landAt = Math.max(0, hitAtOf(s) - 0.45);
    if (!cur.fPortal && cur.t >= landAt - 1e-9) {
      cur.fPortal = true;
      fx.portals.push({ x: BOSS_X, y: GROUND_Y + 6, t: 0, dur: Math.max(0.8, cast + 0.36 - landAt), riseDur: 0.34, stagger: 0.035 });
    }
  } else if (s.k === "golden") {
    if (!cur.fGolden) {
      cur.fGolden = true;
      addRing(HERO_X, GROUND_Y - 36, 48, "#ffe066", 0.45);
      addParticles(HERO_X, GROUND_Y - 40, 18, ["#ffe066", "#fff3b0", "#ffb31e"], { speed: 90, life: 0.55, g: -20, up: 30, size: 2 });
    }
  }
}
/* 高温爆发：一次施放结算 3 段（S4 单段 ×3），每段独立吃组合卡档位与暴击判定 */
function hitHot(step) {
  const b = state.boss;
  if (b.dying > 0 || b.spawn > 0) return;
  const hits = CFG.hotHits;
  const baseN = step.norm / hits, baseC = step.crit / hits;
  for (let i = 0; i < hits; i++) {
    if (b.dying > 0 || b.spawn > 0) break;
    const m = 1 + CFG.combo[state.combo];
    state.combo = (state.combo + 1) % CFG.combo.length;
    const n = baseN * m, c = baseC * m;
    let d, isCrit = false;
    if (CFG.critMode === "always") { d = c; isCrit = true; }
    else if (CFG.critMode === "expect") { d = expectedDmg(n, c); }
    else { isCrit = Math.random() < calc.O44; d = isCrit ? c : n; }
    b.hp -= d; state.totalDmg += d; state.hits++;
    if (state.firstHitT === null) state.firstHitT = state.time;
    state.recent.push({ t: state.time, d });
    b.flash = 0.13;
    const ox = rand(-16, 16), oy = rand(-8, 6);
    popup(BOSS_X + ox, BOSS_CENTER.y + oy, (isCrit ? "暴 " : "") + fmt(d), "#ff9d5c", isCrit ? 23 : 20);
    addRing(BOSS_X + ox * 0.5, BOSS_CENTER.y + 6 + oy, 34 + i * 4, i === 0 ? "#ffb347" : "#ff6b3d", 0.3);
    addParticles(BOSS_X + ox, BOSS_CENTER.y + oy, 10, ["#fff3b0", "#ffd166", "#ff8a3d", "#ff4d1a"], { speed: 130, life: 0.5, g: 120, up: 40, size: 2 });
    state.shake = Math.max(state.shake, 3 + i);
    if (b.hp <= 0) { bossDown(); break; }
  }
}
function hit(step, seg) {
  const b = state.boss;
  // 催化协同 / 黄金时刻：纯回复属性、无伤害；回球统一在「后摇结束」时由 grantOrbs 结算
  if (step.k === "cat" || step.k === "golden") return;
  if (b.dying > 0 || b.spawn > 0) return;
  if (step.k === "hot") { hitHot(step); return; }
  const k = step.k;
  const part = seg === 2 ? 2 : 1;
  let n = step.norm, c = step.crit;
  if (k === "water") {
    const mult = 1 + CFG.combo[state.combo];
    n *= mult; c *= mult;
    state.combo = (state.combo + 1) % CFG.combo.length;
  } else if (k === "burst") {
    // 化学狂欢爆花：消耗已满属性球，按 1~4 球取 S60~S63 伤害；并开启 8 秒「阿尔卡纳技能回复属性球」窗口
    const spent = [];
    for (const key of ORB_KEYS) if (state.orbs[key] >= ORB_MAX - 1e-6) { state.orbs[key] = 0; spent.push(key); }
    const full = spent.length;
    const v = full >= 4 ? 4 : full >= 3 ? 3 : full >= 2 ? 2 : 1;
    n = v === 4 ? calc.big4N : v === 3 ? calc.big3N : v === 2 ? calc.big2N : calc.big1N;
    c = v === 4 ? calc.big4C : v === 3 ? calc.big3C : v === 2 ? calc.big2C : calc.big1C;
    step.variant = v + "球";
    state.orbBoost = CFG.burstBoostDur;
    if (full > 0) {
      popup(HERO_X + 22, GROUND_Y - 100, "爆花 · 消耗 " + full + " 球", "#ff9f43", 15);
      if (!state.sim) for (const key of spent) {
        const node = orbEl[key].root;
        node.classList.remove("spent");
        void node.offsetWidth;
        node.classList.add("spent");
      }
    }
    popup(HERO_X + 22, GROUND_Y - 116, "属性球回复 " + CFG.burstBoostDur + "s", "#ffd166", 13);
  } else if (k === "alch") {
    if (part === 2) {
      // 化学狂欢第二段（高温部分，+0.15s 后结算）：球已在第一段消耗，这里只结算剩余伤害
      n = Math.max(0, step.norm - calc.alch4SelfN);
      c = n * calc.R44;
    } else {
      const spent = [];
      for (const key of ORB_KEYS) if (state.orbs[key] >= ORB_MAX - 1e-6) { state.orbs[key] = 0; spent.push(key); }
      const full = spent.length;
      // 4 球满 → 4属；否则按实际满球数取 1/2/3 属（自建循环需要），固定循环仍为 2/4 属
      const v = full >= 4 ? 4 : ((CFG.rotMode === "custom" || CFG.rotMode === "internal2" || CFG.rotMode === "internalHot") ? Math.max(1, full) : 2);
      step.variant = v + "属";
      // 第一段：自身倍率 S21 × (1−Y53)；第二段（高温部分 S22×球数）在 0.15s 后单独结算
      n = calc.alch4SelfN;
      c = n * calc.R44;
      if (full > 0) {
        popup(HERO_X + 22, GROUND_Y - 100, "消耗 " + full + " 属", "#b7f26a", 15);
        if (!state.sim) for (const key of spent) {
          const node = orbEl[key].root;
          node.classList.remove("spent");
          void node.offsetWidth;
          node.classList.add("spent");
        }
      }
    }
  }
  let d, isCrit = false;
  if (CFG.critMode === "always") { d = c; isCrit = true; }
  else if (CFG.critMode === "expect") { d = expectedDmg(n, c); }
  else { isCrit = Math.random() < calc.O44; d = isCrit ? c : n; }
  b.hp -= d; state.totalDmg += d; state.hits++;
  if (state.firstHitT === null) state.firstHitT = state.time;
  state.recent.push({ t: state.time, d });
  b.flash = 0.13;
  const col = k === "water" ? "#8fe9ff" : k === "spike" ? "#ffd166" : (k === "alch" || k === "burst") ? "#b7f26a" : "#ff8fc0";
  const size = (k === "nightmare" ? 26 : k === "burst" ? 24 : k === "alch" ? 21 : k === "spike" ? 20 : 17) + (isCrit ? 3 : -1);
  popup(BOSS_X + rand(-16, 16), BOSS_CENTER.y - 6 + rand(-8, 6), (isCrit ? "暴 " : "") + fmt(d), col, size);
  if (k === "water") {
    state.shake = Math.max(state.shake, 1.5);
    addParticles(BOSS_CENTER.x, BOSS_CENTER.y, 14, ["#6fe6ff", "#b8f4ff", "#3aa8d8"], { speed: 95, life: 0.5, g: 120, up: 30, size: 2 });
  } else if (k === "spike") {
    state.shake = Math.max(state.shake, 4);
    addParticles(BOSS_CENTER.x, BOSS_CENTER.y + 20, 18, ["#ffd166", "#c98a4b", "#8a5a2f"], { speed: 120, life: 0.55, g: 200, up: 60, size: 2 });
  } else if (k === "alch") {
    addRing(BOSS_CENTER.x, BOSS_CENTER.y + 10, 46, "#b7f26a", 0.34);
  } else if (k === "burst") {
    state.shake = Math.max(state.shake, 5);
    addRing(BOSS_CENTER.x, BOSS_CENTER.y + 10, 66, "#ff9f43", 0.4);
    addParticles(BOSS_CENTER.x, BOSS_CENTER.y + 14, 22, ["#ffd166", "#ff9f43", "#ff6b3d"], { speed: 140, life: 0.6, g: 190, up: 70, size: 2 });
  } else if (k === "nightmare") {
    // 梦魇需4球满，施放后消耗已满球（与它替代的化学狂欢一致）
    const spentNm = [];
    for (const key of ORB_KEYS) if (state.orbs[key] >= ORB_MAX - 1e-6) { state.orbs[key] = 0; spentNm.push(key); }
    if (spentNm.length) {
      popup(HERO_X + 22, GROUND_Y - 100, "消耗 " + spentNm.length + " 属", "#ff8fc0", 15);
      if (!state.sim) for (const key of spentNm) {
        const node = orbEl[key].root;
        node.classList.remove("spent");
        void node.offsetWidth;
        node.classList.add("spent");
      }
    }
    state.shake = Math.max(state.shake, 6);
    addRing(BOSS_CENTER.x, BOSS_CENTER.y + 16, 76, "#ff6b9d", 0.5);
    addParticles(BOSS_CENTER.x, BOSS_CENTER.y, 30, ["#ff6b9d", "#a45fe0", "#5a2380", "#ffd1e3"], { speed: 160, life: 0.8, g: 90, up: 40, size: 2 });

  }
  if (b.hp <= 0) bossDown();
}
/* 技能回属性：统一在该技能「后摇结束」时结算（伤害/消耗仍在命中时结算）
   - 催化协同 / 黄金时刻即使 Boss 复活中也生效；其余技能与 hit() 一致，空档不回属性
   - 爆花窗口内的 +10 也按后摇结束时刻判定窗口是否仍有效 */
function grantOrbs(step) {
  const b = state.boss;
  if (step.k === "cat") {
    state.orbs.fire = Math.min(ORB_MAX, state.orbs.fire + CFG.catFire);
    for (const key of ["water", "wind", "earth"]) state.orbs[key] = Math.min(ORB_MAX, state.orbs[key] + CFG.catOther);
    popup(HERO_X + 22, GROUND_Y - 100, "催化协同 · 回属性", "#b7f26a", 15);
    return;
  }
  if (step.k === "golden") {
    for (const key of ORB_KEYS) state.orbs[key] = ORB_MAX;
    popup(HERO_X + 22, GROUND_Y - 100, "黄金时刻 · 4属满", "#ffe066", 15);
    if (!state.sim) for (const key of ORB_KEYS) {
      const node = orbEl[key].root;
      node.classList.remove("spent");
      void node.offsetWidth;
      node.classList.add("full");
    }
    return;
  }
  if (b.dying > 0 || b.spawn > 0) return;
  if (step.k === "water") addOrbGain(state.orbs, "water");
  else if (step.k === "spike") {
    if (step.condense) {
      for (const key of ORB_KEYS) state.orbs[key] = ORB_MAX;
      popup(HERO_X + 22, GROUND_Y - 100, "4 属球充满", "#ffe066", 15);
      addRing(HERO_X, GROUND_Y + 4, 46, "#ffe066", 0.4);
    } else if (step.internal) addOrbGain(state.orbs, step.orb || "internal");
    else if (step.orb && ORB_GAIN[step.orb]) addOrbGain(state.orbs, step.orb);
    else addOrbGain(state.orbs, "spike");
  } else if (step.k === "hot") addOrbGain(state.orbs, "hot");
  // 爆花窗口内使用阿尔卡纳技能：所有属性球 +10（在本技能消耗属性球之后结算）
  if (state.orbBoost > 0 && (step.k === "spike" || step.k === "alch" || step.k === "burst" || step.k === "nightmare")) {
    for (const key of ORB_KEYS) state.orbs[key] = Math.min(ORB_MAX, state.orbs[key] + CFG.burstBoostGain);
    popup(HERO_X + 22, GROUND_Y - 116, "属性球 +" + CFG.burstBoostGain, "#ffe066", 13);
  }
}
function bossDown() {
  const b = state.boss;
  b.hp = 0; b.dying = 0.9; state.kills++;
  popup(BOSS_X, BOSS_CENTER.y - 26, "击破!", "#ffe9a8", 30);
  addRing(BOSS_X, BOSS_CENTER.y, 92, "#fff3b0", 0.6);
  addParticles(BOSS_X, BOSS_CENTER.y, 60, ["#ffffff", "#eef3f9", "#ffd1e3", "#e2c268"], { speed: 200, life: 1.1, g: 120, up: 10, size: 2 });
  state.shake = 8;
  if (state.sim) {
    // 理论模拟：击杀后停手到复活，复活后从下一步继续（保持 30 分模拟口径）
    if (state.cur && !state.cur.fromQueue && state.rot.length) {
      state.idx++;
      if (state.idx >= state.rot.length) { state.idx = 0; state.loops++; }
    }
    state.cur = null;
    state.queue = [];
  } else {
    // 实战：击杀后立即停止并重置，不自动开始下一轮，等待手动点「开始战斗」
    state.running = false;
    resetAll();
    if (el.pauseBtn) el.pauseBtn.textContent = "开始战斗";
  }
}
function update(dt) {
  state.time += dt;
  const b = state.boss;
  state.shake = Math.max(0, state.shake - dt * 22);
  b.flash = Math.max(0, b.flash - dt);
  if (b.dying > 0) {
    b.dying -= dt;
    if (b.dying <= 0) {
      b.max = hpFor(); b.hp = b.max; b.spawn = 0.4;
      popup(BOSS_X, BOSS_CENTER.y - 18, "米耶尔 再临", "#ffd1e3", 20);
    }
  } else if (b.spawn > 0) b.spawn -= dt;
  if (state.running) {
    tickSkills(dt);
    tickBuffSkills(dt);
    if (state.skills.emb.cast <= 0 && b.dying <= 0 && b.spawn <= 0) {   // 实体化施法中或 Boss 击破/复活空档：角色停手，不开始下一轮
    if (!state.cur) {
      if (state.queue.length) {
        startStep();
      } else {
        let guard = 0;
        if (CFG.rotMode === "custom") {
          // 自建循环：能量不够 / 冷却剩余 > 阈值（默认 3s）的技能跳过等下一轮；冷却剩余 ≤ 阈值的原地等它
          const rotLen = state.rot.length;
          let picked = -1, wrapped = false;
          for (let g = 0; g < rotLen; g++) {
            const st = state.rot[state.idx];
            if (customStepReady(st)) { picked = state.idx; break; }
            if (customStepWaitShort(st)) break;        // 只差一点冷却（≤ CFG.customWaitMax）→ 停在这一步等它，不往后跳过
            state.idx++;
            if (state.idx >= rotLen) { state.idx = 0; wrapped = true; }   // 绕回一圈，等价于进入下一轮
          }
          if (picked >= 0) {
            // 扫描时绕回了开头 → 说明完成了完整一圈
            if (wrapped) state.loops++;
            state.idx = picked;
            startStep();
          }
          // 整圈都没有可释放的技能 / 当前步骤只差一点冷却 → 原地等待（不推进、不计轮）
        } else {
        while (guard < state.rot.length) {
          const cur0 = state.rot[state.idx];
          // 时间扭曲额外槽位：只在开局 40s 窗口内有效；窗口结束 / 重置次数用完就无法执行，直接跳过（不等待 15s）
          if (cur0 && cur0.warpExtra) {
            const w = state.skills.warp;
            if (!CFG.warpOn || w.active <= 0 || (w.resets <= 0 && rawReadyIn(cur0.k, cur0) > 0)) {
              state.idx++;
              if (state.idx >= state.rot.length) { state.idx = 0; state.loops++; }
              guard++;
              continue;
            }
          }
          const rem = stepReadyIn(state.idx);
          if (rem <= 0) break;
          // 螺旋爆裂·凝聚是循环核心，冷却未好必须等待，不能跳过
          if (cur0 && cur0.k === "spike" && cur0.condense) break;
          if (rem > COOL.skipOver) {
            state.idx++;
            if (state.idx >= state.rot.length) { state.idx = 0; state.loops++; }
            guard++;
          } else break;
        }
        if (stepReadyIn(state.idx) <= 0) startStep();
        }
      }
    }
    if (state.cur) {
      const cur = state.cur;
      cur.t += dt;
      castFx(cur, dt);
      const hitAt = hitAtOf(cur.step);
      if (!cur.hitDone && cur.t >= hitAt) {
        cur.hitDone = true;
        hit(cur.step, 1);
        if (state.cur !== cur) return;   // 击杀已重置战斗（或模拟停手），本帧不再继续推进
      }
      // 化学狂欢第二段伤害：第一段 + 0.15s 后结算
      if (cur.step.k === "alch" && cur.hitDone && !cur.hit2Done && cur.t >= alchHit2Of(cur.step)) {
        cur.hit2Done = true;
        hit(cur.step, 2);
        if (state.cur !== cur) return;
      }
      if (cur.t >= cur.step.cast) {
        if (!cur.hitDone) { cur.hitDone = true; hit(cur.step, 1); if (state.cur !== cur) return; }
        if (cur.step.k === "alch" && !cur.hit2Done) { cur.hit2Done = true; hit(cur.step, 2); if (state.cur !== cur) return; }
        grantOrbs(cur.step);   // 回属性统一在后摇结束时结算
        state.cur = null;
        if (!cur.fromQueue) {
          state.idx++;
          if (state.idx >= state.rot.length) { state.idx = 0; state.loops++; }
        }
      }
    }
    }
    // 圣歌队友输出：伤害计入 Boss 血量池（会加快击破），数值单独统计
    if (CFG.ally.on && CFG.ally.dps > 0 && b.dying <= 0 && b.spawn <= 0) {
      const ad = CFG.ally.dps * dt;
      b.hp -= ad; state.allyDmg += ad;
      if (!state.sim) state.allyRecent.push({ t: state.time, d: ad });
      state.allyTimer += dt;
      if (state.allyTimer >= 1) {
        state.allyTimer -= 1;
        if (!state.sim) {
          popup(BOSS_X + rand(-16, 16), BOSS_CENTER.y - 44, "♪ " + fmt(CFG.ally.dps), "#ffe066", 15);
          addParticles(BOSS_CENTER.x, BOSS_CENTER.y - 10, 8, ["#ffe066", "#fff3b0", "#ffd166"], { speed: 70, life: 0.45, g: 40, up: 24, size: 2 });
        }
      }
      if (b.hp <= 0) bossDown();
    }
  }
  updateProj(dt); updateSpikes(dt); updateBlasts(dt); updatePortals(dt); updateHotStrikes(dt); updateFx(dt);
  const cutoff = state.time - 5;
  while (state.recent.length && state.recent[0].t < cutoff) state.recent.shift();
  while (state.allyRecent.length && state.allyRecent[0].t < cutoff) state.allyRecent.shift();
  state.petalTimer -= dt;
  if (state.orbBoost > 0) state.orbBoost = Math.max(0, state.orbBoost - dt);
  if (!state.sim && state.petalTimer <= 0 && b.dying <= 0 && b.spawn <= 0.2) {
    state.petalTimer = rand(0.25, 0.6);
    fx.particles.push({ x: BOSS_X + rand(-40, 40), y: GROUND_Y - 82 + rand(0, 40), vx: rand(-10, 10), vy: rand(6, 20), g: 2, life: 1.6, max: 1.6, c: Math.random() < 0.5 ? "#ffffff" : (Math.random() < 0.5 ? "#eef3f9" : "#ffd1e3"), s: 2 });
  }
}
function drawScene(t) {
  ctx.save();
  if (state.shake > 0.2) {
    const s = state.shake;
    ctx.translate(Math.round(rand(-1, 1) * s), Math.round(rand(-1, 1) * s * 0.7));
  }
  drawBG(t);
  drawHero(t);
  drawBoss(t);
  drawBlasts();
  drawHotStrikes();
  drawSpikes();
  drawPortals(t);
  drawProj();
  drawRings();
  drawParticles();
  ctx.restore();
}
let last = performance.now();
function frame(now) {
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.05) dt = 0.05;
  // 暂停（含自建循环编排阶段）时冻结时间与特效，只保持画面重绘
  if (state.running) {
    const sdt = dt * state.speed;
    state.anim += sdt;
    update(sdt);
  }
  drawScene(state.anim);
  uiTick();
  requestAnimationFrame(frame);
}
/* UI */
const el = {
  lv: $("bossLv"), hpText: $("bossHpText"), hpFill: $("bossHpFill"), battleTimer: $("battleTimer"),
  dps: $("dpsVal"), total: $("totalVal"), loop: $("loopVal"), kill: $("killVal"), combo: $("comboVal"),
  castName: $("castName"), castStep: $("castStep"), castFill: $("castFill"),
  strip: $("rotStrip"), waterCharge: $("waterCharge"), waterRecover: $("waterRecover"), spikeCost: $("spikeCost"), spikePoolMax: $("spikePoolMax"), warpToggle: $("warpToggle"), rotModeGroup: $("rotModeGroup"),
  pauseBtn: $("pauseBtn"), resetBtn: $("resetBtn"), sumTime: $("sumTime"),
  customEditor: $("customEditor"), customFamilyLabel: $("customFamilyLabel"),
  customPool: $("customPool"), customSeq: $("customSeq"), customEmpty: $("customEmpty"),
  customClear: $("customClear"), customFullStart: $("customFullStart"), customWaitMax: $("customWaitMax"),
  sumDmg: $("sumDmg"), sumDps: $("sumDps"), sumDpsNow: $("sumDpsNow"), footnote: $("footnote"),
  sumDpsLabel: $("sumDpsLabel"), sumAlly: $("sumAlly"),
  sumDps20: $("sumDps20"), sumDps10: $("sumDps10"), sumDpsKill: $("sumDpsKill"),
  sumDps20Label: $("sumDps20Label"), sumDps10Label: $("sumDps10Label"), sumDpsKillLabel: $("sumDpsKillLabel"),
};
const skEl = {
  spikeSweep: $("skSpikeSweep"), spikeCd: $("skSpikeCd"), spikeCharges: $("skSpikeCharges"), spikeStat: $("skSpikeStat"),
  spikeIcon: $("skSpikeIcon"), spikeName: $("skSpikeName"), spikeBox: $("skSpikeBox"),
  alchSweep: $("skAlchSweep"), alchCd: $("skAlchCd"), alchStat: $("skAlchStat"),
  alchIcon: $("skAlchIcon"), alchName: $("skAlchName"), alchBox: $("skAlchBox"),
  waterStat: $("skWaterStat"),
  nmSweep: $("skNmSweep"), nmCd: $("skNmCd"), nmStat: $("skNmStat"),
  goldenSweep: $("skGoldenSweep"), goldenCd: $("skGoldenCd"), goldenStat: $("skGoldenStat"),
  warpSweep: $("skWarpSweep"), warpCd: $("skWarpCd"), warpStat: $("skWarpStat"),
  allyStat: $("skAllyStat"),
  embSweep: $("skEmbSweep"), embCd: $("skEmbCd"), embStat: $("skEmbStat"),
  catSweep: $("skCatSweep"), catCd: $("skCatCd"), catStat: $("skCatStat"),
  waveSweep: $("skWaveSweep"), waveCd: $("skWaveCd"), waveStat: $("skWaveStat"),
};
// 左下角限时增益倒计时条
const buffEl = {
  emb: { row: $("buffEmb"), time: $("buffEmbTime"), fill: $("buffEmbFill") },
  wave: { row: $("buffWave"), time: $("buffWaveTime"), fill: $("buffWaveFill") },
  wq: { row: $("buffWq"), time: $("buffWqTime"), fill: $("buffWqFill") },
  warp: { row: $("buffWarp"), time: $("buffWarpTime"), fill: $("buffWarpFill") },
};
function setBuffRow(b, visible, frac, text, casting) {
  if (!b || !b.row) return;
  b.row.classList.toggle("hidden", !visible);
  if (!visible) return;
  if (b.fill) b.fill.style.width = clamp(frac * 100, 0, 100).toFixed(1) + "%";
  if (b.time) b.time.textContent = text;
  b.row.classList.toggle("casting", !!casting);
}
/* 左下角倒计时：实体化（施法 3s → 生效 78s）、崩坏波动（施法 1s → 生效 15s）、万钧之力（施法 1s → 生效 10s）、时间扭曲（生效 40s）
   条宽按「剩余时间 / 总时长」从右向左缩短；施法阶段用斜纹条显示施法进度 */
function updateBuffHud() {
  const sk = state.skills;
  if (!sk) return;
  const eb = sk.emb, wv = sk.wave, q = sk.wq, wp = sk.warp;
  const pct = (rem, total) => clamp(rem / Math.max(0.01, total), 0, 1);
  // ① 铳炮精灵武器实体化
  if (CFG.emb.on && eb.cast > 0) setBuffRow(buffEl.emb, true, 1 - eb.cast / Math.max(0.01, CFG.emb.cast), "施法中 " + eb.cast.toFixed(1) + "s", true);
  else if (CFG.emb.on && eb.active > 0) setBuffRow(buffEl.emb, true, pct(eb.active, CFG.emb.dur), eb.active.toFixed(1) + "s", false);
  else setBuffRow(buffEl.emb, false);
  // ② 圣歌·崩坏波动
  if (CFG.ally.on && wv.cast > 0) setBuffRow(buffEl.wave, true, 1 - wv.cast / Math.max(0.01, CFG.ally.waveCast), "施法中 " + wv.cast.toFixed(1) + "s", true);
  else if (CFG.ally.on && wv.active > 0) setBuffRow(buffEl.wave, true, pct(wv.active, CFG.ally.waveDur), wv.active.toFixed(1) + "s", false);
  else setBuffRow(buffEl.wave, false);
  // ③ 万钧之力（紧接第一次崩坏波动，仅一次；先施法 1s 再生效 10s）
  if (CFG.ally.on && q.cast > 0) setBuffRow(buffEl.wq, true, 1 - q.cast / Math.max(0.01, CFG.ally.wqCast), "施法中 " + q.cast.toFixed(1) + "s", true);
  else if (CFG.ally.on && q.active > 0) setBuffRow(buffEl.wq, true, pct(q.active, CFG.ally.wqDur), q.active.toFixed(1) + "s", false);
  else setBuffRow(buffEl.wq, false);
  // ④ 时间扭曲（开局 40s）
  if (CFG.warpOn && wp.active > 0) setBuffRow(buffEl.warp, true, pct(wp.active, CFG.warpDur), wp.active.toFixed(1) + "s · 余" + wp.resets, false);
  else setBuffRow(buffEl.warp, false);
}
const orbEl = {};
ORB_KEYS.forEach(key => {
  const cap = key.charAt(0).toUpperCase() + key.slice(1);
  orbEl[key] = { root: $("orb" + cap), fill: $("orbFill" + cap), pct: $("orbPct" + cap) };
});
function updateOrbHud() {
  for (const key of ORB_KEYS) {
    const v = state.orbs[key];
    orbEl[key].fill.style.height = clamp(v, 0, ORB_MAX) + "%";
    orbEl[key].pct.textContent = Math.floor(v + 1e-6) + "%";
    orbEl[key].root.classList.toggle("full", v >= ORB_MAX - 1e-6);
  }
}
function setSweep(elm, deg) { elm.style.setProperty("--deg", deg.toFixed(1) + "deg"); }

function buildRotStrip() {
  el.strip.innerHTML = "";
  state.chips = state.rot.map(s => {
    const d = document.createElement("div");
    const warpX = !!s.warpExtra;
    const meta = warpX ? s.variant : (s.k === "water" ? s.cast.toFixed(1) + "s" : s.k === "hot" ? s.cast.toFixed(1) + "s" : s.k === "spike" ? (s.condense ? "凝聚" : s.internal ? (s.orb === "internalWind" ? "风风" : "火土") : s.orb === "spike3w1f" ? "3水1风" : s.cast.toFixed(1) + "s") : (s.k === "alch" || s.k === "burst") ? s.variant : s.k === "cat" ? "催化" : s.k === "nightmare" ? "大蛇" : s.k === "golden" ? "满4球" : s.cast.toFixed(1) + "s");
    const nmSlot = !warpX && !!s.nmSlot;
    const goldenSlot = nmSlot;   // 黄金时刻随合体技能生效（梦金瓶 / 瓶金梦）
    const isBurstSlot = nmSlot && s.k === "burst";   // 瓶金梦决策位：爆花照放，之后插队「黄金时刻 → 召唤梦魇」
    d.className = "rot-chip" + (warpX ? " warp-x" : "") + (nmSlot || s.k === "nightmare" ? " dream" : "") + (goldenSlot ? " golden-slot" : "");
    // 合体决策位统一用合体图标 combo（梦金瓶 / 瓶金梦）；其余用技能自身图标
    const ico = goldenSlot ? "combo" : (s.k === "burst" ? "alch" : s.k);
    d.style.setProperty("--c", goldenSlot ? SK.golden.chip : warpX ? SK.warp.chip : SK[s.k].chip);
    const label = goldenSlot ? (isBurstSlot ? "瓶金梦" : "梦金瓶") : meta;
    // 时间扭曲额外槽：保留原技能图标，仅在图标右上角叠加 1/4 大小的时间扭曲角标（不整图替换）
    d.innerHTML = '<div class="fill"></div>'
      + '<span class="chip-ico-wrap"><img class="chip-ico" src="icons/' + ico + '.png" alt="">'
      + (warpX ? '<img class="chip-warp" src="icons/warp.png" alt="">' : '')
      + '</span><small>' + label + '</small>';
    el.strip.appendChild(d);
    return d;
  });
}
const ROT_MODES = ["normal", "condense", "internal", "internal2", "internalHot", "burst", "burst2", "custom"];
const ROT_MODE_LABELS = { normal: "标准循环", condense: "螺旋爆裂凝聚", internal: "内化·水炮", internal2: "内化·水炮2", internalHot: "内化·高温", burst: "化学狂欢爆花", burst2: "化学狂欢爆花2", custom: "自建循环" };
function updateRotModeBtn() {
  // 平行按钮：高亮当前模式
  if (el.rotModeGroup) {
    const btns = el.rotModeGroup.querySelectorAll ? el.rotModeGroup.querySelectorAll(".mode-btn") : [];
    for (const b of btns) b.classList.toggle("on", b.getAttribute("data-rot") === CFG.rotMode);
  }
  if (el.customEditor) el.customEditor.classList.toggle("hidden", CFG.rotMode !== "custom");
}
/* ── 自建循环编辑器 ── */
let customSel = -1;
let customDragIdx = -1;
function customKey(o) { return o.k + (o.condense ? "#c" : o.internal ? "#i" + (o.orb || "internal") : (o.orb && o.orb !== "internal" ? "#o" + o.orb : "")) + (o.nmSlot ? "#m" : ""); }
function customGroupKey(g) { return customKey(g); }
function moveCustomGroup(from, to) {
  const steps = CFG.customSteps;
  if (from === to || from < 0 || to < 0 || from >= steps.length || to >= steps.length) return;
  const moved = steps.splice(from, 1)[0];
  steps.splice(to, 0, moved);
  customSel = to;
  resetAll();
}
function renderCustomEditor() {
  const fam = CFG.customFamily;
  const pool = CUSTOM_POOLS[fam] || CUSTOM_POOLS.normal;
  if (el.customFamilyLabel) el.customFamilyLabel.textContent = "体系：" + CUSTOM_FAMILY_NAMES[fam];
  if (el.customEditor) el.customEditor.classList.toggle("hidden", CFG.rotMode !== "custom");
  if (customSel >= CFG.customSteps.length) customSel = -1;
  // 技能池：点末尾合并；先选中某一段则插到该段后面
  if (el.customPool) {
    el.customPool.innerHTML = "";
    for (const sk of pool) {
      const b = document.createElement("button");
      b.className = "pool-btn";
      b.title = "点击添加到末尾；先点选下方某一段可插在它后面";
      b.innerHTML = '<img src="icons/' + sk.icon + '.png" alt=""><span>' + sk.name + '</span><span class="pb-n">+1</span>';
      b.addEventListener("click", () => {
        const key = customKey(sk);
        const steps = CFG.customSteps;
        let at;
        if (customSel >= 0 && customSel < steps.length) {
          const sel = steps[customSel];
          if (customGroupKey(sel) === key) { sel.n++; at = customSel; }
          else { steps.splice(customSel + 1, 0, { k: sk.k, n: 1, condense: !!sk.condense, internal: !!sk.internal, orb: sk.orb || "internal", nmSlot: !!sk.nmSlot }); at = customSel + 1; }
        } else {
          const last = steps[steps.length - 1];
          if (last && customGroupKey(last) === key) { last.n++; at = steps.length - 1; }
          else { steps.push({ k: sk.k, n: 1, condense: !!sk.condense, internal: !!sk.internal, orb: sk.orb || "internal", nmSlot: !!sk.nmSlot }); at = steps.length - 1; }
        }
        customSel = at;
        resetAll();
      });
      el.customPool.appendChild(b);
    }
  }
  // 已编排序列
  if (el.customSeq) {
    el.customSeq.innerHTML = "";
    CFG.customSteps.forEach((g, gi) => {
      const sk = findPoolDef(pool, g);
      const item = document.createElement("div");
      item.className = "seq-item" + (gi === customSel ? " sel" : "");
      item.draggable = true;
      const name = sk ? sk.name : g.k;
      const ico = sk ? sk.icon : "golden";
      item.title = "点选后，再从技能池点技能可插到它后面；也可拖动或用 ← / → 调整顺序";
      item.innerHTML = '<span class="seq-handle" title="拖动排序">⋮⋮</span><img src="icons/' + ico + '.png" alt=""><span class="seq-name">' + name + '</span>';
      item.addEventListener("click", () => {
        customSel = (customSel === gi) ? -1 : gi;
        renderCustomEditor();
      });
      item.addEventListener("dragstart", e => {
        customDragIdx = gi;
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(gi)); }
        item.classList.add("dragging");
      });
      item.addEventListener("dragend", () => { item.classList.remove("dragging"); customDragIdx = -1; });
      item.addEventListener("dragover", e => { if (e.preventDefault) e.preventDefault(); });
      item.addEventListener("drop", e => {
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
        if (customDragIdx >= 0 && customDragIdx !== gi) moveCustomGroup(customDragIdx, gi);
      });
      const mkBtn = (txt, title, cls, fn, disabled) => {
        const b = document.createElement("button");
        b.textContent = txt; b.title = title; if (cls) b.className = cls; b.disabled = !!disabled;
        b.addEventListener("click", e => {
          if (e && e.stopPropagation) e.stopPropagation();
          if (!b.disabled) fn();
        });
        return b;
      };
      const cnt = document.createElement("div");
      cnt.className = "seq-cnt";
      const minus = mkBtn("−", "减少 1 次", "", () => {
        g.n--;
        if (g.n <= 0) { CFG.customSteps.splice(gi, 1); if (customSel === gi) customSel = -1; else if (customSel > gi) customSel--; }
        resetAll();
      }, g.n <= 1);
      const nEl = document.createElement("span");
      nEl.className = "n";
      nEl.textContent = "×" + g.n;
      const plus = mkBtn("+", "增加 1 次", "", () => { g.n++; resetAll(); });
      cnt.appendChild(minus); cnt.appendChild(nEl); cnt.appendChild(plus);
      const left = mkBtn("←", "左移一段", "seq-move", () => moveCustomGroup(gi, gi - 1), gi <= 0);
      const right = mkBtn("→", "右移一段", "seq-move", () => moveCustomGroup(gi, gi + 1), gi >= CFG.customSteps.length - 1);
      const split = mkBtn("拆", "拆分 1 次到右侧（便于把同一技能错开摆放）", "seq-split", () => {
        if (g.n <= 1) return;
        g.n--;
        CFG.customSteps.splice(gi + 1, 0, { k: g.k, n: 1, condense: !!g.condense, internal: !!g.internal, orb: g.orb || "internal", nmSlot: !!g.nmSlot });
        customSel = gi + 1;
        resetAll();
      }, g.n <= 1);
      const del = mkBtn("×", "删除该段", "seq-del", () => {
        CFG.customSteps.splice(gi, 1);
        if (customSel === gi) customSel = -1; else if (customSel > gi) customSel--;
        resetAll();
      });
      item.appendChild(cnt);
      item.appendChild(left); item.appendChild(right); item.appendChild(split);
      item.appendChild(del);
      el.customSeq.appendChild(item);
    });
  }
  if (el.customEmpty) el.customEmpty.classList.toggle("hidden", CFG.customSteps.length > 0);
  if (el.customFullStart) el.customFullStart.checked = !!CFG.customFullStart;
}

// 理论 DPS：用同一套战斗决策逻辑，以期望暴击静默模拟 30 分钟，取 总伤害 ÷ 总时间
const THEORY_SIM_SEC = 1800;
function simulateTheoryDps() {
  const savedCalc = calc;
  const saved = {
    time: state.time, anim: state.anim, idx: state.idx, loops: state.loops,
    totalDmg: state.totalDmg, hits: state.hits, kills: state.kills, firstHitT: state.firstHitT,
    recent: state.recent.slice(), shake: state.shake, combo: state.combo,
    allyDmg: state.allyDmg, allyRecent: state.allyRecent.slice(), allyTimer: state.allyTimer,
    orbs: Object.assign({}, state.orbs), skills: JSON.parse(JSON.stringify(state.skills)),
    boss: Object.assign({}, state.boss), cur: state.cur, queue: state.queue.slice(),
    petalTimer: state.petalTimer, running: state.running,
    orbBoost: state.orbBoost, critMode: CFG.critMode, rot: state.rot,
  };
  state.time = 0; state.idx = 0; state.loops = 0; state.totalDmg = 0; state.hits = 0; state.kills = 0;
  state.firstHitT = null; state.recent = []; state.shake = 0; state.combo = 0;
  state.allyDmg = 0; state.allyRecent = []; state.allyTimer = 0;
  state.orbs = freshOrbs(); state.skills = freshSkills(); state.cur = null;
  state.queue = []; state.petalTimer = 0; state.running = true;
  state.orbBoost = 0;
  calc = computeAll();          // 以「无增益」状态重算
  state.rot = buildRotation();  // 模拟用独立循环，避免污染实战的烘焙伤害
  state.idx = 0;
  state.boss.lvl = 1; state.boss.max = hpFor(); state.boss.hp = state.boss.max;
  state.boss.flash = 0; state.boss.dying = 0; state.boss.spawn = 0;
  CFG.critMode = "expect";
  state.sim = true;
  const dt = 1 / 60, steps = Math.round(THEORY_SIM_SEC / dt);
  // 分段统计：10 / 20 / 30 分钟累计均伤；首次击破 Boss 时的累计均伤
  const marks = [600, 1200, THEORY_SIM_SEC];
  const markFrames = marks.map(mk => ({ mk, frame: Math.round(mk / dt), snap: null }));
  let firstKill = null;
  for (let i = 0; i < steps; i++) {
    update(dt);
    for (const m of markFrames) {
      if (!m.snap && i + 1 === m.frame) {
        const charDmg = state.totalDmg, allyDmg = state.allyDmg;
        m.snap = { time: state.time, charDmg, allyDmg, dps: charDmg / state.time, teamDps: (charDmg + allyDmg) / state.time };
      }
    }
    if (!firstKill && state.kills > 0) {
      const charDmg = state.totalDmg, allyDmg = state.allyDmg;
      firstKill = { time: state.time, charDmg, allyDmg, dps: charDmg / state.time, teamDps: (charDmg + allyDmg) / state.time };
    }
  }
  const res = { dps: state.totalDmg / state.time, dmg: state.totalDmg, allyDmg: state.allyDmg,
    allyDps: state.allyDmg / state.time, teamDps: (state.totalDmg + state.allyDmg) / state.time,
    loops: state.loops, kills: state.kills,
    marks: { 600: markFrames[0].snap, 1200: markFrames[1].snap, 1800: markFrames[2].snap },
    firstKill };
  Object.assign(state, {
    time: saved.time, anim: saved.anim, idx: saved.idx, loops: saved.loops,
    totalDmg: saved.totalDmg, hits: saved.hits, kills: saved.kills, firstHitT: saved.firstHitT,
    recent: saved.recent, shake: saved.shake, combo: saved.combo,
    allyDmg: saved.allyDmg, allyRecent: saved.allyRecent, allyTimer: saved.allyTimer,
    orbs: saved.orbs, skills: saved.skills, boss: saved.boss, cur: saved.cur,
    queue: saved.queue, petalTimer: saved.petalTimer,
    running: saved.running, orbBoost: saved.orbBoost, rot: saved.rot,
  });
  CFG.critMode = saved.critMode;
  state.sim = false;
  calc = savedCalc;   // 恢复模拟前真实状态的 calc（避免模拟末尾增益状态残留污染面板/刷新比率）
  return res;
}
function updateSummary() {
  const burstTime = n => n * (CFG.waterCharge + CFG.waterRecover); // 一段 n 发水炮的时长（每发 蓄力+后摇）
  const t = state.rot.reduce((a, s) => a + (s.warpExtra ? 0 : s.cast), 0);
  const warpExtraN = state.rot.filter(s => s.warpExtra).length;
  let d = 0;
  for (const s of state.rot) {
    if (s.warpExtra) continue;
    if (s.k === "water") { const m = 1 + calc.comboAvg; d += expectedDmg(s.norm * m, s.crit * m); }
    else if (s.k === "hot") { const m = 1 + calc.comboAvg; d += expectedDmg(s.norm * m, s.crit * m); }  // 高温爆发 3 段同样逐段吃组合卡
    else d += expectedDmg(s.norm, s.crit);
  }
  const sim = simulateTheoryDps();
  const allyTag = CFG.ally.on ? "·含圣歌" : "";
  const mmss = sec => { const s0 = Math.max(0, Math.floor(sec)); return String(Math.floor(s0 / 60)).padStart(2, "0") + ":" + String(s0 % 60).padStart(2, "0"); };
  el.sumTime.textContent = t.toFixed(1) + " 秒";
  el.sumDmg.textContent = fmt(d);
  el.sumDps.textContent = fmt(sim.marks[1800].teamDps);
  if (el.sumDpsLabel) el.sumDpsLabel.textContent = "理论 DPS · 30分" + allyTag;
  if (el.sumDps20) el.sumDps20.textContent = fmt(sim.marks[1200].teamDps);
  if (el.sumDps20Label) el.sumDps20Label.textContent = "理论 DPS · 20分" + allyTag;
  if (el.sumDps10) el.sumDps10.textContent = fmt(sim.marks[600].teamDps);
  if (el.sumDps10Label) el.sumDps10Label.textContent = "理论 DPS · 10分" + allyTag;
  if (el.sumDpsKill) el.sumDpsKill.textContent = sim.firstKill ? fmt(sim.firstKill.teamDps) : "30分未击杀";
  if (el.sumDpsKillLabel) el.sumDpsKillLabel.textContent = sim.firstKill ? "理论 DPS · 击杀时 " + mmss(sim.firstKill.time) + allyTag : "理论 DPS · 击杀时" + allyTag;
  if (el.sumAlly) el.sumAlly.textContent = CFG.ally.on ? fmt(sim.allyDmg) : "—";
  const alchVs = state.rot.filter(s => s.k === "alch").map(s => s.variant);
  const isCond = CFG.rotMode === "condense";
  const spikeDesc = isCond
    ? "螺旋爆裂·凝聚(蓄力" + CFG.condenseCharge.toFixed(2) + "s+后摇" + CFG.condenseRecover.toFixed(2) + "s=" + CFG.condenseCast.toFixed(2) + "s，出伤" + (CFG.condenseCharge + CFG.condenseHitGap).toFixed(2) + "s / " + Math.round(CFG.condenseMult * 100) + "%伤害 / 充满4球" + (CFG.warpOn ? "；扭曲凝聚 " + Math.round(CFG.warpCondenseMult * 100) + "%" : "") + ")"
    : "5×螺旋爆裂(" + CFG.spikeCast.toFixed(1) + "s)";
  const tailWater = isCond ? CFG.tailWaterCondense : CFG.tailWaterNormal;
  const waterDesc = n => n + "×水炮(" + CFG.waterCharge.toFixed(2) + "s蓄力+" + CFG.waterRecover.toFixed(2) + "s后摇=" + (CFG.waterCharge + CFG.waterRecover).toFixed(2) + "s/发)";
  const firstAlchDesc = "化学狂欢·" + (alchVs[0] || "4属") + "(1.2s)" + ((CFG.rotMode === "burst" || CFG.rotMode === "burst2") ? "〔瓶金梦决策位〕" : "〔梦金瓶决策位〕");
  const isInternal = CFG.rotMode === "internal";
  const isInternal2 = CFG.rotMode === "internal2";
  const isInternalHot = CFG.rotMode === "internalHot";
  const isBurst = CFG.rotMode === "burst";
  const isBurst2 = CFG.rotMode === "burst2";
  const isCustom = CFG.rotMode === "custom";
  const modeName = isCustom ? "自建循环·" + CUSTOM_FAMILY_NAMES[CFG.customFamily]
    : (isInternal2 ? "内化·水炮2" : (isInternalHot ? "内化·高温" : (isInternal ? "内化·水炮" : (isBurst2 ? "化学狂欢爆花2" : (isBurst ? "化学狂欢爆花" : (isCond ? "螺旋爆裂凝聚" : "标准"))))));
  let rotDesc;
  if (isCustom) {
    const pool = CUSTOM_POOLS[CFG.customFamily] || CUSTOM_POOLS.normal;
    const segs = CFG.customSteps.map(g => {
      const sk = findPoolDef(pool, g);
      return (sk ? sk.name : g.k) + "×" + g.n;
    });
    rotDesc = segs.length ? segs.join(" → ") : "（尚未编排）";
  } else if (isInternal) {
    rotDesc = "5×螺旋爆裂·内化水水火土(" + CFG.spikeCast.toFixed(1) + "s) → " + firstAlchDesc + " → " + waterDesc(8) + " → 化学狂欢·" + (alchVs[1] || "2属") + "(" + CFG.alchCast.toFixed(1) + "s) → " + waterDesc(5) + " → （接回开头）";
  } else if (isInternal2) {
    rotDesc = "2×螺旋爆裂·内化水水火土(" + CFG.spikeCast.toFixed(1) + "s) → " + waterDesc(4) + " → 高温爆发(" + CFG.hotCast.toFixed(2) + "s) → " + firstAlchDesc + " →（接回开头）";
  } else if (isInternalHot) {
    rotDesc = "2×螺旋爆裂·内化水水风风(" + CFG.spikeCast.toFixed(1) + "s) → 3×高温爆发(" + CFG.hotCast.toFixed(2) + "s) → " + firstAlchDesc + " →（接回开头）";
  } else if (isBurst) {
    rotDesc = "爆花(" + CFG.burstCast.toFixed(1) + "s) → 3×螺旋爆裂 → " + waterDesc(2) + " → 爆花 → 3×螺旋爆裂 → " + waterDesc(2)
      + " → 爆花 → " + waterDesc(6) + " → 爆花 → 催化协同(" + CFG.catCast.toFixed(1) + "s) → " + waterDesc(5) + " → （接回第一套）";
  } else if (isBurst2) {
    rotDesc = "爆花〔瓶金梦决策位〕 → 2×螺旋爆裂 → " + waterDesc(2) + " → 高温爆发(" + CFG.hotCast.toFixed(2) + "s)"
      + " → 爆花 → 2×螺旋爆裂 → " + waterDesc(2) + " → 高温爆发 → 召唤梦魇 → 爆花 → 2×螺旋爆裂 → " + waterDesc(2)
      + " → 高温爆发 → 爆花 → 螺旋爆裂 → " + waterDesc(3) + " → 高温爆发 → 爆花 → " + waterDesc(2)
      + " → 螺旋爆裂 → 水炮 → 高温爆发 → （接回开头）";
  } else {
    rotDesc = spikeDesc + " → " + firstAlchDesc + " → " + waterDesc(8) + " → 化学狂欢·" + (alchVs[1] || "2属") + "(1.2s) → " + waterDesc(tailWater);
  }
  if (CFG.warpOn && warpExtraN > 0) rotDesc += "；时间扭曲开局：额外 " + warpExtraN + " 次" + (isCond ? "扭曲凝聚（伤害 = 正常伤害 × " + Math.round(CFG.warpCondenseMult * 100) + "%，普通凝聚为 × " + Math.round(CFG.condenseMult * 100) + "%）" : isInternal ? "螺旋爆裂·内化" : "螺旋爆裂") + "（仅前 40s，每次重置施放后该技能照常重新进入 " + COOL.spikeLock + "s 大冷却）";
  el.footnote.innerHTML = "<b>当前循环（" + modeName + "）：</b>" + rotDesc + "，共 <b>" + (state.rot.length - warpExtraN) + "</b> 步" + (warpExtraN ? " + 时间扭曲额外 <b>" + warpExtraN + "</b> 次" : "") + "，一轮 <b>" + t.toFixed(1) + " 秒</b>，单轮静态总伤 <b>" + fmt(d) + "</b>（静态值，未计梦魇/黄金时刻替换、时间扭曲额外次数与冷却等待）。<br><b>理论 DPS 口径：</b>用同一套战斗决策逻辑，暴击固定取期望值，静默模拟 <b>30 分钟</b>（" + THEORY_SIM_SEC + "s），自动计入梦魇替换、黄金时刻组合、组合卡轮转及冷却等待" + (CFG.ally.on ? "、圣歌队友输出与增益" : "") + "；模拟总伤 <b>" + fmt(sim.dmg) + "</b>" + (CFG.ally.on ? "，圣歌输出 <b>" + fmt(sim.allyDmg) + "</b>（" + fmt(sim.allyDps) + "/秒）" : "") + "，共 <b>" + sim.loops + "</b> 轮、击破 <b>" + sim.kills + "</b> 次；分段累计均伤（10 分 / 20 分 / 30 分）" + (CFG.ally.on ? "（角色+圣歌）" : "") + " = <b>" + fmt(sim.marks[600].teamDps) + "</b> / <b>" + fmt(sim.marks[1200].teamDps) + "</b> / <b>" + fmt(sim.marks[1800].teamDps) + "</b>" + (sim.firstKill ? "；首次击破 Boss 用时 <b>" + (() => { const q = Math.max(0, Math.floor(sim.firstKill.time)); return String(Math.floor(q / 60)).padStart(2, "0") + ":" + String(q % 60).padStart(2, "0"); })() + "</b>（" + sim.firstKill.time.toFixed(1) + "s），击杀时 DPS = 击杀时累计总伤 ÷ 用时 = <b>" + fmt(sim.firstKill.teamDps) + "</b>" : "；30 分钟内未击破 Boss，暂无击杀时 DPS") + "。与「当前 DPS」的区别：理论值无随机暴击、不受 BOSS 血量影响；当前 DPS 是实机累计伤害 ÷ 首次攻击起耗时，带随机暴击波动。";
  el.footnote.innerHTML += "<br><b>公式来源：</b>按「炼金计算器2026-12-13.xlsx › 水炮页」计算：四维融合 A17/B17/A18/B18 → 单次伤害；<b>水炮（普通才能）</b> = S1 ×（1+组合卡档位）×（1−基础保护 Y53=73.08%）× R44=3.91 × 增伤乘区，组合卡按水炮每发 / 高温爆发每段依次 1孔0% → 2孔10% → 3孔22% → 4孔37% → 5孔57% → 6孔87% 循环（共用同一孔位计数器）；循环总伤按 6 孔平均 35.5%（源表 U44）估算。<br><b>阿尔卡纳技能</b>（螺旋爆裂 / 化学狂欢 / 召唤梦魇）= 自身倍率部分用基础保护 X53 → 73.08% + 技能内高温/喷火部分用二次保护 X55 → 63.76%（二次保护再吃一次穿刺，故这部分等于<b>双倍穿刺</b>）；组合卡作用于独立水炮与高温爆发（每段独立轮转），不影响这些阿尔卡纳技能及阿尔卡纳内的水炮部分。";
  el.footnote.innerHTML += "<br><b>说明：</b>水炮实测每发 <b>蓄力 " + CFG.waterCharge.toFixed(2) + "s + 后摇 " + CFG.waterRecover.toFixed(2) + "s = " + (CFG.waterCharge + CFG.waterRecover).toFixed(2) + "s</b>，每发都要重新蓄力（连发 n 发占 " + (CFG.waterCharge + CFG.waterRecover).toFixed(2) + "s×n）；螺旋爆裂为<b>" + CFG.spikeHit.toFixed(1) + "s 出伤（动作共 " + CFG.spikeCast.toFixed(1) + "s）</b>，化学狂欢为<b>" + CFG.alchHit.toFixed(2) + "s 出伤第一段、+" + CFG.alchHit2Gap.toFixed(2) + "s（" + (CFG.alchHit + CFG.alchHit2Gap).toFixed(2) + "s）出伤第二段（高温部分，动作共 " + CFG.alchCast.toFixed(1) + "s）</b>；螺旋爆裂·凝聚为<b>蓄力 " + CFG.condenseCharge.toFixed(2) + "s + 后摇 " + CFG.condenseRecover.toFixed(2) + "s = " + CFG.condenseCast.toFixed(2) + "s（出伤在蓄力结束后 " + CFG.condenseHitGap.toFixed(2) + "s，即 " + (CFG.condenseCharge + CFG.condenseHitGap).toFixed(2) + "s）</b>；以上时间均可调；<b>技能回属性统一在后摇结束时结算；战斗启动与击杀</b>：所有循环均需手动点「开始战斗」才启动；Boss 击杀后立即停止并重置战斗状态，不自动开始下一轮（理论 DPS 30 分模拟仍按连续输出口径统计）。满球消耗与伤害仍在命中时结算；穿刺等级（0~11级，每级5点，米耶尔穿刺抵抗2级=10点 → 生效穿刺=等级×5−10，如9级：45−10=35）、保护、海德拉固定/比例破保、破防组件、增伤均可改；召唤梦魇默认启用（无独立开关），" + CFG.nightmareHit.toFixed(2) + "s 出伤（动作共 " + CFG.nightmareCast.toFixed(2) + "s）、冷却 " + nightmareCd() + "s，需 4 球全满；黄金时刻无独立开关，已并入合体技能，施法 0.3s、冷却 180s，瞬间充满 4 属性球（不造成伤害）。<b>梦金瓶</b>决策位（标准·凝聚·内化·水炮在首次化学狂欢处，内化·水炮2 / 内化·高温在每轮化学狂欢处，自建在合体图标步）以<b>召唤梦魇最高优先级（梦→金→瓶）</b>：①梦魇就绪且 4 球满 → 梦魇顶替本次化学狂欢；放完后若黄金时刻冷却好 → 接着插队「黄金时刻 → 化学狂欢（4属）」（后续水炮照常全部打出，不再少打水炮）；若黄金时刻没好 → 跳过黄金时刻与化学狂欢；②梦魇未就绪 → 正常化学狂欢。<b>瓶金梦</b>决策位（爆花循环，化学狂欢优先级更高，瓶→金→梦）：化学狂欢爆花优先照放，随后若黄金时刻与召唤梦魇同时就绪 → 插队「黄金时刻 → 召唤梦魇」。相应格显示金色「梦金瓶」/「瓶金梦」；实战中米耶尔击破后立即停止并重置，需手动点「开始战斗」重新挑战；理论 30 分模拟按连续输出口径统计。";
  if (isCustom) {
    el.footnote.innerHTML += "<br><b>自建循环：</b>按你编排的顺序循环执行（<b>同一技能可以分多段错开摆放</b>：点选某一段后再点技能池可插到它后面，也可拖动或用 ← / → 调整顺序）；<b>冷却只差一点点就原地等它</b>：自建编辑器上方「冷却等待 ≤」可填秒数（默认 3 秒，与内置循环的跳过阈值一致；0 = 不等待）：某步剩余冷却 ≤ 该值就原地等到冷却好再放（例如爆花 6s 冷却在 3 刺 + 2 水后只剩 0.2s，默认会等 0.2s 而不会被整步跳过），剩余冷却 > 该值或能量（满属性球）不够就跳过等下一轮，适用于全部技能（含螺旋爆裂冷却池 / 15s 大冷却 / 凝聚）。体系决定可用技能池，各体系的技能不可混搭。<b>内化体系与爆花体系的合体决策位</b>：单独「化学狂欢/爆花」只放自身（不参与决策）、单独「召唤梦魇」只放梦魇；普通/凝聚/内化体系用<b>「梦金瓶合体（决策位）」</b>（梦→金→瓶：梦魇最高优先级，就绪且4球满 → 梦魇顶替本次化学狂欢，放完后黄金时刻冷却好则接「黄金时刻 → 化学狂欢」，黄金时刻没好则跳过黄金与化学；梦魇未就绪 → 正常化学狂欢）；爆花体系用<b>「瓶金梦合体（决策位）」</b>（瓶→金→梦：化学狂欢爆花优先照放，随后黄金时刻与召唤梦魇同时就绪则接「黄金时刻 → 召唤梦魇」）。<br><b>螺旋爆裂·3水1风（仅自建·爆花体系）：</b>回球 火 +21.5 / 水 +86 / 风 +43 / 土 +21.5；伤害按水炮页 V11 = (60% + C51×4)、V15 同步下调（风不计元素组合、不吃内化 ×1.2），冷却池 / 15s 大冷却 / 爆花窗口 +10 与普通螺旋爆裂一致，单发伤害略低。<br><b>高温爆发：</b>按水炮页 S4：单段 = A17 × F21（高温总倍率）× (1+F44+I44) × (1+L42) × (1+L44) × (1+I54) × (1+L54)，每次施放 3 段（合计 S4×3）；蓄力 " + CFG.hotCharge.toFixed(2) + "s + 后摇 " + CFG.hotRecover.toFixed(2) + "s = " + CFG.hotCast.toFixed(2) + "s（命中在蓄力结束 " + CFG.hotCharge.toFixed(2) + "s 结算）、无冷却，不产生/消耗属性球；结算时按基础保护 Y53 减伤并乘增伤乘区，3 段各自独立走组合卡 1~6 孔轮转与暴击判定（长期均值即表格 V5 = S4×3×(1+U44)）。";
  }
  if (isBurst) {
    el.footnote.innerHTML += "<br><b>爆花循环：</b><b>化学狂欢爆花</b>消耗已满属性球，伤害按球数取 1~4 球 → S60/S61/S62/S63（400%/600%/800%/1000% 属性）；冷却 " + COOL.burstCd + "s（比化学狂欢少 2s）；丢出后 <b>" + CFG.burstBoostDur + "s</b>内使用阿尔卡纳技能（螺旋爆裂/化学狂欢/爆花/召唤梦魇），所有属性球额外 +" + CFG.burstBoostGain + "。<b>催化协同</b>施法 " + CFG.catCast.toFixed(1) + "s、冷却 " + COOL.catCd + "s，无伤害，纯回复属性：火 +" + CFG.catFire + "，水/风/地 各 +" + CFG.catOther + "。" + "本循环<b>满能量开打</b>（开局属性球满），爆花→3×螺旋爆裂 后属性球刚好回满；<b>循环末尾为催化协同 + 5×水炮，之后直接接回第一套（爆花 → 3×螺旋爆裂 → 2×水炮）</b>，第二轮起首段爆花因上一轮留下「40 多点地」只吃到 3 球，节奏稳定连贯。";
  }
  if (isBurst2) {
    el.footnote.innerHTML += "<br><b>爆花2循环：</b>以「爆花 → 2×螺旋爆裂 → 2×水炮 → 高温爆发」为基本单元（1.2+2.0+1.54+1.42 = 6.16s，正好卡爆花 6s 冷却）：爆花后 8s 窗口内阿尔卡纳技能每个额外 +" + CFG.burstBoostGain + " 全属球，爆花自身结算后起手 10/10/10/10，2 刺 + 2 水 + 1 高温（火 +65 / 土 +32.5）刚好回满 4 球接下一次爆花；一轮 31 步 ≈ 31.2s，穿插 1 刺短段给冷却池泄压与一次召唤梦魇，<b>全程不进 15s 大冷却</b>，爆花约 70%~78% 为 4 球（爆花1 约 50%）。首段爆花为瓶金梦决策位，满能量开打。";
  }
  el.footnote.innerHTML += "<br><b>梦魇遗物：</b>召唤梦魇按 S29 口径计入 (1+O52)：O52 = 0.65%×(1+20%+O50)，O50 = B43(遗物·召唤梦魇)×30%；遗物等级会真实影响梦魇实际伤害。";
  if (CFG.ally.on) {
    const aPen = CFG.ally.sound + CFG.ally.circle + CFG.ally.wavePts;
    el.footnote.innerHTML += "<br><b>圣歌队友辅助：</b>减保护为<b>固定破防点</b>（不吃海德拉 " + (CFG.hydraPct * 100).toFixed(0) + "% 比例破保）：音波洗礼 " + CFG.ally.sound + " + 魔法阵 " + CFG.ally.circle + " + 崩坏波动 " + CFG.ally.wave + " = <b>" + aPen + "</b> 点 → X53 = " + CFG.protect + "×(1−" + (CFG.hydraPct * 100).toFixed(0) + "%) − 穿刺" + calc.piercePts + " − 固定破防" + calc.penTotal + " = <b>" + calc.X53.toFixed(2) + "</b>，二次保护 X55 = <b>" + calc.X55.toFixed(2) + "</b>；万钧之力（表格 C9）基础 " + CFG.ally.power + "% ×(1+炼金水 " + (CFG.alchWater ? 20 : 0) + "%)(1+元素融合 " + (CFG.fusion ? 3 : 0) + "%) = " + (calc.allyPower * 100).toFixed(2) + "%，属【四维融合乘区】（表格 A17 公式最后一项，不是增伤乘区）。圣歌自身稳定输出 <b>" + fmt(CFG.ally.dps) + "</b>/秒，计入 Boss 血量池（会加快击破）但伤害单独统计，故「理论 DPS」为角色 + 圣歌合计。";
  }
  el.footnote.innerHTML += "<br><b>限时技能：</b>① <b>铳炮精灵武器实体化</b>（施法 " + CFG.emb.cast + "s → 持续 " + CFG.emb.dur + "s → 冷却 " + CFG.emb.cd + "s）：才能伤害 +25%（F44 0.10→0.35），<b>开局先施放再开始战斗</b>，施法期间角色不攻击，冷却好了自动再次使用；② <b>圣歌·崩坏波动</b>（施法 " + CFG.ally.waveCast + "s → 持续 " + CFG.ally.waveDur + "s → 冷却 " + CFG.ally.waveCd + "s）：期间 Boss 保护额外 −" + CFG.ally.wavePts + " 点（固定破防），圣歌独立施放不打断角色；<b>开局对齐实体化</b>——实体化开始 " + Math.max(0, CFG.emb.cast - CFG.ally.waveCast - CFG.ally.wqCast).toFixed(1) + "s 后崩坏波动起手（默认第 1 秒，施法 " + CFG.ally.waveCast + "s，第 " + Math.max(0, CFG.emb.cast - CFG.ally.wqCast).toFixed(1) + " 秒生效）；③ <b>万钧之力</b>（施法 " + CFG.ally.wqCast + "s → 持续 " + CFG.ally.wqDur + "s）：在崩坏波动启动（生效）后立刻施法，第 " + CFG.emb.cast.toFixed(1) + " 秒与实体化生效同帧开始生效（仅一次），基础 " + CFG.ally.power + "% ×(1+炼金水)(1+元素融合) 作用于四维融合，<b>之后不再使用</b>。三项增益只在生效期间计入伤害，理论 DPS 已按实际生效时长模拟。";
  el.footnote.innerHTML += "<br><b>时间扭曲：</b>开局瞬发（不占动作），持续 " + CFG.warpDur + " 秒；期间可无视冷却额外使用 <b>" + CFG.warpResets + "</b> 次技能（共享次数，当前全部分配给螺旋爆裂：普通 / 内化·水炮 / 凝聚均适用；召唤梦魇不可重置；内化·水炮2、内化·高温与爆花2 均为 2 连刺、不进 15s 大冷却，开局没有可消耗的重置槽位），技能自身冷却 " + (CFG.warpCd / 60).toFixed(0) + " 分钟，<b>仅开局触发一次</b>。每次重置使用后该技能照常重新开始冷却（螺旋爆裂重新进入 <b>" + COOL.spikeLock + "s 大冷却</b>、冷却池清零；凝聚仍为 15 秒）：只有技能真正处于冷却中才消耗扭曲层数，不在冷却时施放不消耗；大冷却中即使只剩 5 秒，用扭曲施放后也重新进入 15s 冷却（重新计满）。扭刺连续排列时每发都消耗 1 次重置刷新大冷却（6 发约 6 秒打完，最后一发把大冷却续到约 15s 后）；40 秒窗口结束或 6 次用完后，额外槽位自动失效。<b>扭曲凝聚伤害</b>：螺旋爆裂·凝聚被时间扭曲重置施放时伤害降低——普通凝聚 = 正常伤害 × " + CFG.condenseMult.toFixed(1) + "（" + Math.round(CFG.condenseMult * 100) + "%），扭曲凝聚 = 正常伤害 × " + CFG.warpCondenseMult.toFixed(1) + "（" + Math.round(CFG.warpCondenseMult * 100) + "%），施法与冷却不变（蓄力 " + CFG.condenseCharge.toFixed(2) + "s + 后摇 " + CFG.condenseRecover.toFixed(2) + "s = " + CFG.condenseCast.toFixed(2) + "s，出伤在蓄力结束后 " + CFG.condenseHitGap.toFixed(2) + "s 即 " + (CFG.condenseCharge + CFG.condenseHitGap).toFixed(2) + "s / " + CFG.condenseCd + "s）。" + (isCustom ? " 自建循环同样享受开局时间扭曲：编排中 40 秒内遇到螺旋爆裂处于 15s 大冷却时，会消耗 1 次重置绕过冷却立即施放（施放后重新开始 15s 大冷却），最多额外 6 次。" : "");
  el.footnote.innerHTML += "<br><b>独立增伤乘区：</b>死亡锁定 " + (CFG.ampLock * 100).toFixed(0) + "% × 四叶草兔子 " + (CFG.ampRabbit * 100).toFixed(0) + "% × 盖亚的威光 " + (CFG.gaia * 100).toFixed(0) + "%（自身增益） × 倒吊人 " + (calc.hanged * 100).toFixed(0) + "%（圣歌辅助增益）＝ ×" + calc.amp.toFixed(4) + "，对所有技能（独立水炮 / 螺旋爆裂 / 化学狂欢 / 召唤梦魇）全部生效；对应表格「水炮页 X47 / X58 / X61 / X64 / X67」末尾的 (1+威光)(1+倒吊)。";
  el.footnote.innerHTML += "<br><b>加成与暴击：</b>才能额外伤害 F44（精灵武器+10%默认固定 / 实体化+25%）只进普通才能水炮及阿尔卡纳内的水炮/高温/喷火倍率（源表 S1/S11/S18/S25）；额外伤害 I44（农场物/图腾/催化协同/犬灵/塔莎，另加「启动圣歌演奏」勾选后的演奏×10%）与阶级 L42、VIP L44、涂油 I54 进入各技能公共乘区；阿尔卡纳额外伤害（默认 3%，位于「额外伤害」面板）仅叠加进螺旋爆裂/化学狂欢/召唤梦魇三个阿尔卡纳技能的额外伤害乘区，水炮与高温爆发不加；才能伤害 L54（黑暗尔格）只进独立水炮 S1。暴击率 O44 与暴伤 R44 可逐项填写；暴击模式支持随机（每击按 O44 判定，暴击飘字带「暴」）/必暴/期望值。";
  el.footnote.innerHTML += "<br><b>冷却：</b>螺旋爆裂为<b>冷却池</b>机制：冷却池上限 " + COOL.spikePoolMax + "s，每次施放 +" + COOL.spikeCost + "s，每秒 −1s；本次施放 +" + COOL.spikeCost + "s 后达到/超过上限（即当前池值 P ≥ " + (COOL.spikePoolMax - COOL.spikeCost).toFixed(1) + "s，如 9.2s+3.8s=13.0s）→ 本次施放照常结算，随后进入 <b>" + COOL.spikeLock + "s 大冷却</b>（大冷却期间螺旋爆裂不可用，结束后池清零）。例：连续不停用 5 次（池值 3.8→6.6→9.4→12.2→15.0），第 5 刺后进大冷却；连续 4 次后池值 11.2s，等 2.0s 回落到 9.2s 以下即可安全打第 5 次。<b>连按</b>：循环严格按序列施放（只要不在大冷却中就放），本次溢出即进 " + COOL.spikeLock + "s 大冷却（例：5 连刺第 5 发后进大冷却）。施放动作中的后摇 1.0s 也在自然走秒。<b>螺旋爆裂·凝聚</b>是另一个技能：只能用 1 次、用完直接进 15s 冷却。化学狂欢 8s 冷却；水炮无冷却；召唤梦魇 " + nightmareCd() + "s 冷却、黄金时刻 180s 冷却（随合体决策位：梦金瓶 = 梦魇最高优先级 → 黄金时刻好则接化学狂欢，否则跳过二者；瓶金梦 = 化学狂欢爆花优先 → 金梦同时就绪再接）。短冷却（≤3s）会等待后再放，超过则跳过本轮步骤（冷却池等待最长 3.8s）。";
  if (CFG.rotMode === "normal") {
    const stdCross = CFG.alchCast + burstTime(CFG.tailWaterNormal) + 5 * CFG.spikeCast;
    const seqAfter = CFG.alchCast + burstTime(8) + CFG.alchCast + burstTime(5);
    const steadyWait = Math.max(0, 14 - seqAfter);
    el.footnote.innerHTML += "<br><b>标准循环冷却核算：</b>螺旋爆裂每轮 5 连刺：前 4 刺池值 3.8→6.6→9.4→12.2s，第 5 刺 11.2+3.8=15.0s 超上限 → 第 5 刺照常结算后进入 15s 大冷却、池清零；大冷却与随后的化学狂欢 + 8×水炮 + 化学狂欢 + 5×水炮（约 " + seqAfter.toFixed(1) + "s）重叠，下一轮首刺前再等约 " + steadyWait.toFixed(1) + "s（稳态约 " + (5 + seqAfter + steadyWait).toFixed(1) + "s/轮）；化学狂欢同轮间隔 " + (CFG.alchCast + burstTime(8)).toFixed(1) + "s、跨轮间隔 " + stdCross.toFixed(1) + "s，均大于 8s，冷却充足。";
  }
  if (isInternal || isInternal2 || isInternalHot || (isCustom && CFG.customFamily === "internal")) {
    el.footnote.innerHTML += "<br><b>螺旋爆裂·内化：</b>不改变技能效果（施法 " + CFG.spikeCast.toFixed(1) + "s、与普通螺旋爆裂共用同一冷却池：上限 " + COOL.spikePoolMax + "s / 每次 +" + COOL.spikeCost + "s / 每秒 −1s），只改两点：① <b>元素组合倍率整体 ×" + CFG.internalMult + "</b>：螺旋爆裂 4水 V11（= 80% + C51×4）→ 内化 = (80% + C51×4)×" + CFG.internalMult + "（V12~V15 同步 ×" + CFG.internalMult + "；化学狂欢 4火 V22、召唤梦魇 4土 V29 也同步 ×" + CFG.internalMult + "）；当前 C51=" + (calc.C51 * 100).toFixed(2) + "% → 内化 V11=" + (calc.V11 * CFG.internalMult * 100).toFixed(1) + "%、V15=" + (calc.V15i * 100).toFixed(1) + "%；无奥坩地刺符文时 V11=96%，30 级符文时 V11=110.4%；当前 V22=" + (calc.V22 * 100).toFixed(1) + "% → " + (calc.V22x * 100).toFixed(1) + "%，V29=" + (calc.V29 * 100).toFixed(1) + "% → " + (calc.V29x * 100).toFixed(1) + "%；内化化学狂欢另加风属性元素组合 W17~W22（W18 5%→" + (calc.W18 * 100).toFixed(1) + "%，W22=" + (calc.W22 * 100).toFixed(2) + "%），4火+风合计 " + (calc.V22alch * 100).toFixed(1) + "%；催化协同 F48=" + (CFG.bonus.fourFire * 100).toFixed(1) + "%→" + (calc.F48 * 100).toFixed(1) + "%、F52=" + (calc.F52 * 100).toFixed(2) + "%；其他模式的化学狂欢不加风属性）；② <b>属性球回复</b>（<b>螺旋爆裂·内化水水火土</b> 与 <b>螺旋爆裂·内化水水风风</b> 是同一个技能，共享充能/冷却与伤害，仅回球不同）：水水火土 = 火 +" + ORB_GAIN.internal.fire + " / 水 +" + ORB_GAIN.internal.water + " / 风 +" + ORB_GAIN.internal.wind + " / 土 +" + ORB_GAIN.internal.earth + "；水水风风 = 火 +" + ORB_GAIN.internalWind.fire + " / 水 +" + ORB_GAIN.internalWind.water + " / 风 +" + ORB_GAIN.internalWind.wind + " / 土 +" + ORB_GAIN.internalWind.earth + "（普通地刺为 火 +" + ORB_GAIN.spike.fire + " / 水 +" + ORB_GAIN.spike.water + " / 风 +" + ORB_GAIN.spike.wind + " / 土 +" + ORB_GAIN.spike.earth + "）。" + (isInternal ? "内置「内化·水炮」循环用 5 发「内化水水火土」：火 215→100、水 322→100、风 107.5→100、土 215→100 → 化学狂欢吃满 4 属；随后 8×水炮把水/风补满 → 化学狂欢·2属；再 5×水炮接回开头。一轮静态 " + t.toFixed(1) + "s（5 连刺默认连按：第 5 刺溢出入 15s 大冷却，与随后的化学狂欢 + 水炮段重叠，稳态约 19.0s/轮）；化学狂欢 8s 冷却、召唤梦魇 " + nightmareCd() + "s 冷却（内化专属），均充足。" : isInternal2 ? "内置「内化·水炮2」循环用 2 发「内化水水火土」：火 43×2=86、水 64.5×2=129→100、风 21.5×2=43、土 43×2=86；随后 4×水炮（水 +174、风 +86 → 风 129→100）→ 1×高温爆发（火 +65、土 +32.5 → 火 151→100、土 118.5→100）→ 化学狂欢/召唤梦魇决策位（首轮起即 4 球全满：火/水/风/土 100 → 4 属，可触发梦魇替换与黄金时刻组合），一轮静态 " + t.toFixed(1) + "s。2 连刺冷却池 2×3.8−2 = 5.6s，远低于 13s 上限、不会进入 15s 大冷却，开局时间扭曲无重置槽位；化学狂欢 8s 冷却，召唤梦魇 " + nightmareCd() + "s 冷却（内化专属）。" : isInternalHot ? "内置「内化·高温」循环用 2 发「内化水水风风」：火 21.5×2=43、水 64.5×2=129→100、风 64.5×2=129→100、土 21.5×2=43；随后 3×高温爆发（每次 3 段，回火 +65 / 土 +32.5）→ 火 43+195→100、土 43+97.5→100 → 化学狂欢/召唤梦魇决策位吃满 4 属，一轮静态 " + t.toFixed(1) + "s。2 连刺冷却池 2×3.8−2 = 5.6s，远低于 13s 上限、不会进入 15s 大冷却，所以开局时间扭曲没有可重置的冷却槽位（不产生额外扭刺）；化学狂欢 8s 冷却与一轮 " + t.toFixed(1) + "s 基本衔接（冷却不足时自动补等差额），召唤梦魇 " + nightmareCd() + "s 冷却（内化专属）。" : "在自建·内化体系中两个回球变体可任意混编，共用冷却池与伤害。");
  }
  if (CFG.rotMode === "condense") {
    const innerGap = CFG.alchCast + burstTime(8);            // 同轮第1次化学 → 第2次化学
    const crossGap = CFG.alchCast + burstTime(CFG.tailWaterCondense) + CFG.condenseCast; // 第2次化学 → 下一轮第1次化学
    const innerOk = innerGap >= COOL.alchCd, crossOk = crossGap >= COOL.alchCd;
    const cdNote = "螺旋爆裂·凝聚为独立技能、需蓄力（蓄力 " + CFG.condenseCharge.toFixed(2) + "s + 后摇 " + CFG.condenseRecover.toFixed(2) + "s = " + CFG.condenseCast.toFixed(2) + "s，出伤在蓄力结束后 " + CFG.condenseHitGap.toFixed(2) + "s 即 " + (CFG.condenseCharge + CFG.condenseHitGap).toFixed(2) + "s），<b>只能用 1 次、用完直接进 " + CFG.condenseCd + "s 冷却</b>（不走 5 层充能），冷却未好时程序会等待而不会跳过该步骤。化学狂欢 8s 冷却：同轮两次间隔 " + innerGap.toFixed(1) + "s（" + (innerOk ? "充足" : "不足，需等待 " + (COOL.alchCd - innerGap).toFixed(1) + "s") + "）；跨轮（本轮第2次 → 下轮第1次）间隔 " + crossGap.toFixed(1) + "s（" + (crossOk ? "充足" : "不足，需等待 " + (COOL.alchCd - crossGap).toFixed(1) + "s") + "）。不足时程序会自动等待，不会跳过步骤，实际一轮会略长于 " + t.toFixed(1) + "s。";
    el.footnote.innerHTML += "<br><b>凝聚循环冷却核算：</b>" + cdNote;
  }
  el.footnote.innerHTML += "<br><b>鉴定/遗物/符文：</b>F8=0.607+F3+F4+F5+水炮魔法阵F6+F7(符文水炮)，F9/F10=F8×I8×(1+L8)×(1+O8)；高温 F20=F13+F14+F15+F16+高温魔法阵F17+F18、F22 同源表；喷火 F30/F32 同源表；I27=5+0.2×喷火持续。遗物 Q12=B41×20% 进 S10、Q19=B42×30% 进 S17、O50=B43×30%→O52=0.65%×(1+20%+O50) 进 S29。阿卡符文 C51/C52/C53=B×0.1%/0.02%/0.02%，分别进入 4水 V15 / 4火 V22 / 4土 V29 元素组合乘区。";
  el.footnote.innerHTML += "<br><b>属性球：</b>水炮每发 +43.5% 水 / +21.5% 风；螺旋爆裂每次 +100% 水 / +21.5% 火 / +21.5% 风 / +21.5% 地；满 100% 为「已满」。化学狂欢消耗全部已满属性球并按满球数结算（4 球满 → 4属，2 球满 → 2属）：5×螺旋爆裂后四球皆满 → 第 1 次化学狂欢为 4属；8×水炮后水/风两球满 → 第 2 次为 2属，此后每轮保持该节奏。";
}
function updateCfgReadout() {
  if (!calc) return;
  const sd = $("statDerived");
  sd.innerHTML = "融合后属性：火 " + calc.A17 + " ｜ 水 " + calc.B17
    + " ｜ 风 " + calc.A18 + " ｜ 地 " + calc.B18
    + "<br>平均 C17 = " + calc.C17.toFixed(2);
  $("penTotal").textContent = fmt(calc.penTotal);
  const bd = $("bossDerived");
  bd.innerHTML = "基础保护 X53 = " + CFG.protect + "×(1−海德拉" + (CFG.hydraPct * 100).toFixed(0) + "%) − 生效穿刺" + calc.piercePts + "点（等级" + CFG.pierceLv + "×5=" + calc.pierceRaw + " − 抵抗" + CFG.pierceResist + "级×5=" + calc.pierceResPts + "）− 固定破防" + calc.penTotal + (calc.allyPen ? "（含圣歌 " + calc.allyPen + "）" : "") + " = " + calc.X53.toFixed(3) + " → 基础减伤 " + (calc.Y53 * 100).toFixed(2) + "%（水炮单独 & 阿尔卡纳自身倍率）<br>二次保护 X55 = X53 − 穿刺" + calc.piercePts + " = " + calc.X55.toFixed(3) + " → 二次减伤 " + (calc.Y55 * 100).toFixed(2) + "%（阿尔卡纳内的水炮 / 高温 / 喷火部分）<br>增伤乘区 ×" + calc.amp.toFixed(4) + " ＝ 死亡锁定 ×" + (1 + CFG.ampLock).toFixed(2) + " × 兔子 ×" + (1 + CFG.ampRabbit).toFixed(2) + " × 盖亚的威光 ×" + (1 + CFG.gaia).toFixed(2) + " × 倒吊人 ×" + (1 + calc.hanged).toFixed(2) + "（威光/倒吊为独立伤害加成；万钧之力已计入上方四维融合，不在此处）";
  const ad = $("allyDerived");
  if (ad) ad.innerHTML = CFG.ally.on
    ? "圣歌减保护 = 音波洗礼 " + CFG.ally.sound + " + 魔法阵 " + CFG.ally.circle + "（常驻 " + (CFG.ally.sound + CFG.ally.circle) + " 点）+ 崩坏波动 " + CFG.ally.wavePts + " 点（<b>" + (calc.allyPen > CFG.ally.sound + CFG.ally.circle ? "生效中" : "未生效") + "</b>）= <b>" + calc.allyPen + "</b> 点（固定破防，不吃海德拉 11%）<br>崩坏波动：施法 " + CFG.ally.waveCast + "s → 持续 " + CFG.ally.waveDur + "s → 冷却 " + CFG.ally.waveCd + "s ｜ 万钧之力：持续 " + CFG.ally.wqDur + "s（开局用一次）<br>X53 <b>" + calc.X53.toFixed(2) + "</b> → 基础减伤 <b>" + (calc.Y53 * 100).toFixed(2) + "%</b> ｜ X55 <b>" + calc.X55.toFixed(2) + "</b> → 二次减伤 <b>" + (calc.Y55 * 100).toFixed(2) + "%</b><br>万钧之力（表格 C9）基础 <b>" + CFG.ally.power + "%</b> ×(1+炼金水 " + (CFG.alchWater ? 20 : 0) + "%)(1+元素融合 " + (CFG.fusion ? 3 : 0) + "%) = <b>" + (calc.allyPower * 100).toFixed(2) + "%</b> → 进<b>四维融合乘区</b>（不是增伤乘区）｜ 倒吊人 <b>" + (calc.hanged * 100).toFixed(0) + "%</b> 独立伤害加成（圣歌辅助增益，随圣歌开关生效） ｜ 圣歌输出 <b>" + fmt(CFG.ally.dps) + "</b>/秒（计入 Boss 血量池）"
    : "圣歌辅助已关闭：X53 " + calc.X53.toFixed(2) + " → 基础减伤 " + (calc.Y53 * 100).toFixed(2) + "%，增伤乘区 ×" + calc.amp.toFixed(4);
  const ex = $("extraDerived");
  ex.innerHTML = "总才能额外伤害 F44 = " + (calc.F44 * 100).toFixed(2) + "% ｜ 4火固定 " + (calc.F48 * 100).toFixed(2) + "% → 4火总加成 F52 = " + (calc.F52 * 100).toFixed(2) + "%<br>全属性 F53（按总属性 C17 自动计算）= " + (calc.F53 * 100).toFixed(2) + "% → 催化协同 F54 = " + (calc.F54 * 100).toFixed(2) + "%（计算值）<br>演奏额外 = 演奏 " + (CFG.perform * 100).toFixed(0) + "% × 10% = " + (calc.performEx * 100).toFixed(2) + "%（" + (CFG.ally.performOn ? "已启动圣歌演奏" : "未启动圣歌演奏，不生效") + "）<br>总额外伤害 I44 = 演奏额外 " + (calc.performEx * 100).toFixed(2) + "% + 农场物 " + (CFG.bonus.farm * 100).toFixed(1) + "% + 图腾 " + (CFG.bonus.totem * 100).toFixed(1) + "% + 催化协同 " + (calc.F54 * 100).toFixed(2) + "% + 犬灵 " + (CFG.bonus.dog * 100).toFixed(1) + "% + 塔莎 " + (CFG.bonus.tasha * 100).toFixed(1) + "% = " + (calc.I44 * 100).toFixed(2) + "%（普通才能与阿尔卡纳均吃）<br>阿尔卡纳额外伤害 = " + (calc.I62 * 100).toFixed(2) + "%：螺旋爆裂 / 化学狂欢 / 召唤梦魇 三个阿尔卡纳技能的额外伤害乘区叠加此值，水炮 / 高温爆发不加<br>F44 仅进普通才能水炮及阿尔卡纳内的水炮/高温/喷火倍率（源表 S1/S11/S18/S25）"
    + "<br>铳炮精灵武器实体化：F44 = " + (calc.F44 * 100).toFixed(0) + "%（基础 10% + 实体化 25%），"
    + (CFG.emb.on ? (state.skills.emb.cast > 0 ? "施法中 " + state.skills.emb.cast.toFixed(1) + "s"
        : (state.skills.emb.active > 0 ? "生效中 剩 " + state.skills.emb.active.toFixed(0) + "s"
          : (state.skills.emb.cd > 0 ? "冷却 剩 " + (state.skills.emb.cd / 60).toFixed(1) + "分" : "就绪"))) : "未启用");
  $("catalysisCalc").textContent = (calc.F54 * 100).toFixed(2) + "%";
  $("totCritRate").textContent = (calc.O44 * 100).toFixed(2) + "%";
  $("totCritDmg").textContent = (calc.R44 * 100).toFixed(2) + "%";
  $("totTalentEx").textContent = (calc.F44 * 100).toFixed(2) + "%";
  $("totExtra").textContent = (calc.I44 * 100).toFixed(2) + "%";
  $("totArcEx").textContent = (calc.I62 * 100).toFixed(2) + "%";
  $("pierceEff").textContent = calc.piercePts;
  $("performExCalc").textContent = (calc.performEx * 100).toFixed(2) + "%" + (CFG.ally.performOn ? "" : "（未启动圣歌演奏）");
  $("clsDerived").innerHTML = "总阶级伤害 L42 = " + (calc.L42 * 100).toFixed(1) + "% ｜ VIP L44 = " + (calc.L44 * 100).toFixed(2) + "%<br>提升伤害（涂油）I54 = " + (calc.I54 * 100).toFixed(2) + "% ｜ 才能伤害（黑暗尔格）L54 = " + (calc.L54 * 100).toFixed(2) + "%<br>L54 仅进独立水炮 S1；阶级/VIP/涂油随公共乘区进入各技能";
  $("critDerived").innerHTML = "总暴击率 O44 = " + (calc.O44 * 100).toFixed(2) + "% ｜ 总暴伤 R44 = " + (calc.R44 * 100).toFixed(2) + "%（" + calc.R44.toFixed(3) + " 倍）<br>暴击模式：" + (CFG.critMode === "always" ? "必暴" : CFG.critMode === "expect" ? "期望值" : "随机（每击 " + (calc.O44 * 100).toFixed(1) + "% 概率暴击）");
  $("comboDerived").innerHTML = "组合卡平均收益 = " + (calc.comboAvg * 100).toFixed(2) + "%（" + CFG.combo.map(x => (x * 100).toFixed(0) + "%").join(" / ") + "）";
  const pc = v => (v * 100).toFixed(2) + "%";
  $("idenDerived").innerHTML = "水炮：F3=" + pc(calc.F3) + " F4=" + pc(calc.F4) + " F5=" + pc(calc.F5) + " → F8=" + calc.F8.toFixed(4) + "，F9=" + calc.F9.toFixed(4) + "<br>高温：F14=" + pc(calc.F14) + " F15=" + pc(calc.F15) + " F16=" + pc(calc.F16) + " → F20=" + calc.F20.toFixed(3) + "，F22=" + calc.F22.toFixed(4) + "<br>喷火：F26=" + pc(calc.F26) + " F27=" + pc(calc.F27) + " F28=" + pc(calc.F28) + "，段数 I27=" + calc.I27 + " → F30=" + calc.F30.toFixed(3) + "，F32=" + calc.F32.toFixed(4) + "<br>精通：L3=" + pc(calc.L3) + " L8=" + pc(calc.L8) + " ｜ L14=" + pc(calc.L14) + " L20=" + pc(calc.L20) + " ｜ L26=" + pc(calc.L26) + " L30=" + pc(calc.L30) + " ｜ 风：F58=" + pc(calc.F58) + " F59=" + pc(calc.F59) + "（风炼金精通 0.5%×值）" + "<br>雷雨 I2=" + calc.I2.toFixed(2) + " ｜ 总水炮加成 I8=" + calc.I8.toFixed(3) + " ｜ 喷火总加成 I30=" + calc.I30.toFixed(2);
  $("relicDerived").innerHTML = "遗物项：Q12=" + calc.Q12.toFixed(2) + "（B41×20%，进 S10）｜ Q19=" + calc.Q19.toFixed(2) + "（B42×30%，进 S17）<br>O50=" + calc.O50.toFixed(2) + "（B43×30%）→ O52=" + pc(calc.O52) + "（进 S29 的 1+O52）";
  $("runeDerived").innerHTML = "符文：C46 水炮=" + pc(calc.F7) + "（B46×0.1%）→ F8=" + calc.F8.toFixed(4) + "；C47 高温=" + pc(calc.F18) + "（B47×0.25%）→ F20=" + calc.F20.toFixed(3) + "；C48 喷火=" + pc(calc.F29) + "（B48×0.1%）→ F30=" + calc.F30.toFixed(3);
  $("arcDerived").innerHTML = "阿卡符文：C51 螺旋=" + pc(calc.C51) + " C52 化学=" + pc(calc.C52) + " C53 梦魇=" + pc(calc.C53) + "<br>4水：V11=" + calc.V11.toFixed(3) + " → V15=" + calc.V15.toFixed(4) + "（进地刺/水炮公共乘区）<br>4火：V18=" + calc.V18.toFixed(3) + " → V22=" + calc.V22.toFixed(4) + "（进化学狂欢/大瓶子）<br>4土：V25=" + calc.V25.toFixed(3) + " → V29=" + calc.V29.toFixed(4) + "（进召唤梦魇）";
  renderDmgPreview();
  if (typeof window.__refreshCompare === "function") window.__refreshCompare();
}
function buildPreviewSystems() {
  // 按体系横向对照：标准 / 凝聚 / 爆花 / 内化，每个体系展示 螺旋爆裂 / 化学狂欢 / 召唤梦魇 / 水炮 / 高温爆发
  // 标准·凝聚·爆花用 computeAll(1)，内化用 computeAll(CFG.internalMult)，均固定不随当前循环模式变化
  const base = computeAll(1);
  const int = computeAll(CFG.internalMult);
  const R = base.R44;
  const mk = (name, n, note, color) => [name, n, n * R, note, color || "#8fe3c8"];
  const cColor = "#ffe066", wColor = "#7fe3ff", aColor = "#b7f26a", bColor = "#ffb066", nColor = "#ff8fc0", hColor = "#ffd166";
  const wN = base.spikeN * CFG.warpCondenseMult, wC = wN * R;
  const systems = [
    {
      name: "标准", color: "#7fe3ff", tag: "元素组合 ×1.0",
      items: [
        mk("螺旋爆裂", base.spikeN, "地刺（Y53+Y55）", cColor),
        mk("化学狂欢", base.alch4N, "4球（S21+S22×5）", aColor),
        mk("召唤梦魇", base.nightmareN, "大蛇（Y53+Y55）", nColor),
        mk("水炮", base.waterN, "单发·1孔", wColor),
        mk("高温爆发", base.hotN, "单段（每次施放3段）", hColor)
      ]
    },
    {
      name: "凝聚", color: "#ffe066", tag: "螺旋爆裂 ×" + Math.round(CFG.condenseMult * 100) + "% · 扭曲 ×" + Math.round(CFG.warpCondenseMult * 100) + "%",
      items: [
        mk("螺旋爆裂·凝聚", base.spikeN * CFG.condenseMult, "扭曲凝聚 " + fmt(wN) + " / " + fmt(wC) + "（非暴/暴）", cColor),
        mk("化学狂欢", base.alch4N, "4球（同标准）", aColor),
        mk("召唤梦魇", base.nightmareN, "大蛇（同标准）", nColor),
        mk("水炮", base.waterN, "单发·1孔（同标准）", wColor),
        mk("高温爆发", base.hotN, "单段（每次施放3段）", hColor)
      ]
    },
    {
      name: "爆花", color: "#ffb066", tag: "化学狂欢爆花 S63 · 满4球",
      items: [
        mk("螺旋爆裂", base.spikeN, "地刺（同标准）", cColor),
        mk("化学狂欢爆花", base.big4N, "4球 S63（S21+S63·Y55）", bColor),
        mk("召唤梦魇", base.nightmareN, "大蛇（同标准）", nColor),
        mk("水炮", base.waterN, "单发·1孔（同标准）", wColor),
        mk("高温爆发", base.hotN, "单段（每次施放3段）", hColor)
      ]
    },
    {
      name: "内化", color: "#8fe3c8", tag: "元素组合 ×" + CFG.internalMult + " + 催化协同 F48×" + CFG.internalMult + " + 风属性 W22",
      items: [
        mk("螺旋爆裂·内化", int.spikeInN, "V15×" + CFG.internalMult + " + I44 提升", cColor),
        mk("化学狂欢·内化", int.alch4N, "4球 · V22×" + CFG.internalMult + " + W22", aColor),
        mk("召唤梦魇·内化", int.nightmareN, "V29×" + CFG.internalMult + " + I44 提升", nColor),
        mk("水炮", int.waterN, "单发 · I44 含 F48×" + CFG.internalMult, wColor),
        mk("高温爆发", int.hotN, "单段 · I44 含 F48×" + CFG.internalMult + "（3段）", hColor)
      ]
    }
  ];
  return systems;
}
function renderDmgPreview() {
  const systems = buildPreviewSystems();
  const box = $("dmgPreview");
  box.innerHTML = "";
  for (const sys of systems) {
    const sec = document.createElement("div");
    sec.className = "dmg-sys";
    sec.style.setProperty("--sys", sys.color);
    const head = document.createElement("div");
    head.className = "dmg-sys-head";
    const t = document.createElement("b"); t.textContent = sys.name;
    const g = document.createElement("span"); g.textContent = sys.tag;
    head.appendChild(t); head.appendChild(g);
    sec.appendChild(head);
    const grid = document.createElement("div");
    grid.className = "dmg-sys-grid";
    for (const it of sys.items) {
      const [name, n, c, note, color] = it;
      const d = document.createElement("div");
      d.className = "dmg-item";
      d.style.setProperty("--c", color);
      const nm = document.createElement("div");
      nm.className = "dmg-name";
      nm.textContent = name;
      const vals = document.createElement("div");
      vals.className = "dmg-vals";
      const rows = [["非暴击", n, "norm"], ["暴击", c, "crit"], ["期望", expectedDmg(n, c), "exp"]];
      for (const [label, value, cls] of rows) {
        const r = document.createElement("div");
        r.className = "dmg-row " + cls;
        const k = document.createElement("em"); k.textContent = label;
        const v = document.createElement("b"); v.textContent = fmt(value);
        r.appendChild(k); r.appendChild(v); vals.appendChild(r);
      }
      d.appendChild(nm); d.appendChild(vals);
      if (note) {
        const nt = document.createElement("div");
        nt.className = "dmg-note";
        nt.textContent = note;
        d.appendChild(nt);
      }
      grid.appendChild(d);
    }
    sec.appendChild(grid);
    box.appendChild(sec);
  }
}
function resetAll() {
  state.time = 0; state.loops = 0; state.totalDmg = 0; state.hits = 0; state.kills = 0; state.firstHitT = null;
  state.recent = []; state.idx = 0; state.cur = null; state.shake = 0; state.combo = 0; state.skills = freshSkills();
  state.orbs = freshOrbs();
  if (CFG.rotMode === "burst" || CFG.rotMode === "burst2") for (const key of ORB_KEYS) state.orbs[key] = ORB_MAX;   // 爆花循环：满能量开打
  if (CFG.rotMode === "custom" && CFG.customFullStart) for (const key of ORB_KEYS) state.orbs[key] = ORB_MAX;
  state.orbBoost = 0;
  state.allyDmg = 0; state.allyRecent = []; state.allyTimer = 0;
  state.queue = [];
  clearFx();
  state.boss.lvl = 1; state.boss.max = hpFor(); state.boss.hp = state.boss.max;
  state.boss.flash = 0; state.boss.dying = 0; state.boss.spawn = 0;
  popLayer.innerHTML = "";
  calc = computeAll();
  state.rot = buildRotation();
  buildRotStrip();
  updateSummary();
  updateRotModeBtn();
  updateCfgReadout();
  renderCustomEditor();
}
function currentSkillFamily() {
  if (CFG.rotMode === "custom") return CFG.customFamily || "normal";
  return CFG.rotMode === "condense" ? "condense" : (CFG.rotMode === "internal" || CFG.rotMode === "internal2" || CFG.rotMode === "internalHot") ? "internal" : (CFG.rotMode === "burst" || CFG.rotMode === "burst2") ? "burst" : "normal";
}
function updateSkillHud() {
  const sk = state.skills;
  if (!sk) return;
  const sp = sk.spike;
  const fam = currentSkillFamily();
  const isCond = fam === "condense";
  const isInternalFam = fam === "internal";
  skEl.spikeName.textContent = isCond ? "螺旋爆裂·凝聚" : isInternalFam ? "螺旋爆裂·内化" : "螺旋爆裂";
  skEl.spikeBox.style.setProperty("--c", isCond ? "#b48cff" : isInternalFam ? "#9be7ff" : "#ffd166");
  if (isCond) {
    // 螺旋爆裂·凝聚：独立技能，只能用 1 次，用完直接进 15s 冷却
    const cd = sk.cond.cd;
    setSweep(skEl.spikeSweep, cd > 0 ? cd / Math.max(1, CFG.condenseCd) * 360 : 0);
    skEl.spikeCd.textContent = cd > 0 ? (cd >= 10 ? Math.ceil(cd) : cd.toFixed(1)) : "";
    skEl.spikeCharges.textContent = cd > 0 ? "" : "1";
    skEl.spikeStat.textContent = cd > 0 ? "冷却 " + cd.toFixed(1) + "s" : "就绪 · 370%";
  } else {
    // 冷却池模型：P 为当前池值（0~13s），P ≤ 9.2 可安全施放；溢出（= 9.2s+）触发 15s 大冷却
    const P = sp.pool, wait = spikePoolWait(), locked = sp.lock > 0;
    setSweep(skEl.spikeSweep, locked ? 360 : clamp(P / COOL.spikePoolMax, 0, 1) * 360);
    skEl.spikeCd.textContent = wait > 0 ? wait.toFixed(1) : "";
    skEl.spikeCharges.textContent = "";
    skEl.spikeStat.textContent = locked
      ? "大冷却 " + sp.lock.toFixed(1) + "s"
      : "就绪 · 池 " + P.toFixed(1) + "/" + COOL.spikePoolMax + "s";
  }
  const al = sk.alch;
  const isBurst = fam === "burst";
  if (isBurst) {
    // 爆花循环：化学狂欢位改用「化学狂欢·爆花」（同技能位，冷却 6s，伤害按球数 S60~S63）
    const bu = sk.burst;
    skEl.alchIcon.src = "icons/alch.png";
    skEl.alchName.textContent = "化学狂欢·爆花";
    skEl.alchBox.style.setProperty("--c", "#ffb066");
    setSweep(skEl.alchSweep, bu.cd > 0 ? bu.cd / Math.max(1, COOL.burstCd) * 360 : 0);
    skEl.alchCd.textContent = bu.cd > 0 ? Math.ceil(bu.cd) + "s" : "";
    skEl.alchStat.textContent = bu.cd > 0 ? "冷却 " + bu.cd.toFixed(1) + "s" : "就绪";
  } else {
    skEl.alchIcon.src = "icons/alch.png";
    skEl.alchName.textContent = "化学狂欢";
    skEl.alchBox.style.setProperty("--c", "#b7f26a");
    setSweep(skEl.alchSweep, al.cd > 0 ? al.cd / COOL.alchCd * 360 : 0);
    skEl.alchCd.textContent = al.cd > 0 ? al.cd.toFixed(1) : "";
    skEl.alchStat.textContent = al.cd > 0 ? "冷却 " + al.cd.toFixed(1) + "s" : "就绪";
  }
  skEl.waterStat.textContent = "无冷却";
  const skHot = $("skHot");
  if (skHot) skHot.classList.toggle("hidden", CFG.rotMode !== "custom" && CFG.rotMode !== "internal2" && CFG.rotMode !== "internalHot");
  const skHotStat = $("skHotStat");
  if (skHotStat) skHotStat.textContent = "无冷却 · " + CFG.hotHits + "段";
  const nm = sk.nightmare;
  setSweep(skEl.nmSweep, nm.cd > 0 ? nm.cd / nightmareCd() * 360 : 0);
  skEl.nmCd.textContent = nm.cd > 0 ? (nm.cd >= 10 ? Math.ceil(nm.cd) : nm.cd.toFixed(1)) : "";
  skEl.nmStat.textContent = nm.cd > 0 ? "冷却 " + nm.cd.toFixed(1) + "s" : "就绪 · 需4球满";
  const gd = sk.golden;
  setSweep(skEl.goldenSweep, gd.cd > 0 ? gd.cd / COOL.goldenCd * 360 : 0);
  skEl.goldenCd.textContent = gd.cd > 0 ? (gd.cd >= 10 ? Math.ceil(gd.cd) : gd.cd.toFixed(1)) : "";
  skEl.goldenStat.textContent = gd.cd > 0 ? "冷却 " + gd.cd.toFixed(1) + "s" : "就绪 · 随合体";
  // 时间扭曲（开局一次，40s / 共享 6 次重置）
  const wp = sk.warp;
  const warpBox = $("skWarp");
  if (warpBox) warpBox.classList.toggle("off", !CFG.warpOn);
  if (skEl.warpSweep) {
    setSweep(skEl.warpSweep, wp.active > 0 ? wp.active / Math.max(1, CFG.warpDur) * 360 : (wp.cd > 0 ? wp.cd / Math.max(1, CFG.warpCd) * 360 : 0));
    skEl.warpCd.textContent = wp.active > 0 ? Math.ceil(wp.active) + "s" : "";
    skEl.warpStat.textContent = !CFG.warpOn ? "未启用"
      : (wp.active > 0 ? "生效 " + wp.active.toFixed(1) + "s · 余 " + wp.resets + " 次"
        : (wp.used ? "已结束" : "待触发"));
  }
  const skAlly = $("skAlly");
  if (skAlly) skAlly.classList.toggle("off", !CFG.ally.on);
  // 铳炮精灵武器实体化
  const eb = sk.emb;
  setSweep(skEl.embSweep, eb.cd > 0 ? eb.cd / Math.max(1, CFG.emb.cd) * 360 : 0);
  skEl.embCd.textContent = eb.cast > 0 ? eb.cast.toFixed(1) : (eb.active > 0 ? Math.ceil(eb.active) + "s" : "");
  skEl.embStat.textContent = !CFG.emb.on ? "未启用"
    : (eb.cast > 0 ? "施法 " + eb.cast.toFixed(1) + "s"
      : (eb.active > 0 ? "生效 " + eb.active.toFixed(0) + "s"
        : (eb.cd > 0 ? "冷却 " + (eb.cd / 60).toFixed(1) + "分" : "就绪")));
  $("skEmb").classList.toggle("off", !CFG.emb.on);
  // 催化协同（仅爆花循环显示）
  const skCat = $("skCat");
  if (skCat) skCat.classList.toggle("hidden", !isBurst);
  if (isBurst) {
    const ct = sk.cat;
    setSweep(skEl.catSweep, ct.cd > 0 ? ct.cd / Math.max(1, COOL.catCd) * 360 : 0);
    skEl.catCd.textContent = ct.cd > 0 ? Math.ceil(ct.cd) + "s" : "";
    skEl.catStat.textContent = ct.cd > 0 ? "冷却 " + ct.cd.toFixed(1) + "s" : "就绪";
  }
  // 圣歌·崩坏波动
  const wv = sk.wave;
  setSweep(skEl.waveSweep, wv.cd > 0 ? wv.cd / Math.max(1, CFG.ally.waveCd) * 360 : 0);
  skEl.waveCd.textContent = wv.cast > 0 ? wv.cast.toFixed(1) : (wv.active > 0 ? Math.ceil(wv.active) + "s" : "");
  skEl.waveStat.textContent = !CFG.ally.on ? "未启用"
    : (wv.cast > 0 ? "施法 " + wv.cast.toFixed(1) + "s"
      : (wv.active > 0 ? "生效 " + wv.active.toFixed(0) + "s"
        : (wv.cd > 0 ? "冷却 " + (wv.cd / 60).toFixed(1) + "分" : "就绪")));
  $("skWave").classList.toggle("off", !CFG.ally.on);
}

function uiTick() {
  const b = state.boss;
  el.lv.textContent = "雷内恩";
  el.hpText.textContent = fmt(Math.max(0, b.hp)) + " / " + fmt(b.max);
  el.hpFill.style.width = clamp(b.hp / b.max * 100, 0, 100) + "%";
  // 30 分钟倒计时（从战斗开始计时，归零后停在 00:00）
  const left = Math.max(0, 1800 - state.time);
  const mm = Math.floor(left / 60), ss = Math.floor(left % 60);
  el.battleTimer.textContent = String(mm).padStart(2, "0") + ":" + String(ss).padStart(2, "0");
  el.battleTimer.classList.toggle("urgent", left > 0 && left <= 60);
  let dmg5 = 0; for (const r of state.recent) dmg5 += r.d;
  for (const r of state.allyRecent) dmg5 += r.d;
  const span = Math.min(5, Math.max(0.5, state.time));
  el.dps.textContent = fmt(dmg5 / span);
  // 当前 DPS：从第一次攻击开始的全部伤害 ÷ 从第一次攻击起经过的时间
  const curSpan = state.firstHitT === null ? 0 : state.time - state.firstHitT;
  el.sumDpsNow.textContent = fmt(curSpan > 0 ? (state.totalDmg + state.allyDmg) / curSpan : 0);
  el.total.textContent = fmt(state.totalDmg + state.allyDmg);
  if (skEl.allyStat) {
    skEl.allyStat.textContent = CFG.ally.on
      ? fmt(CFG.ally.dps) + "/秒 · 音波" + CFG.ally.sound + " 魔法阵" + CFG.ally.circle + " · 威光" + (CFG.gaia * 100).toFixed(0) + "% 倒吊" + (calc ? (calc.hanged * 100).toFixed(0) : 0) + "%"
      : "未启用";
  }
  el.loop.textContent = state.loops;
  el.kill.textContent = state.kills;
  el.combo.textContent = (state.combo + 1) + "孔 +" + Math.round(CFG.combo[state.combo] * 100) + "%";
  const cur = state.cur;
  if (cur) {
    const s = cur.step;
    el.castName.textContent = SK[s.k].name + (s.variant ? " · " + s.variant : "");
    el.castName.style.color = SK[s.k].chip;
    el.castStep.textContent = (state.idx + 1) + " / " + state.rot.length;
    el.castFill.style.width = clamp(cur.t / s.cast * 100, 0, 100) + "%";
  } else {
    const nx = state.rot[state.idx];
    const rem = nx ? stepReadyIn(state.idx) : 0;
    if (state.running && nx && rem > 0) {
      el.castName.textContent = "等待冷却 · " + SK[nx.k].name + (nx.variant ? " · " + nx.variant : "");
      el.castName.style.color = "#ffb347";
      el.castStep.textContent = rem.toFixed(1) + "s";
    } else {
      el.castName.textContent = "—";
      el.castStep.textContent = "";
    }
    el.castFill.style.width = "0%";
  }
  for (let i = 0; i < state.chips.length; i++) {
    const c = state.chips[i];
    c.classList.toggle("cur", i === state.idx);
    c.classList.toggle("past", i < state.idx);
    const f = c.firstElementChild;
    f.style.width = (i === state.idx && cur) ? clamp(cur.t / cur.step.cast * 100, 0, 100) + "%" : "0%";
  }
  updateSkillHud();
  updateBuffHud();
  updateOrbHud();
}
const CFG_IDS = [
  "stFire","stWater","stWind","stEarth","ckAlch","ckFuse","ckSupport","perform","arcTalentEx","bossHp","bossProt","pierceLv","penHydra","penHydraPct","penCat","penBeast","penSword","penKart","ampLock","ampRabbit","bnEmb","bnFarm","bnTotem","bnDog","bnTasha","bnClass","bnVip","bnOil","bnDark","crBase","crSword","crTalent","crArcana","cdBase","cdSword","cdTalent","cdConflict","cdFarm","cdTotem","cdR7","cdPack","critMode","cb0","cb1","cb2","cb3","cb4","cb5" ,"idenWpBig","idenWp3a","idenWp3b","idenHtBig","idenHt3a","idenHt3b","idenFireBig","idenFire3a","idenFire3b","idenFireDur","idenRain","idenFireMastery","idenWaterMastery","idenEarthMastery","idenWindMastery","idenMagicCircleWp","idenMagicCircleHt","relicSpike","relicAlch","relicNightmare","runeWp","runeHt","runeFire","arcRuneSpike","arcRuneAlch","arcRuneNightmare","allyOn","allyPerform","allyDps","allySound","allyCircle","allyWave","allyPower","allyHanged","gaiaPower","allyWaveCast","allyWaveDur","allyWaveCd","allyWqCast","allyWqDur","embCast","embDur","embCd","warpToggle"
];
const cfgDom = {};
CFG_IDS.forEach(id => { cfgDom[id] = $(id); });
function readNum(id, def) { const v = parseFloat(cfgDom[id].value); return isFinite(v) ? v : def; }
function syncCfgFromUI() {
  CFG.stats.fire = readNum("stFire", 2733);
  CFG.stats.water = readNum("stWater", 2982);
  CFG.stats.wind = readNum("stWind", 2727);
  CFG.stats.earth = readNum("stEarth", 2737);
  CFG.alchWater = cfgDom.ckAlch.checked;
  CFG.fusion = cfgDom.ckFuse.checked;
  CFG.support = cfgDom.ckSupport.checked;
  CFG.perform = clamp(readNum("perform", 70), 0, 100) / 100;
  CFG.arcTalentEx = Math.max(0, readNum("arcTalentEx", 3)) / 100;
  CFG.ally.on = cfgDom.allyOn.checked;
  CFG.warpOn = !!cfgDom.warpToggle.checked;
  CFG.ally.performOn = cfgDom.allyPerform.checked;
  CFG.ally.dps = Math.max(0, readNum("allyDps", 200000));
  CFG.ally.sound = Math.max(0, readNum("allySound", 25));
  CFG.ally.circle = Math.max(0, readNum("allyCircle", 10));
  CFG.ally.wave = Math.max(0, readNum("allyWave", 40));
  CFG.ally.power = Math.max(0, readNum("allyPower", 15));
  CFG.ally.hanged = Math.max(0, readNum("allyHanged", 5)) / 100;
  CFG.gaia = Math.max(0, readNum("gaiaPower", 5)) / 100;
  CFG.ally.waveCast = Math.max(0, readNum("allyWaveCast", 1));
  CFG.ally.waveDur = Math.max(0, readNum("allyWaveDur", 15));
  CFG.ally.waveCd = Math.max(0, readNum("allyWaveCd", 180));
  CFG.ally.wqCast = Math.max(0, readNum("allyWqCast", 1));
  CFG.ally.wqDur = Math.max(0, readNum("allyWqDur", 10));
  CFG.emb.on = cfgDom.bnEmb.checked;
  CFG.emb.cast = Math.max(0, readNum("embCast", 3));
  CFG.emb.dur = Math.max(0, readNum("embDur", 78));
  CFG.emb.cd = Math.max(0, readNum("embCd", 720));
  CFG.bossHp = Math.max(1, readNum("bossHp", 1967880064));
  CFG.protect = readNum("bossProt", 295.1);
  CFG.pierceLv = clamp(Math.round(readNum("pierceLv", 9)), 0, 11);
  CFG.pierceResist = 2;
  CFG.hydraPct = clamp(readNum("penHydraPct", 11), 0, 100) / 100;
  CFG.pen.hydra = readNum("penHydra", 41);
  CFG.pen.cat = readNum("penCat", 15);
  CFG.pen.beast = readNum("penBeast", 10);
  CFG.pen.sword = readNum("penSword", 15);
  CFG.pen.kart = readNum("penKart", 3);
  CFG.ampLock = readNum("ampLock", 61) / 100;
  CFG.ampRabbit = readNum("ampRabbit", 15) / 100;
  const b = CFG.bonus, cr = CFG.crit, cd = CFG.critDmg;
  b.swordTalent = true; b.embTalent = cfgDom.bnEmb.checked;
  b.farm = readNum("bnFarm", 5) / 100; b.totem = readNum("bnTotem", 4) / 100;
  b.performEx = CFG.ally.performOn ? CFG.perform * 0.10 : 0; b.dog = readNum("bnDog", 3) / 100;
  b.tasha = readNum("bnTasha", 1) / 100; b.fourFire = 0.08;
  b.classDmg = readNum("bnClass", 112) / 100; b.vip = readNum("bnVip", 1) / 100;
  b.oil = readNum("bnOil", 3) / 100; b.darkErg = readNum("bnDark", 6) / 100;
  cr.base = readNum("crBase", 30) / 100; cr.sword = readNum("crSword", 5) / 100;
  cr.talent = readNum("crTalent", 7.5) / 100; cr.arcana = readNum("crArcana", 12) / 100;
  cd.base = readNum("cdBase", 250) / 100; cd.sword = readNum("cdSword", 15) / 100;
  cd.talent = readNum("cdTalent", 10) / 100; cd.conflict = readNum("cdConflict", 7) / 100;
  cd.farm = readNum("cdFarm", 15) / 100; cd.totem = readNum("cdTotem", 5) / 100;
  cd.r7 = readNum("cdR7", 89) / 100; cd.pack = readNum("cdPack", 5) / 100;
  CFG.critMode = cfgDom.critMode.value || "random";
  CFG.combo = [0, 1, 2, 3, 4, 5].map(k => clamp(readNum("cb" + k, 0), 0, 500) / 100);
  const idn = CFG.iden;
  idn.wpBig = readNum("idenWpBig", 25); idn.wp3a = readNum("idenWp3a", 3); idn.wp3b = readNum("idenWp3b", 3);
  idn.htBig = readNum("idenHtBig", 25); idn.ht3a = readNum("idenHt3a", 0); idn.ht3b = readNum("idenHt3b", 0);
  idn.fireBig = readNum("idenFireBig", 10); idn.fire3a = readNum("idenFire3a", 0); idn.fire3b = readNum("idenFire3b", 0);
  idn.fireDur = readNum("idenFireDur", 15); idn.rain = readNum("idenRain", 25);
  idn.fireMastery = readNum("idenFireMastery", 20); idn.waterMastery = readNum("idenWaterMastery", 20); idn.earthMastery = readNum("idenEarthMastery", 0); idn.windMastery = readNum("idenWindMastery", 20);
  idn.waterMystic = 0.10; idn.fireMystic = 0.10; idn.earthMystic = 0.10; idn.windMystic = 0.10;
  idn.cannonEff = 0.30;
  idn.magicCircleWp = readNum("idenMagicCircleWp", 9) / 100; idn.magicCircleHt = readNum("idenMagicCircleHt", 10) / 100;
  CFG.relic.spike = readNum("relicSpike", 10); CFG.relic.alch = readNum("relicAlch", 10); CFG.relic.nightmare = readNum("relicNightmare", 10);
  CFG.rune.wp = readNum("runeWp", 100); CFG.rune.ht = readNum("runeHt", 100); CFG.rune.fire = readNum("runeFire", 60);
  CFG.arcRune.spike = readNum("arcRuneSpike", 30); CFG.arcRune.alch = readNum("arcRuneAlch", 0); CFG.arcRune.nightmare = readNum("arcRuneNightmare", 0);
}
function onCfgChange() { syncCfgFromUI(); resetAll(); uiTick(); }
/* 预设参数：来自「炼金计算器2026-12-13.xlsx › 水炮页」的实战 build */
const PRESETS = {
  real: {
    label: "实战预设",
    vals: {
      stFire: 2783, stWater: 3032, stWind: 2777, stEarth: 2787,
      perform: 95, pierceLv: 10,
      bnEmb: false, cdPack: 5, bnDog: 3, gaiaPower: 5,
      runeWp: 100, runeHt: 100, runeFire: 60,
      allyOn: false, allyPerform: false, warpToggle: false,
      allySound: 25, allyCircle: 10, allyWave: 40, allyPower: 15, allyHanged: 5, allyDps: 200000,
    },
  },
  generic: {
    label: "通用默认",
    vals: {
      stFire: 2733, stWater: 2982, stWind: 2727, stEarth: 2737,
      perform: 70, pierceLv: 9,
      bnEmb: false, cdPack: 5, bnDog: 3, gaiaPower: 5,
      runeWp: 100, runeHt: 100, runeFire: 60,
      allyOn: false, allyPerform: false, warpToggle: false,
      allySound: 25, allyCircle: 10, allyWave: 40, allyPower: 15, allyHanged: 5, allyDps: 200000,
    },
  },
};
/* 页面参数初始默认值：切换预设时先整体恢复默认，避免上一次的改动残留 */
const CFG_DEFAULTS = {
  stFire: "2733", stWater: "2982", stWind: "2727", stEarth: "2737", ckAlch: true, ckFuse: true,
  ckSupport: true, perform: "70", arcTalentEx: "3", bossHp: "1967880064", bossProt: "295.1", pierceLv: "9",
  penHydra: "41", penHydraPct: "11", penCat: "15", penBeast: "10", penSword: "15", penKart: "3",
  ampLock: "61", ampRabbit: "15", bnEmb: false, bnFarm: "5", bnTotem: "4", bnDog: "3",
  bnTasha: "1", bnClass: "112", bnVip: "1", bnOil: "3", bnDark: "6", crBase: "30",
  crSword: "5", crTalent: "7.5", crArcana: "12", cdBase: "250", cdSword: "15", cdTalent: "10",
  cdConflict: "7", cdFarm: "15", cdTotem: "5", cdR7: "89", cdPack: "5", critMode: "random",
  cb0: "0", cb1: "10", cb2: "22", cb3: "37", cb4: "57", cb5: "87",
  idenWpBig: "25", idenWp3a: "3", idenWp3b: "3", idenHtBig: "25", idenHt3a: "0", idenHt3b: "0",
  idenFireBig: "10", idenFire3a: "0", idenFire3b: "0", idenFireDur: "15", idenRain: "25", idenFireMastery: "20",
  idenWaterMastery: "20", idenEarthMastery: "0", idenWindMastery: "20", idenMagicCircleWp: "9", idenMagicCircleHt: "10", relicSpike: "10", relicAlch: "10",
  relicNightmare: "10", runeWp: "100", runeHt: "100", runeFire: "60", arcRuneSpike: "30", arcRuneAlch: "0",
  arcRuneNightmare: "0", allyOn: false, allyPerform: false, allyDps: "200000", allySound: "25", allyCircle: "10",
  allyWave: "40", allyPower: "15", allyHanged: "5", gaiaPower: "5", allyWaveCast: "1", allyWaveDur: "15",
  allyWaveCd: "180", allyWqCast: "1", allyWqDur: "10", embCast: "3", embDur: "78", embCd: "720",
  warpToggle: false, waterCharge: "0.67", waterRecover: "0.10", spikeCost: "3.8", spikePoolMax: "13",
};
function applyPreset(name) {
  const p = PRESETS[name];
  if (!p) return;
  // 先把全部页面参数恢复到初始默认，再应用该预设覆盖项（避免残留上一次手动修改）
  for (const k in CFG_DEFAULTS) {
    const node = cfgDom[k] || $(k);
    if (!node) continue;
    const v = CFG_DEFAULTS[k];
    if (typeof v === "boolean") node.checked = v;
    else node.value = v;
  }
  for (const k in p.vals) {
    const node = cfgDom[k] || $(k);
    if (!node) continue;
    const v = p.vals[k];
    if (typeof v === "boolean") node.checked = v;
    else node.value = v;
  }
  // 动作时间 / 冷却池控制栏同样恢复默认并同步到 CFG（这些控件有独立监听，不走 syncCfgFromUI）
  CFG.waterCharge = clamp(parseFloat(($("waterCharge") || {}).value) || 0.67, 0.01, 3);
  CFG.waterRecover = clamp(parseFloat(($("waterRecover") || {}).value) || 0.10, 0.01, 3);
  COOL.spikeCost = clamp(parseFloat(($("spikeCost") || {}).value) || 3.8, 0.1, 10);
  COOL.spikePoolMax = clamp(parseFloat(($("spikePoolMax") || {}).value) || 13, 1, 30);
  onCfgChange();
}
CFG_IDS.forEach(id => { if (cfgDom[id]) cfgDom[id].addEventListener("change", onCfgChange); });
/* events + init */
el.pauseBtn.addEventListener("click", () => {
  // 自建模式：还没编排任何技能时不允许开打（统一用主「开始战斗」按钮，不再有独立按钮）
  if (!state.running && CFG.rotMode === "custom" && !CFG.customSteps.length) {
    popup(HERO_X + 22, GROUND_Y - 100, "先添加技能", "#ffd166", 16);
    if (el.pauseBtn) el.pauseBtn.textContent = "开始战斗";
    return;
  }
  state.running = !state.running;
  el.pauseBtn.textContent = state.running ? "暂停" : "开始战斗";
});
qsa(".spd").forEach(btn => {
  btn.addEventListener("click", () => {
    state.speed = Number(btn.dataset.spd);
    qsa(".spd").forEach(x => x.classList.toggle("active", x === btn));
  });
});
el.waterCharge.addEventListener("change", () => {
  let v = parseFloat(el.waterCharge.value); if (!isFinite(v)) v = 0.67;
  v = clamp(Math.round(v * 100) / 100, 0.01, 3);
  CFG.waterCharge = v; el.waterCharge.value = v.toFixed(2); resetAll();
});
el.waterRecover.addEventListener("change", () => {
  let v = parseFloat(el.waterRecover.value); if (!isFinite(v)) v = 0.10;
  v = clamp(Math.round(v * 100) / 100, 0.01, 3);
  CFG.waterRecover = v; el.waterRecover.value = v.toFixed(2); resetAll();
});
if (el.spikeCost) el.spikeCost.addEventListener("change", () => {
  let v = parseFloat(el.spikeCost.value); if (!isFinite(v)) v = 3.8;
  v = clamp(Math.round(v * 10) / 10, 0.1, 10);
  COOL.spikeCost = v; el.spikeCost.value = v.toFixed(1); resetAll();
});
if (el.spikePoolMax) el.spikePoolMax.addEventListener("change", () => {
  let v = parseFloat(el.spikePoolMax.value); if (!isFinite(v)) v = 13;
  v = clamp(Math.round(v * 10) / 10, 1, 30);
  COOL.spikePoolMax = v; el.spikePoolMax.value = v.toFixed(1); resetAll();
});
el.resetBtn.addEventListener("click", resetAll);
const presetReal = $("presetReal");
const presetGeneric = $("presetGeneric");
if (presetReal) presetReal.addEventListener("click", () => applyPreset("real"));
if (presetGeneric) presetGeneric.addEventListener("click", () => applyPreset("generic"));
/* 循环模式：平行按钮，直接点选 */
function setRotMode(mode) {
  if (!ROT_MODES.includes(mode)) return;
  CFG.rotMode = mode;
  resetAll();
  // 所有循环统一：切模式后停手，需手动点「开始战斗」才开打
  state.running = false;
  if (el.pauseBtn) el.pauseBtn.textContent = "开始战斗";
  if (mode === "custom" && el.customEditor) el.customEditor.classList.remove("hidden");
}
if (el.rotModeGroup) {
  const btns = el.rotModeGroup.querySelectorAll ? el.rotModeGroup.querySelectorAll(".mode-btn") : [];
  for (const b of btns) {
    b.addEventListener("click", () => setRotMode(b.getAttribute("data-rot")));
  }
}
/* 自建循环：体系切换 / 清空 / 开局满能量（开始·暂停统一走主控制栏的 pauseBtn） */
const customFamilySel = $("customFamilySel");
if (customFamilySel) {
  customFamilySel.addEventListener("change", () => {
    CFG.customFamily = customFamilySel.value;
    CFG.customSteps = [];      // 换体系 → 清空已编排（技能池不同，不能混搭）
    customSel = -1;
    renderCustomEditor();
    resetAll();
  });
}
if (el.customClear) el.customClear.addEventListener("click", () => {
  CFG.customSteps = [];
  customSel = -1;
  renderCustomEditor();
  resetAll();
});
if (el.customFullStart) el.customFullStart.addEventListener("change", () => {
  CFG.customFullStart = el.customFullStart.checked;
  resetAll();
});
if (el.customWaitMax) {
  const applyWaitMax = () => {
    const v = parseFloat(el.customWaitMax.value);
    CFG.customWaitMax = isFinite(v) ? clamp(v, 0, 30) : 3;
    resetAll();
  };
  el.customWaitMax.addEventListener("change", applyWaitMax);
}
qsa(".detail-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const pnl = btn.closest(".panel");
    const on = pnl.classList.toggle("show-detail");
    btn.textContent = on ? "收起" : "详情";
  });
});
if (!sfx) window.addEventListener("keydown", e => {
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
  if (e.code === "Space") { e.preventDefault(); el.pauseBtn.click(); }
  else if (e.key === "1" || e.key === "2" || e.key === "4" || e.key === "8") {
    state.speed = Number(e.key);
    qsa(".spd").forEach(x => x.classList.toggle("active", Number(x.dataset.spd) === state.speed));
  }
});
/* init */
const dbgRot = new URLSearchParams(location.search).get("rot");
if (dbgRot === "condense") CFG.rotMode = "condense";
if (dbgRot === "burst") CFG.rotMode = "burst";
if (dbgRot === "burst2") CFG.rotMode = "burst2";
if (dbgRot === "internal") CFG.rotMode = "internal";
if (dbgRot === "internal2") CFG.rotMode = "internal2";
if (dbgRot === "internalHot") CFG.rotMode = "internalHot";
if (dbgRot === "custom") { CFG.rotMode = "custom"; state.running = false; }
syncCfgFromUI();
if (sfx && window.__dualInit) {
  const di = window.__dualInit;
  if (di.rotMode) CFG.rotMode = di.rotMode;
  if (di.customFamily) CFG.customFamily = di.customFamily;
  CFG.customSteps = (di.customSteps || []).map(g => Object.assign({}, g));
  CFG.customFullStart = !!di.customFullStart;
  if (typeof di.customWaitMax === "number") CFG.customWaitMax = di.customWaitMax;
  if (CFG.rotMode === "custom") state.running = false;
}
state.orbs = freshOrbs();
if (CFG.rotMode === "burst" || CFG.rotMode === "burst2") for (const key of ORB_KEYS) state.orbs[key] = ORB_MAX;
state.skills = freshSkills();
state.boss.lvl = 1; state.boss.max = hpFor(); state.boss.hp = state.boss.max;
calc = computeAll();
state.rot = buildRotation();
buildRotStrip(); updateSummary(); updateRotModeBtn(); updateCfgReadout(); renderCustomEditor(); uiTick();
if (el.pauseBtn) el.pauseBtn.textContent = state.running ? "暂停" : "开始战斗";
const dbgT = parseFloat(new URLSearchParams(location.search).get("t") || "0");
if (dbgT > 0) { state.running = true; for (let i = 0; i < dbgT * 60; i++) update(1 / 60); state.running = false; if (el.pauseBtn) el.pauseBtn.textContent = "开始战斗"; }
requestAnimationFrame(frame);
/* === probe inject === */
simInstances[sfx] = {
  get calc() { return calc; },
  get CFG() { return CFG; },
  get state() { return state; },
  get systems() { return buildPreviewSystems(); },
  get summary() {
    return {
      dmg: el.sumDmg.textContent, dps: el.sumDps.textContent,
      dps20: el.sumDps20.textContent, dps10: el.sumDps10.textContent,
      dpsKill: el.sumDpsKill.textContent, dpsKillLabel: el.sumDpsKillLabel.textContent,
    };
  },
  resetAll,
};
}

bootSim("");

/* 中间「技能伤害提升率对比」：第二套相对第一套 */
const fmtCmp = v => Math.round(v).toLocaleString("en-US");
const numCmp = t => { const n = parseFloat(String(t || "").replace(/,/g, "")); return isFinite(n) ? n : 0; };
const pctCmp = (a, b) => (a > 0 && b > 0) ? ((b / a - 1) * 100) : null;
function pctTag(p) {
  if (p === null) return '<b class="cmp-flat">—</b>';
  const cls = p > 0.005 ? "cmp-up" : p < -0.005 ? "cmp-down" : "cmp-flat";
  return '<b class="' + cls + '">' + (p > 0 ? "+" : "") + p.toFixed(2) + "%</b>";
}
function refreshCompare() {
  const box = document.getElementById("compareBody");
  const col = document.getElementById("compareCol");
  if (!box || !col || !col.getAttribute || col.getAttribute("data-compare") !== "1") return;
  const A = simInstances[""], B = simInstances["_2"];
  if (!A || !B) return;
  const sumRows = [
    ["30分理论 DPS", "dps"], ["20分理论 DPS", "dps20"], ["10分理论 DPS", "dps10"],
    ["击杀时 DPS", "dpsKill"], ["单轮总伤（期望）", "dmg"]
  ];
  let html = '<div class="cmp-sec"><div class="cmp-title">总 DPS 提升率</div>';
  for (const [label, key] of sumRows) {
    const a = numCmp(A.summary[key]), b = numCmp(B.summary[key]);
    html += '<div class="cmp-sum-row"><span>' + label + '</span>'
      + '<span class="cmp-mini">' + fmtCmp(a) + ' → ' + fmtCmp(b) + '</span>'
      + pctTag(pctCmp(a, b)) + '</div>';
  }
  const ca = A.calc.C17, cb = B.calc.C17;
  html += '<div class="cmp-sum-row"><span>平均四维 C17</span>'
    + '<span class="cmp-mini">' + ca.toFixed(1) + ' → ' + cb.toFixed(1) + '</span>'
    + pctTag(pctCmp(ca, cb)) + '</div></div>';
  const sA = A.systems, sB = B.systems;
  for (let i = 0; i < sA.length; i++) {
    const sysA = sA[i], sysB = sB[i];
    html += '<div class="cmp-sec"><div class="cmp-title" style="--sys:' + sysA.color + '">'
      + sysA.name + '体系 · 技能伤害提升率</div>';
    for (let j = 0; j < sysA.items.length; j++) {
      const itA = sysA.items[j], itB = sysB.items[j];
      const p = pctCmp(itA[1], itB[1]);
      html += '<div class="cmp-row"><div class="cmp-row-top"><span>' + itA[0]
        + '</span>' + pctTag(p) + '</div><div class="cmp-row-vals">'
        + fmtCmp(itA[1]) + ' → ' + fmtCmp(itB[1]) + '</div></div>';
    }
    html += '</div>';
  }
  box.innerHTML = html;
}
let cmpTimer = null;
window.__refreshCompare = () => {
  if (cmpTimer) clearTimeout(cmpTimer);
  cmpTimer = setTimeout(() => { cmpTimer = null; refreshCompare(); }, 30);
};
refreshCompare();

/* 双窗缩放：适配窗口 / 100% 原尺寸 */
function setDualZoom(mode) {
  const wrap = document.getElementById("dualWrap");
  if (!wrap) return;
  const base = 2392;
  const z = mode === "fit" ? Math.min(1, Math.max(0.4, (window.innerWidth - 28) / base)) : 1;
  wrap.style.zoom = String(z);
  document.querySelectorAll(".zoom-btn").forEach(b => b.classList.toggle("active", b.dataset.zoom === mode));
}
window.setDualZoom = setDualZoom;
document.querySelectorAll(".zoom-btn").forEach(b => {
  b.addEventListener("click", () => setDualZoom(b.dataset.zoom));
});

/* 对比功能：默认关闭（仅单窗口）；点击右上角按钮后懒创建第二套窗口、中间对比栏与缩放工具条 */
let compareOn = false;
function setCompare(on) {
  compareOn = !!on;
  document.body.classList.toggle("compare-on", compareOn);
  const wrap = document.getElementById("dualWrap");
  const btn = document.getElementById("compareToggle");
  if (btn) btn.textContent = compareOn ? "✕ 关闭对比" : "⇄ 开启对比";
  if (compareOn) {
    let app2 = document.getElementById("app2");
    if (!app2) {
      // 第二套懒创建时同步第一套当前循环模式与自建编排（其余输入值由 cloneSecondApp 同步）
      const A = simInstances[""];
      if (A) {
        window.__dualInit = {
          rotMode: A.CFG.rotMode,
          customFamily: A.CFG.customFamily,
          customSteps: JSON.parse(JSON.stringify(A.CFG.customSteps || [])),
          customFullStart: !!A.CFG.customFullStart,
          customWaitMax: A.CFG.customWaitMax,
        };
      }
      cloneSecondApp();
      app2 = document.getElementById("app2");
      if (app2 && app2.getAttribute && app2.getAttribute("data-dual") === "1") bootSim("_2");
    }
    setDualZoom("fit");
    refreshCompare();
  } else if (wrap) {
    wrap.style.zoom = "";
  }
}
const compareToggle = document.getElementById("compareToggle");
if (compareToggle) compareToggle.addEventListener("click", () => setCompare(!compareOn));
window.setCompare = setCompare;
})();
