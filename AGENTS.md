# Development notes

- This repository is the Raku/mutsu implementation. Do not modify the neighboring `vibration-coding.pl` repository as part of this project.
- Keep code, comments, and documentation in English. User-facing messages may be English or Japanese.
- Use mutsu Wasm in a browser worker for Raku processing and BarefootJS for the UI. The sensor buffer, Canvas drawing, and worker communication belong in TypeScript. Signal processing and source generation belong in Raku.
- Keep `lib/Vibration/Coding` independent of browser and hosting code. Pass detector state between batches in the browser; reject overlapping timestamps.
- Do not execute generated source on Cloudflare Workers. The browser workers run generated code with a time limit; they are experimental runtime isolation, not a security boundary.
- Keep recording fixtures labeled as synthetic or real. Never claim hardware validation from a synthetic fixture.
- Run `mutsu -Ilib t/core.t`, `npm run lint`, `npm run test:wasm`, `npm run check`, and `npm run build` for changes that affect the corresponding layers. Use `npm run deploy:check` to check deployment packaging.
- The user authorized creation of `AnaTofuZ/vibration-coding-raku` and the automatic deployment of `main` to `raku.vibration-coding.anatofuz.net`. Do not create additional services or modify upstream projects without approval.
