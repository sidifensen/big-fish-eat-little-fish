"use strict";

const assert = require("node:assert/strict");
const rules = require("../catalog");
const parameters = new Map(process.argv.slice(2).map((entry) => entry.split("=")));
const trials = Number(parameters.get("--trials") || 300);
const seed = Number(parameters.get("--seed") || 3119);
assert(Number.isInteger(trials) && trials >= 1 && trials <= 10000);
assert(Number.isInteger(seed));

function randomSequence(initial) {
  let state = initial >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function fishPlayer(level, size = 0, edible = 0) {
  return { level, xp: 0, up: { size, edible } };
}

function checkRules() {
  assert.equal(rules.starters.length, 10);
  assert.equal(rules.wild.length, 20);
  assert.equal(new Set([...rules.starters, ...rules.wild].map((fish) => fish.sprite)).size, 30);
  assert.equal(rules.xpNeeded(fishPlayer(1)), 43);
  assert.equal(rules.wild[0].xp, 12);
  assert.equal(rules.mealXP(1, rules.wild[0]), 12);
  assert(rules.mealXP(19, rules.wild[0]) < 5);
  assert.equal(rules.fishCapacity(1440 * 810, 1, 1), 9);
  assert.equal(rules.fishCapacity(1440 * 810, 2, 19), 9);
  assert.equal(rules.fishCapacity(320 * 568, 1, 20), 4);
  const viewports = [[320, 568], [375, 812], [760, 330], [1440, 810], [1920, 1080]];
  for (const [width, height] of viewports) {
    let lastWildWidth = 0;
    let lastPlayerWidth = 0;
    for (const fish of rules.wild) {
      const player = fishPlayer(fish.level);
      const wildWidth = rules.fishWidth(fish.size, width, height);
      const playerWidth = rules.fishWidth(rules.playerSize(player), width, height);
      assert(wildWidth > lastWildWidth && playerWidth > lastPlayerWidth && playerWidth > wildWidth);
      lastWildWidth = wildWidth;
      lastPlayerWidth = playerWidth;
      for (const enemy of rules.wild) {
        const tier = enemy.level;
        for (const bonus of [0, 1, 2]) {
          const buffed = fishPlayer(fish.level, bonus * rules.SIZE_STEP, bonus);
          const limit = Math.min(20, fish.level + bonus * 2);
          const expected = tier <= limit ? "prey" : tier === limit + 1 ? "neutral" : "danger";
          assert.equal(rules.feedingRelation(buffed, { tier }), expected);
          assert.equal(rules.canEat(buffed, { tier }), expected === "prey");
        }
      }
    }
  }
  const random = randomSequence(seed);
  for (let level = 1; level <= 20; level++) {
    for (let sample = 0; sample < 300; sample++) {
      const starving = rules.chooseTier(level, 0, 18, true, random);
      assert(starving >= 1 && starving <= level);
      const regular = rules.chooseTier(level, 15, 18, false, random);
      assert(regular >= 1 && regular <= 19);
      const limited = rules.chooseTier(level, 3, 9, false, random, false);
      assert(limited < 13);
    }
  }
}

function simulate(random, secondsPerMeal, growthMultiplier) {
  const player = fishPlayer(1);
  let meals = 0;
  let timedLevel = 1;
  while (player.level < rules.MAX_LEVEL) {
    const tier = rules.chooseTier(rules.huntingLevel(player), 0, 9, false, random);
    player.xp += rules.mealXP(player.level, rules.wild[tier - 1]) * growthMultiplier;
    meals++;
    while (player.level < rules.MAX_LEVEL && player.xp >= rules.xpNeeded(player)) {
      player.xp -= rules.xpNeeded(player);
      player.level++;
    }
    if (meals * secondsPerMeal <= 120) timedLevel = player.level;
    assert(meals < 650);
  }
  return { meals, seconds: Number((meals * secondsPerMeal).toFixed(2)), timedLevel };
}

function summarize(values) {
  const ordered = [...values].sort((left, right) => left - right);
  const quantile = (fraction) => ordered[Math.round((ordered.length - 1) * fraction)];
  return { p10: quantile(.1), p50: quantile(.5), p90: quantile(.9) };
}

checkRules();
const scenarios = [
  { name: "谨慎游动", secondsPerMeal: 5.5, growth: 1 },
  { name: "持续捕食", secondsPerMeal: 3, growth: 1 },
  { name: "熟练追逐", secondsPerMeal: 1.8, growth: 1 },
  { name: "成长天赋", secondsPerMeal: 3, growth: 1.15 },
];
if (parameters.has("--interval")) {
  const interval = Number(parameters.get("--interval"));
  assert(Number.isFinite(interval) && interval > 0);
  scenarios.push({ name: "指定节奏", secondsPerMeal: interval, growth: 1 });
}

const results = scenarios.map(({ name, secondsPerMeal, growth }) => {
  const samples = Array.from({ length: trials }, (_, index) => simulate(randomSequence(seed + index), secondsPerMeal, growth));
  return { name, secondsPerMeal, growth, mealsToLevel20: summarize(samples.map((sample) => sample.meals)), secondsToLevel20: summarize(samples.map((sample) => sample.seconds)), levelAt120s: summarize(samples.map((sample) => sample.timedLevel)) };
});
assert(results[1].mealsToLevel20.p50 >= 190 && results[1].mealsToLevel20.p50 <= 330);
assert(results[0].levelAt120s.p50 < results[1].levelAt120s.p50);
assert(results[1].levelAt120s.p50 < results[2].levelAt120s.p50);
assert(results[3].mealsToLevel20.p50 < results[1].mealsToLevel20.p50);
if (parameters.has("--json")) console.log(JSON.stringify({ seed, trials, results }, null, 2));
else {
  console.log(`每种节奏 ${trials} 次模拟，随机种子 ${seed}。模型按固定间隔获得一条随机可食鱼，假定大鱼席位空闲；实战另受补鱼冷却、走位、伤害及道具影响。`);
  for (const result of results) console.log(`${result.name}（每 ${result.secondsPerMeal} 秒一口）在 120 秒达到 ${result.levelAt120s.p50} 级，满级需要 ${result.mealsToLevel20.p50} 口。满级时长 P10/P50/P90 为 ${Object.values(result.secondsToLevel20).join(" / ")} 秒。`);
}
