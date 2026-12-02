# Waveform mode

Waveform mode uses the raw `v1` recording, not detected pulse events. It accepts 2–6,000 ordered samples over at most 120 seconds, from either the `linear` or `includingGravity` acceleration source. Calibration is not required. The same input always produces the same source.

For each adjacent sample pair no more than 200 ms apart, Raku computes the Euclidean magnitude of the acceleration change in m/s². It takes the largest change in each 100 ms bin, starting at the first sample. A bin with no eligible pair is zero. Each bin is rounded to a level from 0 to 9 using 1.5 m/s² per level. This difference-based measure ignores a constant gravity offset. A silent recording remains incomplete.

The levels become a Perl 5 or Raku `@wave` array, and the generated program prints the levels separated by spaces. When the whole level sequence is an exact repetition of a 2–8-bin pattern at least three times, the source uses a loop to append that pattern instead of listing every level. The shortest matching pattern wins. This maps amplitude changes to numeric literals and repeated waveform structure to a loop, independently of token selection.

The [real Pixel 9a fixture](../t/fixtures/real-motion-excerpt.json) checks deterministic generation; a separate synthetic fixture in the tests checks loop recognition. This first mapping does not recognize handwritten characters or identify a specific physical gesture. Those need labeled recordings from known motions and devices.
