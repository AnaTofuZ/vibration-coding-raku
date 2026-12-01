# Compatibility and current limits

Checked against [BarefootJS 0.41.4](https://github.com/piconic-ai/barefootjs), [Cro HTTP documentation](https://cro.raku.org/docs/reference/cro-http-router), and [mutsu 1.0.0](https://github.com/tokuhirom/mutsu) including its [browser embedding guide](https://github.com/tokuhirom/mutsu/blob/main/docs/browser-embedding.md).

- BarefootJS provides a client-side rendering adapter. No Cro-specific adapter was found; this app uses `CSRAdapter` and mounts a compiled component with `render`.
- macOS mutsu 1.0.0 aborts when loading `Cro::HTTP::Router` on this machine. The Linux mutsu image loads Cro after adding unversioned `libssl.so` and `libcrypto.so` symlinks. This workaround is in the Dockerfile and should be removed when upstream fixes the image/runtime.
- The mutsu browser Wasm package does not currently bundle `JSON::Fast`; JSON parsing and signal processing stay on the native Cro server. The browser worker is only used to run generated Raku source.
- The emitted mutsu Wasm asset is about 41 MB uncompressed. It is fetched only when Raku source is run, but first use can be slow or fail on a poor connection.
- Raku worker success detection uses mutsu's text output and a simple `Error:` prefix check. A valid program that prints that prefix may be reported as failed; runtime diagnostics without that prefix may be reported as success.
- Generated source runs in a browser worker with a timer. This is useful for a toy app but is not a hardened sandbox. Do not run untrusted code on the server.
- The Pixel 9a recording fixtures were captured for the previous Perl 5 implementation. Live DeviceMotion capture, calibration, and Raku generation have not yet been checked together on a phone.
- No production hosting, deployment pipeline, OpenTelemetry integration, or public URL is configured for this repository.

## Planned Cloudflare release

The intended hostname is `raku.vibration-coding.anatofuz.net`. The current Cro/mutsu API runs as a Linux process, so the direct Cloudflare option is a [Container behind a Worker](https://developers.cloudflare.com/containers/get-started/). [Containers require Workers Paid](https://developers.cloudflare.com/containers/platform/pricing/); confirm the account plan and cost before enabling or deploying them. A [Cloudflare Tunnel to a separately hosted container](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/routing-to-tunnel/) is another option if an always-on host is available.

The mutsu Wasm file is about 41 MB, above the [25 MiB individual Workers static asset limit](https://developers.cloudflare.com/workers/platform/limits/#static-assets). Serve it from the container or another suitable origin; do not assume it can be uploaded as a Worker static asset. The proposed hostname has two subdomain levels. [Universal SSL alone does not cover it](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/limitations/), while a [Worker Custom Domain provisions a certificate for the exact hostname](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#certificates). Verify certificate issuance before release.
