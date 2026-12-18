/* config.js — owns the single CFG tuning table for the whole game.
 * Reads: nothing.
 * Exposes: WH.CFG (every design and tuning constant).
 */
(function () {
  'use strict';
  const WH = window.WH = window.WH || {};

  // ---- Tuning knobs (all the design numbers live here) ----
  // Distances and speeds are in arrow-lengths (S) and arrow-lengths per second.
  // "ramp" goes 0 -> 1 over rampSeconds, and everything that scales hits full intensity at 1.
  const CFG = {
    rampSeconds: 300,
    // windows
    startWindows: 12, startTarget: 13, endTarget: 7,          // normal window cap wobbles 6-8 at full ramp (red enemy windows are extra)
    teleStart: 1.8, teleEnd: 1.0,
    liveStart: [5, 8], liveEnd: [2.2, 3.5],
    blink: 1.3, blinkEnd: 0.9, blinkHz: 7,
    spawnStart: [0.25, 0.45], spawnEnd: [0.06, 0.12],         // faster window spawn attempts (map also refills immediately to target)
    newLifeMult: 1.3,                                         // non-starting windows live 30% longer
    overlapMax: 0.4, overlapWidthMax: 0.5, reachFrac: 0.8, minAlive: 2, blinkStagger: 0.7, blinkStaggerEnd: 0.35, // max overlap: 40% area, 50% width
    redStart: 0.2, redEnd: 0.7, redAfter: 4,                  // chance a new window is red
    redEnemiesStart: 1, redEnemiesEnd: 4.5, redFade: 0.8,   // enemies dropped per red window
    // helpful windows (teal; never red; count toward the normal cap)
    helpfulChance: 0.22,                                     // chance a normal window is helpful
    helpHeal: 2,                                               // heal buff amount
    shieldRadiusMult: 4,                                       // shield ring radius vs player radius
    hasteMult: 0.8,                                            // fire-interval multiplier while Haste is active (20% faster; lasts window lifetime)
    freezeDelay: 2, freezeDuration: 3,                         // trap delay; frozen enemy duration
    // player
    walk: 11, slowMult: 0.3,
    playerR: 0.34 * 1.5,                                       // player circle radius in S (50% larger)
    playerOutline: 2.5 * 0.5,                                  // white outline is 50% thinner
    pointerTri: 0.2 * 2.75,                                    // aim arrow reference scale (width is half its base)
    pointerArcWidth: 2.5 * 0.5,                                // aim arc is 0.5x as thick
    pointerDist: 2.2,                                          // aim arc radius multiplier (slightly farther out)
    glowR: 2.0, glowAlpha: 0.36,                               // weaker, smaller passive glow gradient
    dashLen: 5.25, dashTime: 0.052 / 1.25 + 0.2, dashCooldown: 0.55 * 2.2, // base duration +0.2s, -25% distance, +120% cooldown
    pGhost: 0.6, tGhost: 1.0, ghostLife: 0.35,                // afterimage spacing (arrow-lengths) and fade time
    hp: 5, invuln: 1.2,
    fireEvery: 0.28, shotSpeed: 30,                           // player fire interval doubled (50% slower)
    spreadDeg: 20, spreadArcFrac: 0.2,                        // 20 degree bullet spread; arc = 20% of a semicircle
    regenEvery: 8, regenStep: 0.8, regenMin: 2.5,             // regen heal interval; each extra stack shortens it
    // xp
    firstLevelKills: 3, killsPerLevel: 2,                     // 3 kills first, then +2 each level
    upgradeChoices: 6,                                        // cards offered per level-up
    // enemies (shared)
    enemyScale: 0.56,                                         // enemy radius vs arrow length
    spawnCooldown: 1, spawnSlow: 0.4,
    capStart: 5, capEnd: 20,
    edgeStart: 3.5, edgeEnd: 1.1, edgeTele: 1.1,
    speedGain: 0.35, shootGain: 0.4, hpGain: 0.6,             // extra intensity at full ramp
    enemyShotR: 0.28 * 0.7, enemyShotHitR: 0.35,              // shooter/akimbo bullets are 30% smaller
    slowTime: 2.5, slowBase: 0.3, slowPerStack: 0.15, slowMax: 0.7, // bullet slow effect
    dashDmg: 1, dashKbSpeed: 18, dashKbDecay: 10,             // dash attack damage / knockback impulse
    // crawler (slow contact grunt)
    crawlerHp: 3, crawlerSpeed: 1.8,
    crawlerStride: 0.8, crawlerArmRadius: 0.34, crawlerArmOffset: 0.95, crawlerArmSwing: 0.55,
    // shooter
    shooterHp: 5, shooterSpeed: 3, shooterRange: 12 * 1.35, shooterShootEvery: [1.5, 1.5], // base: 1 shot per 1.5s
    bulletSpeed: 7, strafeSpeed: 4,
    shooterCloseRate: 1.5, shooterCloseRange: 7,              // +50% attack speed inside this range (S)
    // akimbo (dual-gun strafing shooter variant)
    akimboHp: 5, akimboSpeed: 3, akimboRange: 12, akimboStrafeRange: 7,
    akimboGunOffset: 0.46, akimboGunGx: 0.45, akimboGunLen: 0.68, akimboGunW: 0.32,
    akimboBurst: 2, akimboEvery: 2.5, akimboBurstGap: 0.3,    // 2 bullets, 0.3s apart, every 2.5s
    akimboCloseBurst: 4, akimboCloseEvery: 1.5,               // inside strafe range: 4 bullets every 1.5s
    closeStrafeRate: 1, closeStrafeSpeed: 1.5,                // up close: faster and more frequent strafing
    // dasher
    dasherHp: 4, dasherSpeed: 4.5, dasherRange: 20, chargeTime: 0.75, dasherDashSpeed: 26, dasherDashTime: 0.45,
    recover: 0.6, dasherDashCdRange: [1.8, 2.6],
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
    // level-based grunt spawn chances
    spawnDasherChance: 0.35, spawnShooterChance: 0.25, spawnBeamerChance: 0.15, spawnAkimboChance: 0.15
  };

  WH.CFG = CFG;
})();
