# Waveform mode

Waveform mode uses the raw `v1` recording, not detected pulse events. It accepts 2–6,000 ordered samples over at most 120 seconds, from either the `linear` or `includingGravity` acceleration source. Calibration is not required. The same input always produces the same source.

For each adjacent sample pair no more than 200 ms apart, Raku computes the Euclidean magnitude of the acceleration change in m/s². It takes the largest change in each 100 ms bin, starting at the first sample. A bin with no eligible pair is zero. Each bin is rounded to a level from 0 to 9 using 1.5 m/s² per level. This difference-based measure ignores a constant gravity offset. A silent recording remains incomplete.

Each level selects a fixed Perl 5 or Raku statement: `0` emits `say "still";`, `1–3` emits `say "tap";`, `4–6` emits `say "shake";`, and `7–9` emits `say "burst";`. The levels remain visible as notation, but the generated program uses code snippets rather than a numeric array. When the entire level sequence repeats an exact 2–8-bin pattern at least three times, the statements for the shortest matching pattern are placed in a loop. The code remains deterministic and does not infer characters or intent from a waveform.

The [real Pixel 9a fixture](../t/fixtures/real-motion-excerpt.json) checks deterministic generation; a separate synthetic fixture in the tests checks loop recognition. This first mapping does not recognize handwritten characters or identify a specific physical gesture. Those need labeled recordings from known motions and devices.
