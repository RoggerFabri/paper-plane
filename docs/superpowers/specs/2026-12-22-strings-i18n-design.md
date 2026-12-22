# Strings module with English and pt-BR — design

Date: 2026-12-22. Issue #7. Rogger picked this from the backlog and chose **pt-BR as the
second language** in conversation ("ship PT BR as secondary language"); English stays the
default. Approved design, this document is the record.

## Intent

Menu, title and hint strings live inline in `src/main.js`, `src/scenes.js`, `src/clock.js`
and `src/control-help.js`. Extract them into one table per language so translations can be
contributed without touching logic, and ship Brazilian Portuguese alongside English.

## Goals

- Pure `src/strings.js`: `STRINGS = { en: {...}, 'pt-BR': {...} }`, `t(lang, key, vars)`
  with `{name}` interpolation; unknown key returns the key itself; unknown or missing
  locale falls back to `en`; a locale like `pt` or `pt-br` (any case) matches `pt-BR`.
- Locale resolved once at boot: launch param `lang` → `?lang=` → `navigator.language`
  prefix match → `en`. No persistence, no menu button in this cut.
- Move every user-facing inline string:
  - menus (`src/main.js`): Zen Mode / Quality / Time / Up-Down / Music / Sounds labels and
    their values (On, Off, Normal, Inverted, Low, Medium, High), and the Paused heading.
  - scenes (`src/scenes.js`): scene names Islands / Candy Kingdom / Deep Space and the
    fixed time preset labels; clock presets and fixed times (`src/clock.js`): Noon, Sunset,
    10 Min, 30 Min, Night and the `Time: {s}s` fallback.
  - hints (`src/control-help.js`): the five help/start pairs become keys; `controlCopy`
    takes the language.
- Brand "Paper Plane", Deep Space planet names and the webOS launcher title stay as they
  are (proper nouns / platform metadata).
- Parity test: every `en` key exists in `pt-BR` (and vice versa), so a missing translation
  fails CI instead of silently showing English.
- CHANGELOG Unreleased bullet.

## Non-goals

- A Language menu button or localStorage persistence (follow-up if wanted).
- Plural rules, RTL, font handling; pt-BR copy is best effort until a native review.
- Telemetry strings and debug overlay copy (developer-facing).

## Approaches

1. **One pure table + `t()`** (chosen): no dependency, node-testable, mirrors the repo's
   pure-module convention; labels become `t(lang, 'menu.zen')` at render time so a locale
   change needs no rebuild.
2. i18next or similar: real plural/interop machinery for a dozen strings — a dependency
   the repo has deliberately never had — rejected.
3. Translated `index.html` variants served by locale: duplicates markup and breaks the
   single-bundle webOS package — rejected.

## pt-BR copy (best effort, native review welcome)

| key | en | pt-BR |
|---|---|---|
| menu.zen | Zen Mode | Modo Zen |
| menu.quality | Quality | Qualidade |
| menu.pitch | Up/Down | Cima/Baixo |
| menu.music | Music | Música |
| menu.sounds | Sounds | Sons |
| menu.paused | Paused | Pausado |
| value.on / value.off | On / Off | Ligado / Desligado |
| value.normal / value.inverted | Normal / Inverted | Normal / Invertido |
| quality.low / medium / high | Low / Medium / High | Baixa / Média / Alta |
| time.label | Time | Tempo |
| time.noon / sunset / night | Noon / Sunset / Night | Meio-dia / Pôr do sol / Noite |
| time.10min / 30min | 10 Min / 30 Min | 10 min / 30 min |
| time.fallback | Time: {s}s | Tempo: {s}s |
| scene.islands / candy / space | Islands / Candy Kingdom / Deep Space | Ilhas / Reino dos Doces / Espaço Profundo |
| help.remote | Tilt the remote: roll to turn, tip up or down to climb or dive · Wheel: speed · OK: re-centre · Back: pause | Incline o controle: role para girar, incline para cima ou baixo para subir ou mergulhar · Roda: velocidade · OK: centralizar · Voltar: pausar |
| help.remoteStart | Centred: hold the remote like this to fly level | Centralizado: segure o controle assim para voar nivelado |
| help.mouse | Steer with the mouse or arrow keys · Scroll: speed · Esc: pause | Use o mouse ou as setas · Rolar: velocidade · Esc: pausar |
| help.mouseStart | Steer with the mouse or the arrow keys | Voe com o mouse ou as setas |
| help.tilt | Tilt to steer: roll to turn, tip up or down to climb or dive | Incline para pilotar: role para girar, incline para subir ou mergulhar |
| help.tiltStart | Tilt to fly — hold the phone comfortably | Incline para voar — segure o celular com conforto |
| help.dragTilt | Drag to steer · Enable tilt in the menu to fly by tilting | Arraste para pilotar · Ative a inclinação no menu para voar inclinando |
| help.dragTiltStart | Drag to steer the plane | Arraste para pilotar o avião |
| help.drag | Drag anywhere to steer the plane | Toque e arraste em qualquer lugar para pilotar |
| help.dragStart | Drag to steer the plane | Arraste para pilotar o avião |

## Left to the builder

Key names beyond the table's shape; where `controlCopy` reads the language (argument vs
module state); whether scene/clock `label` fields become keys inline or a `labelKey` field
is added (prefer the latter so data stays data).