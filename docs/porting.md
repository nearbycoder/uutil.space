# Tools in Blood

Every tool is a pure function behind a declarative form. The same code runs in three places: natively in
tests, natively while pages are prerendered, and as WebAssembly in the browser.

## Files

    kit/                  tool model (model.blood), JSON, numbers, UTF-16 text, dates and zones
    tools/<package>/      one namespace per tool, `tools.txt` (tool-id, namespace)
    tests/golden/<package>/<tool-id>.json   recorded results of the TypeScript version these tools were ported from (last in git at 0b9195b)
    golden/               replays those files (format in golden.blood)
    gen/                  `blood run gen.main` writes dispatch.blood, golden_tests.blood, registry/ and wasm/
    ui/                   decodes the submitted form, runs the tool, draws its blocks
    scripts/wasm.sh       builds one bundle per tool and prints its size; scripts/wasm-size.py lists big functions

## A tool

See `tools/json/format.blood`. Each namespace has

    pub fn spec() -> kit.Spec
    pub fn run(i: kit.Input) -> kit.Out fails { kit.Fail }

- `spec().fields` is in reading order. `?input=`, `?input2=` … fill the text-entry fields (text, number, date, area), in that order; lists, checkboxes, sliders and files are skipped.
- `Field.label` is the storage key of saved presets and links. It must equal the label the original gave
  `useWorkspaceField`: for `ToolTextarea` and `ToolTextInput` that is `aria-label ?? placeholder ?? id ?? type`;
  for `local-tools` and productivity tools it is `field.label`. Add `title` when that reads badly on screen.
- Fields the original saved with kind `"setting"` get `setting: true` (all `type: "text" | "select"` fields of
  local-tools and productivity tools).
- Buttons become `actions`, in the original order and with the original labels (`?action=` matches them).
  local-tools and productivity tools have one action, `Run tool`. Buttons that only cleared, copied, swapped or
  downloaded are provided by the page; leave them out, unless a swap did real work.
- Tools whose result followed the input without a button set `live: true`.
- `run` is called with every field present. `ui` already checks `optional: false`, closed `Select` lists and
  `limit` (200_000 for local-tools and productivity tools, otherwise 10_000_000).
- Write to `kit.Out.set` only when the original changed an input field.
- `i.env.ask("prop:<name>")` returns the code points, in decimal and separated by commas, where membership of
  the Unicode property `\p{<name>}` changes, or `""` when the browser does not know the property.
  `seq:<name>\n<text>` lists the emoji sequences of a kind that occur in the text, one on each line.
- Current time, zone, locale and randomness come from `i.env`. `i.env.zone(name, from, to)` gives zone offsets.
  `i.env.ask("date:<ms>:<Intl.DateTimeFormat options as JSON>")` returns that instant formatted in the visitor's
  locale, and `zonename:<ms>` the long name of the local time zone. Ask only when needed: each question costs a round trip.

## Rules

- **Never trap.** An out-of-range index, a slice inside a character, integer overflow or division by zero kills
  the page's WASM instance. Check bounds, use `i64`/`u64` with limits, cap loops and output size, and turn every
  bad input into `fail .Msg("…")` with a sentence that says how to fix it. Recursion needs a depth limit.
- **Keep the bundle small.** Use `kit.num`, `kit.read_num`, `kit.to_num`, `kit.fixed` and never
  `std.num.parse_f64`, `std.text.*f64*`, or `"$x"` with a float: those pull in 23 KB of tables. Append with
  `kit.put(mut out, …)` instead of `out.push("…")`. Prefer a small hand-written scanner to a regex engine.
- **Match JavaScript.** Lengths and columns are UTF-16 (`kit.js_len`), object keys keep JavaScript order
  (`kit.JsonObj`), numbers print like `String(x)`.
- Escape everything put in `.Markup` with `kit.esc`. Prefer the typed blocks.
- `priv` for helpers, `///` on public items, files below 800 lines. `blood lint` must be clean.
