# Compatibility and release conditions

Checked with [BarefootJS 0.41.4](https://github.com/piconic-ai/barefootjs) and [mutsu 1.0.0](https://github.com/tokuhirom/mutsu). BarefootJS uses `CSRAdapter`; no Cro adapter is needed. The local mutsu Wasm smoke test and browser tests cover calibration, detection, and all four current modes. Live DeviceMotion capture with this Raku version remains unverified.

mutsu's browser Wasm package does not include `JSON::Fast`. The browser bridge serializes values for the Raku interpreter and encodes results as JSON. Raku still validates data and generates source. The emitted Wasm is approximately 41 MB. First load and memory use on phones need measurement after release. Running arbitrary generated source in a timed browser worker is experimental isolation, not a hardened sandbox.

Cloudflare Workers static assets have a [25 MiB per-file limit](https://developers.cloudflare.com/workers/platform/limits/), so the Wasm is excluded by `public/.assetsignore` and served through an [R2 binding](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/). Local `wrangler dev` has served `/`, `/ja`, JavaScript assets, and the Wasm file with `application/wasm`. `wrangler deploy --dry-run` passed. The production R2 bucket and custom domain have been created; HTTPS `/` and `/ja` return 200, and the production Wasm responds with `application/wasm`. Phone performance remains unverified.

The [GitHub Actions workflow](../.github/workflows/ci.yml) checks pull requests and pushes. [Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) is connected to the existing Worker and deploys pushes to `main` without a GitHub Actions API token secret. Cloudflare generates and manages its build token. The first push-triggered build and deployment passed on 2026-12-02. The deploy script requires exactly one hashed mutsu Wasm file, uploads it to R2, and then deploys the Worker. If the upload fails, the Worker is not updated. The connection settings are:

1. Worker: `vibration-coding-raku`, GitHub repository: `AnaTofuZ/vibration-coding-raku`, production branch: `main`.
2. Build command: `npm ci && npm run release:build`; deploy command: `npm run deploy`; root directory: repository root.
3. Cloudflare-managed default build token. The build checks lint, types, Wasm, deployment order, and packaging before the deploy command uploads the Wasm and updates the Worker. Preview builds should stay disabled for now because the upload script targets the production R2 bucket.

Confirm phone performance after release. R2 Standard's [free tier](https://developers.cloudflare.com/r2/pricing/) and the [Workers Free plan](https://developers.cloudflare.com/workers/platform/pricing/) are the cost target; monitor actual usage. The existing Perl 5 execution worker downloads ZeroPerl Wasm from jsDelivr and verifies its SHA-256 checksum; this is still an external asset dependency.
