"use strict";

const ReefFish = (() => {
  const MAX_LEVEL = 20;
  const SIZE_STEP = 7;
  const FIRST_SIZE = 20;
  const silhouetteScale = [1, 1.01543, 1.14502, 1.16336, 1.18136, 1.52922, 1.55052, 1.69158, 1.71502, 1.86983, 2.29422, 2.32632, 2.35851, 2.55701, 2.79983, 3.12596, 3.90537, 3.99224, 4.04765, 4.52721];
  let sizeCache;
  const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
  const imagePath = (family, number) => `assets/specimens/${family}-${String(number).padStart(2, "0")}.webp`;

  const starterTraits = [
    { name: "朱红狮子鱼", perk: "冲刺冷却缩短 20%", color: "#f39876", dash: .8 },
    { name: "橘带小丑鱼", perk: "吞食得分增加 15%", color: "#ffb57a", reward: 1.15 },
    { name: "靛蓝刺尾鱼", perk: "游速提高 12%", color: "#94baff", speed: 1.12 },
    { name: "柠黄蝶鱼", perk: "开局多一颗心", color: "#f4d880", life: 4 },
    { name: "青瓷隆头鱼", perk: "成长经验增加 15%", color: "#9cdcc1", xp: 1.15 },
    { name: "金线天竺鲷", perk: "连击窗口延长 1 秒", color: "#e8c77a", combo: 1 },
    { name: "紫背拟雀鲷", perk: "冲刺距离增加 25%", color: "#c0a2ed", dashDuration: 1.25 },
    { name: "黑鞍马面鲀", perk: "开局带一层护盾", color: "#e7d1b4", shield: 1 },
    { name: "铜斑石斑鱼", perk: "捕食范围增加 15%", color: "#e6ac87", bite: .15 },
    { name: "银翼鲹", perk: "游速提高 6% · 得分增加 8%", color: "#bfd4dd", speed: 1.06, reward: 1.08 },
  ];

  const starters = starterTraits.map((fish, index) => ({
    speed: 1, reward: 1, dash: 1, xp: 1, life: 3, combo: 0, shield: 0, bite: 0, dashDuration: 1,
    ...fish, sprite: imagePath("starter", index + 1),
  }));

  const species = [
    ["银纹沙丁", "#a8cbd4"], ["蓝眼雀鲷", "#8eb9dc"], ["金尾拟花鮨", "#edb973"], ["珊瑚天竺鲷", "#e8927b"],
    ["斑带石鲈", "#ddc786"], ["赤鳍羊鱼", "#da9a83"], ["薄荷鹦嘴鱼", "#81c3a9"], ["黄带笛鲷", "#e8bf68"],
    ["墨纹刺尾鱼", "#84b3ae"], ["青点石斑鱼", "#90b59c"], ["红鳍金枪鱼", "#9caec2"], ["赭背石首鱼", "#c39c75"],
    ["斑点扳机鱼", "#d3ca94"], ["铜纹岩鱼", "#c79575"], ["蓝肩牛鲹", "#8aaec8"], ["赤斑珊瑚鳟", "#cd8776"],
    ["灰背礁鲨", "#a3b8be"], ["夜纹虎鲨", "#82a4a4"], ["金眸龙趸", "#ccb682"], ["深蓝巨齿鲨", "#94a6bd"],
  ];

  const tierSize = (level) => FIRST_SIZE + (level - 1) * SIZE_STEP;
  const preyXP = (level) => 12 + (level - 1) * 3;
  const wild = species.map(([name, color], index) => {
    const level = index + 1;
    return { level, name, color, size: tierSize(level), xp: preyXP(level), speed: 34 + index * 3.3, sprite: imagePath("wild", level) };
  });

  const playerSize = (player) => tierSize(player.level) + SIZE_STEP * .5 + player.up.size;
  const huntingLevel = (player) => clamp(Math.floor((playerSize(player) - FIRST_SIZE) / SIZE_STEP) + 1 + player.up.edible, 1, MAX_LEVEL);
  function feedingRelation(player, enemy) {
    const limit = huntingLevel(player);
    if (enemy.tier <= limit) return "prey";
    return enemy.tier === limit + 1 ? "neutral" : "danger";
  }
  const canEat = (player, enemy) => feedingRelation(player, enemy) === "prey";
  const xpNeeded = (player) => Math.round(preyXP(player.level) * (3.6 + (player.level - 1) * .61));
  const mealXP = (playerLevel, prey) => Math.max(2, Math.round(prey.xp * Math.max(.28, 1 - Math.max(0, playerLevel - prey.level - 2) * .1)));
  const fishCapacity = (area, seats, level) => clamp(Math.round(area / 85000), 6, 9) + (seats > 1 ? 2 : 0) - Math.floor((level - 1) / 8);
  const preyReserve = (population) => Math.max(1, Math.round(population * .20));

  function fishWidth(size, viewportWidth, viewportHeight) {
    const last = MAX_LEVEL - 1;
    if (!sizeCache || sizeCache.viewportWidth !== viewportWidth || sizeCache.viewportHeight !== viewportHeight) {
      const minimum = Math.min(48, viewportWidth * .094, viewportHeight * .095);
      const maximum = Math.min(314, viewportWidth * .47, viewportHeight * .49);
      const stretch = maximum / (minimum * silhouetteScale[last]);
      const lengths = silhouetteScale.map((factor, index) => minimum * factor * stretch ** Math.sqrt(index / last));
      sizeCache = { viewportWidth, viewportHeight, lengths };
    }
    const position = Math.max(0, (size - FIRST_SIZE) / SIZE_STEP);
    const lengths = sizeCache.lengths;
    if (position >= last) return lengths[last] * (1 + .22 * (1 - Math.exp(-(position / last - 1) * 3.5)));
    const start = Math.floor(position);
    return lengths[start] + (lengths[start + 1] - lengths[start]) * (position - start);
  }

  function chooseTier(huntLevel, preyCount, population, pressure = false, random = Math.random, largeAvailable = true) {
    const regularMax = MAX_LEVEL - 1;
    const safeMax = Math.min(regularMax, huntLevel);
    const supplyLow = preyCount < preyReserve(population);
    let tier;
    if (supplyLow || safeMax === regularMax || random() < (pressure ? .16 : .29)) {
      const bottom = Math.max(1, Math.floor(safeMax * .48));
      tier = bottom + Math.floor(random() * (safeMax - bottom + 1));
    } else {
      tier = Math.min(regularMax, safeMax + 1 + Math.floor(random() ** 1.3 * (pressure ? 6 : 4)));
    }
    if (tier >= 13 && !largeAvailable) return 7 + Math.floor(random() * 6);
    return tier;
  }

  return { MAX_LEVEL, SIZE_STEP, starters, wild, playerSize, huntingLevel, canEat, feedingRelation, xpNeeded, mealXP, fishCapacity, preyReserve, fishWidth, chooseTier };
})();

if (typeof module !== "undefined" && module.exports) module.exports = ReefFish;
