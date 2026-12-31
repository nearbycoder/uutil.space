# uutil.space

**172 small, fast tools for text, data and numbers.** Format JSON, work with CSV, inspect text, build a grocery list, plan your week. Everything runs on your device.

[![UUTIL. 172 instant tools for text, data and numbers. They run on your device. What you paste never leaves it.](web/public/card.png)](https://uutil.space)

[Open the app](https://uutil.space) · [Walkthroughs](#walkthroughs) · [How it is built](#how-it-is-built) · [Development](#development) · [Privacy and limits](#privacy-and-limits)

![The home page: what the site does, a search box, and the tools grouped by category](docs/images/home.png)

## Explore the toolkit

The home page lists every tool by category. Press **⌘/Ctrl + K** or **/** anywhere to search. Favorites and recently opened tools come first, and every tool has its own `/tools/:toolId` address.

![Search open over a tool page, with recent tools first](docs/images/search.png)

| What you need | A few tools to try |
| --- | --- |
| Everyday planning | [Shopping List Consolidator](https://uutil.space/tools/shopping-list), [Daily Task Planner](https://uutil.space/tools/task-capacity), [Reading Plan Calculator](https://uutil.space/tools/reading-plan) |
| Budgets and comparisons | [Shared Expense Settler](https://uutil.space/tools/expense-settlement), [Subscription Cost Audit](https://uutil.space/tools/subscription-costs), [Unit Price Comparison](https://uutil.space/tools/unit-price) |
| JSON and CSV | [JSON Format/Validate](https://uutil.space/tools/json-format-validate), [JSON to CSV](https://uutil.space/tools/json-to-csv), [CSV Pivot Table](https://uutil.space/tools/csv-pivot-table) |
| Text and encoding | [Text Diff Checker](https://uutil.space/tools/text-diff), [Base64 String Encode/Decode](https://uutil.space/tools/base64-string), [Unicode Inspector](https://uutil.space/tools/unicode-inspector) |
| Web and developer work | [JWT Debugger](https://uutil.space/tools/jwt-debugger), [HTTP Request Inspector](https://uutil.space/tools/http-request-inspector), [CSS Grid Planner](https://uutil.space/tools/css-grid-planner) |

The library includes 20 everyday productivity tools alongside formatting, conversion, parsing, encoding, security, and generator utilities. The button at the top right switches between dark and light; the choice stays in your browser.

## Walkthroughs

### 1. Format JSON and turn it into CSV

1. Open [JSON Format/Validate](https://uutil.space/tools/json-format-validate).
2. Paste this array into the **JSON** field:

   ```json
   [{"item":"Apples","quantity":3},{"item":"Oats","quantity":1}]
   ```

3. Select **Format** to pretty-print it. **Minify** compacts it. An invalid input shows where the problem is.
4. Above the result, select **Send to…**, search for **JSON to CSV**, and choose it. The result becomes that tool's input. Review it, then select **Convert**.
5. Use **Copy** or **Download** to take the CSV with you:

   ```csv
   item,quantity
   Apples,3
   Oats,1
   ```

Select **example** under a tool to bring back its built-in sample. Some tools calculate as you type; the others wait for their button or **⌘/Ctrl + Enter**.

### 2. Let smart paste suggest a tool

1. Open search and select the **Paste** tab, or select **Paste** on the home page.
2. Paste the JSON array from the first walkthrough. The site recognizes valid JSON and suggests **JSON Format/Validate**.
3. Choose the suggestion to load your text, then select an action in the tool.

Detection happens in your browser. Loading a suggestion or sending a result to another tool does not run it.

### 3. Combine a grocery list

1. Open [Shopping List Consolidator](https://uutil.space/tools/shopping-list), or search for it in **Find**.
2. Enter one `item | quantity | unit` per line:

   ```text
   Milk | 2 | liters
   Eggs | 6 | each
   milk | 1 | liters
   ```

3. Select **Run tool**. Matching item names and units are combined, ignoring case:

   ```text
   SHOPPING LIST

   - [ ] Milk: 3 liters
   - [ ] Eggs: 6 each
   ```

4. Select **Copy** or **Download** to use the checklist elsewhere.

Units are combined as entered, without conversion. Keep `liters` and `ml` separate or convert them first.

![Shopping List Consolidator in light mode combining repeated milk entries](docs/images/shopping-list.png)

### 4. Save a setup and share a recipe

1. With the grocery list entered, select **presets** next to the tool.
2. Name the preset `Weekly groceries`. Presets save settings only. This tool has just an input, so check **Also save my input**.
3. Select **Save preset**. Use **load** to restore it later, **export** for a backup, or **delete** to remove it.
4. To share a setup, select **share**, then **Copy link**. Check **Include my input** only when you want to share the data too.

Links keep their content in the part after `#`, which browsers do not send to the server, and never run a tool by themselves. Anyone with the link can read what is in it.

### 5. Process files and work offline

- **One file:** drop a UTF-8 text file on a tool's text area, review it, then run the tool.
- **Several files:** open [Batch files](https://uutil.space/batch), choose an operation such as **JSON format** or **CSV to JSON**, then add up to 10 files. Each file gets its own result or error.
- **Offline:** open **offline & install** at the bottom of any page and select **Turn on offline mode**. Wait until it says every tool is ready.
- **Install:** use **Install app** in the same panel when it appears, or your browser's **Install app / Add to Home Screen** menu.

## Privacy and limits

Tool inputs and file transformations are processed locally in the browser. Saved items are browser-local, without account sync or encryption. Clearing browser data can remove them, so export important presets and snippets. The production site also loads two page analytics scripts.

- **Presets and snippets:** up to 50 of each, 100 KB per saved field, within a 2 MB workspace.
- **History:** off by default. Opting in retains action inputs and settings locally for 1, 7, or 30 days, up to 50 entries. Password and key fields are never saved, but a secret typed into any other field is. Turning it off deletes history. **Recent** tracks opened tools without storing their inputs.
- **Batch files:** up to 10 UTF-8 files, each up to 1 MB. Each file is processed independently.
- **Sharing:** presets and recipes exclude inputs unless you opt in. Recipe links contain readable data, so review them before sharing.
- **Offline storage:** preparation excludes user inputs and query-bearing page responses. Browser storage can be evicted. Updates wait for an explicit reload or for old tabs to close.
- **Tool-specific limits:** schema validation supports drafts 4/6/7 with local references. Redaction is pattern-based and needs human review. Each tool page lists its own limits.

Tool URLs also support query prefill with `input`, `input2` through `input6`, or an `inputs` JSON array, plus `action` and `autorun` (alias `run`). **Query input defaults to autorun**; set `autorun=false` to review it first. Query strings can appear in server logs and browser history. Use **share** for deliberate sharing and keep secrets out of URLs.

## How it is built

The whole site is written in [Blood](https://github.com/anomalyco/blood) with [blood-web](https://github.com/anomalyco/blood-web). There is no JavaScript framework and nothing to install from npm.

- Every page is plain HTML, prerendered at build time with its CSS inside.
- Each tool is a pure function from its form fields to a result. It runs as WebAssembly in the browser. Each page downloads only its own tool, about 30 KB.
- `web/app.js` is the page script. It supplies what WebAssembly cannot know (the clock, time zones, randomness) and handles files, the clipboard and saved items. Two more load only when needed: `web/extra.js` (image files and browser facts) and `web/offline.js`.
- A small Blood program serves the finished files from memory.

The look follows [blood-lang.org](https://blood-lang.org). The fonts are subsets of OpenMono, and the wordmark is drawn from Anton, both under the [Open Font License](web/fonts/LICENSE.txt). Tools that follow the rules of other open source projects are listed in the [third-party notices](web/public/THIRD-PARTY-NOTICES.txt).

## Development

You need Linux or macOS, [Blood 0.0.28](https://github.com/anomalyco/blood#get-started), Clang 16 or newer with `wasm-ld`, and the `brotli` command. On Linux, `scripts/install-blood.sh` installs the pinned toolchain.

```bash
git clone git@github.com:nearbycoder/uutil.space.git
cd uutil.space
scripts/build.sh
PORT=3000 target/uutil-server
```

While you work on one tool, `scripts/wasm.sh json-to-csv && blood run site.main` rebuilds just that tool and the pages.

### Checks

```bash
blood check
blood lint
blood test
```

`blood test` replays results recorded from the earlier TypeScript version of every tool (`tests/golden/`). The scripts in `tests/browser/` replay them through the real pages, and check saved items, files, batch and offline mode in Chromium. They need a running site and Node:

```bash
npm install --prefix tests/browser --no-save playwright-core@1.66.1
node tests/browser/node_modules/playwright-core/cli.js install chromium-headless-shell
node tests/browser/golden.mjs http://127.0.0.1:3000
```

CI runs all of this against the same container image that is deployed.

### Project structure

| Path | Purpose |
| --- | --- |
| `catalog/tools.json` | Name, category, description, notes and example of every tool |
| `tools/` | The tools, one package per topic |
| `kit/` | What tools share: the form model, JSON, numbers, dates and time zones |
| `ui/` | Runs a tool for a submitted form and draws the result |
| `shell/` | Search, smart paste, presets, history, snippets and sharing |
| `site/` | Builds every page into `dist/` |
| `server/` | Serves `dist/` |
| `batch/` | The batch page |
| `web/` | Page template, CSS, page script, service worker, fonts, icons and social cards |
| `gen/`, `registry/`, `wasm/` | The generator and its output. Run `blood run gen.main` after adding a tool |

To add a tool, follow [docs/porting.md](docs/porting.md). Then run `node scripts/cards/cards.mjs tool-id` to draw the picture its shared links show; this needs Chrome and ImageMagick.
