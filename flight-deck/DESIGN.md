---
version: alpha
name: Flight-Deck
description: A 737 MAX and NG systems teaching app that looks and behaves like the flight deck it teaches. Boeing panel grey, engraved white legends, annunciator lights that mean exactly what they mean in the aircraft, and real panel artwork with switches that move. Calm, exact, no decoration. Light and dark follow the phone.

colors:
  # surfaces, day (light) / night (dark)
  canvas-day: "#DCE0E3"
  canvas-night: "#0A0C0E"
  surface-day: "#F4F5F6"
  surface-night: "#16191C"
  surface-raised-day: "#FFFFFF"
  surface-raised-night: "#1C2024"
  well-day: "#D0D5D9"
  well-night: "#23282D"
  hairline-day: "#C3C9CD"
  hairline-night: "#262B30"
  rule-day: "#A9B3BA"
  rule-night: "#353B41"
  # text
  ink-day: "#14181B"
  ink-night: "#F1F4F6"
  ink-soft-day: "#3F484F"
  ink-soft-night: "#C3CBD1"
  ink-mute-day: "#56616A"
  ink-mute-night: "#A9B3BA"
  # aircraft hardware
  panel-grey-day: "#6B7277"
  panel-grey-night: "#2D3236"
  legend: "#FFFFFF"
  legend-night: "#F3EFE6"
  lens-off: "#121416"
  # flight deck colour meanings (never decorative)
  warning-red: "#FF4A3A"
  caution-amber: "#FFB21E"
  caution-amber-ink-day: "#7A4F00"
  advisory-blue: "#5C9CFF"
  engaged-green: "#33E06A"
  engaged-green-ink-day: "#0F6B33"
  select-cyan: "#3FD0E0"
  target-magenta: "#E04FD0"

typography:
  display:
    fontFamily: "B612, Inter, -apple-system, sans-serif"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: 0.2px
  title:
    fontFamily: "B612, Inter, -apple-system, sans-serif"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 1.22
    letterSpacing: 0.2px
  body:
    fontFamily: "Atkinson Hyperlegible Next, Inter, -apple-system, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  body-strong:
    fontFamily: "Atkinson Hyperlegible Next, Inter, -apple-system, sans-serif"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: 0
  small:
    fontFamily: "Atkinson Hyperlegible Next, Inter, -apple-system, sans-serif"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: 0
  placard:
    fontFamily: "B612, Inter, sans-serif"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 1.4px
  legend:
    fontFamily: "B612 Mono, ui-monospace, Menlo, monospace"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: 0.4px
  readout:
    fontFamily: "B612 Mono, ui-monospace, Menlo, monospace"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 1
    letterSpacing: 0

rounded:
  hardware: 4px
  control: 4px
  card: 6px
  pill: 999px

spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  xxl: 32px

motion:
  switch-snap: 120ms
  knob-detent: 160ms
  light-on: 0ms
  feedback: 220ms
  screen: 280ms
  camera: 600ms
  ease-mechanical: "cubic-bezier(.2,.9,.3,1.2)"
  ease-standard: "cubic-bezier(.2,.7,.2,1)"

components:
  annunciator-light:
    backgroundColor: "{colors.lens-off}"
    textColor: "{colors.caution-amber}"
    typography: "{typography.legend}"
    rounded: "{rounded.hardware}"
    padding: 6px 8px
  panel:
    backgroundColor: "{colors.panel-grey-day}"
    textColor: "{colors.legend}"
    typography: "{typography.placard}"
    rounded: "{rounded.hardware}"
    padding: 0px
  placard-header:
    backgroundColor: "{colors.panel-grey-day}"
    textColor: "{colors.legend}"
    typography: "{typography.placard}"
    rounded: "{rounded.hardware}"
    padding: 6px 12px
  pushbutton-primary:
    backgroundColor: "#555D62"
    textColor: "{colors.legend}"
    typography: "{typography.placard}"
    rounded: "{rounded.hardware}"
    padding: 18px 20px
  pushbutton-ghost:
    backgroundColor: "{colors.surface-day}"
    textColor: "{colors.ink-day}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.card}"
    padding: 16px 20px
  card:
    backgroundColor: "{colors.surface-day}"
    textColor: "{colors.ink-day}"
    typography: "{typography.body}"
    rounded: "{rounded.card}"
    padding: 16px
  answer-option:
    backgroundColor: "{colors.surface-day}"
    textColor: "{colors.ink-day}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.card}"
    padding: 12px 16px
  display-unit:
    backgroundColor: "#000000"
    textColor: "{colors.legend}"
    typography: "{typography.readout}"
    rounded: "{rounded.hardware}"
    padding: 10px 12px
  tab-bar:
    backgroundColor: "{colors.canvas-day}"
    textColor: "{colors.ink-mute-day}"
    typography: "{typography.small}"
    rounded: "{rounded.hardware}"
    padding: 0px
  condition-control:
    backgroundColor: "{colors.surface-raised-day}"
    textColor: "{colors.ink-day}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: 4px 8px
---

## 1. Visual Theme and Atmosphere

Flight Deck teaches the 737 MAX and NG systems to a line pilot. It must feel like the flight deck, not like a website about the flight deck. The look comes from aircraft hardware: grey panels, engraved white legends, black lenses that light up, chrome toggle switches, black display units with coloured text. Nothing on screen is decoration. If an element does not teach, it does not appear.

The app is a teaching app, not a reference guide. Every screen asks the pilot to do something: move a switch, name a light, put items in order, make the first move. Text explains what just happened, in short ASD-STE100 sentences.

Day mode (phone in light mode) is a bright overhead panel in daylight: light grey canvas, mid-grey panels. Night mode (phone in dark mode) is the same flight deck at night: near-black canvas, dark grey panels, lights that glow. The mode follows the phone; there is no switch in the app.

## 2. Colour Palette and Roles

### Surfaces
- `{colors.canvas-*}`: the page.
- `{colors.surface-*}`: cards and answer options.
- `{colors.surface-raised-*}`: inputs and items that lift while you drag them.
- `{colors.well-*}`: recessed areas, empty progress bars, number badges.
- `{colors.hairline-*}` and `{colors.rule-*}`: borders. Use a hairline by default; use a rule only for a control border.

### Text
- `{colors.ink-*}` for all body text. `{colors.ink-soft-*}` for secondary text. `{colors.ink-mute-*}` for labels and captions only.

### Aircraft hardware
- `{colors.panel-grey-*}`: every panel, annunciator row and placard.
- `{colors.legend}`: engraved panel text and lines. Always white.
- `{colors.lens-off}`: an annunciator lens with the light off.

### Flight deck colour meanings
These follow the Boeing flight deck. Each colour has one meaning, and the app never uses it for anything else.
- Red `{colors.warning-red}`: warning. A fire, a cabin altitude warning, a wrong answer.
- Amber `{colors.caution-amber}`: caution. Lights that need crew awareness. A text version `{colors.caution-amber-ink-day}` is used for amber text on a light canvas.
- Blue `{colors.advisory-blue}`: advisory lights (valve position, transit). Bright for transit or disagree, dim for the steady state.
- Green `{colors.engaged-green}`: engaged, active, correct. The selected tab, a correct answer, a test light.
- Cyan `{colors.select-cyan}`: something you can select or change. Reserved for future use on display units.
- Magenta `{colors.target-magenta}`: the target, the next thing to do. Reserved for the "next step" marker.

## 3. Typography Rules

### Font family
- B612 (designed by Airbus for cockpit displays) for display text, titles and placards.
- B612 Mono for light legends, readouts and tags.
- Atkinson Hyperlegible Next for body text. It was designed for low-vision readers by the Braille Institute: each letter and figure has its own shape (I l 1, O 0, 5 S, 8 B), which matters for light legends, step numbers and limits.

### Hierarchy
| Token | Use |
|---|---|
| `{typography.display}` | Screen title, one per screen |
| `{typography.title}` | Question text and section titles |
| `{typography.body}` | Explanations |
| `{typography.body-strong}` | Buttons, answer options |
| `{typography.small}` | Secondary lines, tab labels |
| `{typography.placard}` | Uppercase panel and section labels |
| `{typography.legend}` | Light legends, tags, references such as "QRH 7.18" |
| `{typography.readout}` | Numbers on a display unit: N2, cabin altitude |

### Principles
- Light legends are always uppercase, exactly as in the aircraft and the FCOM.
- Placards are uppercase with wide tracking. Body text is sentence case.
- Never use an em dash. Use a comma, a colon or a new sentence.
- Never use text below 12px.

## 4. Component Stylings

### Signature components

**Aircraft panel (3D)**: real panel artwork with chrome toggle switches and knobs made in three.js. They move through their real positions and cast shadows. Switches and knobs drive the system logic in `systems.js`, which comes from the FCOM. Lights follow that logic only; you cannot tap a light on or off. A tap on the left or top side of a control moves it that way. Spring-loaded switches and push buttons act only while you hold them. The camera looks almost straight at the panel, so a switch in the centre position looks centred. Drag the background to tilt the panel.

**Annunciator light**: a black lens `{colors.lens-off}` with an uppercase legend. Off: the legend is just visible. On: the lens glows in its flight deck colour. Blue lights have bright and dim. A light comes on instantly (`{motion.light-on}`), never with a fade.

**Conditions box**: under each panel. Selects and check boxes for the things that are not on the panel: start lever, APU running, airplane on the ground or in flight, failures. Each condition comes from the FCOM conditions for a light.

**Display unit**: pure black (#000000) glass well with B612 Mono tabular readouts. Used for moving values such as N2, the Today strip (DUE, SIM T-, READY) and the ET chrono.

**Glare shield (Today)**: MASTER CAUTION and the system annunciator panel at the top of Today. A system annunciator is on when that system has cards due (FUEL, AIR COND, ENG, OVHT/DET, ANTI-ICE); push it to review that system. Push MASTER CAUTION to reset. Push and hold the panel to recall: all annunciators come on while held (FCOM normal procedure), then only the ones with cards due stay on.

**Checkride slip**: the sim debrief is a printed slip in B612 Mono: aircraft, failures, time to first action, wrong switch touches, items right, grade (SATISFACTORY or DEBRIEF REQUIRED) and the QRH page for each miss. Only what happened in the session; no invented phase or altitude.

**Sound**: synthesized, no recordings, mute in Settings. Metal clack for toggles, heavier thunk for rotary knobs, hollow click for pushbuttons. Aural warnings only in a sim session, only where the FCOM gives one: fire warning bell (silenced by the master FIRE WARN light or BELL CUTOUT) and the intermittent cabin altitude horn (ALT HORN CUTOUT).

**Finish**: panel surfaces carry a fine grain (about 7% white fractal noise). Panels have a light top edge and a dark bottom edge. In dark mode legends are warm white `{colors.legend-night}` on `{colors.panel-grey-night}`; display units stay pure black. The 3D panel light moves a little with phone tilt.

### Buttons
- `{components.pushbutton-primary}`: a Boeing-style momentary pushbutton. Panel-grey body, white uppercase B612 legend, and a light bar along the top. The bar lights white while you press it. After an answer the bar shows the result: green for correct, red for wrong. One per screen, at the bottom: Check, Continue, Got it.
- `{components.pushbutton-ghost}`: secondary actions.
- A button moves down 3px when pressed. Minimum height 56px.

### Master caution entry
- In a sim session a failure starts like the aircraft: the screen goes dark, MASTER CAUTION and the system annunciator come on (steady, as the FCOM says). Read the annunciator, then push MASTER CAUTION to reset both. Annunciator groups come from the FCOM Warning Systems lists, by type. No aural: the 737 master caution has none.

### Next step marker
- Magenta, as the FMC active leg. A pulsing ring on the 3D panel control to move next, an outline on the condition to change next. In Learn, a static magenta outline on the next unit of the vertical system rail (no pulse).

### Flow
- When a system has flow, moving white dashes run along the panel's own white lines (fuel manifold, bleed ducts). No colour: flow is not an annunciator. Off with reduced motion.

### Camera
- In a walk-through the camera moves to the control that changed (`{motion.camera}`), then back.

### Cards and answer options
- `{components.card}`: hairline border, no shadow except the 3px base edge on answer options.
- `{components.answer-option}`: selected gets a blue border; correct turns green; wrong turns red and shakes once.

### Navigation
- `{components.tab-bar}`: four tabs (Today, Learn, Practise, Look up). The selected tab has a green bar on top and ink text.

### Tags
- MAX tags use amber tones, NG tags use blue tones, BOTH uses green tones. References (QRH 7.18, FCOM 2.20.2) use B612 Mono.

## 5. Layout Principles

### Spacing
Use only `{spacing.*}` values: 4, 8, 12, 16, 24, 32px.

### Grid and container
- One column. Content is at most 560px wide on a large screen.
- Panels use the full width of the column.
- The action button stays fixed at the bottom of a lesson screen.

### Whitespace
- One idea per screen. A long lesson is more screens, not a longer screen.

## 6. Depth and Elevation

- Flat surfaces. The Today card is a panel-grey placard, not an amber block. Depth comes only from the hardware: the 3D panel, switch shadows, lens glow, and the 3px base edge of buttons and answer options.
- No drop shadows on cards. No gradients on surfaces.
- Panels have a thin light top edge and a dark bottom edge, as a mounted panel does.

## 7. Do's and Don'ts

### Do
- Use real panel artwork and make controls move like the real ones.
- Take every light rule, value and limit from the FCOM or QRH, and keep the reference.
- Show MAX and NG differences by type, side by side.
- Keep one teaching action per screen.
- Use the flight deck colour meanings exactly.
- Keep motion mechanical: switches snap, knobs click into detents, lights come on instantly.
- Respect reduced motion: no camera moves, no flow animation, no shakes.

### Don't
- Don't use an em dash anywhere.
- Don't use amber, red, blue or green for decoration.
- Don't use an instructor face, mascot or character.
- Don't make it look like a reference guide: no long lists of checklists without a task.
- Don't invent a value. If the FCOM does not give it, ask for the source. Mark anything illustrative as illustrative.
- Don't give answers specific to a tail or registration.
- Don't fade lights in or out.
- Don't use generic "AI" looks: purple gradients, glass cards, floating blobs, emoji icons.

### Anti-slop rules
- Zero decorative colour. Red, amber, blue, green, cyan and magenta keep their Boeing meanings. Anything else is ink or panel grey.
- Zero soft web cliches: no glassmorphism blur, no mesh gradients, no bouncing icons, no emoji chrome, no neon outlines on cards, no fade-in on annunciators (0 ms).
- Hardware density, not whitespace bloat: tap targets 44 to 56px, no filler paragraphs.
- Reward with craft, not confetti: the last caution light going out and a clean debrief slip.
- Never show a fake aircraft message. App states go on the app's own display strip.
- Numbers use tabular digits so they never jitter.

## 8. Responsive Behavior

| Name | Width | Key changes |
|---|---|---|
| Phone | < 600px | Default. One column, full-width panels, fixed bottom button |
| Tablet | 600 to 1024px | Same column, max 560px, centred |
| Desktop | > 1024px | Same as tablet |

### Touch targets
- Buttons 56px high. Answer options 58px. Chips and selects at least 40px. Every panel control has a hit area at least 44px.

### Panels on small screens
- A panel keeps its true proportions. A tall panel scrolls with the page; it never shrinks below the column width.

## 9. Agent Prompt Guide

### Quick colour reference
- Page `{colors.canvas-day}` / `{colors.canvas-night}`; panel `{colors.panel-grey-day}` / `{colors.panel-grey-night}`; legend `{colors.legend}`.
- Warning red, caution amber, advisory blue, engaged green: meanings only.

### Example prompts
- "Add the APU panel as a 3D panel: poster crop, lights from `systems.js` with FCOM references, conditions box for APU running and APU fire."
- "Add a display unit under the start panel that shows N2 in `{typography.readout}`, moving to 25% and 63% (MAX) or 56% (NG) as in the FCOM."

### Iteration guide
1. Change one component at a time.
2. Use the token names in this file.
3. Check day and night mode, and reduced motion.
4. Check every new fact against the FCOM text before it ships.

## Decisions log
- Primary button: Boeing pushbutton, not amber. Amber is for cautions only.
- Motion, radius and type values reduced to the tokens above.
- Flat annunciator rows use the same lens and glow as the 3D panel lights.
- Body font: Atkinson Hyperlegible Next (was Inter).
- Live style page: flight-deck/design.html shows every component in day and night mode.
- Dec 2026: Today is a glare shield (MASTER CAUTION, system annunciators, recall) with a black display strip; settings behind one icon. Corners 6px (cards) and 4px (controls). Learn uses a vertical system rail and a panel coverage map. The 737 has no synoptic display, so none is drawn.
- Dec 2026 (Cinetic craft guardrails):
  - **Audio loudness:** Ambient tracks carry measured `lufs` and `tpDb` values in `assets/ambient/sounds.json`, normalized relative to `-14.5 LUFS` with `< -1.0 dBTP` headroom so switching tracks avoids loudness jumps.
  - **No shake:** Wrong answers use crisp border/fill/display-strip feedback only (zero horizontal shake in CSS or GSAP).
  - **No fade-out-while-rising / whole-pixel steps:** Overlays and text exit cleanly by dropping or closing (`opacity` + smooth GPU `transform`, never drifting upward while fading out) and respect `prefers-reduced-motion`.
  - **Aviation legends preserved:** `cinetic`'s video-oriented ban on uppercase mono labels is intentionally **skipped** here so Boeing cockpit panel legends (`B612` / `B612 Mono`) stay authentic.
