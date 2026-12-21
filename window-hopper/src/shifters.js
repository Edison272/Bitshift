/* shifters.js — owns the playable Shifter registry (Vanilla, Speedrunner,
 * Necromancer, Commander, Gunner, Knight), their selection metadata, helper
 * window pools, and small stat queries used by the rest of the game.
 * Reads: WH.G { shifter, U }, WH.CFG.shifters, WH.dom.
 * Exposes: WH.shifters { order, defs, list, get, current, is, renderSelect,
 *          allyLife, allyHpMult, allyHasteMult }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const S = WH.CFG.shifters;
  const CD = WH.CFG.abilityCooldowns || {};

  const order = ['vanilla', 'speedrunner', 'necromancer', 'commander', 'gunner', 'knight'];
  const defs = {
    vanilla: {
      id: 'vanilla', name: 'Vanilla', tagline: 'The basic Shifter',
      desc: 'A reliable all-rounder with no unusual tricks.',
      hpMod: S.vanillaHpBonus, tokenMult: S.vanillaTokenMult,
      helpers: ['heal', 'bonusTokens'],
      traits: ['+1 starting health', 'Gains 10% more tokens']
    },
    speedrunner: {
      id: 'speedrunner', name: 'Speedrunner', tagline: 'Momentum is everything',
      desc: 'Move faster and keep dashing with the Extra Dash window ability.',
      hpMod: S.speedrunnerHpMod, speedMult: S.speedrunnerSpeedMult, dashCount: 2,
      helpers: ['heal', 'bonusTokens'], ability: 'extraDash',
      traits: ['25% faster movement', '-1 starting health', 'Starts with 2 dash charges', 'Window ability: Extra Dash every ' + CD.extraDash + 's (fully refills stamina)', 'Unique upgrade: Extra Dash cooldown -15% per stack']
    },
    necromancer: {
      id: 'necromancer', name: 'Necromancer', tagline: 'Death is a promotion',
      desc: 'Shots slightly home in; defeated enemies rise as decaying blue allies.',
      fireRateMult: S.necroFireRateMult,
      helpers: ['heal', 'bonusTokens'], homing: true,
      traits: ['Fires slower; bullets have a tight 5° spread, slight homing, and 0.75s lifetime', 'Kills convert defeated enemies into decaying blue allies', 'Unique upgrades: ally health, ally haste (speed + damage), ally lifetime (+0.3s)']
    },
    commander: {
      id: 'commander', name: 'Commander', tagline: 'Lead from the front',
      desc: 'Slower shots and a squad of blue reinforcements.',
      fireIntervalMult: S.commanderFireSlowMult,
      helpers: ['heal', 'bonusTokens'], ability: 'reinforce',
      traits: ['Attacks 50% slower', 'Window ability: Reinforcements every ' + CD.reinforce + 's (2-3 crawlers, 75% base stats)', 'Proximity aura heals nearby reinforcements; Heal windows also heal reinforcements inside', 'Unique upgrades: reinforcement count, reinforcement types']
    },
    gunner: {
      id: 'gunner', name: 'Gunner', tagline: 'Big shots, bigger explosions',
      desc: 'Every 5th shot is a heavy area blast. Haste boosts attack speed.',
      fireRateMult: S.gunnerFireRateMult,
      helpers: ['heal', 'bonusTokens'], ability: 'haste',
      traits: ['Every 5th shot is a high-power AoE blast (2 Unit radius)', 'Fires 10% slower', 'Window ability: Haste every ' + CD.haste + 's (+35% attack speed for 3s)']
    },
    knight: {
      id: 'knight', name: 'Knight', tagline: 'No bullets, just impact',
      desc: 'Fires circular AoE explosions in front instead of bullets.',
      hpMod: S.knightHpBonus, attack: 'pulse', sizeMult: S.knightSizeMult,
      fireRateMult: S.knightFireRateMult,
      startingUpgrades: { dashAtk: 1 },
      helpers: ['heal', 'bonusTokens'],
      traits: ['+2 starting health', 'Replaces shooting with a 1.4 Unit aim-forward AoE explosion', 'Fires 50% slower', '30% larger hitbox', 'Explosions knock back enemies and destroy red bullets', 'Starts with the Dash strike upgrade']
    }
  };

  function list() { return order.map(id => defs[id]); }
  function get(id) { return defs[id] || defs.vanilla; }
  function current() { return get(WH.G && WH.G.shifter); }
  function is(id) { return current().id === id; }

  function allyLife() {
    const U = WH.G.U || {};
    return S.necroLife + S.necroLifeStep * (U.necroLife || 0);
  }

  function allyHpMult() {
    const U = WH.G.U || {};
    return 1 + S.necroAllyHpStep * (U.allyHp || 0);
  }

  function allyHasteMult() {
    const U = WH.G.U || {};
    return 1 + S.necroAllyHasteStep * (U.allyHaste || 0);
  }

  function renderSelect() {
    const cards = WH.dom && WH.dom.selectCards;
    if (!cards) return;
    cards.innerHTML = list().map((d, i) =>
      '<button class="card shifter-card" data-id="' + d.id + '">' +
      '<div class="k">' + (i + 1) + '</div>' +
      '<div class="nm">' + d.name + '</div>' +
      '<div class="tag">' + d.tagline + '</div>' +
      '<div class="ds">' + d.desc + '</div>' +
      '<div class="tr">' + d.traits.map(t => '• ' + t).join('<br>') + '</div>' +
      '</button>').join('');
  }

  WH.shifters = { order, defs, list, get, current, is, renderSelect, allyLife, allyHpMult, allyHasteMult };
})();
