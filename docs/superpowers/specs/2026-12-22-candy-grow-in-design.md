# Ring-limited props grow in instead of popping — design

Date: 2026-12-22. Reported by Rogger: Candy Kingdom terrain "changes" as you fly by. Root
cause confirmed by a headless detector (two pops in 8.5 s of straight flight): `candyPlace`
tags houses/mills `ring 2` and castles/giants `ring 3`, and `TiledProps.update` only draws
ring-limited items within that many tiles — so villages materialise at ~840 units and
castles at ~1260, inside the visible hazy band. Islands is unaffected (whole-island
variants swap at ring 3, deep in fog). Approved fix 2026-12-22: grow-in (option 1 of two;
removing the gates was estimated at +14k triangles, over the 80k budget at the default
level).

## Intent

The distance gate stays (budget), but unlocking becomes growth over ~1.2 s instead of an
instant pop: a candy village rising out of the ground reads as part of the world, not a
glitch.

## Goals

- Ring-limited items (`item.ring !== undefined`) that enter placement animate scale
  0 → full over GROW = 1.2 s with an ease-out; steady state is unchanged.
- Only while transitions are live does anything touch instance matrices per frame; zero
  per-frame cost otherwise.
- Items leaving the ring (behind the player, into fog) keep vanishing instantly.
- Non-ring items keep current behaviour (they enter at the tile radius edge, in fog).
- Node-tested: a TiledProps instance in node (three works there) proves grow, instant
  leave, and unchanged instance counts during grow.
- CHANGELOG Unreleased bullet.

## Non-goals

- The clouds' far-variant swap at ring 3 (in heavy haze, not reported, budget-neutral).
- Any budget or LOD change; the gates' ring values stay 2/3.
- Growing removals, sinking, or confetti on grow.

## Approaches

1. **Grow-in in TiledProps** (chosen): diff the new placement against the previous one by
   a stable key (variant + rounded position); new ring-limited keys start at scale 0 and
   ease in via a per-frame tick; the rest of the machinery (ground queries, collision)
   keeps reading `items`, whose scale grows with the visual.
2. Raise/remove the gates: simplest code, over budget at the default level — rejected.
3. Fog the boundary away: changes every scene's look — rejected.

## Left to the builder

Where the per-frame tick is called from (world update path); the key format; the ease
curve; whether `items` stores the grow state or the tick recomputes it from a transition
list.