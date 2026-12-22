# Wildlife reacts to the wake — design

Date: 2026-12-22. Approved by Rogger in conversation ("nice idea, implement with sonnet
agent, verify yourself"): gulls scatter and butterflies swirl up when the plane passes
close, then settle. Charm, no score, nothing to grind.

## Intent

The creatures currently loop their idle paths regardless of the player. A plane skimming
past a flock should visibly disturb it — scatter, swirl — and the calm should return.
Same family as the landmark names and grow-in: the world notices you, quietly.

## Goals

- Gulls (Islands) and birds/butterflies (all land scenes): when the plane comes within
  REACT_RADIUS (gulls 90, butterflies 45 units), the affected flock/cluster flees or
  swirls away from the plane's position, then eases back to its idle path over SETTLE
  (~2.5 s) after the plane leaves.
- The reaction maths lives in a pure module (`src/creature-reaction.js`: given distance,
  elapsed-in-disturbance, and a per-creature seed, return an offset and a swirl/heading
  bias) so node --test covers it; birds.js/gulls.js only wire it into their existing
  per-frame instance updates.
- Zero cost when no creature is disturbed (same early-out shape as TiledProps.tick).
- Works with the quality density caps (a culled creature never reacts — it isn't drawn).
- CHANGELOG Unreleased bullet.

## Non-goals

- Sound on scatter, new creature types, reactions in Deep Space (no air, no creatures),
  the found journal (dropped wont-do), any score or tally.

## Approaches

1. **Pure reaction module + per-flock disturbance state** (chosen): one disturbed flag
   with a timer per flock/cluster in birds.js/gulls.js; the module turns (distance, timer,
   seed) into offsets; idle paths resume from where they were, eased.
2. Per-creature physics: richer but per-frame cost and state for creatures that are one
   draw call each — rejected against the budget.
3. Shader-side displacement: invisible to tests, harder to settle deterministically —
   rejected.

## Left to the builder

Exact easing curves and radii within the stated values; whether butterflies swirl as a
cluster vortex or per-creature spirals; how the disturbance timer survives scene switch
(new world = fresh state, no carry-over).