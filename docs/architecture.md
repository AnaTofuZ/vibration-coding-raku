# Architecture

```text
DeviceMotion -> browser ring buffer -> Canvas / JSON recording
                           |                 |
                           | HTTP batches    | local playback
                           v                 v
                     Cro on mutsu -> Raku calibration, detection, modes
                                           |
                              Perl 5 or Raku source
                                           |
                          browser worker: ZeroPerl or mutsu Wasm
```

BarefootJS compiles the TSX component to client-side JavaScript before the Docker build. Cro serves the static output and JSON endpoints. The core Raku modules in `lib/` have no Cro dependency. The API does not retain recordings or detector state between requests. `/api/detect` returns a `state` object for the next batch, including the active pulse; the client must pass it back and avoid overlapping timestamps. `/api/generate` consumes detected events and a strong-pulse threshold. `/api/haptic/generate` consumes character indices.

The worker runtimes are loaded only when running source. Perl 5 uses ZeroPerl; Raku uses mutsu Wasm. A 3-second execution timer begins after runtime initialization; loading has a 60-second limit. Output is truncated at 64 KiB. The server never executes generated source.

`Brainf**k` uses 8-bit wrapping cells, a 30,000-cell tape, and an initially zero pointer. Moving outside the tape fails. EOF stores zero. Unbalanced loops are invalid or incomplete as indicated by the generation status. The generated source, not `Brainf**k` output, is the primary artifact. Token, Morse, and haptic modes distinguish complete, incomplete, and invalid input but do not parse arbitrary generated source.
