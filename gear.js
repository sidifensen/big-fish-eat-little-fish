const ReefGear = (() => {
  const items = [
    { id: "bare", name: "轻装", description: "按鱼种原有的速度、生命和冲刺时间游动。", fit() {} },
    { id: "jet", name: "喷流尾鳍", description: "冲刺冷却缩短 24%，游速降低 6%。", fit(player) { player.up.dash *= .76; player.up.speed -= .06; } },
    { id: "shell", name: "藤壶护甲", description: "多一条生命，游速降低 9%。", fit(player) { player.maxLives++; player.lives++; player.up.speed -= .09; } },
    { id: "lure", name: "夜光饵灯", description: "连击窗口延长 1.4 秒，捕食得分增加 12%，冲刺冷却延长 22%。", fit(player) { player.up.combo += 1.4; player.up.reward += .12; player.up.dash *= 1.22; } },
  ];
  const byId = new Map(items.map((item) => [item.id, item]));
  return { items, valid: (id) => byId.has(id), get: (id) => byId.get(id) || items[0] };
})();

if (typeof module !== "undefined" && module.exports) module.exports = ReefGear;
