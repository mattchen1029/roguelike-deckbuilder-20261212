# Emberfall Spire

![make.fun competition](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)
![make.fun rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/mattchen1029/roguelike-deckbuilder-20261212/rank.svg)
![make.fun reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/mattchen1029/roguelike-deckbuilder-20261212/reward.svg)

An original roguelike deckbuilder for the desktop browser, entered in
[make.fun's best roguelike deckbuilder game bounty](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600).

Climb a 12-floor burning spire: choose your road on a branching map
(battles, elites, rest sites, merchants, mysteries, treasure), draft a
deck card by card from 30+ cards with rarities and upgrades, collect
relics and potions, read every enemy's telegraphed intent, and dethrone
the Ember Tyrant on the top floor.

## Play

No build step and no network: serve `game/` with any static server, or

```sh
node serve.ts        # then open http://localhost:8080
```

Mouse: click a card, then a target enemy. Keys 1–9 play cards,
Enter ends the turn, D views your deck, Esc cancels.

## Layout

- `game/index.html` + `game/style.css` — page and styling
- `game/src/cards.js` — card / relic / potion / enemy definitions
- `game/src/combat.js` — energy, hand, piles, intents, status effects
- `game/src/map.js` — seeded RNG and the branching spire map
- `game/src/render.js` — card faces, SVG creature portraits, bars, chips
- `game/src/main.js` — screens, run flow and input
- `game/src/audio.js` — synthesized WebAudio sound effects
- `main.ts` — hands `game/` + `screenshots/` in and writes the dossier
- `screenshots/` — real renders of the game (`?shot=battle|map|reward|shop`)

MIT licensed.
