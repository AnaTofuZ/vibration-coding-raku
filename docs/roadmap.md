# Next steps

1. Test generated Perl 5 and Raku programs across all modes in their browser workers, including malformed input and timeouts.
2. Prepare Cloudflare hosting at `raku.vibration-coding.anatofuz.net`. Evaluate a Worker Custom Domain backed by a Cloudflare Container for Cro/mutsu, measure cold start and Wasm download size, and confirm the Workers Paid plan before any deployment. Request approval before publishing.
3. After release, validate the full sensor -> calibration -> detection -> generation path on a phone over HTTPS. Save labeled recordings and adjust thresholds from measured data.
4. Prototype waveform-to-code mappings from recorded real data. Keep generation deterministic and separate from token selection.
5. Add tracing after the runtime and hosting path are settled; avoid exporting raw recordings or generated source by default.
