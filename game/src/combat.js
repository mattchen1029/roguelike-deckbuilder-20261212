// Turn-based combat engine: energy, hand, draw/discard piles, enemy
// intents and status effects. Pure state mutation — rendering lives in
// render.js and every function returns events the UI turns into floaters.

import { ENEMIES, cardDef } from './cards.js';

export function makeEnemy(rng, kind, hpScale = 1) {
  const def = ENEMIES[kind];
  const hp = Math.round(rng.int(def.hp[0], def.hp[1]) * hpScale);
  return {
    kind, name: def.name, shape: def.shape, hue: def.hue,
    hp, maxHp: hp, block: 0, str: 0, weak: 0, vuln: 0, poison: 0,
    elite: !!def.elite, boss: !!def.boss,
    moveIdx: rng.int(0, def.moves.length - 1), intent: null,
  };
}

export function chooseIntent(rng, enemy) {
  const moves = ENEMIES[enemy.kind].moves;
  enemy.moveIdx = (enemy.moveIdx + 1) % moves.length;
  if (rng.chance(0.18)) enemy.moveIdx = rng.int(0, moves.length - 1);
  enemy.intent = moves[enemy.moveIdx];
  return enemy.intent;
}

export function intentText(enemy) {
  const m = enemy.intent;
  if (!m) return '';
  if (m.k === 'attack') {
    let v = m.v + enemy.str;
    if (enemy.weak > 0) v = Math.floor(v * 0.75);
    const hits = m.hits ? `×${m.hits}` : '';
    const extra = m.steal ? ' · steals gold' : m.poison ? ` · +${m.poison} Poison` : '';
    return `⚔ ${v}${hits}${extra}`;
  }
  if (m.k === 'defend') return `🛡 Block ${m.v}${m.str ? ` · +${m.str} Str` : ''}`;
  if (m.k === 'buff') return `⬆ +${m.str} Strength`;
  if (m.k === 'debuff') {
    const parts = [];
    if (m.weak) parts.push(`${m.weak} Weak`);
    if (m.vuln) parts.push(`${m.vuln} Vulnerable`);
    return `⬇ ${parts.join(' · ')}`;
  }
  if (m.k === 'status') return `🃏 Adds ${m.card === 'burn' ? 'Burn' : 'Wound'}`;
  return '';
}

export function startCombat(run, kinds) {
  const scale = run.relics.includes('crown') ? 1.15 : 1;
  const c = {
    enemies: kinds.map((k) => makeEnemy(run.rng, k, scale)),
    drawPile: run.rng.shuffle(run.deck.map((card) => ({ ...card }))),
    hand: [], discard: [], exhausted: [],
    energy: 0, maxEnergy: 3 + (run.relics.includes('crown') ? 1 : 0),
    turn: 0, attacksPlayed: 0,
    block: run.relics.includes('anchor') ? 10 : 0,
    str: run.relics.includes('whetstone') ? 1 : 0,
    dex: 0, weak: 0, vuln: 0, poison: 0, tempStr: 0,
    intangible: 0, barricade: false, phoenix: false, over: null,
  };
  if (run.relics.includes('bloodvial')) run.hp = Math.min(run.maxHp, run.hp + 6);
  run.combat = c;
  for (const e of c.enemies) chooseIntent(run.rng, e);
  beginPlayerTurn(run, true);
  return c;
}

export function drawCards(run, n, events = []) {
  const c = run.combat;
  for (let i = 0; i < n; i++) {
    if (c.hand.length >= 10) break;
    if (c.drawPile.length === 0) {
      if (c.discard.length === 0) break;
      c.drawPile = run.rng.shuffle(c.discard);
      c.discard = [];
      events.push({ target: 'log', text: 'Discard shuffled into draw pile.' });
    }
    c.hand.push(c.drawPile.pop());
  }
  return events;
}

function beginPlayerTurn(run, first = false) {
  const c = run.combat;
  c.turn += 1;
  c.attacksPlayed = 0;
  c.tempStr = 0;
  if (!c.barricade) c.block = first ? c.block : 0;
  c.energy = c.maxEnergy
    + (first && run.relics.includes('lantern') ? 1 : 0)
    + (c.phoenix ? 1 : 0)
    + (run.relics.includes('hourglass') && c.turn % 3 === 0 ? 1 : 0);
  let draw = 5 + (first && run.relics.includes('boots') ? 1 : 0) + (c.phoenix ? 1 : 0);
  drawCards(run, draw);
}

function damageEnemy(run, enemy, raw, events) {
  let amount = raw;
  if (enemy.vuln > 0) amount = Math.floor(amount * 1.5);
  const blocked = Math.min(enemy.block, amount);
  enemy.block -= blocked;
  const dealt = amount - blocked;
  enemy.hp -= dealt;
  events.push({
    target: run.combat.enemies.indexOf(enemy),
    text: dealt > 0 ? `-${dealt}` : 'Blocked', cls: dealt > 0 ? 'dmg' : 'blk',
  });
  if (enemy.hp <= 0) events.push({ target: 'log', text: `${enemy.name} crumbles to ash.` });
  return dealt;
}

function damagePlayer(run, raw, events, source = null) {
  const c = run.combat;
  let amount = raw;
  if (c.vuln > 0) amount = Math.floor(amount * 1.5);
  if (c.intangible > 0) amount = Math.min(amount, 1);
  const blocked = Math.min(c.block, amount);
  c.block -= blocked;
  const dealt = amount - blocked;
  run.hp -= dealt;
  events.push({ target: 'player', text: dealt > 0 ? `-${dealt}` : 'Blocked', cls: dealt > 0 ? 'hurt' : 'blk' });
  if (source && dealt > 0 && run.relics.includes('thorns') && source.hp > 0) {
    damageEnemy(run, source, 3, events);
  }
  if (run.hp <= 0) { run.hp = 0; c.over = 'lose'; }
  return dealt;
}

export function cardNeedsTarget(def) {
  if (def.unplayable) return false;
  if (def.all) return false;
  return Boolean(def.dmg || def.poison || def.weak || def.vuln
    || def.doublePoison || def.dmgFromBlock || def.perAttack);
}

export function playCard(run, handIndex, targetIndex = 0) {
  const c = run.combat;
  const card = c.hand[handIndex];
  if (!card || c.over) return { ok: false, events: [] };
  const def = cardDef(card);
  if (def.unplayable) return { ok: false, reason: 'Unplayable', events: [] };
  if (def.cost > c.energy) return { ok: false, reason: 'Not enough Energy', events: [] };
  const alive = c.enemies.filter((e) => e.hp > 0);
  const target = c.enemies[targetIndex]?.hp > 0 ? c.enemies[targetIndex] : alive[0];
  c.energy -= def.cost;
  c.hand.splice(handIndex, 1);
  const events = [{ target: 'log', text: `Played ${def.name}.` }];
  if (def.type === 'Attack') c.attacksPlayed += 1;

  const targets = def.all ? alive : (target ? [target] : []);
  if (def.dmg || def.dmgFromBlock || def.perAttack) {
    let base = def.dmgFromBlock ? c.block + (def.bonus || 0)
      : def.perAttack ? def.dmg * Math.max(1, c.attacksPlayed - 1 || 1)
      : def.dmg;
    if (!def.dmgFromBlock) base += c.str + c.tempStr;
    if (c.weak > 0) base = Math.floor(base * 0.75);
    for (const t of targets) {
      for (let h = 0; h < (def.hits || 1); h++) if (t.hp > 0) damageEnemy(run, t, base, events);
    }
  }
  for (const t of targets) {
    if (def.poison) { t.poison += def.poison; events.push({ target: c.enemies.indexOf(t), text: `☠ ${t.poison}`, cls: 'psn' }); }
    if (def.weak) t.weak += def.weak;
    if (def.vuln) t.vuln += def.vuln;
    if (def.doublePoison) t.poison *= 2;
  }
  if (def.block) {
    const gained = def.block + c.dex;
    c.block += gained;
    events.push({ target: 'player', text: `🛡 +${gained}`, cls: 'blk' });
  }
  if (def.doubleBlock) c.block *= 2;
  if (def.str) c.str += def.str;
  if (def.dex) c.dex += def.dex;
  if (def.tempStr) c.tempStr += def.tempStr;
  if (def.doubleStr) c.str *= 2;
  if (def.intangible) c.intangible += def.intangible;
  if (def.barricade) c.barricade = true;
  if (def.phoenix) c.phoenix = true;
  if (def.energy) c.energy += def.energy;
  if (def.hpLoss) { run.hp = Math.max(1, run.hp - def.hpLoss); events.push({ target: 'player', text: `-${def.hpLoss}`, cls: 'hurt' }); }
  if (def.secondWind) {
    const kept = [];
    let count = 0;
    for (const h of c.hand) {
      if (cardDef(h).type === 'Attack') kept.push(h);
      else { c.exhausted.push(h); count += 1; }
    }
    c.hand = kept;
    const gained = (def.block || 6) + c.dex * count;
    c.block += gained;
    events.push({ target: 'player', text: `🛡 +${gained}`, cls: 'blk' });
  }
  if (def.addBurn) c.discard.push({ id: 'burn', up: false });
  if (def.draw) drawCards(run, def.draw, events);

  if (def.exhaust || def.type === 'Power') c.exhausted.push(card);
  else c.discard.push(card);

  if (c.enemies.every((e) => e.hp <= 0)) c.over = 'win';
  return { ok: true, events, def };
}

function tickStatuses(run, events) {
  const c = run.combat;
  for (const e of c.enemies) {
    if (e.hp > 0 && e.poison > 0) {
      e.hp -= e.poison;
      events.push({ target: c.enemies.indexOf(e), text: `☠ -${e.poison}`, cls: 'psn' });
      e.poison -= 1;
    }
    if (e.weak > 0) e.weak -= 1;
    if (e.vuln > 0) e.vuln -= 1;
  }
  if (c.weak > 0) c.weak -= 1;
  if (c.vuln > 0) c.vuln -= 1;
  if (c.intangible > 0) c.intangible -= 1;
}

export function endTurn(run) {
  const c = run.combat;
  const events = [];
  if (c.over) return events;
  // Burns smoulder in hand, then the hand is discarded.
  for (const card of c.hand) {
    if (card.id === 'burn') {
      run.hp = Math.max(0, run.hp - 2);
      events.push({ target: 'player', text: '🔥 -2', cls: 'hurt' });
      if (run.hp <= 0) c.over = 'lose';
    }
  }
  c.discard.push(...c.hand);
  c.hand = [];
  if (c.over) return events;

  // Enemies act on the intents they showed all turn.
  for (const e of c.enemies) {
    if (e.hp <= 0 || c.over) continue;
    e.block = 0;
    const m = e.intent;
    if (m.k === 'attack') {
      let v = m.v + e.str;
      if (e.weak > 0) v = Math.floor(v * 0.75);
      for (let h = 0; h < (m.hits || 1); h++) damagePlayer(run, v, events, e);
      if (m.steal) {
        const stolen = Math.min(run.gold, m.steal);
        run.gold -= stolen;
        events.push({ target: 'log', text: `${e.name} steals ${stolen} gold!` });
      }
      if (m.poison) c.poison += m.poison;
    } else if (m.k === 'defend') {
      e.block += m.v;
      if (m.str) e.str += m.str;
      events.push({ target: c.enemies.indexOf(e), text: `🛡 ${e.block}`, cls: 'blk' });
    } else if (m.k === 'buff') {
      e.str += m.str;
      events.push({ target: c.enemies.indexOf(e), text: `⬆ Str ${e.str}`, cls: 'buff' });
    } else if (m.k === 'debuff') {
      if (m.weak) c.weak += m.weak;
      if (m.vuln) c.vuln += m.vuln;
      events.push({ target: 'player', text: '⬇ Debuffed', cls: 'psn' });
    } else if (m.k === 'status') {
      c.discard.push({ id: m.card, up: false });
      events.push({ target: 'log', text: `${e.name} shuffles a ${m.card} into your discard.` });
    }
    chooseIntent(run.rng, e);
  }
  if (c.enemies.every((e) => e.hp <= 0)) { c.over = 'win'; return events; }
  if (c.over) return events;

  if (c.poison > 0) {
    run.hp = Math.max(0, run.hp - c.poison);
    events.push({ target: 'player', text: `☠ -${c.poison}`, cls: 'psn' });
    c.poison -= 1;
    if (run.hp <= 0) { c.over = 'lose'; return events; }
  }
  tickStatuses(run, events);
  if (c.enemies.every((e) => e.hp <= 0)) { c.over = 'win'; return events; }
  beginPlayerTurn(run);
  return events;
}

export function usePotion(run, potionId) {
  const c = run.combat;
  const events = [];
  if (potionId === 'heal') {
    run.hp = Math.min(run.maxHp, run.hp + 15);
    events.push({ target: 'player', text: '+15 HP', cls: 'heal' });
  } else if (!c || c.over) return { ok: false, events };
  else if (potionId === 'energy') c.energy += 2;
  else if (potionId === 'strength') c.str += 2;
  else if (potionId === 'block') c.block += 12;
  else if (potionId === 'draw') drawCards(run, 3, events);
  else if (potionId === 'fire') {
    const alive = c.enemies.filter((e) => e.hp > 0);
    if (alive.length) damageEnemy(run, run.rng.pick(alive), 20, events);
    if (c.enemies.every((e) => e.hp <= 0)) c.over = 'win';
  }
  return { ok: true, events };
}
