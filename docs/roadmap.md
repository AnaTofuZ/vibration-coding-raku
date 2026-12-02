# Next steps

1. Finish local browser checks for generated Perl 5 and Raku execution across all modes, malformed input, and timeouts.
2. Completed: connect the deployed Worker to GitHub with Workers Builds, verify a check-gated deployment from `main`, and confirm the production Wasm response.
3. After release, validate sensor capture, calibration, detection, and generation on a phone over HTTPS. Save labeled real recordings and tune thresholds from measured data.
4. Completed: add a deterministic Waveform mode based on the real Pixel 9a recording, then map motion levels to fixed code snippets. Next, collect labeled recordings to evaluate sensitivity and explore whether recognizable shapes can map to characters.
5. Reassess observability without sending raw recordings or source code. Server spans from the former Cro architecture do not apply to the static browser architecture.
