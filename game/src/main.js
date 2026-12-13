// Emberfall Spire — screen flow and input. Climb a 12-floor spire:
// pick a path on the map, fight with a deck you build as you go,
// rest, trade, gamble on events, and face the Ember Tyrant on top.

import { CARDS, REWARD_POOL, RELICS, POTIONS, ENCOUNTERS, cardDef } from './cards.js';
import { makeRng, generateMap, reachableNodes, nodeById, NODE_INFO } from './map.js';
import { startCombat, playCard, endTurn, usePotion, cardNeedsTarget } from './combat.js';
import { cardHtml, enemyHtml, heroSvg, hpBar, statusChips, topBarHtml, esc } from './render.js';
import { sfx } from './audio.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
let run = null;
let screen = 'title';
let screenData = {};
let selectedHand = null;
let logLines = [];
let overlay = null; // { kind: 'deck'|'help'|'pick', title, onPick }

function newRun(seed) {
  const rng = makeRng(seed);
  const starter = [
    ...Array(5).fill('strike'), ...Array(4).fill('defend'), 'jab',
  ].map((id) => ({ id, up: false }));
  return {
    rng, seed, hp: 72, maxHp: 72, gold: 99, floor: 0,
    deck: starter, relics: ['emberheart'], potions: ['heal'],
    map: generateMap(rng), combat: null,
    stats: { kills: 0, cardsPlayed: 0, goldEarned: 0, elites: 0 },
  };
}

function randomCard(rng, rarityBoost = 0) {
  const roll = rng.next() + rarityBoost;
  const wanted = roll > 0.93 ? 'Rare' : roll > 0.62 ? 'Uncommon' : 'Common';
  const pool = REWARD_POOL.filter((id) => CARDS[id].rarity === wanted);
  return { id: rng.pick(pool.length ? pool : REWARD_POOL), up: false };
}

function randomRelic(rng) {
  const pool = Object.keys(RELICS).filter((id) => !run.relics.includes(id));
  return pool.length ? rng.pick(pool) : null;
}

function addCardToDeck(card) {
  if (run.relics.includes('fossil')) card.up = true;
  run.deck.push(card);
}

function gainGold(amount) {
  run.gold += amount;
  run.stats.goldEarned += amount;
}

/* ---------------- screens ---------------- */

function render() {
  if (screen === 'title') app.innerHTML = titleHtml();
  else if (screen === 'map') app.innerHTML = topBarHtml(run) + mapHtml();
  else if (screen === 'combat') app.innerHTML = topBarHtml(run) + combatHtml();
  else if (screen === 'reward') app.innerHTML = topBarHtml(run) + rewardHtml();
  else if (screen === 'shop') app.innerHTML = topBarHtml(run) + shopHtml();
  else if (screen === 'rest') app.innerHTML = topBarHtml(run) + restHtml();
  else if (screen === 'event') app.innerHTML = topBarHtml(run) + eventHtml();
  else if (screen === 'treasure') app.innerHTML = topBarHtml(run) + treasureHtml();
  else if (screen === 'end') app.innerHTML = endHtml();
  if (overlay) app.innerHTML += overlayHtml();
  if (screen === 'map') drawMapEdges();
}

function titleHtml() {
  return `<div class="title-wrap">
    <div style="font-size:54px">🔥🏯🔥</div>
    <h1 class="game-title">EMBERFALL<br>SPIRE</h1>
    <p class="subtitle">A roguelike deckbuilder. Climb twelve floors of a burning spire,
      draft a deck card by card, read every enemy's intent, and dethrone the Ember Tyrant.</p>
    <button class="btn" data-action="start" style="font-size:22px;padding:14px 42px">⚔ Begin the Climb</button>
    <div class="feature-row">
      <div class="feature"><b>🗺 Choose your road</b>Branching map of battles, elites, rests, merchants and mysteries — every run a different route.</div>
      <div class="feature"><b>🃏 Build the deck</b>30+ cards with upgrades, combos, poison, strength and block engines. Draft after every fight.</div>
      <div class="feature"><b>👁 Read intents</b>Enemies telegraph their next move. Block the big hit, race the buff, save the potion.</div>
      <div class="feature"><b>💀 Elites &amp; relics</b>Risk the elite fights for relics that bend the rules of your whole run.</div>
    </div>
    <p class="muted">Mouse: click a card, then a target &nbsp;·&nbsp; Keys 1–9 play cards, Enter ends turn, D views deck</p>
  </div>`;
}

function mapHtml() {
  const reachable = new Set(reachableNodes(run.map).map((n) => n.id));
  const rows = [...run.map.rows].reverse().map((row) => {
    const cells = [0, 1, 2, 3, 4].map((col) => {
      const node = row.find((n) => n.col === col);
      if (!node) return '<span style="width:54px"></span>';
      const cls = ['map-node', node.kind,
        node.done ? 'done' : '',
        run.map.currentId === node.id ? 'current' : '',
        reachable.has(node.id) ? 'reachable' : ''].join(' ');
      return `<button class="${cls}" data-node="${node.id}" data-col="${col}" data-row="${node.row}"
        title="Floor ${node.row + 1}: ${NODE_INFO[node.kind].label}">${NODE_INFO[node.kind].icon}</button>`;
    }).join('');
    return `<div class="map-row">${cells}</div>`;
  }).join('');
  return `<h2 class="center" style="margin:16px 0 2px">🗺 The Spire — choose your next floor</h2>
    <p class="center muted" style="margin:0 0 6px">Glowing nodes are reachable. The crown at the top is the Ember Tyrant.</p>
    <div class="map-wrap">
      <div class="map-board" id="map-board"><svg class="map-edges" id="map-edges"></svg>${rows}</div>
      <div class="panel legend">
        <b>Legend</b><br>
        ⚔ Battle — draft a card<br>
        💀 Elite — win a relic<br>
        🔥 Rest — heal or upgrade<br>
        🪙 Merchant — spend gold<br>
        ❓ Mystery — risk &amp; reward<br>
        💎 Treasure — free relic<br>
        👑 Boss — end the run<br>
        <span class="muted">Deck: ${run.deck.length} cards · Relics: ${run.relics.length}</span>
      </div>
    </div>`;
}

function drawMapEdges() {
  const board = document.getElementById('map-board');
  const svg = document.getElementById('map-edges');
  if (!board || !svg) return;
  const boardRect = board.getBoundingClientRect();
  const pos = new Map();
  board.querySelectorAll('[data-node]').forEach((el) => {
    const r = el.getBoundingClientRect();
    pos.set(el.dataset.node, {
      x: r.left - boardRect.left + r.width / 2,
      y: r.top - boardRect.top + r.height / 2,
    });
  });
  svg.setAttribute('viewBox', `0 0 ${boardRect.width} ${boardRect.height}`);
  let lines = '';
  for (const node of run.map.rows.flat()) {
    for (const nextId of node.next) {
      const a = pos.get(node.id); const b = pos.get(nextId);
      if (a && b) lines += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"
        stroke="${node.done ? '#ffb347' : '#55437c'}" stroke-width="${node.done ? 3 : 2}"
        stroke-dasharray="${node.done ? '' : '5 6'}" opacity=".8"/>`;
    }
  }
  svg.innerHTML = lines;
}

function combatHtml() {
  const c = run.combat;
  const needTarget = selectedHand !== null
    && cardNeedsTarget(cardDef(c.hand[selectedHand]));
  const hand = c.hand.map((card, i) => {
    const def = cardDef(card);
    return cardHtml(card, {
      handIndex: i, selected: i === selectedHand,
      unplayable: def.unplayable || def.cost > c.energy,
      key: i < 9 ? String(i + 1) : '0',
    });
  }).join('');
  return `<div class="arena"><div class="combatants">
      <div class="hero" id="hero">
        <div class="hero-art">${heroSvg()}</div>
        <div class="hero-name">The Ember Knight</div>
        ${hpBar(run.hp, run.maxHp, c.block)}
        ${statusChips(c, true)}
        <div class="floaters" data-floaters="player"></div>
      </div>
      <div class="enemies">${c.enemies.map((e, i) => enemyHtml(e, i, needTarget)).join('')}</div>
    </div></div>
    <div class="hint">${needTarget ? '🎯 Choose a target enemy (Esc to cancel)'
      : screenData.hint || `Turn ${c.turn} — play cards, then end your turn.`}</div>
    <div class="hand-zone">
      <div class="energy-orb"><b>${c.energy}/${c.maxEnergy}</b><span>ENERGY</span></div>
      <div class="pile" title="Draw pile">🂠<b>${c.drawPile.length}</b>Draw</div>
      <div class="hand">${hand || '<p class="muted">Hand empty</p>'}</div>
      <div class="pile" title="Discard pile">♻<b>${c.discard.length}</b>Discard</div>
      <div class="combat-side">
        <button class="btn end-turn" data-action="end-turn">End Turn ⏎</button>
        <button class="btn ghost small" data-action="deck">Deck (${run.deck.length})</button>
      </div>
    </div>
    <div class="log">${logLines.slice(-2).map(esc).join('<br>') || 'The fight begins…'}</div>`;
}

function rewardHtml() {
  const r = screenData;
  const cards = r.cards.map((card, i) =>
    `<div class="shop-item" data-reward-card="${i}">${cardHtml(card, { small: true })}</div>`).join('');
  return `<div class="panel center" style="margin-top:26px">
    <h2 style="font-size:38px;margin:4px 0">🏆 Victory!</h2>
    <p style="font-size:18px">Spoils: <b style="color:#ffd166">🪙 ${r.gold} gold</b>
      ${r.potion ? `· Potion: ${POTIONS[r.potion].icon} ${POTIONS[r.potion].name}` : ''}
      ${r.relic ? `<br>Relic claimed: <span style="font-size:24px">${RELICS[r.relic].icon}</span>
        <b>${RELICS[r.relic].name}</b> — ${RELICS[r.relic].text}` : ''}</p>
    <h3>Choose a card to add to your deck</h3>
    <div class="choice-row">${cards}</div>
    <button class="btn ghost" data-action="skip-reward">Skip — keep the deck lean</button>
  </div>`;
}

function shopHtml() {
  const s = screenData;
  const item = (inner, price, action, index) => `<div class="shop-item">${inner}
    <div class="price ${run.gold < price ? 'cant' : ''}">🪙 ${price}</div>
    <button class="btn small" data-action="${action}" data-index="${index}"
      ${run.gold < price ? 'disabled' : ''}>Buy</button></div>`;
  return `<div class="panel" style="margin-top:22px">
    <h2 class="center" style="font-size:34px;margin:2px 0">🪙 The Ash Merchant</h2>
    <p class="center muted">“Fine wares for a fine climber. Gold: 🪙 ${run.gold}”</p>
    <div class="choice-row">
      ${s.cards.map((entry, i) => entry.sold
        ? '<div class="shop-item muted" style="width:158px;padding-top:90px">SOLD</div>'
        : item(cardHtml(entry.card, { small: true }), entry.price, 'buy-card', i)).join('')}
    </div>
    <div class="choice-row" style="align-items:flex-start">
      ${s.relic && !s.relicSold ? item(
        `<div class="feature" style="width:200px"><b>${RELICS[s.relic].icon} ${RELICS[s.relic].name}</b>${RELICS[s.relic].text}</div>`,
        s.relicPrice, 'buy-relic', 0) : ''}
      ${s.potion && !s.potionSold ? item(
        `<div class="feature" style="width:200px"><b>${POTIONS[s.potion].icon} ${POTIONS[s.potion].name}</b>${POTIONS[s.potion].text}</div>`,
        s.potionPrice, 'buy-potion', 0) : ''}
      <div class="shop-item">
        <div class="feature" style="width:200px"><b>🗑 Card Removal</b>Remove one card from your deck forever. Thinner decks draw their best cards.</div>
        <div class="price ${run.gold < s.removePrice ? 'cant' : ''}">🪙 ${s.removePrice}</div>
        <button class="btn small" data-action="buy-remove" ${run.gold < s.removePrice || s.removed ? 'disabled' : ''}>
          ${s.removed ? 'Done' : 'Remove a card'}</button>
      </div>
    </div>
    <p class="center"><button class="btn" data-action="leave">Leave the shop →</button></p>
  </div>`;
}

function restHtml() {
  const heal = Math.round(run.maxHp * 0.3);
  return `<div class="panel center" style="margin-top:40px">
    <div style="font-size:64px">🔥</div>
    <h2 style="font-size:36px;margin:6px 0">Rest Site</h2>
    <p class="muted" style="font-size:17px">A quiet ledge, a small fire, the spire humming below. HP ${run.hp}/${run.maxHp}</p>
    <div class="choice-row">
      <button class="btn" data-action="rest-heal" style="font-size:19px;padding:16px 30px">😴 Rest — heal ${heal} HP</button>
      <button class="btn ghost" data-action="rest-upgrade" style="font-size:19px;padding:16px 30px">🔨 Smith — upgrade a card</button>
    </div>
  </div>`;
}

const EVENTS = [
  { title: 'The Shrine of Cinders', icon: '⛩',
    text: 'A shrine still warm to the touch. An offering bowl waits, and so does something behind the smoke.',
    choices: [
      { label: 'Offer 50 gold — gain a relic', run: () => {
          if (run.gold < 50) return 'You cannot afford the offering.';
          run.gold -= 50; const relic = randomRelic(run.rng);
          if (relic) { run.relics.push(relic); return `The smoke parts. You take the ${RELICS[relic].icon} ${RELICS[relic].name}.`; }
          return 'The bowl accepts your gold. Nothing happens.';
        } },
      { label: 'Pray — heal 18 HP', run: () => {
          run.hp = Math.min(run.maxHp, run.hp + 18); return 'Warmth spreads through your wounds. +18 HP.';
        } },
      { label: 'Walk away', run: () => 'You leave the shrine to its smoke.' },
    ] },
  { title: 'The Gambler\'s Ember', icon: '🎲',
    text: 'A hooded figure rolls a die of black glass. “Double or nothing, climber?”',
    choices: [
      { label: 'Bet 60 gold', run: () => {
          if (run.gold < 60) return 'Not enough gold to bet.';
          run.gold -= 60;
          if (run.rng.chance(0.5)) { gainGold(120); return 'The die lands on a flame. You win 120 gold!'; }
          return 'The die lands on ash. The figure pockets your gold.';
        } },
      { label: 'Trade HP for power — lose 8 HP, upgrade a random card', run: () => {
          run.hp = Math.max(1, run.hp - 8);
          const plain = run.deck.filter((c) => !c.up && CARDS[c.id].rarity !== 'Status');
          if (plain.length) { const c = run.rng.pick(plain); c.up = true; return `Pain, then clarity. ${CARDS[c.id].name} is upgraded.`; }
          return 'Pain, and nothing else. Every card was already upgraded.';
        } },
      { label: 'Walk away', run: () => 'The figure shrugs and rolls on.' },
    ] },
  { title: 'The Fallen Knight', icon: '🪦',
    text: 'Armor fused to the stone, a deck of cards still clutched in one gauntlet. One card glows faintly.',
    choices: [
      { label: 'Take the glowing card (rare)', run: () => {
          const card = randomCard(run.rng, 0.4); addCardToDeck(card);
          return `You add ${cardDef(card).name} to your deck.`;
        } },
      { label: 'Take the purse — 90 gold, gain a Wound', run: () => {
          gainGold(90); run.deck.push({ id: 'wound', up: false });
          return '+90 gold. A Wound joins your deck — the guilt, perhaps.';
        } },
      { label: 'Bury them — heal to full', run: () => {
          run.hp = run.maxHp; return 'You do the decent thing. The spire, briefly, is kind. HP restored.';
        } },
    ] },
];

function eventHtml() {
  const ev = screenData.event;
  if (screenData.result) {
    return `<div class="panel center" style="margin-top:44px">
      <div style="font-size:58px">${ev.icon}</div>
      <h2 style="font-size:34px">${esc(ev.title)}</h2>
      <p style="font-size:18px;line-height:1.55">${esc(screenData.result)}</p>
      <button class="btn" data-action="leave">Climb on →</button></div>`;
  }
  return `<div class="panel center" style="margin-top:44px">
    <div style="font-size:58px">${ev.icon}</div>
    <h2 style="font-size:34px;margin:6px 0">${esc(ev.title)}</h2>
    <p style="font-size:18px;line-height:1.55;max-width:640px;margin:10px auto">${esc(ev.text)}</p>
    <div style="display:flex;flex-direction:column;gap:12px;align-items:center;margin-top:18px">
      ${ev.choices.map((ch, i) =>
        `<button class="btn ghost" data-action="event-choice" data-index="${i}" style="min-width:420px">${esc(ch.label)}</button>`).join('')}
    </div></div>`;
}

function treasureHtml() {
  const relic = screenData.relic;
  return `<div class="panel center" style="margin-top:44px">
    <div style="font-size:64px">💎</div>
    <h2 style="font-size:36px;margin:6px 0">Treasure!</h2>
    ${relic ? `<p style="font-size:19px">Inside the chest: <span style="font-size:30px">${RELICS[relic].icon}</span>
      <b>${RELICS[relic].name}</b><br><span class="muted">${RELICS[relic].text}</span></p>`
      : '<p style="font-size:19px">The chest holds 120 gold.</p>'}
    <button class="btn" data-action="leave">Take it and climb →</button>
  </div>`;
}

function endHtml() {
  const won = screenData.won;
  return `<div class="end-wrap">
    <div style="font-size:72px">${won ? '👑' : '💀'}</div>
    <h1 class="end-title" style="color:${won ? '#ffd166' : '#ff8a7a'}">
      ${won ? 'THE SPIRE IS YOURS' : 'THE SPIRE CLAIMS YOU'}</h1>
    <p class="subtitle">${won
      ? 'The Ember Tyrant crumbles, and dawn breaks over Emberfall for the first time in a century.'
      : `You fell on floor ${run.floor} of 12. The embers keep your deck — build a better one next climb.`}</p>
    <div class="stats">
      <div class="stat"><b>${run.floor}/12</b>Floor reached</div>
      <div class="stat"><b>${run.deck.length}</b>Cards in deck</div>
      <div class="stat"><b>${run.relics.length}</b>Relics</div>
      <div class="stat"><b>${run.stats.kills}</b>Enemies slain</div>
      <div class="stat"><b>${run.stats.cardsPlayed}</b>Cards played</div>
      <div class="stat"><b>🪙 ${run.gold}</b>Gold held</div>
    </div>
    <button class="btn" data-action="start" style="font-size:21px;padding:14px 40px">🔥 Climb Again</button>
  </div>`;
}

function overlayHtml() {
  if (overlay.kind === 'help') {
    return `<div class="overlay"><div class="panel">
      <h2>How to play</h2>
      <p style="line-height:1.65;font-size:16.5px">
        🗺 Pick a glowing node on the map to climb. Reach floor 12 and kill the Ember Tyrant.<br>
        ⚡ Each turn you have <b>3 Energy</b> and draw <b>5 cards</b>. Click a card to play it;
        attacks then need a target enemy. <b>Block</b> absorbs damage and expires next turn.<br>
        👁 The badge above each enemy is its <b>intent</b> — exactly what it will do when you end your turn.<br>
        ☠ <b>Poison</b> ticks down each turn. 💥 <b>Vulnerable</b> takes +50% attack damage.
        ⬇ <b>Weak</b> deals 25% less. 💪 <b>Strength</b> adds to every hit.<br>
        🃏 After each fight, draft 1 of 3 cards (or skip). Elites and treasure grant <b>relics</b>.
        Rest sites heal or upgrade. Potions in the top bar are clickable any time.<br>
        ⌨ Keys <b>1–9</b> play cards, <b>Enter</b> ends the turn, <b>D</b> views your deck, <b>Esc</b> cancels.</p>
      <p class="center"><button class="btn" data-action="close-overlay">Back to the climb</button></p>
    </div></div>`;
  }
  const pickable = overlay.kind === 'pick';
  const sorted = [...run.deck].sort((a, b) =>
    cardDef(a).name.localeCompare(cardDef(b).name));
  return `<div class="overlay"><div class="panel">
    <h2 class="center">${esc(overlay.title)} (${run.deck.length} cards)</h2>
    <div class="deck-grid">${sorted.map((card) => {
      const realIndex = run.deck.indexOf(card);
      return `<div data-deck-index="${realIndex}">${cardHtml(card, { small: true })
        .replace('class="card', `class="card ${pickable ? 'pickable' : ''}`)}</div>`;
    }).join('')}</div>
    <p class="center" style="margin-top:18px">
      <button class="btn ghost" data-action="close-overlay">${pickable ? 'Cancel' : 'Close'}</button></p>
  </div></div>`;
}

/* ---------------- flow ---------------- */

function enterNode(node) {
  run.map.currentId = node.id;
  node.done = true;
  run.floor = node.row + 1;
  selectedHand = null;
  if (node.kind === 'battle' || node.kind === 'elite' || node.kind === 'boss') {
    const tier = node.row < 3 ? 'early' : node.row < 8 ? 'mid' : 'late';
    const kinds = node.kind === 'boss' ? ['boss']
      : node.kind === 'elite' ? run.rng.pick(ENCOUNTERS.elite)
      : run.rng.pick(ENCOUNTERS[tier]);
    startCombat(run, kinds);
    logLines = [`Floor ${run.floor}: ${run.combat.enemies.map((e) => e.name).join(' + ')} blocks the way!`];
    screenData = { kind: node.kind };
    screen = 'combat';
  } else if (node.kind === 'shop') {
    const prices = { Common: 48, Uncommon: 72, Rare: 145 };
    screenData = {
      cards: [0, 1, 2].map(() => {
        const card = randomCard(run.rng, 0.08);
        return { card, price: prices[CARDS[card.id].rarity] + run.rng.int(-6, 9), sold: false };
      }),
      relic: randomRelic(run.rng), relicPrice: 155, relicSold: false,
      potion: run.rng.pick(Object.keys(POTIONS)), potionPrice: 52, potionSold: false,
      removePrice: 75, removed: false,
    };
    screen = 'shop';
  } else if (node.kind === 'rest') {
    screen = 'rest';
  } else if (node.kind === 'event') {
    screenData = { event: run.rng.pick(EVENTS), result: null };
    screen = 'event';
  } else if (node.kind === 'treasure') {
    const relic = randomRelic(run.rng);
    if (relic) run.relics.push(relic); else gainGold(120);
    screenData = { relic };
    screen = 'treasure';
    sfx.coin();
  }
  render();
}

function combatWon() {
  const c = run.combat;
  run.stats.kills += c.enemies.length;
  if (screenData.kind === 'elite') run.stats.elites += 1;
  if (run.relics.includes('emberheart')) run.hp = Math.min(run.maxHp, run.hp + 2);
  if (run.relics.includes('meat') && run.hp < run.maxHp / 2) {
    run.hp = Math.min(run.maxHp, run.hp + 12);
  }
  if (screenData.kind === 'boss') {
    screenData = { won: true };
    screen = 'end';
    sfx.victory();
    render();
    return;
  }
  let gold = screenData.kind === 'elite' ? run.rng.int(38, 55) : run.rng.int(14, 30);
  if (run.relics.includes('coinpurse')) gold = Math.round(gold * 1.25);
  gainGold(gold);
  let potion = null;
  if (run.rng.chance(0.4) && run.potions.length < 3) {
    potion = run.rng.pick(Object.keys(POTIONS));
    run.potions.push(potion);
  }
  let relic = null;
  if (screenData.kind === 'elite') {
    relic = randomRelic(run.rng);
    if (relic) run.relics.push(relic);
  }
  screenData = {
    gold, potion, relic,
    cards: [0, 1, 2].map(() => randomCard(run.rng, screenData.kind === 'elite' ? 0.12 : 0)),
  };
  screen = 'reward';
  sfx.victory();
  render();
}

function afterCombatAction(events) {
  for (const e of events) if (e.target === 'log') logLines.push(e.text);
  render();
  spawnFloaters(events);
  const c = run.combat;
  if (c.over === 'win') setTimeout(combatWon, 950);
  else if (c.over === 'lose') {
    sfx.defeat();
    setTimeout(() => { screenData = { won: false }; screen = 'end'; render(); }, 1100);
  }
}

function spawnFloaters(events) {
  const byTarget = new Map();
  for (const e of events) {
    if (e.target === 'log') continue;
    if (!byTarget.has(e.target)) byTarget.set(e.target, []);
    byTarget.get(e.target).push(e);
  }
  for (const [target, list] of byTarget) {
    const host = document.querySelector(`[data-floaters="${target}"]`);
    const box = target === 'player' ? document.getElementById('hero')
      : document.querySelector(`[data-enemy="${target}"]`);
    if (box && list.some((e) => e.cls === 'dmg' || e.cls === 'hurt')) {
      box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
    }
    if (!host) continue;
    list.forEach((e, i) => {
      const el = document.createElement('div');
      el.className = `floater ${e.cls}`;
      el.textContent = e.text;
      el.style.top = `${i * 34}px`;
      el.style.marginLeft = `${(i % 3 - 1) * 44}px`;
      host.appendChild(el);
      setTimeout(() => el.remove(), 1100);
    });
  }
}

function tryPlayCard(handIndex, targetIndex = null) {
  const c = run.combat;
  const card = c.hand[handIndex];
  if (!card) return;
  const def = cardDef(card);
  if (def.unplayable) { screenData.hint = 'That card cannot be played.'; render(); return; }
  if (def.cost > c.energy) { screenData.hint = 'Not enough Energy ⚡'; render(); return; }
  if (cardNeedsTarget(def) && targetIndex === null) {
    selectedHand = selectedHand === handIndex ? null : handIndex;
    sfx.click();
    render();
    return;
  }
  const result = playCard(run, handIndex, targetIndex ?? 0);
  if (!result.ok) return;
  selectedHand = null;
  screenData.hint = '';
  run.stats.cardsPlayed += 1;
  if (def.type === 'Attack') sfx.hit();
  else if (def.type === 'Power') sfx.power();
  else if (def.block) sfx.block();
  else if (def.poison) sfx.poison();
  else sfx.card();
  afterCombatAction(result.events);
}

/* ---------------- input ---------------- */

app.addEventListener('click', (ev) => {
  const nodeEl = ev.target.closest('[data-node]');
  if (nodeEl && screen === 'map') {
    const node = nodeById(run.map, nodeEl.dataset.node);
    if (reachableNodes(run.map).some((n) => n.id === node.id)) {
      sfx.click();
      enterNode(node);
    }
    return;
  }
  const potionEl = ev.target.closest('[data-potion]');
  if (potionEl && run) {
    const index = Number(potionEl.dataset.potion);
    const id = run.potions[index];
    if (screen !== 'combat' && id !== 'heal') {
      if (screen === 'combat') return;
      return;
    }
    const result = usePotion(run, id);
    if (result.ok) {
      run.potions.splice(index, 1);
      sfx.heal();
      if (screen === 'combat') afterCombatAction(result.events);
      else render();
    }
    return;
  }
  const rewardEl = ev.target.closest('[data-reward-card]');
  if (rewardEl && screen === 'reward') {
    const card = screenData.cards[Number(rewardEl.dataset.rewardCard)];
    addCardToDeck(card);
    sfx.card();
    screen = 'map';
    render();
    return;
  }
  const deckEl = ev.target.closest('[data-deck-index]');
  if (deckEl && overlay?.kind === 'pick') {
    const index = Number(deckEl.dataset.deckIndex);
    const onPick = overlay.onPick;
    overlay = null;
    onPick(index);
    return;
  }
  const enemyEl = ev.target.closest('[data-enemy]');
  if (enemyEl && screen === 'combat' && selectedHand !== null) {
    tryPlayCard(selectedHand, Number(enemyEl.dataset.enemy));
    return;
  }
  const cardEl = ev.target.closest('[data-hand]');
  if (cardEl && screen === 'combat' && cardEl.dataset.hand !== '') {
    tryPlayCard(Number(cardEl.dataset.hand));
    return;
  }
  const actionEl = ev.target.closest('[data-action]');
  if (!actionEl) return;
  const action = actionEl.dataset.action;
  const index = Number(actionEl.dataset.index || 0);
  sfx.click();
  if (action === 'start') {
    run = newRun((Date.now() % 2147483647) || 7);
    screen = 'map';
    overlay = null;
    render();
  } else if (action === 'deck') {
    overlay = { kind: 'deck', title: 'Your Deck' };
    render();
  } else if (action === 'help') {
    overlay = { kind: 'help' };
    render();
  } else if (action === 'close-overlay') {
    overlay = null;
    render();
  } else if (action === 'end-turn' && screen === 'combat') {
    selectedHand = null;
    screenData.hint = '';
    afterCombatAction(endTurn(run));
  } else if (action === 'skip-reward' || action === 'leave') {
    screen = 'map';
    render();
  } else if (action === 'buy-card') {
    const entry = screenData.cards[index];
    if (!entry.sold && run.gold >= entry.price) {
      run.gold -= entry.price; entry.sold = true;
      addCardToDeck(entry.card); sfx.coin(); render();
    }
  } else if (action === 'buy-relic') {
    if (run.gold >= screenData.relicPrice && !screenData.relicSold) {
      run.gold -= screenData.relicPrice; screenData.relicSold = true;
      run.relics.push(screenData.relic); sfx.coin(); render();
    }
  } else if (action === 'buy-potion') {
    if (run.gold >= screenData.potionPrice && !screenData.potionSold && run.potions.length < 3) {
      run.gold -= screenData.potionPrice; screenData.potionSold = true;
      run.potions.push(screenData.potion); sfx.coin(); render();
    }
  } else if (action === 'buy-remove') {
    overlay = { kind: 'pick', title: 'Remove which card?', onPick: (i) => {
      run.gold -= screenData.removePrice;
      screenData.removed = true;
      run.deck.splice(i, 1);
      render();
    } };
    render();
  } else if (action === 'rest-heal') {
    run.hp = Math.min(run.maxHp, run.hp + Math.round(run.maxHp * 0.3));
    sfx.heal();
    screen = 'map';
    render();
  } else if (action === 'rest-upgrade') {
    overlay = { kind: 'pick', title: 'Upgrade which card?', onPick: (i) => {
      if (!run.deck[i].up) run.deck[i].up = true;
      sfx.power();
      screen = 'map';
      render();
    } };
    render();
  } else if (action === 'event-choice') {
    screenData.result = screenData.event.choices[index].run();
    render();
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (overlay) { overlay = null; render(); }
    else if (selectedHand !== null) { selectedHand = null; render(); }
    return;
  }
  if (!run || overlay) return;
  if (ev.key.toLowerCase() === 'd' && screen !== 'title') {
    overlay = { kind: 'deck', title: 'Your Deck' };
    render();
    return;
  }
  if (screen !== 'combat') return;
  if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault();
    selectedHand = null;
    afterCombatAction(endTurn(run));
  } else if (/^[0-9]$/.test(ev.key)) {
    const i = ev.key === '0' ? 9 : Number(ev.key) - 1;
    if (run.combat.hand[i]) tryPlayCard(i);
  }
});

/* ---------------- ambient embers ---------------- */

function startEmbers() {
  const canvas = document.getElementById('embers');
  const ctx2d = canvas.getContext('2d');
  let w; let h;
  const resize = () => { w = canvas.width = innerWidth; h = canvas.height = innerHeight; };
  resize();
  addEventListener('resize', resize);
  const motes = Array.from({ length: 70 }, () => ({
    x: Math.random(), y: Math.random(), r: 0.8 + Math.random() * 2.2,
    speed: 0.0004 + Math.random() * 0.0011, sway: Math.random() * Math.PI * 2,
  }));
  const frame = (t) => {
    ctx2d.clearRect(0, 0, w, h);
    for (const m of motes) {
      m.y -= m.speed;
      if (m.y < -0.02) { m.y = 1.02; m.x = Math.random(); }
      const x = (m.x + Math.sin(t / 1600 + m.sway) * 0.012) * w;
      const flicker = 0.35 + 0.3 * Math.sin(t / 300 + m.sway * 3);
      ctx2d.beginPath();
      ctx2d.arc(x, m.y * h, m.r, 0, Math.PI * 2);
      ctx2d.fillStyle = `rgba(255, ${140 + Math.floor(m.r * 30)}, 60, ${flicker})`;
      ctx2d.fill();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/* ---------------- screenshot staging ----------------
   ?shot=battle|map|reward|shop&seed=N stages a rich, deterministic
   mid-run scene so screenshots show the real game at its fullest. */

function stageShot(kind, seed) {
  run = newRun(seed);
  run.floor = 7;
  run.hp = 54; run.gold = 214;
  run.relics = ['emberheart', 'anchor', 'lantern', 'whetstone'];
  run.potions = ['fire', 'energy'];
  run.deck.push(
    { id: 'twin', up: true }, { id: 'venom', up: false }, { id: 'whirl', up: false },
    { id: 'ritual', up: false }, { id: 'shrug', up: true }, { id: 'uppercut', up: false },
    { id: 'feed', up: false }, { id: 'cleave', up: false });
  if (kind === 'map') {
    for (const row of run.map.rows.slice(0, 6)) for (const n of row) n.done = true;
    const current = run.map.rows[5][0];
    run.map.currentId = current.id;
    run.floor = 6;
    screen = 'map';
  } else if (kind === 'reward') {
    screenData = {
      gold: 47, potion: 'strength', relic: 'hourglass',
      cards: [{ id: 'immolate', up: false }, { id: 'catalyst', up: false }, { id: 'offering2', up: false }],
    };
    screen = 'reward';
  } else if (kind === 'shop') {
    screenData = {
      cards: [
        { card: { id: 'bludgeon', up: false }, price: 148, sold: false },
        { card: { id: 'entrench', up: true }, price: 139, sold: false },
        { card: { id: 'toxin', up: false }, price: 71, sold: false },
      ],
      relic: 'crown', relicPrice: 155, relicSold: false,
      potion: 'draw', potionPrice: 52, potionSold: false,
      removePrice: 75, removed: false,
    };
    screen = 'shop';
  } else {
    startCombat(run, ['elite1', 'witch']);
    const c = run.combat;
    c.turn = 3;
    c.energy = 2; c.block = 12; c.str = 2;
    c.hand = [
      { id: 'uppercut', up: false }, { id: 'venom', up: false },
      { id: 'shrug', up: true }, { id: 'twin', up: true },
      { id: 'feed', up: false }, { id: 'strike', up: false },
    ];
    c.enemies[0].hp = 61; c.enemies[0].poison = 6; c.enemies[0].vuln = 2;
    c.enemies[0].intent = { k: 'attack', v: 14 };
    c.enemies[1].hp = 33; c.enemies[1].weak = 1;
    c.enemies[1].intent = { k: 'attack', v: 12 };
    logLines = ['Played War Ritual. +2 Strength.', 'Gilded Golem is Poisoned and Vulnerable — finish it!'];
    screenData = { kind: 'elite', hint: 'Turn 3 — the Golem hits for 14. Block, or kill it first?' };
    screen = 'combat';
  }
  render();
}

const shot = params.get('shot');
if (shot) stageShot(shot, Number(params.get('seed') || 7));
else render();
startEmbers();
