# Lantern Labyrinth

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/GitGPT-jpg/maze-game-entry-1212/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/GitGPT-jpg/maze-game-entry-1212/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

A moonlit maze game that plays offline in a desktop browser. You are the
lantern keeper, exploring five procedurally grown night gardens — the
Mossbound Court, the Firefly Hollow, the Sunken Cloister, the Thornwood Deep
and the Moon Gate Sanctum. Each garden hides a golden key: find it, gather
starlight shards along the way, dodge the shadow wraiths on patrol, and slip
through the Moon Gate to escape. Your lantern lights the paths around you and
the map fills in as you explore; every run is timed and every step counted,
with an S/A/B/C rating waiting at the end.

![Lantern Labyrinth gameplay](screenshots/2-play.jpg)

## How to play

- **Walk** with WASD or the arrow keys, or **click any path** to walk there
  along the shortest route. Hold **Shift** to dash (watch the stamina bar).
- **Tab / Q** opens the big garden map; click the minimap too. The map only
  shows what your lantern has charted — but the Moon Gate, the way out, is
  always marked, and a compass chevron points toward your current objective.
- **P / Esc** pauses, **M** mutes, **R** regrows the current level,
  **Enter** confirms on menus.
- The golden key unlocks the Moon Gate; approaching the locked gate without
  it just rattles the bars. Starlight shards are worth 100 points each, the
  key 250, and clearing a level banks a bonus — collecting every shard in a
  level earns extra.
- Wraiths patrol the dark with visible vision cones. When one spots you it
  gives chase; a touch costs a heart and sends you back to the start
  runestone (your key and shards stay with you). Lose all hearts and the
  night is over.
- Three difficulties — Cozy (4 hearts, gentler wraiths), Normal (3) and
  Perilous (2 hearts, faster wraiths, one extra per level). After the fifth
  garden you can keep wandering in endless mode. A new maze grows every run.

## Running it

Serve the `game/` folder with any static file server and open `index.html`,
for example:

```sh
python3 -m http.server --directory game 8080
# then open http://localhost:8080
```

No build step, no network requests, no assets: all art is canvas vector
drawing and all sound (footsteps, shard chimes, the key, the gate, wraith
stings, a quiet night pad) is synthesised with WebAudio.

Deterministic screenshot states are built in: `?shot=start|play|map|end&seed=N`
renders the title, a mid-run moment, the big map and the victory screen.

## Structure

- `main.ts` — Node 22 entry point: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`.
- `game/index.html` — the page shell (canvas + screen-reader status line).
- `game/src/main.js` — game state, update loop, rendering, HUD, minimap,
  overlays, input and the staged screenshot states.
- `game/src/maze.js` — seeded maze generation (recursive backtracker with
  braiding for loops), BFS distances/pathfinding and guard line-of-sight.
- `game/src/art.js` — hand-drawn vector art: the lantern keeper, wraiths,
  starlight shards, the golden key, the Moon Gate and hearts.
- `game/src/audio.js` — the WebAudio sound bank.
- `screenshots/` — four real renders of the game (1280×800 JPEG).
- `shots.json` — the screenshot recipe (name + query string for each shot).

## License

MIT — see [LICENSE](LICENSE).
