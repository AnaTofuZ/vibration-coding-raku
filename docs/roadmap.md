# Next steps

1. Finish local browser checks for generated Perl 5 and Raku execution across all modes, malformed input, and timeouts.
2. Connect the deployed Worker to the GitHub repository with Workers Builds, then push `main` to verify check-gated continuous deployment. Confirm the production Wasm response.
3. After release, validate sensor capture, calibration, detection, and generation on a phone over HTTPS. Save labeled real recordings and tune thresholds from measured data.
4. Prototype deterministic waveform-to-code mappings using real recordings, distinct from token selection.
5. Reassess observability without sending raw recordings or source code. Server spans from the former Cro architecture do not apply to the static browser architecture.
