// DOM rendering helpers: card faces, enemy portraits drawn as layered
// SVG, status chips and bars. main.js owns screens and input.

import { cardDef, RELICS, POTIONS } from './cards.js';
import { intentText } from './combat.js';

export const esc = (s) => String(s).replace(/[&<>"']/g,
  (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function cardHtml(card, opts = {}) {
  const def = cardDef(card);
  const classes = ['card', `rarity-${def.rarity.toLowerCase()}`,
    opts.selected ? 'selected' : '', opts.unplayable ? 'dim' : '',
    opts.small ? 'small' : ''].join(' ');
  return `<div class="${classes}" data-hand="${opts.handIndex ?? ''}"
      style="--hue:${def.hue}" title="${esc(def.name)} — ${esc(def.text)}">
    <div class="card-cost">${def.unplayable ? '✕' : def.cost}</div>
    <div class="card-name">${esc(def.name)}</div>
    <div class="card-art"><span>${def.icon}</span></div>
    <div class="card-type">${def.type} · ${def.rarity}</div>
    <div class="card-text">${esc(def.text)}</div>
    ${opts.key ? `<div class="card-key">${opts.key}</div>` : ''}
  </div>`;
}

export function hpBar(hp, maxHp, block = 0) {
  const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  return `<div class="hpbar"><div class="hpfill" style="width:${pct}%"></div>
    <span class="hptext">${hp} / ${maxHp}${block > 0 ? ` · 🛡 ${block}` : ''}</span></div>`;
}

export function statusChips(unit, isPlayer = false) {
  const chips = [];
  if (unit.block > 0) chips.push(`<span class="chip blk">🛡 ${unit.block}</span>`);
  if (unit.str) chips.push(`<span class="chip buff">💪 ${unit.str > 0 ? '+' : ''}${unit.str} Str</span>`);
  if (isPlayer && unit.dex) chips.push(`<span class="chip buff">🦶 +${unit.dex} Dex</span>`);
  if (unit.poison > 0) chips.push(`<span class="chip psn">☠ ${unit.poison} Poison</span>`);
  if (unit.weak > 0) chips.push(`<span class="chip debuff">⬇ ${unit.weak} Weak</span>`);
  if (unit.vuln > 0) chips.push(`<span class="chip debuff">💥 ${unit.vuln} Vulnerable</span>`);
  if (isPlayer && unit.intangible > 0) chips.push(`<span class="chip buff">👻 ${unit.intangible} Intangible</span>`);
  if (isPlayer && unit.barricade) chips.push('<span class="chip buff">🚧 Barricade</span>');
  return chips.length ? `<div class="chips">${chips.join('')}</div>` : '';
}

// Original creature portraits: a body silhouette per shape with eyes,
// horns, wings or a crown layered on, tinted by the enemy's hue.
export function enemySvg(enemy) {
  const h = enemy.hue;
  const body = `hsl(${h} 45% 32%)`;
  const dark = `hsl(${h} 50% 18%)`;
  const glow = `hsl(${h} 90% 65%)`;
  const eyes = (x1, x2, y, r = 5) =>
    `<circle cx="${x1}" cy="${y}" r="${r}" fill="${glow}"/><circle cx="${x2}" cy="${y}" r="${r}" fill="${glow}"/>`;
  const shapes = {
    slime: `<path d="M20 105 Q15 45 70 38 Q125 45 120 105 Q70 118 20 105Z" fill="${body}"/>
      <ellipse cx="48" cy="62" rx="14" ry="9" fill="${glow}" opacity=".35"/>${eyes(52, 88, 74, 6)}
      <path d="M55 92 Q70 100 85 92" stroke="${dark}" stroke-width="5" fill="none" stroke-linecap="round"/>`,
    cultist: `<path d="M70 12 L102 108 L38 108Z" fill="${dark}"/>
      <path d="M70 12 L88 62 L52 62Z" fill="${body}"/>${eyes(60, 80, 48, 4)}
      <path d="M40 108 Q70 92 100 108" stroke="${glow}" stroke-width="4" fill="none"/>`,
    worm: `<path d="M18 92 Q10 40 58 34 Q118 30 120 78 Q121 112 84 112 L34 112 Q16 108 18 92Z" fill="${body}"/>
      <path d="M34 58 L58 72 L34 86 M62 52 L86 68 L62 86" stroke="${dark}" stroke-width="6" fill="none"/>
      ${eyes(96, 112, 52, 4)}<path d="M92 84 L104 74 L112 86 L120 76" stroke="#fff" stroke-width="4" fill="none"/>`,
    louse: `<ellipse cx="70" cy="76" rx="46" ry="34" fill="${body}"/>
      <path d="M40 48 L28 22 M70 42 L70 14 M100 48 L112 22" stroke="${dark}" stroke-width="6" stroke-linecap="round"/>
      ${eyes(54, 86, 70, 6)}<path d="M48 92 Q70 102 92 92" stroke="${dark}" stroke-width="5" fill="none"/>`,
    thief: `<circle cx="70" cy="42" r="26" fill="${body}"/>
      <path d="M38 112 Q44 66 70 66 Q96 66 102 112Z" fill="${dark}"/>
      <rect x="44" y="36" width="52" height="14" rx="7" fill="${dark}"/>${eyes(58, 82, 43, 4)}
      <circle cx="104" cy="88" r="14" fill="${glow}"/><text x="104" y="94" text-anchor="middle" font-size="15" fill="${dark}">¢</text>`,
    sentry: `<rect x="36" y="26" width="68" height="82" rx="12" fill="${body}"/>
      <rect x="48" y="40" width="44" height="16" rx="8" fill="${dark}"/>${eyes(60, 80, 48, 5)}
      <circle cx="70" cy="82" r="13" fill="none" stroke="${glow}" stroke-width="5"/>
      <path d="M36 60 L16 84 M104 60 L124 84" stroke="${dark}" stroke-width="9" stroke-linecap="round"/>`,
    knight: `<path d="M42 108 L48 52 Q70 30 92 52 L98 108Z" fill="${body}"/>
      <path d="M52 44 Q70 18 88 44 L88 66 L52 66Z" fill="${dark}"/>
      <rect x="58" y="50" width="24" height="6" rx="3" fill="${glow}"/>
      <path d="M70 14 L84 34 L56 34Z" fill="${glow}"/>
      <path d="M98 62 L122 40" stroke="#dfe6f2" stroke-width="7" stroke-linecap="round"/>`,
    witch: `<path d="M70 6 L96 52 L44 52Z" fill="${dark}"/>
      <ellipse cx="70" cy="54" rx="42" ry="9" fill="${dark}"/>
      <circle cx="70" cy="72" r="24" fill="${body}"/>${eyes(60, 80, 68, 4)}
      <path d="M44 112 Q70 88 96 112Z" fill="${dark}"/>
      <circle cx="112" cy="34" r="9" fill="${glow}" opacity=".8"/>`,
    brute: `<path d="M26 112 L34 48 Q70 24 106 48 L114 112Z" fill="${body}"/>
      <circle cx="70" cy="46" r="22" fill="${dark}"/>${eyes(60, 80, 44, 5)}
      <path d="M46 30 L30 8 M94 30 L110 8" stroke="${glow}" stroke-width="8" stroke-linecap="round"/>
      <path d="M28 76 L8 104 M112 76 L132 104" stroke="${body}" stroke-width="15" stroke-linecap="round"/>`,
    golem: `<rect x="30" y="34" width="80" height="74" rx="14" fill="${body}"/>
      <rect x="48" y="12" width="44" height="30" rx="8" fill="${dark}"/>${eyes(60, 80, 27, 4)}
      <path d="M44 62 L96 62 M44 84 L96 84" stroke="${glow}" stroke-width="5"/>
      <circle cx="70" cy="73" r="10" fill="${glow}"/>`,
    revenant: `<path d="M70 14 Q104 30 100 72 L108 112 L88 96 L70 112 L52 96 L32 112 L40 72 Q36 30 70 14Z" fill="${body}" opacity=".92"/>
      ${eyes(56, 84, 52, 6)}<path d="M56 80 Q70 70 84 80" stroke="${dark}" stroke-width="5" fill="none"/>
      <path d="M34 66 L12 48 M106 66 L128 48" stroke="${glow}" stroke-width="5" stroke-linecap="round"/>`,
    herald: `<path d="M70 30 Q96 44 92 84 L104 112 L36 112 L48 84 Q44 44 70 30Z" fill="${body}"/>
      <path d="M48 52 Q14 30 8 66 Q30 74 48 70 M92 52 Q126 30 132 66 Q110 74 92 70" fill="${glow}" opacity=".55"/>
      <circle cx="70" cy="42" r="17" fill="${dark}"/>${eyes(63, 77, 42, 4)}`,
    tyrant: `<path d="M22 114 L34 52 Q70 26 106 52 L118 114Z" fill="${body}"/>
      <path d="M44 34 L52 10 L64 28 L70 6 L76 28 L88 10 L96 34Z" fill="${glow}"/>
      <circle cx="70" cy="52" r="24" fill="${dark}"/>${eyes(59, 81, 50, 5)}
      <path d="M54 68 Q70 78 86 68" stroke="${glow}" stroke-width="4" fill="none"/>
      <path d="M26 78 Q4 62 10 36 Q30 44 36 64 M114 78 Q136 62 130 36 Q110 44 104 64" fill="${dark}"/>
      <circle cx="70" cy="94" r="11" fill="${glow}"/>`,
  };
  return `<svg viewBox="0 0 140 120" class="enemy-svg" aria-label="${esc(enemy.name)}">
    ${shapes[enemy.shape] || shapes.slime}</svg>`;
}

export function enemyHtml(enemy, index, targetable) {
  const dead = enemy.hp <= 0;
  return `<div class="enemy ${dead ? 'dead' : ''} ${targetable && !dead ? 'targetable' : ''}"
      data-enemy="${index}">
    ${dead ? '' : `<div class="intent" title="Next move">${esc(intentText(enemy))}</div>`}
    <div class="enemy-art">${enemySvg(enemy)}</div>
    <div class="enemy-name">${enemy.elite ? '💀 ' : enemy.boss ? '👑 ' : ''}${esc(enemy.name)}</div>
    ${hpBar(Math.max(0, enemy.hp), enemy.maxHp, enemy.block)}
    ${statusChips(enemy)}
    <div class="floaters" data-floaters="${index}"></div>
  </div>`;
}

export function heroSvg() {
  return `<svg viewBox="0 0 140 120" class="enemy-svg" aria-label="The Ember Knight">
    <path d="M40 114 L48 58 Q70 40 92 58 L100 114Z" fill="#3a4a6b"/>
    <path d="M50 50 Q70 22 90 50 L90 70 L50 70Z" fill="#232f47"/>
    <rect x="58" y="54" width="24" height="6" rx="3" fill="#ffb347"/>
    <path d="M70 16 Q86 34 78 48 Q70 36 62 48 Q54 34 70 16Z" fill="#ff7a2f"/>
    <path d="M96 66 L126 34" stroke="#e8eefc" stroke-width="7" stroke-linecap="round"/>
    <path d="M40 72 L18 92 L30 112 L46 96Z" fill="#8a4b2a"/>
    <circle cx="70" cy="90" r="9" fill="#ff9a3d"/>
  </svg>`;
}

export function relicHtml(id) {
  const r = RELICS[id];
  return `<span class="relic" title="${esc(r.name)} — ${esc(r.text)}">${r.icon}</span>`;
}

export function potionHtml(id, index, usable) {
  const p = POTIONS[id];
  return `<button class="potion ${usable ? '' : 'dim'}" data-potion="${index}"
    title="${esc(p.name)} — ${esc(p.text)}${usable ? ' (click to use)' : ''}">${p.icon}</button>`;
}

export function topBarHtml(run) {
  return `<div class="topbar">
    <span class="brand">🔥 Emberfall Spire</span>
    <span title="Health">❤ ${run.hp}/${run.maxHp}</span>
    <span title="Gold">🪙 ${run.gold}</span>
    <span title="Floor">🏯 Floor ${run.floor}/12</span>
    <span class="relics">${run.relics.map(relicHtml).join('')}</span>
    <span class="potions">${run.potions.map((p, i) => potionHtml(p, i, true)).join('')}</span>
    <button class="btn small" data-action="deck">🃏 Deck (${run.deck.length})</button>
    <button class="btn small" data-action="help">? Help</button>
  </div>`;
}
