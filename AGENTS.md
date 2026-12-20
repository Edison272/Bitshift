# Window Hopper — Agent Guide

Arcade arena shooter in `window-hopper/`. Plain classic `<script>` files share one global namespace (`WH`); no ES modules, bundler, or framework. Edit `src/`, `index.html`, `docs/`, and `test/`; never edit generated `dist/window-hopper.html` by hand.

Run from `window-hopper/`:

```sh
node build.js      # inline all scripts into dist/window-hopper.html
node test/sim.js   # headless 24,000-frame smoke + deterministic checks
```

`node test/sim.js <file.html>` tests a built copy/variant.

## Units of measurement

- **1 Unit = the crawler enemy's body diameter.** Crawler radius is `S * CFG.entityScale`, so `1 Unit = 2 * S * CFG.entityScale` (use `WH.util.unit()`).
- Express AoE radii, knockback distances, and similar design distances in Units (e.g. Gunner heavy blast radius = 2 Units; Knight base AoE radius = 1.4 Units, scaled by universal attack size).

## Core visual rules

- **Glowing means attacking/harmful.** If an entity or object is glowing, treat it as dangerous while it is in that state.
- **Physical glowing objects have a white center, a colored faction outline, and a transparent/blurred gradient glow.** This applies to charged/attacking entities (e.g. dashers, crawlers, beams) and similar harmful physical effects.
- Every entity has a visible body fill, not just an outline. Palettes are faction-colored via `WH.PAL` (`player`, `red`, `blue`) and `WH.pal(e.blue)`. Entity body and outline saturation reflects health (`WH.entity.healthSat`/`pal(e)`): 100% HP = full faction color, 0% HP = 15% saturation; attack/charge glows stay vivid so glowing still means dangerous.
- Hitting an entity throws solid non-glowing `spill` particles (`WH.fx.spill`/`k: 'spill'`) in that entity's current body color, so it reads as leaking its color; these draw source-over, not additive. They are **60% larger** than the earlier 0.07–0.16 `S` range (`0.112–0.256 S`), and each **shrinks to 50% of its spawn size while fading to zero opacity** over its lifetime.
- The player's normal circle outline is `CFG.playerOutline = 2.5` (**2x thicker**) and **binary, never gray**: white while at least one full dash charge is available (`P.stamina >= 1`), dark (`COL.dark`) otherwise, even at 50% bar fill (`WH.player.outlineColor()`). The passive glow halo and drifting particles still scale with `WH.player.staminaFraction()`.
- Blue crawlers glow blue while attacking adjacent red entities, like red crawlers glow when touching a blue target.
- Any heal emits **one fully solid, non-glowing** plus-sign particle (`CFG.healPlusCount = 1`, `plusBurst`) matching the healed entity's color and sized **0.26–0.65 Units** (+30% over the prior range; `CFG.healPlusMin`/`CFG.healPlusMax`, via `WH.util.unit()`). Each plus has a **solid white center** and a **colored outline**.
- Expiring bullets emit a few fading particles (`WH.fx.bulletExpire`, `k: 'mini'`) with **solid white fill and a blue outline**; they are **50% bigger**, spawn **25% further apart**, and **do not glow**.
- Helpful windows are teal with buff labels; consumed helpful windows revert to ordinary gray windows. Red windows are red telegraph/live windows.
- The HUD shows a large **top-right HP panel** in the same label/value format as the other HUD fields (`HP` label + `#hHp` value, text `hp / maxHp`); the top-left eligible-enemy counter is labeled **`Enemies`**. At bottom-center, a **solid-blue stamina bar** sits directly above the XP bar and is segmented into one slot per dash the Shifter can hold; segment dividers are **10px wide** (`5x` thicker than the old 2px dividers).
- The player is standing on (supported by) a window and enters helpful windows when **any part of their circular hitbox** (`WH.player.radius()` = `S * CFG.playerR * sizeMult`; Knight is 1.3x) overlaps the window rect — not only when the center point is inside. This prevents cracks or edges from dropping movement momentum.
- Beamer beams stop at the first opposing target they reach (not at firing start): the beam clips at the contact point, emits square spark particles plus a light burst, and keeps sparking there while the target blocks it. Each target is damaged once per beam; if the blocker moves out of the beam or is destroyed, the beam extends back to full length (or clips at the next blocker). It deals one hit on contact and then finishes the beam and enters recovery as usual.

## Factions and targeting

- **Color determines faction.** The same entity type in `src/entities/` can be red or blue; definitions are faction-neutral. `e.blue === true` means blue (player faction), `false`/omitted means red.
- **Red entities** target the nearest living **blue** entity (the player if alive, or a living blue entity).
- **Blue entities** target the nearest living **red** entity.
- Red attacks (contact, red shots, red beams) damage whichever blue target they hit first: player via `player.hurt(kind, attacker)` or blue unit via `WH.entity.hurtBlue(e)`.
- Blue attacks (contact, blue shots, blue beams) damage red entities via `WH.entity.hurtRed(e)` / blue-shot collisions.
- Blue entities are excluded from the regular red-entity cap and grant **no kills or XP** when killed; they have a short post-hit invulnerability (`CFG.blueInvuln`, 0.6s) while still consuming incoming shots/beams.
- Player shots are blue shots and pass through blue entities; red shots hit the player first, otherwise blue units.

## Gameplay rules to preserve

### Selection, death, and transitions

- The game boots on the **Shifter selection screen**, styled as a **gray window** (title bar, dots, gray body) centered over a dimmed backdrop. Shifters live in `src/shifters.js` (`WH.shifters`); `G.shifter` stores the selected id. Pick with **1–6**, **Numpad 1–6**, or click. Choosing calls `game.select(id)`, resets into `ready`, and shrinks the selection screen away over **0.5s** (`CFG.selectShrink`).
- **R immediately returns to character selection** from any mode via `game.toSelect()` (resets state, shows the selection screen with no expansion animation). There is **no `C` binding**.
- On death, gameplay **freezes for 1s** (`CFG.deathPause`); then all drawn game elements **individually spiral toward the screen center while shrinking over 2s** (`CFG.deathCollapse`, `deathPlace()`/`withSpiral()`). The spiral affects **x/y positions only**: each element gets its own deterministic turn count and shapes **never rotate** with the collapse (no whole-canvas spin). Then the selection screen **expands back in over 0.7s** (`CFG.selectExpand`, `toSelect(true)`). All dying/closing timings are twice the old values. Pointer input is blocked in `select`/`over`.
- `over` runs only `updateOver(dt)` (no gameplay/fx simulation); `ready` and `levelup` do not simulate either.

### Player, combat, and upgrades

- All Shifters start at base **`CFG.hp = 3`** (reduced by 2 from the old base 5), before Shifter HP modifiers. Base fire interval is **`CFG.fireEvery = 0.28 / 0.75`** (all base attack speed reduced 25%). Shifter `fireRateMult` divides the interval further: Necromancer `0.75` (-25%), Gunner `0.9` (-10%), Knight `0.5` (-50%); Commander keeps `fireIntervalMult = 1.5` (+50% interval, 50% slower). Haste divides the interval by `1.35`.
- Strafer guns are **2x longer** than their original length (`CFG.straferGunLen = 0.68 * 2`).
- Red crawler contact knocks the player back by **twice the crawler's body diameter = `4r`**.
- **Dash strike** is one merged upgrade (`dashAtk`): every stack increases both dash damage and knockback. Its reach is a general property (`player.dashReach()`): **0.6× the current dash distance** when owned, or the short legacy reach (effectively `0.4S` times the Shifter's size) otherwise, then × universal attack size. Base dash distance (`CFG.dashLen * S * G.U.dash`) is **10% longer** (`CFG.dashLen = 5.25 * 1.1`). It hits each red entity at most once per dash (`lastDashHit`).
- **Faster hits** (`fire`, +20% attack speed), **Heavier hits** (`dmg`, +1 damage, including dash strikes), and **Expanded impact** (`atkSize`, +25% size for all player attacks) are universal upgrades available to every Shifter. Attack size scales bullet size, Knight pulse radius, Gunner heavy blast radius, and dash-strike reach.
- Shield absorbs **one instance of any damage source**, does not stack, and clears only when it absorbs a hit that reaches the player hitbox (the 4x-radius ring is visual only). Breaking a shield knocks a contact/close-range red attacker back by the **shield radius**.
- The game starts on a **Shifter selection screen**. Shifters live in `src/shifters.js` (`WH.shifters`) and can differ in starting HP, speed, XP rate, attacks, helper-window pools, and exclusive upgrades. `G.shifter` stores the selected id.
  - **Vanilla**: +1 starting HP, +10% XP.
  - **Speedrunner**: +25% move speed, -1 starting HP, **starts with 2 dash charges** (`dashCount: 2`); window ability **Extra Dash** spawns every 5s (**fully refills stamina**). Exclusive upgrade **Momentum windows** (`momentum`): Extra Dash window cooldown -15% per stack.
  - **Necromancer**: additional -25% attack speed (`fireRateMult = 0.75`), **5° bullet spread**, homing toward the nearest red entity with turn rate **1.0 rad/s** (homing strength reduced 50%), and **0.75s bullet lifetime**. Red deaths convert into decaying blue allies (`necroAlly`) starting at **75% (0.75x) of base max HP** (`CFG.shifters.necroAllyBaseHpMult = 0.75`), draining `hpMax / allyLife()` HP per second over `necroLife + 0.3s * stacks` (base 8s). Exclusive upgrades: ally health (+25% per stack), ally haste (+15% speed/damage per stack), ally lifetime (+0.3s per stack).
  - **Commander**: attacks 50% slower (no bullet-size buff); window ability **Reinforcements** spawns every 7.5s (2–3 blue crawler entities plus +1 per count upgrade, 75% base HP/damage; type upgrade weights shooters > dashers > strafers > beamers). Has a proximity healing aura for nearby blue reinforcements: **4 Unit radius**, heals **~1 HP / 3s** (`commanderAuraHeal = 1/3` HP/s), and draws a **solid darker-blue radius line in the player color** (`COL.arrow`, no dash/fill) around the player as UI. Heal windows also heal all blue reinforcements inside the rect when the Commander enters.
  - **Gunner**: additional -10% attack speed (`fireRateMult = 0.9`); every 5th player shot is a heavy AoE blast (2 Unit radius, increased damage and knockback); window ability **Haste** spawns every 6s (+35% attack speed for 3s).
  - **Knight**: +2 starting HP, additional -50% attack speed (`fireRateMult = 0.5`), starts with Dash strike; replaces bullets with an aim-forward AoE pulse (base **1.4 Unit radius** = 2 reduced by 30% from `CFG.shifters.knightAoeRadius`, center at `P + aim * (R + playerRadius)` so the player only touches its edge) that damages/knocks back red entities and destroys red bullets in range. Knight's hitbox/entity size is **1.3x** (`sizeMult`), scaling its radius 1:1 for movement collisions and red-shot/contact/beam hit checks; dash-strike reach instead follows 0.6× dash distance when owned. Draws an **always-visible dashed circular reticle** at the pulse center showing the pulse radius. Universal **Expanded impact** (`atkSize`): +25% size for all player attacks per stack (`CFG.attackSizeStep = 0.25`); both pulse and reticle read `WH.player.knightRadius()`.
- XP uses fixed per-type red-entity drops (`CFG.xpDrop`) reduced 10% (`CFG.xpDropMult = 0.9`) and scaled **1x -> 2x over 120s** (`xpScaleSeconds`). Only red-entity deaths reward kills/XP.
- **Stamina dash**: every Shifter has a stamina pool measured in dash charges (`P.stamina` / `P.staminaMax`). Base capacity is **1 charge** (`CFG.dashCharges = 1`); Speedrunner's `dashCount: 2` gives **2 charges** and starts full. A dash requires at least **1 full stamina unit** and spends exactly 1, so multiple charges can be spent back-to-back. There is **no separate dash cooldown**: stamina always regenerates at **1 charge per `CFG.dashCooldown * G.U.cd` seconds** (base 1.21s), capped at `staminaMax`. The **Quick dash** upgrade (`cd`, -15% per stack) shortens this recharge time; it does not change dash distance. `G.dashBuf` still buffers a dash press briefly and triggers as soon as a full charge exists. Charging/active dash still blocks all incoming damage and leaves afterimages.
- **Stamina visual**: the player outline is binary — white while `P.stamina >= 1` (a full dash available), dark otherwise — so it never turns gray at intermediate fill; the passive glow halo and drifting particles still scale continuously with `P.stamina / P.staminaMax`. The bar itself has a solid blue fill (no gradient) and thick segment dividers.
- Each level-up offers **6 upgrade choices** (`CFG.upgradeChoices`); pick with **1–6**, **Numpad 1–6**, or click.

### Spawning and difficulty

- Regular red-entity cap is **+50% vs. the original 5 -> 20 ramp** (now `7.5 -> 30`, rounded to `8 -> 30`) and uses **hysteresis**: latching at the cap (`G.capHeld`) and resuming regular spawns only when eligible red entities fall **below 60%** of the current cap (`CFG.capReleaseFrac = 0.6`).
- Bosses, minibosses (Gunner), summons, and blue entities are excluded from the cap count. Red windows are extra and never consume the normal-window cap.
- Regular red type mix is level-gated in `spawner.pickType()` (L1 crawler; later dasher/shooter/strafer/beamer with cap enforcement).
- **Dasher dash travel and charge**: total dash travel is `CFG.dasherDashSpeed * CFG.dasherDashTime * S` (now `33.8 * 0.45 S = 15.21 S`, **30% longer** than 11.7 `S`; the old independent range knob is removed). A dasher only starts charging when its target is within **half the total dash travel distance** (7.605 `S`), which is also the length the charge telegraph arrow grows to.
- **Dasher post-dash recover**: after its dash ends, it keeps moving (affected by slow/freeze) **along its changing heading** while steering that heading back toward its current target over a randomized **0.15–0.35s** (`CFG.dasherTurnMin`/`dasherTurnMax`, stored as `e.turnDur`), carving a curved path toward its target. Speed starts at its dash speed (`CFG.dasherDashSpeed * S`) and **decelerates to the slower recovery speed** (`CFG.dasherSpeed * CFG.dasherRecoverSpeedMult = 0.6 × chase speed`) at `CFG.dasherDecelRateMult = 1.3` (**30% faster than turn progress**, reaching recovery speed early and holding it for the rest of recovery). If it hits an arena wall during the dash or recovery, deceleration stops completely: it bounces inward off the wall with impact particles and follows its target at recovery speed for the rest of the recovery phase. On finishing recovery it resumes `chase` facing the target and its speed **ramps back up to full chase speed** over `CFG.dasherChaseRamp` (1.5s). Turn rate/direction vary naturally with the angle and duration; only the `dash` state deals contact damage. While in the `charge` state it phases through other entities (ignored by separation).

### Windows

- Normal-window cap is separate from red windows; placement has no map-center bias, uses mild nearest-window clustering, and enforces max **40% area** / **50% width** overlap.
- Helpful windows roll `CFG.helpfulChance` (22%) using a weighted pool (`CFG.helperWeights`) from the current Shifter's `helpers`. Every Shifter's random pool is just `heal` and `bonusXp`; character window abilities are not rolled randomly:
  - **Window abilities**: each Shifter with `ability` spawns a new extra teal helpful window on its own cooldown (`CFG.abilityCooldowns`: Speedrunner `extraDash` every 5s, Gunner `haste` every 6s, Commander `reinforce` every 7.5s). The window lives `CFG.abilityWindowLife` (10s) and is excluded from the normal-window cap (like red windows); entering it triggers the same effect. Speedrunner's Momentum upgrade reduces the Extra Dash cooldown by 15% per stack (`CFG.speedrunnerAbilityCdStep`).
  - **Heal**: +2 HP capped at max, emits a single fully solid non-glowing white-centered, colored-outline plus sign matching the healed entity's color (0.26–0.65 Units) if HP rises; when entered by Commander, also heals all blue reinforcements inside the window rect at that moment. Every other heal path (regeneration, Extra health upgrade, Commander Heal/aura on blue units) also emits this plus particle.
  - **Bonus XP**: grants XP (`CFG.helpXp`) on first entry, scaled by the Shifter's XP multiplier.
  - **Extra Dash** (Speedrunner): entering sets `P.stamina = P.staminaMax` (fully refills stamina).
  - **Haste** (Gunner): entering sets `P.hasteT = 3s`; attack speed × `1.35` while active.
  - **Reinforcements** (Commander): entering spawns 2–3 blue crawlers inside the rect (plus +1 per count upgrade stack), with 75% base health/damage (`CFG.reinforceHpMult`/`reinforceDmgMult`), target the nearest red entity, and are excluded from the red cap; type upgrade rolls improved types.
  - Shield and Freeze Trap code paths remain legacy/unreachable and are not in any Shifter pool.
- Consumed helpful windows set `help = null` / `used = true` and render as normal gray windows.

## Naming and wording

- `src/entities/` replaces the old `src/enemies/`; character files, registry, and engine helpers are faction-neutral (`WH.entityTypes`, `WH.entity`, `G.entities`, `makeEntity`, `updateEntity`, `separateEntities`, `drawEntity`, `killEntity`, `nearestRed`, `nearestBlue`, `hurtBlue`, `hurtRed`).
- Use **"red entity" / "blue entity"** in comments, docs, and internal identifiers; **player-facing UI text says "enemies"** instead of "red entities" (e.g. the HUD Enemies counter and upgrade descriptions), since colors/factions may change later. The helpful window's displayed title/label remains **Reinforcements**.
- The strafer entity type is `strafer` (`src/entities/strafer.js`, `CFG.strafer*`, `WH.projectiles.spawnStraferShot`); no `akimbo` naming remains.
- Shots are `G.blueShots` / `G.redShots`; paths `src/projectiles.js`, `updateBlueShots`, `updateRedShots`, `drawBlueShot`, `drawRedShot`.

## Architecture conventions

- Tuning knobs live in `CFG` (`src/config.js`); shared mutable state lives on `G` (`src/state.js`); modules expose `WH.<name>`.
- Update order is fixed in `src/game.js`: time/cap latch -> window lifecycle -> window spawn/refill -> window ability cooldown spawn -> player update -> spawner/pending -> entity updates/contact -> Commander aura -> separation -> blue shots -> red shots -> filter dead -> fx update. A lethal hit sets `over` and returns early from `update()` so gameplay/fx freeze for the death pause; `updateOver` only advances the death timeline.
- Draw order is fixed in `src/game.js`: windows -> pending outlines -> ghosts -> beams -> entities -> red shots -> blue shots -> player (including Commander aura ring and Knight reticle) -> additive particles/flashes (solid `spill`/`plus`/`mini` particles switch to source-over). In `select` mode the canvas clears and the DOM gray-window selection overlay is shown; in `over` each element is drawn through `WH.game.withSpiral(x, y, fn)` using its own `deathPlace(x, y)` x/y spiral and shrink around its own anchor, with no death rotation.
- Any entity type in `WH.entityTypes` must remain usable as either red or blue. New entity files go in `src/entities/`, load after `entities/entity.js` in `index.html`, and must be rebuilt.
- See `window-hopper/docs/ARCHITECTURE.md` for the full file map, data shapes, and change recipes. Keep it in sync with behavior changes.
