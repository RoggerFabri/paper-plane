# Earth as the Moon's companion — design

Date: 2026-12-21. Approved in conversation after Rogger flagged that a lone fly-around Moon
reads wrong against the real sky ("why moon is not close to earth"), then proposed putting
Earth at the centre with the Moon: "shall we put earth in the center with moon maybe?".

## Intent

The Earth–Moon pair becomes the centre of the Deep Space neighbourhood: both bodies local,
sharing one screen from spawn and from the route's moon loop, instead of Earth being
camera-pinned backdrop art 2000 units away that can never sit beside the Moon.

## Goals

- Earth local at (96, 335, -1043), radius 150 (bigger than the Moon's 90, like the real pair),
  ~530 units off the Moon with ~290 units of clear space between the surfaces. The side is
  forced: the intro frame and the no-overlap rule leave only Earth's right of the Moon
  (pinned by `tests/deep-space-art.test.js`), a first cut at the Moon's left clipped at the
  frame edge in the headless check.
- Collidable like every other body: joined to `bodies`, gentle nudge, no crash.
- Belt rocks rejected near it; route clearance pinned by `tests/deep-space.test.js`
  (closest leg ≥ radius + 30).
- Discovery: Earth reveals by proximity (dist 480) like the Moon (320); one name at a time
  orders them as you close in.
- Continent pattern keeps the backdrop Earth's ratio on the bigger sphere
  (`earthFace(r, patternScale)`).

## Non-goals

- Moving the Moon or rewriting `SPACE_ROUTE` (the loop stays the Moon's playground).
- Earth in the backdrop family line-up: Mercury…Neptune keep it; Earth leaves.
- An Earth orbiting the Moon or any motion: both bodies static, like the satellite.

## Approaches

1. **Pair as hub** (chosen): Earth local beside the Moon, the pair the centre the belt and
   satellite arc around. Literal "Earth at the loop centre" was rejected in conversation: the
   route curls around the Moon with 22+ clearance, so a 150-unit Earth at the centre would sit
   inside the flight path.
2. Earth local, non-collidable scenery: cheaper, but the plane flies through a 150-unit planet.
3. Leave the staging: no risk, the read stays wrong.

## Left to the builder

Exact offset and radius beyond the sketch above; the clearance number is the test's, and the
headless check confirms the pair reads from spawn and mid-loop.