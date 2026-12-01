# Next steps

1. Finish local browser checks for generated Perl 5 and Raku execution across all modes, malformed input, and timeouts.
2. Review the Cloudflare Free plan deployment at `raku.vibration-coding.anatofuz.net`. Create the R2 bucket, upload the matching Wasm, and deploy only after approval. Check the public URL and certificate.
3. After release, validate sensor capture, calibration, detection, and generation on a phone over HTTPS. Save labeled real recordings and tune thresholds from measured data.
4. Prototype deterministic waveform-to-code mappings using real recordings, distinct from token selection.
5. Reassess observability without sending raw recordings or source code. Server spans from the former Cro architecture do not apply to the static browser architecture.
