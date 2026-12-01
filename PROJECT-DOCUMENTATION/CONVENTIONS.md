# Conventions

Taken from Signal and kept from day one, so this codebase doesn't need a cleanup pass later.

## Code
- Pages `src/ui/pages/<Name>.jsx`, shared pieces `src/ui/components/`. Pure logic `src/model/<topic>.js`, named exports.
- Store actions are `'domain/verb'` (`deal/update`, `deal/stage`, `settings/assumption`). The reducer never mutates.
- A new stored field goes into its normalizer, or it is silently dropped.
- Nothing drawn by the browser. Dropdowns are the app's `Select` (a list under the button with arrow keys, Enter,
  Escape and type-to-jump; a sheet from the bottom on a phone), never `<select>`. One-way actions use `ConfirmButton`,
  which asks in the app's `Dialog`, never `alert`, `confirm` or `prompt`. The only browser UI left is the file picker
  for Import, which belongs to the operating system.
- Back and swipe work like Signal. Every page move is a history entry (`go`, `back` in `src/ui/nav.js`), and anything
  that opens on top (dropdown, sheet, dialog) calls `useBack(open, onClose)`, so the back gesture closes it instead of
  leaving the page. Installed on a phone, a swipe in from the left edge goes back on the deal and Settings pages.
  Rows and cards use `Swipe`: right does the main thing (lead: Pursue; card: next stage), left clears or undoes
  (lead: Pass; card: back a stage). The buttons stay; the gesture is a shortcut.
- Icons are Signal's (24 grid, 1.8 stroke, round caps), in `ui.jsx`; a new one is drawn in the same hand.
- Explanations go in `Tip` (the ⓘ), not as paragraphs on the page. Visible text is data, status and labels.
- Charts and marks are drawn by hand (SVG / CSS). No UI or chart libraries; React is the only dependency.
- Every AI feature goes through `askAI()` and is marked ✦. The model is chosen in `worker.js` only.

## Words
- Plain, second person, short. Labels are nouns, buttons are verbs. Use standard industry terms, never casual
  phrases: "Select strategy" / "Selected strategy", "Advance", "Decline", "Restore", "Investment criteria",
  "Deal review", "Offer letter", "Export CSV", "Delete all data".
- Sentence case for everything you read; capitals with wide letter spacing only for small labels.
- No exclamation marks, no emoji in the interface.
- Every smart feature carries the same mark, ✦ (`.ai-star`, Signal's navy `--ai`: #556a86 light, #8197b5 dark), in its label, title and Learn entry. Nothing else uses it.
- Every smart feature has a plain rule-based version that runs without AI (see `src/model/smart.js`); AI only refines.

## Styling
- One stylesheet, `src/styles.css`, built on the tokens at its top. Components never hardcode a colour.
- Status: `--good` (sage), `--warn` (mustard), `--bad` (rose).
- Signal's design language, in GPP colours: the sidebar and header are the same paper as the page with one thin rule;
  page names are small spaced capitals with a quiet line beside them and a rule under (`PageHead`); sections sit on
  soft borderless panels (`--soft`); lists are unboxed rows with a rounded colour bar (no rules), and
  their actions appear on hover (on a phone, tap the row); stats are a big number over a small-capital label, no box.
- Lists follow Signal: no rules between rows; each row has its own rounded 4px colour bar set apart from the text,
  rows sit 4px apart and get a soft rounded hover. Switches are green when on.
- On a phone, tab bar taps slide between pages exactly as Signal's do (out 120 ms toward the side you're leaving,
  in 240 ms from the tapped side; last tap wins; off under reduced motion). Other navigation keeps the soft fade.
- Search is Signal's popup (`SearchPalette`): Ctrl+F / ⌘F, Ctrl/⌘+K or `/`; pressing Ctrl/⌘+F inside hands over
  to the browser's find. Focused fields show a lighter fill and a soft shadow, never an outline.
- Add lead (button, +, `N`) opens a card over the blurred page (`AddCard`), as Signal's intake does. Settings has its
  own pages (General, Connections, Learn) and while you're in them the sidebar and tab bar show those and Back.
- Buttons are soft grey fills; the one filled button is ink (Prairie Green, cream in dark). Copper marks only the best
  number and the "best" label. Inputs are filled wells with no outline until focused.
- Radii `--r1`…`--r3` (7/10/14px), controls 34px tall (28px small).
- Breakpoints: 820px (sidebar → top bar, icon tab bar and the round +), 600–700px (phone layouts), 1060–1100px (side columns fold under).

## Versions and tests
- The version lives only in `src/model/version.js` (`VERSION`, `CHANGELOG` newest first, one sentence each).
- **Every push to `main` bumps the version.** Run `npm run bump -- "One sentence on what changed."` (patch; add
  `minor` or `major` before the sentence for bigger releases) and commit it with the change. A test fails if `VERSION`
  and the newest changelog entry disagree.
  `tools/stamp.mjs` copies it into `package.json` and the service worker on every build.
- `node --test`; model tests use fixed numbers, Worker tests run against real SQLite (`node:sqlite`) with `schema.sql`.
- Every change ships with: a changelog line, a test for any model change, and these docs kept current.
