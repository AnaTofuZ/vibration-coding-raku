# Architecture

```text
DeviceMotion -> browser ring buffer -> Canvas / JSON recording
                           |
                           v
                    browser worker: mutsu Wasm
                           |
             Raku calibration, detection, and input modes
                           |
                   Perl 5 or Raku source
                           |
             browser worker: ZeroPerl or mutsu Wasm

Cloudflare static assets + R2 -> browser (file delivery only)
```

BarefootJS compiles the TSX component at build time. A persistent mutsu worker loads the pure Raku modules in `lib/` for validation, calibration, detection, and source generation. The worker accepts structured messages from the UI and returns JSON results. mutsu's browser package does not bundle `JSON::Fast`, so a small bridge converts structured JavaScript values to Raku literals and serializes results as JSON. Raku performs the actual validation and generation. No sensor samples are sent to Cloudflare after the initial asset download.

Detection keeps batch state in the browser and passes it to the Raku worker with the next 500-sample batch. It rejects overlapping timestamps. The UI retains only bounded sample buffers. The guided setup records stillness, a weak shake, and a strong shake. Raku computes the baseline, noise level, detection threshold, and strong-pulse threshold. While recording pulse modes, Raku also classifies short sample batches as quiet, weak, or strong for visual feedback. Phone vibration feedback is omitted because it could enter the accelerometer recording. Only the derived calibration and strong-pulse threshold are saved in `localStorage`; recordings remain in memory unless the user exports them. Generated programs run in separate browser workers with a 3-second execution timer after runtime initialization, a 60-second loading limit, and 64 KiB output cap. Arbitrary generated code is never run in Cloudflare Workers.

For Token, Morse, and Brainf**k input, each stopped recording is detected once and its pulse events are retained in memory. A subsequent recording is shifted to start 600 ms after the previous event, so Morse sees a letter boundary. Generation always uses the complete event sequence. Changing modes or clearing input discards it; changing output language retains it. Waveform mode continues to use only the current raw recording. Hold-to-select and shake-to-select modes retain selected character indices in memory and pass them to the same Raku `haptic-generate` function. Shake-to-select uses short Raku `signal-level` results to set the candidate cycle interval. A 400 ms quiet period confirms the visible character; if sensor reports stop entirely, a 500 ms feedback gap also confirms it. Sensor vibration feedback is disabled during shake-to-select to avoid contaminating the acceleration signal.

The static site is served by Cloudflare Workers assets. The 41 MB mutsu Wasm file is stored in R2 and streamed by a tiny Worker on the same origin. The worker only runs for `/assets/*.wasm`; regular static asset requests bypass it. The `/ja` route uses SPA fallback. The requested custom domain is `raku.vibration-coding.anatofuz.net`.

Brainf**k uses 8-bit wrapping cells, a 30,000-cell tape, and an initially zero pointer. Moving outside the tape fails. EOF stores zero. A Raku `Grammar` parses its nested loop structure; unmatched closing loops are invalid, while unclosed loops are incomplete. The generated source is the artifact. Token, Morse, and haptic modes distinguish complete, incomplete, and invalid input but do not parse arbitrary generated source. Token mode keeps an explicit state machine for partial statements. [Waveform mode](waveform.md) consumes raw recordings independently of the event detector and selects fixed code snippets from motion-change levels, using a loop for exact repeated patterns.
