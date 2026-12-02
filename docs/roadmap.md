# Next steps

1. Finish local browser checks for generated Perl 5 and Raku execution across all modes, malformed input, and timeouts.
2. Finish Cloudflare authentication, create the R2 bucket and scoped GitHub Actions secrets, then push `main` to trigger the approved release. Check the public URL and certificate.
3. After release, validate sensor capture, calibration, detection, and generation on a phone over HTTPS. Save labeled real recordings and tune thresholds from measured data.
4. Prototype deterministic waveform-to-code mappings using real recordings, distinct from token selection.
5. Reassess observability without sending raw recordings or source code. Server spans from the former Cro architecture do not apply to the static browser architecture.
