/* config.js — owns the single CFG tuning table for the whole game.
 * Reads: nothing.
 * Exposes: WH.CFG (every design and tuning constant).
 */
(function () {
  'use strict';
  const WH = window.WH = window.WH || {};

  // ---- Tuning knobs (all the design numbers live here) ----
  // Distances and speeds are in arrow-lengths (S) and arrow-lengths per second.
  // "ramp" goes 0 -> 1 as level progress reaches levelRamp, and everything that scales hits full intensity at 1.
  const CFG = {
    levelRamp: 20,                                             // level progress needed for 0 -> 1 difficulty (kills, not time)
    // windows
    startWindows: 12, startTarget: 13, endTarget: 7,          // normal window cap wobbles 6-8 at full ramp (red windows are extra)
    windowSizeMult: 0.85,                                     // all windows are 15% smaller for positioning pressure
    windowLifeMult: 1.06,                                     // all window lifetimes +6%
    teleStart: 1.8, teleEnd: 1.0,
    liveStart: [5, 8], liveEnd: [2.2, 3.5],
    blink: 1.3, blinkEnd: 0.9, blinkHz: 7,
    spawnStart: [0.25, 0.45], spawnEnd: [0.06, 0.12],         // faster window spawn attempts (map also refills immediately to target)
    newLifeMult: 1.3,                                         // non-starting windows live 30% longer
    overlapMax: 0.4, overlapWidthMax: 0.5, reachFrac: 0.8, minAlive: 2, blinkStagger: 0.7, blinkStaggerEnd: 0.35, // max overlap: 40% area, 50% width
    redStart: 0.2, redEnd: 0.7, redAfter: 4,                  // chance a new window is red
    redSpawnStart: 1, redSpawnEnd: 4.5, redFade: 0.8,        // red entities dropped per red window
    // helpful windows (teal; never red; count toward the normal cap)
    helpfulChance: 0.22,                                     // chance a normal window is helpful
    helpHeal: 2,                                               // heal buff amount (also heals Commander reinforcements in the rect)
    helpXp: 2,                                                 // Bonus XP window grant
    healPlusMin: 0.26, healPlusMax: 0.65, healPlusCount: 1,    // one fully solid heal plus per heal; 30% larger size range (Units)
    helperWeights: { heal: 1, bonusXp: 1 },
    // character window abilities: spawned as new helpful windows on a cooldown
    // instead of being rolled randomly (default Heal/Bonus XP windows stay random)
    abilityCooldowns: { extraDash: 5, haste: 6, reinforce: 7.5 }, // all ability cooldowns halved
    abilityWindowLife: 10,                                    // seconds an ability window stays on the map
    // downloadable upgrade windows (extra type, own cap, drawn above everything)
    upgrades: {
      minorTime: [1, 1.5], majorTime: [2.5, 4],               // base download band by tier (50% faster than original)
      stackTimeMult: 1.2, stackTimeCap: 3,                     // each owned stack makes the next download longer
      lifeFactor: 0.75,                                        // upgrade lifetime = gray life + download time * 0.75 (+6% with all windows)
      capStart: 1, capEnd: 3, capLevel: 6,                      // concurrent upgrade windows scale with player level: 1 -> 2 (L4) -> 3 (L6)
      firstDelay: 6.4, cooldownStart: 12.8, cooldownEnd: 7.2,  // independent spawn timer (25% faster cadence)
      minorWeight: [1.0, 0.55], majorWeight: [0.2, 1.4],       // rarity weighting across level progress
      mysteryChance: 0.25, mysteryChoices: 3, mysteryTime: [1.5, 2.5], // 25% of upgrade windows offer a 3-card choice after download
      multishotSpreadDeg: 9, homingTurnStep: 1.0,              // universal shot upgrades (doubled strength)
      splashRadiusUnits: 1.4, splashRadiusStep: 0.5, splashDmgFrac: 1.0, splashDmgStep: 0.2, splashDmgMax: 1.6
    },
    shieldRadiusMult: 4,                                       // shield ring radius vs player radius; also shield-break knockback distance (legacy)
    hasteSpeedMult: 1.35, hasteDuration: 3,                   // +35% attack speed for 3s after entering a Gunner Haste window
    freezeDuration: 3,                                         // legacy freeze duration
    // Commander blue reinforcements (2-3 crawlers, 75% base health/damage)
    reinforceMin: 2, reinforceMax: 3, blueShotSpeed: 16, blueShotDmg: 1, blueCrawlerHitEvery: 0.5,
    reinforceHpMult: 0.75, reinforceDmgMult: 0.75,
    blueInvuln: 0.6,                                           // blue entities are immune for 0.6s after taking a hit
    // Shifters. Distances are in Units: 1 Unit = crawler diameter = 2 * S * entityScale.
    shifters: {
      vanillaHpBonus: 1, vanillaXpMult: 1.1,
      speedrunnerSpeedMult: 1.25, speedrunnerHpMod: -1,
      speedrunnerAbilityCdStep: 0.3,                           // -30% Extra Dash window cooldown per Momentum windows stack
      necroFireRateMult: 0.75,                                 // Necromancer additional -25% attack speed
      necroHomeTurn: 1.0,                                      // radians/sec homing turn rate (reduced 50%)
      necroSpreadDeg: 5, necroShotLife: 0.75,                  // Necromancer bullet spread / lifetime (seconds)
      necroLife: 8, necroLifeStep: 0.6,                        // raised-ally base lifetime + 0.6s per upgrade stack
      necroAllyBaseHpMult: 0.75,                             // raised allies start at 0.75x base max HP
      necroAllyHpStep: 0.5, necroAllyHasteStep: 0.3,           // per-stack health and speed/damage multipliers for raised allies
      commanderFireSlowMult: 1.5,                              // attacks 50% slower (no bullet-size buff)
      commanderAuraRadius: 4, commanderAuraHeal: 1 / 3,        // proximity aura radius (Units), heals ~1 HP / 3s
      commanderCountStep: 2,                                   // +2 reinforcements per count upgrade
      gunnerFireRateMult: 0.9,                                 // Gunner additional -10% attack speed
      gunnerHeavyEvery: 5, gunnerHeavyDmgMult: 2.5, gunnerHeavyRadius: 2, gunnerHeavyKnockback: 1.5, // AoE radius/knockback in Units
      knightHpBonus: 2, knightFireRateMult: 0.5,               // Knight attacks 50% slower
      knightSizeMult: 1.3,                                     // Knight hitbox/entity size (dash-attack reach scales with player radius for everyone)
      knightAoeRadius: 1.4, knightKnockback: 1.5,              // AoE base radius (Units)
      knightDmgMult: 1
    },
    // death / selection transitions (seconds; dying sequence doubled)
    deathPause: 1.0, deathCollapse: 2.0, selectExpand: 0.7, selectShrink: 0.5,
    // player
    walk: 11, slowMult: 0.3,
    playerR: 0.34 * 1.5,                                       // player circle radius in S (50% larger)
    playerOutline: 2.5,                                        // 2x thicker binary outline: white with a full dash charge, dark otherwise
    pointerTri: 0.2 * 2.75,                                    // aim arrow reference scale (width is half its base)
    pointerArcWidth: 2.5 * 0.5,                                // aim arc is 0.5x as thick
    pointerDist: 2.2,                                          // aim arc radius multiplier (slightly farther out)
    glowR: 2.0, glowAlpha: 0.36,                               // weaker, smaller passive glow gradient
    dashLen: 5.25 * 1.1, dashTime: 0.052 / 1.25 + 0.2, dashCooldown: 0.55 * 2.2, // 10% longer dash; cooldown = seconds to regenerate one dash charge
    dashCharges: 1,                                            // default stamina segments; Speedrunner starts with 2
    dashRangeFrac: 0.6,                                        // dash strike/knockback reach = 0.6x current dash distance once dashAtk is owned
    dashLegacyMult: 0.4 / (0.34 * 1.5),                        // short dash reach without dashAtk (x player radius, same as old 0.4S)
    attackSizeStep: 0.5,                                       // +50% size for every player attack per Expanded impact stack
    playerKbRate: 12,                                          // fraction per second of queued player knockback applied
    pGhost: 0.6, tGhost: 1.0, ghostLife: 0.35,                // afterimage spacing (arrow-lengths) and fade time
    hp: 3, invuln: 1.2,                                        // all starting HP reduced by 2 from old base 5
    fireEvery: 0.28 / 0.75, shotSpeed: 30,                     // all base attack speed reduced 25% (interval /0.75)
    spreadDeg: 20, spreadArcFrac: 0.2,                        // default 20 degree bullet spread; arc = 20% of a semicircle
    regenEvery: 8, regenStep: 0.8, regenMin: 2.5, regenHeal: 2, // regen heals 2 HP per tick; each extra stack shortens interval
    // xp: fixed per-type XP drops reduced 10% overall, then scaled 1x -> 2x over xpScaleSeconds (2 minutes)
    xpDrop: { crawler: 1, dasher: 2, shooter: 2, strafer: 3, beamer: 4, gunner: 15 },
    xpDropMult: 0.9,                                          // all red-entity XP drops reduced by 10%
    xpScaleSeconds: 120, xpFirstLevel: 3, xpPerLevel: 2,
    // entities (shared by both factions)
    entityScale: 0.56,                                         // entity radius vs arrow length
    spawnCooldown: 1, spawnSlow: 0.4,
    capStart: 5 * 1.5, capEnd: 20 * 1.5, capReleaseFrac: 0.6, // red-entity cap +50%: 7.5 -> 30; hysteresis: stop regular spawns at cap, resume below 60% of cap
    edgeStart: 3.5, edgeEnd: 1.1, edgeTele: 1.1,
    speedGain: 0.35, shootGain: 0.4, hpGain: 0.6,             // extra intensity at full ramp
    redShotR: 0.28 * 0.7, redShotHitR: 0.35,                  // red shooter/strafer bullets are 30% smaller
    slowTime: 2.5, slowBase: 0.6, slowPerStack: 0.3, slowMax: 0.9, // doubled bullet slow effect
    dashDmg: 2, dashKbSpeed: 36, dashKbDecay: 10,             // doubled dash attack damage / knockback impulse
    // crawler (slow contact grunt)
    crawlerHp: 3, crawlerSpeed: 1.8,
    crawlerStride: 0.8, crawlerArmRadius: 0.34, crawlerArmOffset: 0.95, crawlerArmSwing: 0.55,
    // shooter
    shooterHp: 5, shooterSpeed: 3, shooterRange: 12 * 1.35, shooterShootEvery: [1.5, 1.5], // base: 1 shot per 1.5s
    bulletSpeed: 7, strafeSpeed: 4,
    shooterCloseRate: 1.5, shooterCloseRange: 7,              // +50% attack speed inside this range (S)
    // strafer (dual-gun strafing shooter variant)
    straferHp: 5, straferSpeed: 3, straferRange: 12, straferStrafeRange: 7,
    straferGunOffset: 0.46, straferGunGx: 0.45, straferGunLen: 0.68 * 2, straferGunW: 0.32, // gun length doubled
    straferBurst: 2, straferEvery: 2.5, straferBurstGap: 0.3,    // 2 bullets, 0.3s apart, every 2.5s
    straferCloseBurst: 4, straferCloseEvery: 1.5,               // inside strafe range: 4 bullets every 1.5s
    closeStrafeRate: 1, closeStrafeSpeed: 1.5,                // up close: faster and more frequent strafing
    // dasher
    dasherHp: 4, dasherSpeed: 4.5, chargeTime: 0.75, dasherDashSpeed: 33.8, dasherDashTime: 0.45, // total dash travel 15.21 S; charge when target is within half of it
    dasherTurnMin: 1.1, dasherTurnMax: 1.6,                   // post-dash steering/turn-back duration (seconds)
    dasherRecoverSpeedMult: 0.6,                              // post-dash recover end speed vs. normal chase speed
    dasherDecelRateMult: 1.6,                                 // post-dash deceleration rate (+60%)
    dasherChaseRamp: 1.5,                                     // seconds to accelerate from recover speed back to chase speed
    dasherDashCdRange: [1.8, 2.6],
    // beamer
    beamerMax: 2,                                             // at most 2 alive or pending
    beamerHp: 8, beamerSpeed: 2.2, beamerKeep: 8,
    aimTime: 1.5, aimLock: 0.4,                               // telegraph length; aim freezes for the last part
    beamTime: 1, beamerRecover: 0.8, beamerCdRange: [2.2, 3.2],
    // gunner miniboss (spawns every 2 minutes near the map center)
    gunnerEvery: 120, gunnerScale: 1.5, gunnerSpawnJitter: 1.5, // half the old 3x size
    gunnerHp: 60, gunnerSpeed: 1.2, gunnerCenterRadius: 6,
    gunnerTurn: 1, gunnerTele: 2,                             // 1s rotation inside the 2s telegraph
    gunnerArcDeg: 45, gunnerArcLen: 14,
    gunnerFireTime: 3, gunnerShotEvery: 0.2 / 1.5, gunnerShots: 23, // +50% fire rate (23 shots fit in 3s)
    gunnerShotSpeedMult: 3,                                   // 3x standard bullet speed
    gunnerShotLong: 0.27 * 1.3, gunnerShotShort: 0.15 * 1.3,  // 30% larger oval shots
    gunnerMuzzle: 2.6,
    // level-based red spawn chances
    spawnDasherChance: 0.35, spawnShooterChance: 0.25, spawnBeamerChance: 0.15, spawnStraferChance: 0.15
  };

  WH.CFG = CFG;
})();
