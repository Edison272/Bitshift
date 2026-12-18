# Window Hopper Architecture

Plain classic `<script>` files share one global namespace, `WH`. There are no ES modules, no bundler and no framework. `index.html` loads every file in order; `node build.js` concatenates those exact files into one self-contained `dist/window-hopper.html`.

## File map

| File | Owns | Main exports on `WH` |
| --- | --- | --- |
| `index.html` | Markup, responsive/safe-area CSS, single dark theme tokens (incl. `--help*` teal helpful-window colors), HUD, XP bar, level-up overlay, ordered classic script tags | — |
| `build.js` | Single-file build: inlines every `<script src="...">` in order into `dist/window-hopper.html` | — (Node CLI) |
| `test/sim.js` | Headless smoke test: stubs DOM/window/rAF/canvas, drives 60 x 400 frames with random input, restarts and picks; tracks beamer/akimbo/Gunner activity and helpful-window spawns/effects for variant checks | — (Node CLI) |
| `src/config.js` | `CFG` only: every tuning constant (player, windows incl. helpful chance/buff values, per-enemy stats incl. Gunner miniboss, level-based spawn chances, upgrade choice count) | `CFG` |
| `src/util.js` | Math/random/colour helpers | `util.rand`, `lerp`, `TAU`, `wrap`, `shuffle`, `mix`, `rectGap`, `overlapFrac` |
| `src/state.js` | Shared mutable state `G` (incl. active `traps`), canvas/context, DOM element refs, CSS colour tokens `COL` (incl. helpful teal tokens) | `G`, `dom`, `COL` |
| `src/input.js` | Keyboard, pointer, focus/blur listeners and ready/level-up input transitions (1-6 / Numpad 1-6 picks) | `input.init` |
| `src/player.js` | Player state (`G.P`), movement, dash (+0.2s base duration; ignores all attacks while active), aim, 20° spread auto-fire (shortened by Haste), regen, damage/invulnerability, one-hit shield absorption with hollow 4x-radius glowing ring, larger circle player whose passive glow includes a 50%-thinner white outline that turns dark-blue after a dash and fades back in during cooldown, thin arc pointer slightly farther out with a half-width arrow at its edge, stranded dark-blue circle | `player.reset`, `update`, `hurt`, `draw`, `dashDistance`, `regenInterval` |
| `src/projectiles.js` | Player shots and enemy shots: spawning (alternating akimbo barrels; 3x-speed oval Gunner shots), movement, bounds filtering, collisions (damage from `U.dmg`; per-shot oval radius), slow-on-hit, bullet pass-through during dash, shield absorption via `player.hurt()` when a bullet reaches the player hitbox, drawing (30% smaller circular enemy shots, velocity-aligned oval Gunner shots; white/blue player shot) | `projectiles.spawnPlayerShot`, `spawnEnemyShot`, `spawnEnemyShotAt`, `spawnAkimboShot`, `spawnGunnerShot`, `updatePlayerShots`, `updateEnemyShots`, `drawEnemyShot`, `drawPlayerShot` |
| `src/map/windows.js` | Window model, uniform size/placement with a mild nearest-window clustering preference (no center bias; window-adjacent priority at low player HP; max 40% area / 50% width overlap), faster spawn timer + immediate refill to the normal-window cap (red enemy windows are extra and never consume the cap), +30% lifetime for non-starting windows, chance-based teal helpful windows with buff labels (Heal, Shield, Haste, Freeze Trap) and first-entry buff/trap application, lifecycle, blink safety rule, red-window enemy telegraphs, platform support, window drawing (incl. dark-gray circular lifetime ring) | `windows.make`, `randSize`, `place`, `spawnWindow`, `updateSpawnTimer`, `updateHelpful`, `update`, `canBlink`, `supported`, `draw` |
| `src/enemies/enemy.js` | Registry `WH.enemyTypes`, `makeEnemy`, shared per-enemy update frame (incl. slow/freeze timers and frozen immobility/knockback immunity), opt-in per-type contact damage, slow/knockback application, player dash-strike/knockback contact, separation (frozen enemies never pushed), pending-outline helper, shared spawn-in draw wrapper (incl. cyan frozen ring), hit/kill dispatch | `enemyTypes`, `enemy.makeEnemy`, `updateEnemy`, `separateEnemies`, `drawEnemy`, `drawPending`, `drawPendingOutline`, `drawShape`, `killEnemy` |
| `src/enemies/crawler.js` | Crawler enemy (`crawler`): slow straight chase, two staggered front/back oscillating hand circles, red touch glow, contact damage | registers `enemyTypes.crawler` |
| `src/enemies/shooter.js` | Shooter enemy (`shooter`): moves straight in, stops at its 35%-increased range, never strafes, fires only while in range from a gun barrel at 1 shot per 1.5s base, +50% close | registers `enemyTypes.shooter` |
| `src/enemies/akimbo.js` | Akimbo enemy (`akimbo`): dual short gun rectangles, strafes/keeps range, fires alternating-barrel bursts of 2 bullets 0.3s apart every 2.5s; inside strafing range bursts of 4 every 1.5s | registers `enemyTypes.akimbo` |
| `src/enemies/gunner.js` | Gunner miniboss (`gunner`): 1.5x-size (half the old 3x) red minigun (three equal-length rectangle barrels, very thick muzzle block, thin barrel-width mid clamp, slightly thicker base clamp), tanky/slow, drifts around map center; 2s attack telegraph with 1s random-direction rotation and two red holographic 45° sectors (15% static full-length + 50% growing to match); 3s fire of 23 30%-larger oval 3x-speed bullets at 0.2/1.5s intervals inside the 45° arc | registers `enemyTypes.gunner` (with `drawBeam` telegraph hook) |
| `src/enemies/dasher.js` | Dasher enemy (`dasher`): chase, stationary charge with inward particles + growing dashed arrow telegraph, dash with afterimages (only dash state damages on contact), recover/cooldown, draw/pending outline | registers `enemyTypes.dasher` |
| `src/enemies/beamer.js` | Beamer enemy (`beamer`): creep/keep distance, aim lock, beam telegraph/fire/recoil/recover, aim-rect/front-glow/beam drawing, pending outline | registers `enemyTypes.beamer` |
| `src/systems/difficulty.js` | `ramp()`, window target count, enemy cap/room, ramp scaling helpers | `difficulty.ramp`, `target`, `enemyCap`, `enemyRoom`, `hpScale`, `speedScale`, `cooldownScale` |
| `src/systems/spawner.js` | Enemy type picker, screen-edge pending spawns, edge timer, 2-minute Gunner miniboss timer/center spawn, pending -> live enemy conversion | `spawner.pickType`, `edgeSpawn`, `spawnGunner`, `update` |
| `src/systems/xp.js` | XP/level progression, upgrade pool data entries (fire, bullet damage, dash, health, dash strike, dash knockback, slowing rounds, regeneration), level-up queue, 6 random card options (`CFG.upgradeChoices`), picking, overlay DOM | `xp.UPGRADES`, `addXp`, `openLevelUp`, `choose`, `hideOverlay` |
| `src/systems/fx.js` | Colored particles, red flashes, green plus-sign heal bursts (`plusBurst`), afterimage spacing (`emitGhosts`), screen shake, ghost/fx drawing | `fx.explode`, `flash`, `plusBurst`, `emitGhosts`, `setShake`, `update`, `drawGhosts`, `draw` |
| `src/systems/hud.js` | DOM HUD values, XP bar label/fill, hint line | `hud.update`, `setHint`, `fmt`, `state` |
| `src/game.js` | `reset()` (incl. clearing traps), per-frame update order, draw order, resize/rescale (incl. trap rects), mode pacing, main rAF loop, boot | `game.reset`, `update`, `draw`, `resize` (boots on load) |

Script load order in `index.html`:

1. `config.js`, `util.js`, `state.js`
2. `input.js`, `player.js`, `projectiles.js`
3. `map/windows.js`
4. `enemies/enemy.js`, `enemies/crawler.js`, `enemies/shooter.js`, `enemies/akimbo.js`, `enemies/gunner.js`, `enemies/dasher.js`, `enemies/beamer.js`
5. `systems/difficulty.js`, `systems/spawner.js`, `systems/xp.js`, `systems/fx.js`, `systems/hud.js`
6. `game.js` (registers listeners, resizes, resets, draws, starts the loop)

Runtime calls between later-loaded modules are safe because every module is loaded before `game.js` calls `init()`.

## Data shapes

All shared collections live on `WH.G`; each object carries its own per-entity state.

### `G` shared state

`W, H, S, DPR`, `t`, `mode` (`ready` | `play` | `levelup` | `over`), `keys`, `mouse {x,y}`, `P`, arrays `wins, enemies, pending, pshots, eshots, fx, ghosts, traps`, timers `spawnT, edgeT, gunnerT, lastBlink, dashBuf`, counters `kills, stranded, shake, lvl, xp, need, picks`, `options`, and upgrade state `U { fire, cd, speed, dash, life, dmg, dashAtk, dashKb, slow, regen, n }`. `gunnerT` counts down to the next 2-minute Gunner spawn and resets on restart. `traps` holds armed Freeze Trap rectangles whose delay is still counting down.

### Window (`G.wins[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `x, y, w, h` | number | Screen-space rect (rescaled on resize) |
| `phase` | `'tele' \| 'live' \| 'blink'` (`'dead'` is filtered out) | Platform lifecycle state; `live` and `blink` support the player |
| `age` | number | Seconds in current phase |
| `teleDur` | number | Telegraph duration |
| `liveDur` | number | Live duration before blink eligibility |
| `blinkDur` | number | Blink duration |
| `red` | boolean | Still drawn red (telegraph / until it goes live) |
| `enemy` | boolean | Created as a red enemy window; persists after red fades and keeps it out of the normal window cap |
| `fade` | number | Remaining red -> gray fade seconds |
| `help` | `'heal' \| 'shield' \| 'haste' \| 'freeze' \| null` | Helpful buff variant rolled at creation for non-red windows (`CFG.helpfulChance`); `null` for ordinary and red windows. Helpful windows are teal, labeled, and count as normal windows |
| `used` | boolean | Set when the player first stands on a live/blink helpful window; Heal/Shield/Freeze arm once. For Haste, remains `true` so the fire-rate boost persists for the rest of the window's lifetime (live + blink), even after stepping off |

### Freeze trap (`G.traps[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `x, y, w, h` | number | Original helpful-window rect (rescaled on resize); enemies whose center is inside when the timer elapses are frozen |
| `t` | number | Remaining delay seconds before the trap fires (`CFG.freezeDelay`, 2 s) |

When a queued trap's `t` reaches 0 it is removed and every enemy currently inside its rect gets `freezeT = max(freezeT, CFG.freezeDuration)` (3 s). An armed trap still fires even if its source window has expired.

### Enemy (`G.enemies[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `type` | string | Registry key: `'crawler'`, `'shooter'`, `'akimbo'`, `'gunner'`, `'dasher'`, `'beamer'` |
| `x, y, r` | number | Position and radius (`r = S * enemyScale * (def.scale || 1)`; Gunner `scale = 1.5`) |
| `hp` | number | Current HP; `<= 0` is culled after player-shot collision pass |
| `hit` | number | White hit-flash timer (0.07 s on hit) |
| `age` | number | Seconds alive (drives spawn cooldown + drop-in animation) |
| `ang` | number | Facing/aim angle |
| `gacc` | number | Afterimage spacing accumulator |
| `strafeT, strafeDir, shootT` | number | Strafe phase, direction, and next-shot/next-burst/shot-gap timer (shooter/akimbo/gunner; Gunner also accumulates `shootT` by `gunnerShotEvery` = 0.2/1.5s per shot) |
| `burstLeft, burstT, burstSide` | number | Akimbo remaining bullets in the current burst, gap countdown, and next barrel side (`-1` left / `+1` right) |
| `aimFrom, aimDelta, shotN` | number | Gunner telegraph start angle, wrapped turn delta to a random target angle, and shots fired in the current 3s volley |
| `state, st` | string, number | Per-type state machine (`chase`/`aim`/`fire`/`recover`, `chase`/`charge`/`dash`/`recover`) and state timer; crawler uses `st` for hand oscillation phase; Gunner uses `aim` 2s (rotates first 1s) then `fire` 3s |
| `dcd` | number | Type attack/charge cooldown timer |
| `dvx, dvy` | number | Dasher locked dash velocity |
| `rt, rdx, rdy` | number | Beamer recoil timer and velocity |
| `touching` | boolean | Set each update when ready and overlapping the player's contact radius; drives crawler touch glow |
| `slowT` | number | Remaining slowed seconds from player bullets with the slowing-rounds upgrade |
| `freezeT` | number | Remaining seconds frozen by a Freeze Trap; while `> 0` the enemy is reset to its frame-start position (cannot move), ignores separation pushes and knockback, and draws a cyan ring |
| `kvx, kvy` | number | Knockback velocity from dash knockback, decayed by `dashKbDecay` |
| `lastDashHit` | number | `P.dashN` of the last dash that hit this enemy (one hit per dash) |

### Pending enemy (`G.pending[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `type` | string | Enemy type to create |
| `t` | number | Elapsed telegraph time |
| `dur` | number | Telegraph duration (`edgeTele` or the red window's `teleDur`) |
| `x, y` | number | Spawn position (edge, inside a red window, or map-center Gunner spawn) |

### Shot (`G.pshots[]`, `G.eshots[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `x, y` | number | Position |
| `vx, vy` | number | Velocity (S/s) |
| `a` | number | Player shot only: facing angle for drawing |
| `oval` | boolean (optional) | Gunner miniboss shot: drawn as a velocity-aligned oval (`gunnerShotLong` x `gunnerShotShort`, both 30% larger) instead of a circle, moving at 3x standard bullet speed |
| `dead` | boolean (temporary) | Marked on collision before filtering |

### FX particle (`G.fx[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `k` | `'dot' \| 'plus' \| 'flash'` | Particle kind (dot, heal plus sign, radial flash) |
| `x, y` | number | Position |
| `vx, vy` | number | Dot/plus velocity (unused by flash) |
| `l, l0` | number | Remaining and initial life |
| `s` | number | Dot/plus base size (S) |
| `c` | string (optional) | Dot/plus fill colour (defaults to red for dots, heal green for plus) |
| `drag` | number | Dot/plus velocity damping factor per second |

### Afterimage ghost (`G.ghosts[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `k` | `'p' \| 'd'` | Player arrow echo or dasher echo |
| `x, y, a` | number | Position and angle |
| `l, l0` | number | Remaining and initial life |

### Player (`G.P`)

`x, y, ang` (aim), `fx, fy` (last move direction), `dx, dy` (dash direction), `cd, cdMax` (dash cooldown), `dashT`, `dashActive` (dashing during this frame; blocks all damage), `dashN` (dash id for one-hit-per-dash tracking), `gacc`, `on` (supported by a live/blink window), `hp, maxHp, inv` (invulnerability timer), `fire` (auto-fire timer), `pEmit` (blue particle emission accumulator), `regenT` (regen countdown), `shield` (one-hit shield granted by a helpful Shield window; does not stack and clears only when absorbing a hit), `haste` (derived each frame: true while an armed helpful Haste window is still live/blink). Passive glow is derived from cooldown progress: 0 while dashing and just after, fading to 1 as the dash comes off cooldown; the outline color blends from dark-blue to white with the same value.

## Per-frame update order

`game.update(dt)` is called only in `play` mode and runs strictly in this order:

1. `G.t += dt`; `k = difficulty.ramp()`.
2. Window lifecycle: `windows.update(dt)` (age/fade, `tele -> live` with red fade, `live -> blink` with `canBlink`, `blink -> dead`, cull dead).
3. Window refill/spawn timer: `windows.updateSpawnTimer(dt, k)` (decrement `spawnT`, spawn attempt/reset at the faster configured cadence, then refill immediately up to `difficulty.target()` counting only non-`enemy` windows so normal windows always hold the maximum; helpful teal windows count as normal, while a red enemy window may spawn as an extra alongside each refill and never consumes or exceeds the normal cap).
4. Player `player.update(dt)`: read WASD input, tick cooldown/invulnerability/dash buffer, start dash if buffered, `on = windows.supported()`, call `windows.updateHelpful(dt)` (tick armed traps and apply helpful-window buffs; sets `P.haste` before firing), set `dashActive`, dash movement + ghost echoes **or** walk movement + stranded timer, clamp to screen, aim at mouse, auto-fire timer + spawn shot with 20° spread (±10°) using interval `fireEvery / U.fire * (P.haste ? hasteMult : 1)`, regen timer/heal + plus burst, blue particle emission scaled by cooldown glow (faster during dash strike).
5. Enemy spawn timers + pending conversion: `spawner.update(dt, k)` (edge timer + `edgeSpawn`, 2-minute `gunnerT` countdown -> `spawnGunner` pending near map center, advance all `pending.t`, push matured pending as `makeEnemy`, filter pending).
6. Enemy updates: `enemy.updateEnemy(e, dt)` for each live enemy (tick slow and freeze timers, apply slow and freeze to speed, shared cooldown/speed/facing frame, dispatch to `enemyTypes[type].update` — Gunner drifts/stays near center, turns for 1s toward a random angle, telegraphs 2s and fires up to 23 enlarged oval shots at ~0.133s intervals for 3s — then if frozen reset to the frame-start position and discard knockback, otherwise integrate decaying knockback, clamp inside screen, opt-in contact damage using the pre-move distance — dasher only while `state === 'dash'`, crawler always when touching; `player.hurt()` ignores everything while `P.dashActive` and consumes `P.shield` on the first hit that reaches the player hitbox — then dash-strike damage/knockback once per dash).
7. Enemy separation: `enemy.separateEnemies()` (a frozen enemy is never pushed; if both are frozen they are skipped).
8. Player shots: `projectiles.updatePlayerShots(dt)` (move, cull to `S*3` padding, collision with enemies / `U.dmg` damage / `hit = 0.07` / slow timer if owned / 3-particle burst / `killEnemy` at HP 0, filter dead shots and enemies).
9. Enemy shots: `projectiles.updateEnemyShots(dt)` (move, skip player collision while `P.dashActive`, player hit test using the bullet radius — 30%-smaller standard radius or Gunner oval average radius — + hit radius -> `hurt()`, cull dead/off-screen). Beamer beams also skip the player while `P.dashActive`. All damage sources (bullets, beams, contact, dasher dash) route through `player.hurt()`, so the shield blocks an attack only after it has collided with the player's actual hitbox; the 4x-radius ring is visual only.
10. FX: `fx.update(dt)` (shake decay, dot motion/drag, life filter, ghost life/filter).

`over` mode calls only `fx.update(dt)` each frame (shake/particles/ghosts); `ready` and `levelup` do not simulate. `R` calls `game.reset()` from any mode and enters `play`.

## Draw order

`game.draw()` clears to `COL.bg`, then wraps everything in one screen-shake translate (the two `Math.random()` calls happen every frame, even when amplitude is zero, matching the prototype):

1. Windows: non-`tele` first (`windows.draw`), then `tele` outlines. Helpful windows use the teal/faint-light-blue fill and bar, teal edge/loading ring, and draw a buff label (`Heal`, `Shield`, `Haste`, `Freeze Trap`) centered below the title bar in every phase; normal/red windows keep gray/red coloring.
2. If `G.P` is null, restore and return (boot-time draw only).
3. Pending enemy outlines (`enemy.drawPending` -> type `drawPending` via shared helper).
4. Ghosts (`fx.drawGhosts`).
5. Beams (`enemyTypes[type].drawBeam` when registered; beamer draws only while `state === 'fire'`; Gunner draws its two 15%/50%-opacity 45° telegraph sectors while `state === 'aim'`, rotating with `e.ang` and with the 50% sector growing from 0 to full radius over the 2s telegraph).
6. Enemies (`enemy.drawEnemy` -> spawn-in translate/rotate/scale/alpha -> type `draw`); frozen enemies (`freezeT > 0`) get an extra cyan ring outside the enemy shape.
7. Enemy shots (`projectiles.drawEnemyShot`; circular standard shots, rotated ellipses for Gunner shots).
8. Player shots (`projectiles.drawPlayerShot`).
9. Player (`player.draw`): stranded dark-blue pulsing circle when not on a window; weaker/smaller blue radial-gradient glow halo that vanishes after a dash and fades back in during cooldown; larger blue circle body with a 50%-thinner outline that fades from dark-blue to white with the glow (white-hot with blue outline on hit flicker or active dash strike); hollow glowing cyan shield ring at 4x the player radius when `P.shield`; aim pointer at `2.2x` radius with an arc of 20% of a semicircle at 0.5x line width and a half-width arrow sitting at the arc's outer edge; skipped in `over` mode.
10. Additive layer (`globalCompositeOperation = 'lighter'`): particles and radial flashes (`fx.draw`).

Resize (`game.resize`) reads the stage rect, caps `DPR` at 2, rescales window rects, active trap rects, and entity positions by `new/old W` and `new/old H`, clears ghosts/fx, updates `W,H,S`, updates enemy radii with each type's `scale` (so the Gunner stays 1.5x), and redraws.

## How to change X

### Add an enemy type

1. Add its tuning block to `CFG` in `src/config.js`.
2. Create `src/enemies/<name>.js` and register a type object on `WH.enemyTypes`:

   ```js
   WH.enemyTypes.myEnemy = {
     hp: () => CFG.myEnemyHp,
     rotates: true,                         // drawEnemy rotates by e.ang before scale
     contactHurts(e) { return false; },     // opt-in; omit/false = no contact damage
     update(e, dt, frame) {                 // frame = { k, ready, spd, ux, uy, d }
       // use e.x, e.y, e.state, e.st, e.dcd; push to G.fx/G.ghosts via WH.fx
     },
     draw(e) {                              // inside spawn-in translated/rotated/scaled frame
       // drawShape() has already called ctx.beginPath(); pathFn adds arc/rect/moveTo/lineTo commands.
       WH.enemy.drawShape(e, r => {
         ctx.arc(0, 0, r, 0, TAU);
       }, false);
     },
     drawPending(p) {                       // dashed red telegraph outline
       WH.enemy.drawPendingOutline(p, true, r => { /* path commands */ });
     },
     // optional: drawBeam(e) is called in the beam pass before enemies
   };
   ```
3. Add `<script src="src/enemies/<name>.js"></script>` to `index.html` after `enemies/enemy.js` (and before `game.js`).
4. Add a line in `WH.spawner.pickType()` in `src/systems/spawner.js` that can return its type id. If the picker caps live/pending counts, count both `G.enemies` and `G.pending` like the beamer cap does.
5. If the enemy is a timed miniboss rather than part of `pickType()` (like the Gunner), add its countdown to `G`/`reset()` and its center pending spawn in `spawner.update()` (see `spawnGunner`; it ignores `enemyRoom`).
6. Run `node build.js` and `node test/sim.js`.

### Add an upgrade

Add a data entry to `UPGRADES` in `src/systems/xp.js`:

```js
{ id: 'myUpgrade', name: 'My upgrade', desc: '+10% something',
  apply() { G.U.myStat *= 1.1; } }
```

`apply` mutates `G.U`, `G.P`, `G.wins` or other shared state on `WH.G` (not module-local copies). Card generation, `Owned xN` counter (`G.U.n[id]`), shuffling, 6-card overlay (`CFG.upgradeChoices`) and `1-6`/click picking are automatic. If the multiplier or stack count is read at runtime, read it from `G.U` at use time (as `player.js`, `enemy.js`, `projectiles.js` and `windows.js` do), not cached at load. The current pool includes Heavy rounds (`dmg`, +1 bullet damage), dash strike (`dashAtk`), dash knockback (`dashKb`), slowing rounds (`slow`), and regeneration (`regen`, whose interval shrinks per stack).

### Retune difficulty

Edit the numbers in `CFG` (`src/config.js`). `ramp()` in `src/systems/difficulty.js` is `min(1, t / CFG.rampSeconds)` and drives:

- window target (`startTarget -> endTarget`, wobble at full ramp) used as the maximum normal-window cap that `spawnWindow`/`updateSpawnTimer` refill immediately (red enemy windows are excluded from this count), and enemy cap (`capStart -> capEnd`) via `difficulty.js`;
- window timings/chances in `windows.js`;
- edge spawn interval in `spawner.js`;
- HP via `hpScale`, movement via `speedScale`, shooter/akimbo/dasher/beamer cooldown scaling via `cooldownScale` in `difficulty.js` and type files;
- level-gated spawn mix in `spawner.pickType()`: L1 crawlers only; L2 adds `spawnDasherChance` (35%); L3 adds `spawnShooterChance` (25%); L4 adds `spawnBeamerChance` (15%, capped at `beamerMax` alive or pending) and `spawnAkimboChance` (15%), with the rest going to shooter/dasher/crawler.

Note: to preserve the prototype exactly, the beamer's post-recover cooldown still uses `rand(beamerCdRange) * (1 - 0.3 * k)` in `src/enemies/beamer.js` (the original used 0.3 there even though the shared `CFG.shootGain` is 0.4).

### Change a window rule

Window behavior lives in `src/map/windows.js`:

- size: `randSize()` (CFG `0.2..0.34` square / `0.18..0.42` rect fractions are inline in that function);
- placement/reach/overlap: `place()` samples uniform random candidates across the map (up to 2 rounds of 120), requires dash-reach of a live window (`CFG.reachFrac`, `WH.player.dashDistance()`), rejects overlap above `CFG.overlapMax` (40% of the smaller area) or `CFG.overlapWidthMax` (50% of the narrower width) on every round (no relaxation past those caps), and scores only nearest-window closeness (`rectGap`, stronger at <=50% player HP) with random jitter — no map-center bias;
- spawn rate / cap: `CFG.spawnStart`/`CFG.spawnEnd` (much faster), `spawnWindow()` rejects when normal (non-`enemy`) windows reach `target()`, `updateSpawnTimer()` immediately refills normal windows up to `target()` while red enemy windows are extra and never count against it;
- red-window chance, lifetime (`CFG.newLifeMult` = +30% for non-starting windows), telegraph, blink duration and pending enemy count: `spawnWindow()`/`addWindow()` (each refill rolls one optional extra red window);
- helpful windows: `make()` rolls `rollHelp()` for non-red windows using `CFG.helpfulChance` (22%), picking uniformly from `['heal', 'shield', 'haste', 'freeze']`; `updateHelpful(dt)` handles first-entry arming once per window (`w.used`), Heal (+`CFG.helpHeal` capped at max HP), Shield (single non-stacking `P.shield` that clears only on absorbing a hit reaching the player hitbox), Haste (fire interval x `CFG.hasteMult` = 0.8, lasting for the rest of the window's live + blink lifetime after first entry), and Freeze Trap (queues a `G.traps` rect with `CFG.freezeDelay` = 2s, then freezes enemies inside for `CFG.freezeDuration` = 3s). Shield ring radius is `CFG.shieldRadiusMult` = 4x player radius. Helpful windows count as normal for the cap;
- blink safety: `canBlink()` with `CFG.minAlive`, `CFG.blinkStagger`/`blinkStaggerEnd` and `G.lastBlink`;
- phases/fade: `update()`;
- visuals/title bar/dots/flash/dark-gray circular lifetime ring and teal helpful fill/bar/edge/labels (`drawHelpLabel`): `draw()`;
- platform test for the player: `supported()`.

Change the rule in the relevant function and keep shared tuning values in `CFG`. Run the smoke test afterwards.

## Where the original prototype went

| Original function / block | New location |
| --- | --- |
| `CFG` | `src/config.js` |
| `rand, lerp, TAU, wrap, shuffle, mix` | `src/util.js` |
| `rectGap, overlapFrac` | `src/util.js` |
| closure globals (`W,H,S,DPR,t,mode,...`), `U`, `M` | `src/state.js` (`WH.G`, incl. `G.mouse`) |
| `cv, ctx, stage, DOM refs, COL` | `src/state.js` (`WH.dom`, `WH.COL`) |
| `UPGRADES`, `addXp`, `openLevelUp`, `choose` | `src/systems/xp.js` |
| `ramp`, `target`, `enemyCap`, `enemyRoom` | `src/systems/difficulty.js` |
| `mk, randSize, place, spawnWindow, canBlink, supported`, window update loop, `drawWindow` (plus new helpful `rollHelp`, `updateHelpful`, `drawHelpLabel`, `pointInWin`) | `src/map/windows.js` |
| `emitGhosts`, `explode`, flash push, `updateFx`, `drawGhost`, `drawFx` | `src/systems/fx.js` |
| `makeEnemy`, `updateEnemy` shared frame, separation loop, `killEnemy`, `drawPending`, `drawEnemy` common wrapper, `enemyPath` pieces | `src/enemies/enemy.js` + type files |
| shooter update/draw (gun barrel, range stop, close-range fire boost) | `src/enemies/shooter.js` |
| akimbo update/draw (dual gun rectangles, strafe, 2/4-shot bursts from alternating barrels) | `src/enemies/akimbo.js` |
| crawler update/draw (oscillating hands, touch glow) | `src/enemies/crawler.js` |
| dasher update/draw + arrow telegraph + afterimage emission | `src/enemies/dasher.js` |
| gunner miniboss update/telegraph/fire (1.5x-size red minigun, center preference) | `src/enemies/gunner.js` |
| beamer update/draw, `drawAimRect`, `drawFrontGlow`, `drawBeam` | `src/enemies/beamer.js` |
| `pickType`, `edgeSpawn`, `spawnGunner`, pending ticks/conversion | `src/systems/spawner.js` |
| `enemyShoot`, player/enemy shot update + collision passes, `drawEnemyShot` (circles + ovals), `drawPlayerShot` | `src/projectiles.js` |
| player movement/dash/aim/fire block, `hurt`, circle player draw/glow/pointer/particles/regen (plus new helpful `shield`/`haste` handling, `drawShield`) | `src/player.js` |
| `reset`, `update`, `draw`, `resize`, `frame` loop, boot order | `src/game.js` |
| `hud`, `fmt`, `setHint` | `src/systems/hud.js` |
| key/pointer/focus listeners, `begin`, `PICK`, `GAME_KEYS`, `KeyR` restart | `src/input.js` |

## Build and test

```sh
node build.js
node test/sim.js
```

The smoke test also checks `WH.spawner.pickType()` thresholds directly for L1-L4, the beamer cap, that level-ups offer 6 upgrade options, and (on the base run) that helpful windows spawn across all four buff types and exercise their effects (heal/shield/freeze use, shield/haste frames, frozen-enemy frames).

For the beamer/beam smoke variant, copy `dist/window-hopper.html`, change `spawnBeamerChance: 0.15` to `spawnBeamerChance: 0.8` and change `const lvl = G.lvl;` in the spawner's picker to `const lvl = 4;`, then pass that copy to `node test/sim.js <copy.html>`. The test requires beamers to spawn and fire at least one beam frame on that variant.

For the akimbo smoke variant, make the same `const lvl = 4;` change and change `spawnAkimboChance: 0.15` to `spawnAkimboChance: 0.8`; the test requires at least one akimbo spawn on that variant.

For the Gunner miniboss smoke variant, copy `dist/window-hopper.html` and change `gunnerEvery: 120` to `gunnerEvery: 4`; the test requires at least one Gunner spawn plus aim, fire and oval-shot frames on that variant.

Note: `index.html` keeps the original optional Google Fonts `<link>` for Space Grotesk; the game code itself is fully inlined in `dist/window-hopper.html`.
