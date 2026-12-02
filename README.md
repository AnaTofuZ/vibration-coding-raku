# Vibration Coding for Raku

**Stop vibe coding. Start vibration coding.**

A browser application that turns phone motion into Perl 5 or Raku source. It offers Brainf**k, Token, Morse, hold-to-select, shake-to-select, and Waveform modes, with animated gesture guides. Completed source can run locally in a browser worker. Waveform mode selects code snippets from motion strength and turns repeating patterns into a loop; see [the mapping](docs/waveform.md).

All signal processing and code generation run in Raku through [mutsu](https://github.com/tokuhirom/mutsu) WebAssembly on the user's device. No application server receives sensor recordings or generated source.

## Run locally

Requirements: Node.js and npm. Native `mutsu` is needed only for `t/core.t`.

```sh
cd vibration-coding-raku
npm ci
npm run lint
npm run check
npm run test:wasm
npm run test:deploy
npm run build
WASM_FILE=$(find dist/assets -name 'mutsu_bg-*.wasm' -print -quit)
npx wrangler r2 object put "vibration-coding-raku-wasm/assets/$(basename "$WASM_FILE")" --file "$WASM_FILE" --content-type application/wasm --local
npx wrangler dev
```

Open <http://localhost:8787/> for English or <http://localhost:8787/ja> for Japanese. Wrangler uses local R2 storage by default; the upload above does not contact Cloudflare. On a PC, use **Demo pulses** or load a JSON recording from `t/fixtures/` and press **Replay**.

For a phone, the site must be served over HTTPS for DeviceMotion. Open the [public URL](https://raku.vibration-coding.anatofuz.net/) on the phone. First complete the separate calibration step for Brainf**k, Token, Morse, and shake-to-select modes: keep the phone still for at least 30 samples, record one weak shake, and record one clearly stronger shake. The app derives the detection and strong-pulse thresholds in Raku and saves only those calibration values in the device's `localStorage`. **Reset calibration** deletes the saved values and returns to the guide. Then choose a mode. During recording, a colored label shows stillness, weak motion, or strong motion using short Raku-processed batches. In shake-to-select mode, start the sensor, keep shaking to cycle through characters, and hold still for 400 ms to select the visible character; stronger motion cycles faster. Character selection uses the existing Raku generator. Record some pulses, press **Stop**, and repeat as needed in Token, Morse, or Brainf**k mode; detected events from separate recordings are combined into one input until **Clear all input** or a mode change. A 600 ms letter boundary is inserted between recordings for Morse mode. Waveform mode uses a continuous motion recording directly and does not need calibration. This guided flow still needs live phone validation. Browser permission, sample rate, and vibration feedback differ by device.

## Recording format

Recordings are JSON objects with `version: "v1"`, `source: "linear"` or `"includingGravity"`, and a `samples` array of `{t,x,y,z}`. `t` is Unix time in milliseconds from `Date.now()`; acceleration is in m/s². `linear` excludes gravity. The browser retains the latest 6,000 samples and draws the latest 300 on Canvas. Use **Copy JSON**, **Download JSON**, and **Load recording** to move recordings between devices. Raku validates batches of up to 500 samples in the browser worker.

The real excerpts in `t/fixtures/` were captured on a Pixel 9a with Chrome; the exact phone motion is unknown. `synthetic-motion.json` is synthetic and only supports repeatable tests.

In Token Mode, three weak shakes (`WWW`) select `say` but leave the statement incomplete. Add `WWS` for the string and `WSW` for the semicolon to complete `say "Hello, world!";`.

## Tests

```sh
mutsu -Ilib t/core.t
npm run lint
npm run test:wasm
npm run test:deploy
npm run check
npm run build
npm run deploy:check
```

## Release plan

The site is deployed at <https://raku.vibration-coding.anatofuz.net/>. It uses Cloudflare Workers static assets and a small Worker that streams the approximately 41 MB mutsu Wasm file from R2 Standard storage. The Wasm exceeds Cloudflare's 25 MiB per-file static asset limit, so `.assetsignore` excludes it from the static upload. The Worker runs only for Wasm requests; Raku code runs in the browser. Upload the Wasm object before deploying the Worker.

Cloudflare's current free allowances include 100,000 Worker invocations per day, unlimited static asset requests, and R2 Standard's 10 GB-month storage and 10 million reads per month. Usage beyond free allowances may incur charges. See [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [R2 pricing](https://developers.cloudflare.com/r2/pricing/), and [static asset limits](https://developers.cloudflare.com/workers/platform/limits/).

The source repository is [AnaTofuZ/vibration-coding-raku](https://github.com/AnaTofuZ/vibration-coding-raku), with `main` as the release branch. GitHub Actions checks pull requests and pushes. Cloudflare Workers Builds runs the same checks before deploying pushes to `main`; Cloudflare manages the build token, so no GitHub Actions deployment secret is required. See [compatibility](docs/compatibility.md) for the connection settings and [architecture](docs/architecture.md) for the data flow.
