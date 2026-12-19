# Window Hopper Architecture

Plain classic `<script>` files share one global namespace, `WH`. There are no ES modules, no bundler and no framework. `index.html` loads every file in order; `node build.js` concatenates those exact files into one self-contained `dist/window-hopper.html`.

## Faction model

Every character type in `src/entities/` is faction-neutral: the same `crawler`, `shooter`, `akimbo`, `gunner`, `dasher` or `beamer` definition can be instantiated as a **red** entity (`blue: false`) or a **blue** entity (player faction, `blue: true`; pass `true` as the fourth argument to `makeEntity`). Palettes come from `WH.PAL` (`player`, `red`, `blue`) via `WH.pal(e.blue)`.

- Red entities choose the nearest living **blue** target with `WH.entity.nearestBlue(e)`: the player (if alive) or any living blue entity.
- Blue entities choose the nearest living **red** entity with `WH.entity.nearestRed(e)`.
- Red attacks (contact, red shots, red beams) damage whichever blue target they reach first — the player through `player.hurt(kind, attacker)` or a blue entity through `WH.entity.hurtBlue(e)`.
- Blue attacks (contact, blue shots, blue beams) damage red entities through `hurtRed` / blue-shot collisions. Only red-entity deaths count as kills and grant XP.
- Blue entities have a short post-hit invulnerability (`CFG.blueInvuln` = 0.6s) tracked in `e.invT`; `hurtBlue` still returns true while invulnerable so incoming shots/beams are consumed.

## File map

| File | Owns | Main exports on `WH` |
| --- | --- | --- |
| `index.html` | Markup, responsive/safe-area CSS, single dark theme tokens (incl. `--help*` teal helpful-window colors), HUD, XP bar, level-up overlay, gray-window Shifter selection overlay with expand/shrink animations, ordered classic script tags | — |
| `build.js` | Single-file build: inlines every `<script src="...">` in order into `dist/window-hopper.html` | — (Node CLI) |
| `test/sim.js` | Headless smoke test: stubs DOM/window/rAF/canvas, drives 60 x 400 frames with seeded random input, periodic R returns to selection and picks; tracks beamer/akimbo/Gunner activity, helpful-window spawns/effects, deterministic helpful-window checks, red/blue targeting and combat checks, selection/death transition and R-to-select checks, and level-gated picker thresholds for variant checks | — (Node CLI) |
| `src/config.js` | `CFG` only: every tuning constant (base HP/fire rate, player incl. dash reach/knockback, windows incl. helpful chance/buff values, heal-plus count=1/size range=0.26-0.65 Units, Shifter stats incl. fire-rate modifiers, Speedrunner Extra Dash weight step, Knight base AoE 1.4 Units/size-upgrade step/1.3x entity size, Necromancer homing/spread/lifetime/raised HP, Commander aura radius/heal, Gunner/Knight AoE in Units, death pause/collapse and selection expand/shrink seconds, per-type shared entity stats incl. Gunner miniboss, fixed per-type red-entity XP drops/2-minute scale, red-entity cap hysteresis, level-based red spawn chances, upgrade choice count) | `CFG` |
| `src/util.js` | Math/random/colour helpers | `util.rand`, `lerp`, `TAU`, `wrap`, `shuffle`, `mix`, `rectGap`, `overlapFrac`, `unit` |
| `src/state.js` | Shared mutable state `G` (incl. `capHeld` latch, selected `shifter` id, `mode` including boot `select`, `deathT`, `selectPhase`/`selectT`), canvas/context, DOM element refs (HUD, select overlay), CSS colour tokens `COL` (incl. helpful teal tokens), and faction palettes `PAL` (`player` / `red` / `blue`) with `WH.pal(blue)` | `G`, `dom`, `COL`, `PAL`, `pal` |
| `src/shifters.js` | Playable Shifter registry (Vanilla, Speedrunner, Necromancer, Commander, Gunner, Knight), selection card rendering, helper-window pools, fire-rate/attack metadata (`fireRateMult` for Necromancer/Gunner/Knight, `fireIntervalMult` for Commander, `sizeMult` for Knight's 1.3x entity size), ally life/health/haste queries | `shifters.order`, `defs`, `list`, `get`, `current`, `is`, `renderSelect`, `allyLife`, `allyHpMult`, `allyHasteMult` |
| `src/input.js` | Keyboard, pointer, focus/blur listeners and select -> ready -> play / level-up input transitions (1-6 / Numpad 1-6 picks); `R` immediately calls `game.toSelect()` and there is no `C` binding | `input.init` |
| `src/player.js` | Player state (`G.P`, starting HP `CFG.hp + shifter.hpMod`), movement, queued knockback (red crawler contact = 4r = twice body diameter), dash (+0.2s base duration; ignores all attacks while active), aim, auto-fire (base interval `CFG.fireEvery` = `0.28 / 0.75`; Shifter `fireRateMult`/`fireIntervalMult`; 20° spread or Necromancer 5° spread; timed Haste; Gunner heavy counter; no Commander bullet-size buff; Necromancer homing + 0.75s lifetime; Knight pulse scaled by `knightRadius()`), `sizeMult()`/`radius()` (player hitbox/visual radius scales 1:1 with Shifter `sizeMult`; Knight is 1.3x and its dash reach scales with it), solid darker-blue player-color (`COL.arrow`) Commander aura-radius UI ring, Knight always-visible dashed pulse-radius reticle, regen, damage/invulnerability, one-hit shield absorption with hollow 4x-radius glowing ring (close-range red attacker knocked back by shield radius when it breaks), larger circle player whose passive glow includes a 50%-thinner white outline that turns dark-blue after a dash and fades back in during cooldown, thin arc pointer slightly farther out with a half-width arrow at its edge, stranded dark-blue circle | `player.reset`, `update`, `hurt`, `knockback`, `draw`, `dashDistance`, `regenInterval`, `knightRadius`, `sizeMult`, `radius` |
| `src/projectiles.js` | Blue shots (player shots and blue-entity shots) and red shots (red-entity shots): spawning (alternating akimbo barrels 2x longer; 3x-speed oval Gunner shots in either faction), optional player-shot lifetime (`life`, Necromancer 0.75s; expiry emits larger, 25%-further-apart, non-glowing white/blue-outlined mini particles via `WH.fx.bulletExpire`), source tracking for shield knockback, movement + Necromancer homing, bounds/lifetime filtering, collisions (blue shots skip blue entities and damage red entities with per-shot `dmg` or `U.dmg`, slow-on-hit only for non-blue-entity shots; red shots hit the player first else a blue entity via `hurtBlue`; both skip when the player is dashing), drawing | `projectiles.spawnPlayerShot`, `spawnRedShot`, `spawnRedShotAt`, `spawnAkimboShot`, `spawnBlueShot`, `spawnGunnerShot`, `updateBlueShots`, `updateRedShots`, `drawRedShot`, `drawBlueShot`, `detonateHeavyShot` |
| `src/map/windows.js` | Window model, uniform size/placement with a mild nearest-window clustering preference (no center bias; window-adjacent priority at low player HP; max 40% area / 50% width overlap), faster spawn timer + immediate refill to the normal-window cap (red windows are extra and never consume the cap), +30% lifetime for non-starting windows, chance-based teal helpful windows rolled from the current Shifter's weighted pool (default Heal + Bonus XP; Extra Dash for Speedrunner — its weight scales +50% per `extraDashRate` stack, Reinforcements for Commander, Haste for Gunner; legacy Shield/Freeze unreachable) with buff labels; first entry consumes the helper and reverts it to a normal gray window; Heal emits a single solid plus particle; lifecycle, blink safety rule, red-window telegraphs, platform support (player circular hitbox `player.radius()` overlap vs. window rect, not center point), window drawing (incl. dark-gray circular lifetime ring) | `windows.make`, `randSize`, `place`, `spawnWindow`, `updateSpawnTimer`, `updateHelpful`, `update`, `canBlink`, `supported`, `draw` |
| `src/entities/entity.js` | Shared entity registry `WH.entityTypes`, `makeEntity` (incl. `blue` faction flag, base HP for blue / scaled HP for red, optional `{ hpMult, dmgMult }`), shared per-entity update frame (slow/freeze timers, frozen immobility, red -> nearest blue target, blue -> nearest red target, knockback helper), opt-in per-type contact damage, red-crawler player knockback, blue contact/melee damage, dash-strike/knockback with 2.5x `player.radius()` reach when the upgrade is owned (and legacy `0.4S` scaled by `player.sizeMult()` otherwise; scales 1:1 with Knight's 1.3x size), red-contact/beam/red-shot player hit radius scaling with `player.sizeMult()`, separation (frozen red entities never pushed), blue damage/invulnerability helper (`hurtBlue`), blue healing (`healBlue`) and Commander aura (`commanderAura`, radius in Units, heals 1/3 HP/s, emits colored plus bursts), red damage helper (`hurtRed`), Necromancer `raiseAlly` (75% / 0.75x base max HP times ally-health upgrades), pending-outline helper, shared spawn-in draw wrapper (incl. cyan frozen ring and faction palette), hit/kill dispatch (fixed per-type scaled XP for red deaths only) | `entityTypes`, `entity.makeEntity`, `updateEntity`, `separateEntities`, `drawEntity`, `drawPending`, `drawPendingOutline`, `drawShape`, `killEntity`, `knockback`, `nearestRed`, `nearestBlue`, `hurtBlue`, `hurtRed`, `healBlue`, `commanderAura` |
| `src/entities/crawler.js` | Crawler (`crawler`): slow straight chase of its target, two staggered front/back oscillating hand circles, palette touch glow (red / blue), contact damage; red instances knock the player back by 4r; blue instances glow blue while attacking nearby red entities and deal melee contact damage on a short cadence | registers `entityTypes.crawler` |
| `src/entities/shooter.js` | Shooter (`shooter`): moves straight in toward its target, stops at its 35%-increased range, never strafes, fires only while the target is in range from a gun barrel at 1 shot per 1.5s base, +50% close; red instances fire red shots, blue instances use blue colors and fire blue shots at the nearest red entity | registers `entityTypes.shooter` |
| `src/entities/akimbo.js` | Akimbo (`akimbo`): dual gun rectangles (2x longer), strafes/keeps range, fires alternating-barrel bursts of 2 bullets 0.3s apart every 2.5s; inside strafing range bursts of 4 every 1.5s; red instances use red shots, blue instances blue shots; palette-aware | registers `entityTypes.akimbo` |
| `src/entities/gunner.js` | Gunner miniboss (`gunner`): 1.5x-size (half the old 3x) faction-colored minigun (three equal-length rectangle barrels, very thick muzzle block, thin barrel-width mid clamp, slightly thicker base clamp), tanky/slow, drifts around map center; 2s attack telegraph with 1s random-direction rotation and two faction-colored holographic 45° sectors (15% static full-length + 50% growing to match); 3s fire of 23 30%-larger oval 3x-speed bullets at 0.2/1.5s intervals inside the 45° arc; excluded from regular red-entity cap | registers `entityTypes.gunner` (with `drawBeam` telegraph hook, `excludeCap: true`) |
| `src/entities/dasher.js` | Dasher (`dasher`): chases its target, stationary charge with inward particles + growing dashed arrow telegraph, dash with faction-colored afterimages (only dash state damages on contact), recover/cooldown, draw (main triangle with two rear triangular fins behind it — normal palette at rest, glowing white/faction outline+blur during charge/dash)/pending outline (includes fins) | registers `entityTypes.dasher` |
| `src/entities/beamer.js` | Beamer (`beamer`): creep/keep distance from its target, aim lock, beam telegraph/fire/recoil/recover, aim-rect/front-glow/beam drawing, pending outline; palette-aware. On firing, the beam re-scans each fire frame for the first opposing target it currently reaches (the player or an opposite-faction entity, nearest along-beam intersection) and clips at that point of contact instead of breaking; it emits square spark particles and a light burst there, keeps sparking while blocked, and deals one hit per target per beam. If the blocker moves out of the beam or is destroyed, the beam extends back to full map length (or clips at the next blocker). Red beams hit the player first else blue entities; blue beams hit red entities | registers `entityTypes.beamer` |
| `src/systems/difficulty.js` | `ramp()`, window target count, red-entity cap/room with hysteresis (stop regular red spawns at cap, resume only below 60% of cap; bosses/minibosses/summons/blue entities excluded), ramp scaling helpers | `difficulty.ramp`, `target`, `redCap`, `redRoom`, `isRegular`, `eligibleCount`, `updateCap`, `hpScale`, `speedScale`, `cooldownScale` |
| `src/systems/spawner.js` | Red entity type picker, screen-edge pending spawns (gated by cap hysteresis), edge timer, 2-minute Gunner miniboss timer/center spawn (ignores cap), pending -> live red-entity conversion | `spawner.pickType`, `edgeSpawn`, `spawnGunner`, `update` |
| `src/systems/xp.js` | XP/level progression via fixed per-type red-entity XP drops (larger for rarer red types, reduced 10% globally via `CFG.xpDropMult`, then 1x -> 2x scale over 120s), upgrade pool data entries (fire, bullet damage, dash, health incl. colored heal plus, dash strike, slowing rounds, regeneration, Speedrunner-only `extraDashRate` Extra Dash window weight, Necromancer ally health/haste/lifetime, Commander reinforcement count/type quality, Knight attack size), level-up queue, 6 random card options (`CFG.upgradeChoices`), picking, overlay DOM | `xp.UPGRADES`, `addXp`, `dropFor`, `timeScale`, `gainFor`, `openLevelUp`, `choose`, `hideOverlay` |
| `src/systems/fx.js` | Colored particles, red flashes, shockwave rings, one fully solid non-glowing plus-sign heal particle (`plusBurst(x, y, color)`: `CFG.healPlusCount` = 1 particle with solid white center, colored outline matching the healed entity, no fade/shrink/glow, sized `CFG.healPlusMin..healPlusMax` Units = 0.26-0.65 Units = +30% vs. prior range; emitted on every heal), larger non-glowing fading white-filled blue-outlined bullet-expiry particles (`bulletExpire(x, y)`, `k: 'mini'`: 50% bigger, 25% faster outward spread, source-over), square beam-impact sparks (`beamSpark`), additive radial light bursts (`beamGlow`), combined beam impact (`beamImpact`), afterimage spacing (`emitGhosts`), screen shake, ghost/fx drawing (faction-palette-aware) | `fx.explode`, `flash`, `ring`, `plusBurst`, `bulletExpire`, `beamSpark`, `beamGlow`, `beamImpact`, `emitGhosts`, `setShake`, `update`, `drawGhosts`, `draw` |
| `src/systems/hud.js` | DOM HUD values (including selected Shifter and eligible red-entity count / red-entity cap), XP bar label/fill, hint line (`R` changes Shifter) | `hud.update`, `setHint`, `fmt`, `state` |
| `src/game.js` | `reset()`, per-frame update order, death freeze (1s) + individual per-element x/y spiral & shrink (2s) -> expanding selection screen (0.7s), Shifter selection shrink (0.5s), draw order, resize/rescale, mode pacing, main rAF loop, boot | `game.reset`, `update`, `draw`, `resize`, `select`, `toSelect`, `deathPlace`, `withSpiral` (boots on load) |

Script load order in `index.html`:

1. `config.js`, `util.js`, `state.js`
2. `input.js`, `player.js`, `projectiles.js`
3. `map/windows.js`
4. `entities/entity.js`, `entities/crawler.js`, `entities/shooter.js`, `entities/akimbo.js`, `entities/gunner.js`, `entities/dasher.js`, `entities/beamer.js`
5. `systems/difficulty.js`, `systems/spawner.js`, `systems/xp.js`, `systems/fx.js`, `systems/hud.js`
6. `game.js` (registers listeners, resizes, resets, draws, starts the loop)

Runtime calls between later-loaded modules are safe because every module is loaded before `game.js` calls `init()`.

## Data shapes

All shared collections live on `WH.G`; each object carries its own per-entity state.

### `G` shared state

`W, H, S, DPR`, `t`, `mode` (`select` | `ready` | `play` | `levelup` | `over`), `shifter` (selected id), `keys`, `mouse {x,y}`, `P`, arrays `wins, entities, pending, blueShots, redShots, fx, ghosts`, timers `spawnT, edgeT, gunnerT, lastBlink, dashBuf`, transition state `deathT` (seconds since death), `selectPhase` (`null` | `'expand'` | `'shrink'`) and `selectT` (remaining seconds), counters `kills, stranded, shake, lvl, xp, need, picks`, `capHeld` (red-entity-cap hysteresis latch), `options`, and upgrade state `U { fire, cd, speed, dash, life, dmg, dashAtk, slow, regen, extraDashRate, allyHp, allyHaste, necroLife, allyCount, allyTier, knightSize, n }`. `dashAtk` is the merged Dash strike upgrade (damage + knockback); `extraDashRate` is the Speedrunner-only Extra Dash window-weight upgrade; `knightSize` is the Knight-only attack-size upgrade. `gunnerT` counts down to the next 2-minute Gunner spawn and resets on reset. Boot shows the gray-window Shifter select screen (`select`, expanding in over `CFG.selectExpand` = 0.7s); choosing calls `game.select(id)` -> reset + `ready` while the selection screen shrinks away over `CFG.selectShrink` (0.5s). `R` from any mode immediately calls `game.toSelect()` (resets and shows the selection screen); `C` has no binding. Death enters `over`: gameplay freezes for `CFG.deathPause` (1s), then every drawn element individually spirals/shrinks in x/y over `CFG.deathCollapse` (2s), then `toSelect(true)` shows the selection screen with its 0.7s expansion animation.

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
| `redOrigin` | boolean | Created as a red window; persists after red fades and keeps it out of the normal window cap |
| `fade` | number | Remaining red -> gray fade seconds |
| `help` | `'heal' \| 'bonusXp' \| 'extraDash' \| 'reinforce' \| 'haste' \| 'shield' \| 'freeze' \| null` | Helpful buff variant rolled at creation for non-red windows (`CFG.helpfulChance`) from the current Shifter's weighted pool (`CFG.helperWeights`, with `extraDash` weight multiplied by `1 + speedrunnerDashRateStep * U.extraDashRate`); default pool is `heal` + `bonusXp`, with `extraDash` (Speedrunner), `reinforce` (Commander), and `haste` (Gunner) added per Shifter; `shield`/`freeze` are legacy unreachable. `null` for ordinary/red windows. Consuming one sets `help = null`, reverting it to a normal gray window |
| `used` | boolean | Set when the player first enters a live/blink helpful window; the effect is applied once and the window reverts to gray |

### Entity (`G.entities[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `type` | string | Registry key: `'crawler'`, `'shooter'`, `'akimbo'`, `'gunner'`, `'dasher'`, `'beamer'` |
| `blue` | boolean | `true` for blue player-faction entities (Reinforcements): blue palette, target the nearest red entity, excluded from the red-entity cap, ignored by red shots/blue shots respectively, blue shooters fire blue shots and blue crawlers deal contact damage; `false`/omitted for red entities, which target the nearest blue entity (player or blue entity) and count toward the red cap when regular |
| `x, y, r` | number | Position and radius (`r = S * entityScale * (def.scale || 1)`; Gunner `scale = 1.5`) |
| `hp, hpMax` | number | Current and maximum HP; `<= 0` is culled after the collision/update pass. Blue entities use base HP (no ramp scaling) times `hpMult`; Commander Reinforcements use 75% base health and damage (`0.75`), Necromancer raised allies start at **75% (0.75x) of base max HP** (`CFG.shifters.necroAllyBaseHpMult = 0.75`) times ally-health upgrades |
| `dmgMult, speedMult` | number | Per-entity blue attack damage multiplier and movement-speed multiplier (default 1; Commander Reinforcements 0.75; Necromancer ally haste boosts both) |
| `summoned, commanderAlly, necroAlly` | boolean | Blue summon flags: `summoned` for player-spawned blue units; `commanderAlly` for Commander Reinforcements; `necroAlly` for converted red entities (drains `hpMax / (necroLife + 0.3s * stacks)` HP per second) |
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
| `beamLen, beamHit, beamHits, beamX, beamY, impactT` | number, boolean, array, number, number, number | Beamer firing state: current clipped beam length (clips at the current first blocker, otherwise full map length), whether any target has been hit during this beam, targets already damaged by this beam (one hit per target per beam), current contact point coordinates, and countdown for sustained spark/light emission |
| `target` | entity\|Player\|null | Target chosen each update frame by the shared update frame (`nearestRed` for blue entities, `nearestBlue` for red entities) |
| `touching` | boolean | Set each update when ready and overlapping the current target's contact radius (red) or while blue contact conditions are active; drives palette touch glow |
| `slowT` | number | Remaining slowed seconds from blue-player shots with the slowing-rounds upgrade (red entities only) |
| `freezeT` | number | Remaining seconds frozen by a Freeze Trap (red entities only); while `> 0` the entity is reset to its frame-start position (cannot move), ignores separation pushes and knockback, and draws a cyan ring |
| `invT` | number | Blue-entity post-hit invulnerability timer (`CFG.blueInvuln` = 0.6s); decremented each update |
| `kvx, kvy` | number | Knockback velocity from dash knockback / shield-break knockback, decayed by `dashKbDecay` |
| `lastDashHit` | number | `P.dashN` of the last dash that hit this red entity (one hit per dash) |
| `atkT` | number | Blue-entity contact/melee attack cadence timer (used by blue crawlers and other blue contact types) |

### Pending entity (`G.pending[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `type` | string | Entity type to create |
| `t` | number | Elapsed telegraph time |
| `dur` | number | Telegraph duration (`edgeTele` or the red window's `teleDur`) |
| `x, y` | number | Spawn position (edge, inside a red window, or map-center Gunner spawn) |

### Shots (`G.blueShots[]`, `G.redShots[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `x, y` | number | Position |
| `vx, vy` | number | Velocity (S/s) |
| `a` | number | Blue shots only: facing angle for drawing (`drawBlueShot` also handles oval shots) |
| `dmg` | number (optional) | Per-shot damage override for blue shots (blue-entity shots use `CFG.blueShotDmg * e.dmgMult`; player shots fall back to `U.dmg`); red shots always route through `player.hurt`/`hurtBlue` |
| `blueShot` | boolean (optional) | True for blue-entity shots (skip slowing-rounds effect) |
| `src` | entity\|null (optional) | Red-shot owner (used to knock back a close-range attacker when a shield absorbs the hit and to pick shot color); for blue oval shots, any stored source is ignored for drawing color |
| `oval` | boolean (optional) | Gunner miniboss shot: drawn as a velocity-aligned oval (`gunnerShotLong` x `gunnerShotShort`, both 30% larger) instead of a circle; red Gunner shots move at 3x standard bullet speed, blue Gunner shots also use the bullet-speed multiplier `gunnerShotSpeedMult` |
| `dead` | boolean (temporary) | Marked on collision before filtering |

### FX particle (`G.fx[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `k` | `'dot' \| 'plus' \| 'mini' \| 'sq' \| 'ring' \| 'burst' \| 'flash'` | Particle kind (dot, fully solid white-centered heal plus sign with colored outline, non-glowing white-filled blue-outlined bullet-expiry particle, square beam spark rotated along velocity, expanding shockwave ring, additive radial light burst, radial flash) |
| `x, y` | number | Position |
| `vx, vy` | number | Dot/plus/mini/sq velocity (unused by flash/burst/ring) |
| `l, l0` | number | Remaining and initial life |
| `s` | number | Dot/sq/mini size in S (expiry minis are 50% larger, 25% faster spread); plus particles use `CFG.healPlusMin..healPlusMax` Units (0.26-0.65 Units) |
| `c` | string (optional) | Dot/plus/sq/ring/burst fill or glow colour (defaults to red for dots, arrow/blue for plus, red for sq, accent for ring, arrow for burst; heal bursts pass the healed entity's palette body colour) |
| `drag` | number | Dot/plus/mini/sq velocity damping factor per second |

### Afterimage ghost (`G.ghosts[]`)

| Field | Type | Meaning |
| --- | --- | --- |
| `k` | `'p' \| 'd'` | Player arrow echo or dasher echo |
| `x, y, a` | number | Position and angle |
| `blue` | boolean (dasher) | Faction of the dasher afterimage; selects `WH.pal(g.blue)` |
| `l, l0` | number | Remaining and initial life |

### Player (`G.P`)

`x, y, ang` (aim), `fx, fy` (last move direction), `dx, dy` (dash direction), `cd, cdMax` (dash cooldown), `dashT`, `dashActive` (dashing during this frame; blocks all damage), `dashN` (dash id for one-hit-per-dash tracking), `gacc`, `on` (supported by a live/blink window), `hp, maxHp, inv` (invulnerability timer; `maxHp = CFG.hp + (shifter.hpMod || 0)`, with base `CFG.hp = 3` after the -2 starting HP pass), `fire` (auto-fire timer), `pEmit` (blue particle emission accumulator), `regenT` (regen countdown), `shotN` (Gunner shot counter for every-5th heavy shot), `shield` (legacy one-hit shield; does not stack and clears only when absorbing a hit), `haste, hasteT` (timed Haste status: +35% attack speed for `CFG.hasteDuration` = 3s after entering a Gunner Haste window), `kbx, kby` (remaining queued knockback displacement). Passive glow is derived from cooldown progress: 0 while dashing and just after, fading to 1 as the dash comes off cooldown; the outline color blends from dark-blue to white with the same value. While drawing, a Commander gets a solid darker-blue (`COL.arrow`) ring at `commanderAuraRadius` Units (matching the actual aura, no dash/fill), and a Knight gets an always-visible dashed circular reticle at the pulse center with `knightRadius()` pixels (base `knightAoeRadius` Units, scaled +25% per `knightSize` stack). `player.knightRadius()` is shared by both the pulse and the reticle.

Shifter attack intervals: `player.update` computes `P.fire = (CFG.fireEvery / U.fire) * ((sh.fireIntervalMult || 1) / (sh.fireRateMult || 1)) / (P.haste ? CFG.hasteSpeedMult : 1)`. `CFG.fireEvery = 0.28 / 0.75` makes every Shifter 25% slower than before; Necromancer (`fireRateMult = 0.75`), Gunner (`0.9`), Knight (`fireRateMult = 0.5`, 50% slower), and Commander (`fireIntervalMult = 1.5`, 50% slower) have additional slow penalties. Knight's base AoE radius is 1.4 Units (2 reduced by 30%) and its entity/hitbox size is `sizeMult = 1.3` (+30%), with dash reach scaling 1:1 with that radius. Commander has no bullet-size buff.

## Per-frame update order

`game.update(dt)` is called only in `play` mode and runs strictly in this order:

1. `G.t += dt`; `k = difficulty.ramp()`; `difficulty.updateCap()` maintains the red-entity cap hysteresis latch (latch at cap, release below 60% of cap).
2. Window lifecycle: `windows.update(dt)` (age/fade, `tele -> live` with red fade, `live -> blink` with `canBlink`, `blink -> dead`, cull dead).
3. Window refill/spawn timer: `windows.updateSpawnTimer(dt, k)` (decrement `spawnT`, spawn attempt/reset at the faster configured cadence, then refill immediately up to `difficulty.target()` counting only non-`redOrigin` windows so normal windows always hold the maximum; helpful teal windows count as normal, while a red window may spawn as an extra alongside each refill and never consumes or exceeds the normal cap).
4. Player `player.update(dt)`: read WASD input, tick cooldown/invulnerability/dash buffer, start dash if buffered, `on = windows.supported()`, call `windows.updateHelpful(dt)` (tick Haste status timer and apply helpful-window effects on first entry, reverting each consumed helper to a normal gray window), set `dashActive`, dash movement + ghost echoes **or** walk movement (× Shifter speed) + stranded timer, integrate queued knockback displacement, clamp to screen, aim at mouse, auto-fire timer: interval `(CFG.fireEvery / U.fire) * ((sh.fireIntervalMult || 1) / (sh.fireRateMult || 1)) / (P.haste ? hasteSpeedMult : 1)` (`CFG.fireEvery = 0.28 / 0.75`, `hasteSpeedMult = 1.35` = +35% attack speed for 3s; Necromancer `fireRateMult = 0.75`, Gunner `0.9`, Knight `0.5`, Commander `fireIntervalMult = 1.5`); Knight fires an aim-forward AoE pulse instead of bullets, Gunner increments the shot counter and every 5th shot spawns a heavy AoE projectile, Commander shots are not scaled, Necromancer shots use a 5° spread, homing, and 0.75s lifetime; regen timer/heal + colored plus burst, blue particle emission scaled by cooldown glow (faster during dash strike). A lethal hit sets `G.mode = 'over'`, `G.deathT = 0`, clears keys and returns from `update()` immediately (no spawner/entity/shot/fx simulation that frame).
5. Red spawn timers + pending conversion: `spawner.update(dt, k)` (edge timer + `edgeSpawn` when `redRoom() >= 1`, 2-minute `gunnerT` countdown -> `spawnGunner` pending near map center, advance all `pending.t`, push matured pending as `makeEntity`, filter pending).
6. Entity updates: `entity.updateEntity(e, dt)` for each live entity (tick `hit`, `invT`, `slowT`, `freezeT`; red frozen entities get `spd = 0` and are reset to their frame-start position after dispatch while still drawing/tracking; choose target: red -> `nearestBlue(e)` (player if alive, or a living blue entity), blue -> `nearestRed(e)`; shared frame dispatches `entityTypes[type].update(e, dt, frame)` where `frame = { k, ready, spd, ux, uy, d, frozen, target }`; blue entities always use `spd = 1` and no HP scaling (their `cooldownScale` still applies where their type uses it); integrate decaying knockback (`kvx/kvy`) and clamp to screen.
   - Red contact: if ready, inside contact range of the target, and the type's `contactHurts(e)` returns true (dasher only while `state === 'dash'`, crawler always): if target is the player, `player.hurt('contact', e)` and a crawler additionally queues player knockback of `4r` (`playerKnockback = 4`, twice its body diameter); if target is a blue entity, `hurtBlue(target)`. Red contact never hits blue entities through player collision and vice versa.
   - Blue contact: blue crawlers sweep adjacent living red entities and call `hurtRed` on a `CFG.blueCrawlerHitEvery` cadence while setting `e.touching = true` (blue glow); other blue contact types hit their target on contact with the same cadence.
   - Dash strike: merged damage + knockback upgrade (`dashAtk`), red entities only, once per dash (`lastDashHit`), reach `playerR * 2.5 * S` when owned else old `0.4S`; each stack increases both damage and knockback.
   - If a hit kills the player, `update()` returns early right after the update where death occurred.
7. Commander aura: `entity.commanderAura(dt)` heals living `commanderAlly` blue entities overlapping the player's `CFG.shifters.commanderAuraRadius` Units radius by `CFG.shifters.commanderAuraHeal` (1/3) HP per second, emitting colored `plusBurst` particles every 0.5s while healing.
8. Entity separation: `entity.separateEntities()` (a frozen red entity is never pushed; if both are frozen they are skipped).
9. Blue shots: `projectiles.updateBlueShots(dt)` (tick optional `life`; an expired shot emits a `WH.fx.bulletExpire` burst of 4 larger, 25%-further-apart, non-glowing fading white/blue-outlined `mini` particles and is culled, apply Necromancer homing turn up to `CFG.shifters.necroHomeTurn` rad/s toward the nearest red entity, move, cull to `S*3` padding, collide with non-blue red entities only / per-shot `dmg` or `U.dmg` / `hit = 0.07` / slow timer for non-`blueShot` shots if `U.slow > 0` / 3-particle burst / `killEntity` at HP 0 - kills increment `G.kills` and grant fixed per-type XP reduced 10% (`CFG.xpDropMult`) and scaled 1x -> 2x over 2 minutes - filter dead shots and dead red entities).
10. Red shots: `projectiles.updateRedShots(dt)` (move, cull off-map; check player first using the bullet radius — 30%-smaller standard radius or Gunner oval average radius — + hit radius, skipping player collision while `P.dashActive`; on player hit mark dead and call `player.hurt('shot', b.src)`; otherwise scan living blue entities and on collision mark dead and call `entity.hurtBlue(a)`, which consumes the shot even while the blue target is briefly invulnerable). Beamer beams stop at the first opposing target they currently reach instead of breaking: every fire frame the beam finds the nearest opposing target along the beam (nearest along-beam intersection of the target's circle with the beam rectangle, excluding the player while dashing/invulnerable unless that player was already hit by this beam, or `G.mode !== 'play'`), clamps `beamLen` to that contact point, and deals one hit per target per beam there (tracked in `beamHits`; player through `player.hurt('beam', e)`, otherwise `hurtBlue` for red beams / `hurtRed` for blue beams). On a new hit it emits `WH.fx.beamImpact` (a burst of square `sq` particles plus a light `burst`) and sets `impactT`; while the blocker stays there the beam emits a square `sq` spark every 0.045s and a small `burst` pulse with 25% chance per emission, and `drawBeam` clips the beam to `beamLen` so it visibly ends at the contact point. If the blocker moves out of the beam or dies, the beam extends back to full map length (or clips at the next blocker). If nothing is reached the beam runs the full map length. All player damage sources (bullets, beams, contact, dasher dash) route through `player.hurt(kind, attacker)`, so the shield blocks one instance of any source only after it has collided with the player's actual hitbox; the 4x-radius ring is visual only, and a broken shield knocks a contact/close-range red attacker back by the shield radius.
11. Filter `G.entities` to `hp > 0`.
12. FX: `fx.update(dt)` (shake decay, dot/plus/mini/sq motion and drag, life filter, ghost life/filter).

When the player dies, `update()` returns early at the lethal step (the game is frozen immediately) and `G.mode` is `over`. In `over`, the frame loop calls only `updateOver(dt)` (no gameplay, shots, or fx simulation): `G.deathT` advances for `CFG.deathPause` (1s) with the final frame still drawn, then for `CFG.deathCollapse` (2s) every drawn element is drawn through `withSpiral(x, y, fn)` / `deathPlace(x, y)`, which moves that element independently along its own deterministic spiral (x/y only, no rotation of shapes) and shrinks it around its own anchor; at `deathPause + deathCollapse` it calls `toSelect(true)` to reset and expand the selection screen over `CFG.selectExpand` (0.7s). `ready` and `levelup` do not simulate. `R` from any mode calls `game.toSelect()` (reset + immediate `select` screen with no expansion animation); `C` has no binding.

## Draw order

`game.draw()` clears to `COL.bg`; in `select` mode it returns immediately (the selection screen is a DOM gray window over the cleared canvas). Otherwise in non-`over` modes it applies one screen-shake translate (the two `Math.random()` calls happen every frame, even when amplitude is zero, matching the prototype). In `over`, no whole-canvas transform is used: every window, pending outline, beam, entity, shot, player, ghost, and particle is drawn through `WH.game.withSpiral(x, y, fn)` using its own `deathPlace(x, y)` x/y spiral and per-element shrink around its anchor, with no death rotation:

1. Windows: non-`tele` first (`windows.draw`), then `tele` outlines. Unconsumed helpful windows use the teal/faint-light-blue fill and bar, teal edge/loading ring, and draw a buff label (`Heal`, `Bonus XP`, `Extra Dash`, `Haste`, `Reinforcements`; legacy `Shield`/`Freeze Trap` labels remain) centered below the title bar in every phase; normal/red windows and consumed helpers keep gray/red coloring.
2. If `G.P` is null, restore and return (boot-time draw only).
3. Pending entity outlines (`entity.drawPending` -> type `drawPending` via shared helper).
4. Ghosts (`fx.drawGhosts`; dasher ghosts use their stored `blue` faction palette).
5. Beams (`entityTypes[type].drawBeam` when registered; beamer draws only while `state === 'fire'`, clipped to its `beamLen` so a beam that contacted a target ends there; Gunner draws its two 15%/50%-opacity 45° telegraph sectors while `state === 'aim'`, rotating with `e.ang` and with the 50% sector growing from 0 to full radius over the 2s telegraph). Colors come from `WH.pal(e.blue)`.
6. Entities (`entity.drawEntity` -> spawn-in translate/rotate/scale/alpha -> type `draw`); frozen red entities (`freezeT > 0`) get an extra cyan ring outside the entity shape.
7. Red shots (`projectiles.drawRedShot`; circular standard shots, rotated ellipses for Gunner shots, glow from the source's faction palette).
8. Blue shots (`projectiles.drawBlueShot`; white circle with blue outline or rotated oval for Gunner-style blue shots).
9. Player (`player.draw`): stranded dark-blue pulsing circle when not on a window; weaker/smaller blue radial-gradient glow halo that vanishes after a dash and fades back in during cooldown; larger blue circle body with a 50%-thinner outline that fades from dark-blue to white with the glow (white-hot with blue outline on hit flicker or active dash strike); hollow glowing cyan shield ring at 4x the player radius when `P.shield`; aim pointer at `2.2x` radius with an arc of 20% of a semicircle at 0.5x line width and a half-width arrow sitting at the arc's outer edge; a solid darker-blue `COL.arrow` Commander aura-radius ring at `CFG.shifters.commanderAuraRadius` Units; an always-visible dashed circular Knight reticle at the pulse center with `player.knightRadius()` pixels (base `CFG.shifters.knightAoeRadius` Units, scaled by `knightSize`). Player drawing still runs in `over` (through `withSpiral`) so death elements remain visible.
10. Additive layer (`globalCompositeOperation = 'lighter'`): particles and radial flashes (`fx.draw`, including beam square sparks and additive light bursts).

Resize (`game.resize`) reads the stage rect, caps `DPR` at 2, rescales window rects and entity/pending/shot positions by `new/old W` and `new/old H`, clears ghosts/fx, updates `W,H,S`, updates entity radii with each type's `scale` (so the Gunner stays 1.5x), and redraws.

## How to change X

### Add an entity type

1. Add its tuning block to `CFG` in `src/config.js`.
2. Create `src/entities/<name>.js` and register a neutral type object on `WH.entityTypes` (usable as either red or blue; read colors with `WH.pal(e.blue)`):

   ```js
   WH.entityTypes.myEntity = {
     hp: () => CFG.myEntityHp,
     rotates: true,                         // drawEntity rotates by e.ang before scale
     contactHurts(e) { return false; },     // opt-in; omit/false = no contact damage
     update(e, dt, frame) {                 // frame = { k, ready, spd, ux, uy, d, frozen, target }
       // use e.x, e.y, e.state, e.st, e.dcd, frame.target; push to G.fx/G.ghosts via WH.fx
       // red attacks go through player.hurt()/WH.entity.hurtBlue()/spawnRedShot;
       // blue attacks go through WH.entity.hurtRed()/spawnBlueShot.
     },
     draw(e) {                              // inside spawn-in translated/rotated/scaled frame
       // drawShape() has already called ctx.beginPath(); pathFn adds arc/rect/moveTo/lineTo commands.
       WH.entity.drawShape(e, r => {
         ctx.arc(0, 0, r, 0, TAU);
       }, false);
     },
     drawPending(p) {                       // dashed red telegraph outline
       WH.entity.drawPendingOutline(p, true, r => { /* path commands */ });
     },
     // optional: drawBeam(e) is called in the beam pass before entities
   };
   ```
3. Add `<script src="src/entities/<name>.js"></script>` to `index.html` after `entities/entity.js` (and before `game.js`).
4. Add a line in `WH.spawner.pickType()` in `src/systems/spawner.js` that can return its type id. If the picker caps live/pending counts, count both `G.entities` and `G.pending` like the beamer cap does. `makeEntity(type, x, y, true)` spawns it blue (e.g. from Reinforcements) without changing the type definition.
5. If the entity is a timed miniboss rather than part of `pickType()` (like the Gunner), add its countdown to `G`/`reset()` and its center pending spawn in `spawner.update()` (see `spawnGunner`; it ignores `difficulty.redRoom()`).
6. Run `node build.js` and `node test/sim.js`.

### Add an upgrade

Add a data entry to `UPGRADES` in `src/systems/xp.js`:

```js
{ id: 'myUpgrade', name: 'My upgrade', desc: '+10% something',
  apply() { G.U.myStat *= 1.1; } }
```

`apply` mutates `G.U`, `G.P`, `G.wins` or other shared state on `WH.G` (not module-local copies). Card generation, `Owned xN` counter (`G.U.n[id]`), shuffling, 6-card overlay (`CFG.upgradeChoices`) and `1-6`/click picking are automatic. Use `only: '<shifter id>'` to restrict a card to one Shifter. If the multiplier or stack count is read at runtime, read it from `G.U` at use time (as `player.js`, `entity.js`, `projectiles.js` and `windows.js` do), not cached at load. The pool includes Rapid fire (`fire`), Heavy rounds (`dmg`), Quick dash (`cd`), Window sprint (`speed`), Long dash (`dash`), Sturdy windows (`life`), Extra health (`hp`), merged Dash strike (`dashAtk` = damage + knockback), slowing rounds (`slow`), regeneration (`regen`), Necromancer-only Reinforced dead (`allyHp`), Necrotic haste (`allyHaste`), Lingering undeath (`necroLife`, +0.3s), Commander-only Reinforcement count (`allyCount`) and Elite reinforcements (`allyTier`), Speedrunner-only Momentum windows (`extraDashRate`, +50% Extra Dash window weight per stack), and Knight-only Expanded impact (`knightSize`, +25% attack size per stack).

### Retune difficulty

Edit the numbers in `CFG` (`src/config.js`). `ramp()` in `src/systems/difficulty.js` is `min(1, t / CFG.rampSeconds)` and drives:

- window target (`startTarget -> endTarget`, wobble at full ramp) used as the maximum normal-window cap that `spawnWindow`/`updateSpawnTimer` refill immediately (red windows are excluded via `redOrigin`), and red-entity cap (`capStart -> capEnd`, +50% over the original 5 -> 20 ramp, i.e. 7.5 -> 30) via `difficulty.js`, with spawn hysteresis: latch `capHeld` at the cap and resume regular spawns only once the eligible regular red-entity count (alive + pending, excluding bosses/minibosses/summons/blue entities) drops below `capReleaseFrac` (60%) of the current cap;
- window timings/chances in `windows.js`;
- edge spawn interval in `spawner.js`;
- red HP via `hpScale`, movement via `speedScale`, shooter/akimbo/dasher/beamer cooldown scaling via `cooldownScale` in `difficulty.js` and type files (blue entities ignore HP/speed scaling and use base HP/movement);
- level-gated red spawn mix in `spawner.pickType()`: L1 crawlers only; L2 adds `spawnDasherChance` (35%); L3 adds `spawnShooterChance` (25%); L4 adds `spawnBeamerChance` (15%, capped at `beamerMax` alive or pending) and `spawnAkimboChance` (15%), with the rest going to shooter/dasher/crawler.

Note: to preserve the prototype exactly, the beamer's post-recover cooldown still uses `rand(beamerCdRange) * (1 - 0.3 * k)` in `src/entities/beamer.js` (the original used 0.3 there even though the shared `CFG.shootGain` is 0.4).

### Change a window rule

Window behavior lives in `src/map/windows.js`:

- size: `randSize()` (CFG `0.2..0.34` square / `0.18..0.42` rect fractions are inline in that function);
- placement/reach/overlap: `place()` samples uniform random candidates across the map (up to 2 rounds of 120), requires dash-reach of a live window (`CFG.reachFrac`, `WH.player.dashDistance()`), rejects overlap above `CFG.overlapMax` (40% of the smaller area) or `CFG.overlapWidthMax` (50% of the narrower width) on every round (no relaxation past those caps), and scores only nearest-window closeness (`rectGap`, stronger at <=50% player HP) with random jitter — no map-center bias;
- spawn rate / cap: `CFG.spawnStart`/`CFG.spawnEnd` (much faster), `spawnWindow()` rejects when normal (non-`redOrigin`) windows reach `target()`, `updateSpawnTimer()` immediately refills normal windows up to `target()` while red windows are extra and never count against it;
- red-window chance, lifetime (`CFG.newLifeMult` = +30% for non-starting windows), telegraph, blink duration and pending red-entity count: `spawnWindow()`/`addWindow()` (each refill rolls one optional extra red window);
- helpful windows: `make()` rolls `rollHelp()` for non-red windows using `CFG.helpfulChance` (22%), then a weighted pick (`CFG.helperWeights`, with `extraDash` weight × `1 + CFG.shifters.speedrunnerDashRateStep * U.extraDashRate`) from `WH.shifters.current().helpers`: default `['heal', 'bonusXp']`, plus `extraDash` (Speedrunner), `reinforce` (Commander), or `haste` (Gunner). `updateHelpful(dt)` consumes each window once (`w.used`) and sets `w.help = null` (normal gray). Heal: +`CFG.helpHeal` capped at max HP + one fully solid non-glowing `plusBurst` with white center and colored outline matching the healed entity's color, sized 0.26-0.65 Units; Commander additionally heals all blue reinforcements whose center is inside the rect. Bonus XP: grants `CFG.helpXp` XP scaled by Shifter XP multiplier. Extra Dash: `P.cd = 0`. Haste: `P.hasteT = CFG.hasteDuration` (3s) with +35% attack speed (`CFG.hasteSpeedMult = 1.35`). Reinforcements: Commander spawns 2-3 blue crawlers + `allyCount` extras inside the rect with 75% base health/damage (`CFG.reinforceHpMult`/`reinforceDmgMult = 0.75`), type upgrade rolls weighted crawler/shooter/dasher/akimbo/beamer (shooters most common, beamers rarest). Legacy Shield/Freeze handlers remain unreachable. Helpful windows count as normal for the cap;
- blink safety: `canBlink()` with `CFG.minAlive`, `CFG.blinkStagger`/`blinkStaggerEnd` and `G.lastBlink`;
- phases/fade: `update()`;
- visuals/title bar/dots/flash/dark-gray circular lifetime ring and teal helpful fill/bar/edge/labels (`drawHelpLabel`): `draw()`;
- platform test for the player: `supported()` — circle-vs-rect overlap (`circleTouchesWin` / `playerTouchesWin`) so any part of the player hitbox touching a live/blink window counts as standing on it; helpful-window entry uses the same hitbox-touch test (`pointInWin` remains only for freezing red-entity centers inside the trap rect).

Change the rule in the relevant function and keep shared tuning values in `CFG`. Run the smoke test afterwards.

## Where the original prototype went

| Original function / block | New location |
| --- | --- |
| `CFG` | `src/config.js` |
| `rand, lerp, TAU, wrap, shuffle, mix` | `src/util.js` |
| `rectGap, overlapFrac` | `src/util.js` |
| closure globals (`W,H,S,DPR,t,mode,...`), `U`, `M` | `src/state.js` (`WH.G`, incl. `G.mouse`) |
| `cv, ctx, stage, DOM refs, COL` | `src/state.js` (`WH.dom`, `WH.COL`, `WH.PAL`) |
| `UPGRADES`, `addXp`, `openLevelUp`, `choose` | `src/systems/xp.js` |
| `ramp`, `target`, `redCap`, `redRoom` | `src/systems/difficulty.js` |
| `mk, randSize, place, spawnWindow, canBlink, supported`, window update loop, `drawWindow` (plus `rollHelp`, `updateHelpful`, `drawHelpLabel`, `pointInWin`, `circleTouchesWin`, `playerTouchesWin`) | `src/map/windows.js` |
| `emitGhosts`, `explode`, flash push, `updateFx`, `drawGhost`, `drawFx` | `src/systems/fx.js` |
| `makeEntity`, `updateEntity` shared frame, separation loop, `killEntity`, `drawPending`, `drawEntity` common wrapper, shape path pieces | `src/entities/entity.js` + type files |
| shooter update/draw (gun barrel, range stop, close-range fire boost) | `src/entities/shooter.js` |
| akimbo update/draw (dual gun rectangles, strafe, 2/4-shot bursts from alternating barrels) | `src/entities/akimbo.js` |
| crawler update/draw (oscillating hands, touch glow) | `src/entities/crawler.js` |
| dasher update/draw + arrow telegraph + afterimage emission | `src/entities/dasher.js` |
| gunner miniboss update/telegraph/fire (1.5x-size minigun, center preference) | `src/entities/gunner.js` |
| beamer update/draw, `drawAimRect`, `drawFrontGlow`, `drawBeam` | `src/entities/beamer.js` |
| `pickType`, `edgeSpawn`, `spawnGunner`, pending ticks/conversion | `src/systems/spawner.js` |
| shot spawning, blue/red shot update + collision passes, `drawRedShot`, `drawBlueShot` | `src/projectiles.js` |
| player movement/dash/aim/attack block (Shifter HP/speed/fire rate, `sizeMult()`/`radius()` hitbox scaling, Gunner heavy shot counter, Knight aim-forward AoE pulse and `knightRadius()` size-upgrade scaling), `hurt`, circle player draw/glow/pointer/particles/regen, Commander aura ring, Knight reticle | `src/player.js` |
| `reset`, `update`, `draw`, `resize`, `frame` loop, boot order | `src/game.js` |
| `hud`, `fmt`, `setHint` | `src/systems/hud.js` |
| key/pointer/focus listeners, `begin`, `PICK`, `GAME_KEYS`, `KeyR` immediate return to selection (`KeyC` removed) | `src/input.js` |

## Build and test

```sh
node build.js
node test/sim.js
```

The seeded smoke test chooses Vanilla for the long run, periodically presses R to return to selection, checks 6 upgrade options per level-up, Vanilla-only helpful rolls (`heal` + `bonusXp`), deterministic Shifter kit checks (base HP 3 and base fire interval, HP/speed, merged dash upgrade, Commander fire 50%-slower/no bullet-size buff/aura rate/Heal window/Reinforcements at 75% stats, Gunner every-5th 2-Unit AoE, Knight 1.4-Unit tangent pulse + bullet clear + starting Dash strike + `fireRateMult = 0.5` + 1.3x hitbox/dash-reach scaling + Knight-only +25%-per-stack size upgrade scaling both pulse and `knightRadius()`, Speedrunner-only +50%-per-stack Extra Dash weight upgrade, Necromancer `fireRateMult`/5° spread/halved homing/0.75s lifetime/75%-base raised HP/decay/lifetime +0.3s/all ally upgrades + 4 larger 25%-further-apart non-glowing white/blue-outlined bullet-expiry particles, 1 fully solid 0.26-0.65-Unit heal plus particle, `WH.util.unit()`), selection shrink/expand and death 1s-pause/2s individual non-rotating spiral-collapse/0.7s-expand transitions plus R-to-select (and no `C` binding), deterministic helpful-window behavior, red/blue targeting/combat, and spawner level-gate thresholds. XP progression is driven by fixed per-type red-entity XP drops reduced 10% (`CFG.xpDropMult`) and scaled from 1x to 2x over 120s (`CFG.xpDrop`, `CFG.xpFirstLevel`, `CFG.xpPerLevel`, `CFG.xpScaleSeconds`); the HUD's eligible red-entity count / red-entity cap display and +50% cap ramp are also checked.

For the beamer/beam smoke variant, copy `dist/window-hopper.html`, change `spawnBeamerChance: 0.15` to `spawnBeamerChance: 0.8` and change `const lvl = G.lvl;` in the spawner's picker to `const lvl = 4;`, then pass that copy to `node test/sim.js <copy.html>`. The test requires beamers to spawn and fire at least one beam frame on that variant.

For the akimbo smoke variant, make the same `const lvl = 4;` change and change `spawnAkimboChance: 0.15` to `spawnAkimboChance: 0.8`; the test requires at least one akimbo spawn on that variant.

For the Gunner miniboss smoke variant, copy `dist/window-hopper.html` and change `gunnerEvery: 120` to `gunnerEvery: 4`; the test requires at least one Gunner spawn plus aim, fire and oval-shot frames on that variant.

Note: `index.html` keeps the original optional Google Fonts `<link>` for Space Grotesk; the game code itself is fully inlined in `dist/window-hopper.html`.
