# Compatibility and release conditions

Checked with [BarefootJS 0.41.4](https://github.com/piconic-ai/barefootjs) and [mutsu 1.0.0](https://github.com/tokuhirom/mutsu). BarefootJS uses `CSRAdapter`; no Cro adapter is needed. The local mutsu Wasm smoke test and browser tests cover calibration, detection, and all four current modes. Live DeviceMotion capture with this Raku version remains unverified.

mutsu's browser Wasm package does not include `JSON::Fast`. The browser bridge serializes values for the Raku interpreter and encodes results as JSON. Raku still validates data and generates source. The emitted Wasm is approximately 41 MB. First load and memory use on phones need measurement after release. Running arbitrary generated source in a timed browser worker is experimental isolation, not a hardened sandbox.

Cloudflare Workers static assets have a [25 MiB per-file limit](https://developers.cloudflare.com/workers/platform/limits/), so the Wasm is excluded by `public/.assetsignore` and served through an [R2 binding](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/). Local `wrangler dev` has served `/`, `/ja`, JavaScript assets, and the Wasm file with `application/wasm`. `wrangler deploy --dry-run` passed. Production bucket, DNS, TLS, CDN behavior, and phone performance remain unverified. A [Worker Custom Domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) should provision DNS and a certificate for the exact hostname when the `anatofuz.net` zone is active in Cloudflare.

After approval to publish, release in this order:

```sh
npm ci
npm run check
npm run test:wasm
npm run build
npx wrangler r2 bucket create vibration-coding-raku-wasm
WASM_FILE=$(find dist/assets -name 'mutsu_bg-*.wasm' -print -quit)
npx wrangler r2 object put "vibration-coding-raku-wasm/assets/$(basename "$WASM_FILE")" --file "$WASM_FILE" --content-type application/wasm --remote
npx wrangler deploy
```

Confirm the exact hostname, certificate, and production Wasm response before announcing release. Do not upload new code before the matching hashed Wasm object. R2 Standard's [free tier](https://developers.cloudflare.com/r2/pricing/) and the [Workers Free plan](https://developers.cloudflare.com/workers/platform/pricing/) are the cost target; monitor actual usage. The existing Perl 5 execution worker downloads ZeroPerl Wasm from jsDelivr and verifies its SHA-256 checksum; this is still an external asset dependency.
