/* spawner.js — owns red entity type picking, screen-edge pending spawns, the edge
 * spawn timer, the 2-minute Gunner miniboss timer and pending -> live entity
 * conversion.
 * Reads: WH.G { entities, pending, t, edgeT, gunnerT, W, H, S, P }, WH.CFG,
 *        WH.util, WH.difficulty.redRoom, WH.entity.makeEntity.
 * Exposes: WH.spawner { pickType, edgeSpawn, spawnGunner, update }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, lerp } = WH.util;

  // Level-based picker. L1 crawlers only; L2 adds 35% dashers; L3 adds 25%
  // shooters; L4 adds 15% beamers (capped at beamerMax alive or pending) and
  // 15% strafers, with the remaining L4 odds going to shooter/dasher/crawler.
  function pickType() {
    const lvl = G.lvl;
    if (lvl <= 1) return 'crawler';
    let r = Math.random();
    if (lvl >= 4) {
      const beamers = G.entities.filter(e => e.type === 'beamer').length +
        G.pending.filter(p => p.type === 'beamer').length;
      if (beamers < CFG.beamerMax) {
        if (r < CFG.spawnBeamerChance) return 'beamer';
        r -= CFG.spawnBeamerChance;
      }
      if (r < CFG.spawnStraferChance) return 'strafer';
      r -= CFG.spawnStraferChance;
      if (r < CFG.spawnShooterChance) return 'shooter';
      r -= CFG.spawnShooterChance;
      if (r < CFG.spawnDasherChance) return 'dasher';
      return 'crawler';
    }
    if (lvl >= 3) {
      if (r < CFG.spawnShooterChance) return 'shooter';
      if (r < CFG.spawnShooterChance + CFG.spawnDasherChance) return 'dasher';
      return 'crawler';
    }
    return r < CFG.spawnDasherChance ? 'dasher' : 'crawler';
  }

  // Add a pending red entity at a random screen edge, at least 10 S from the player.
  function edgeSpawn() {
    if (WH.difficulty.redRoom() < 1) return;
    const S = G.S, P = G.P;
    const r = S * CFG.entityScale, m = r * 1.6;
    let x = 0, y = 0;
    for (let i = 0; i < 10; i++) {
      const side = (Math.random() * 4) | 0;
      if (side === 0) { x = rand(m, G.W - m); y = m; }
      else if (side === 1) { x = G.W - m; y = rand(m, G.H - m); }
      else if (side === 2) { x = rand(m, G.W - m); y = G.H - m; }
      else { x = m; y = rand(m, G.H - m); }
      if (Math.hypot(x - P.x, y - P.y) > S * 10) break;
    }
    G.pending.push({ type: pickType(), t: 0, dur: CFG.edgeTele, x, y });
  }

  // Miniboss spawn: near the map center with a small jitter, telegraphed like
  // an edge spawn. It ignores the regular red-entity cap.
  function spawnGunner() {
    const S = G.S, j = CFG.gunnerSpawnJitter * S;
    G.pending.push({
      type: 'gunner', t: 0, dur: CFG.edgeTele,
      x: G.W / 2 + rand(-j, j), y: G.H / 2 + rand(-j, j)
    });
  }

  // Per-frame spawn step: edge timer, miniboss timer, pending age,
  // pending -> live red entities.
  function update(dt, k) {
    G.edgeT -= dt;
    if (G.edgeT <= 0) { edgeSpawn(); G.edgeT = lerp(CFG.edgeStart, CFG.edgeEnd, k) * rand(0.8, 1.2); }
    G.gunnerT -= dt;
    if (G.gunnerT <= 0) { spawnGunner(); G.gunnerT += CFG.gunnerEvery; }
    for (const p of G.pending) p.t += dt;
    for (const p of G.pending) if (p.t >= p.dur) G.entities.push(WH.entity.makeEntity(p.type, p.x, p.y));
    G.pending = G.pending.filter(p => p.t < p.dur);
  }

  WH.spawner = { pickType, edgeSpawn, spawnGunner, update };
})();
