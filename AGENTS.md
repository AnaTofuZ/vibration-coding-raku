# Development notes

- This repository is the Raku/mutsu implementation. Do not modify the neighboring `vibration-coding.pl` repository as part of this project.
- Keep code, comments, and documentation in English. User-facing messages may be English or Japanese.
- Use mutsu for the Raku backend and browser execution, Cro for HTTP, and BarefootJS for the UI. The sensor buffer, Canvas drawing, and HTTP calls belong in TypeScript. Signal processing and source generation belong in Raku.
- Keep `lib/Vibration/Coding` independent of Cro and HTTP. Keep the HTTP API stateless: send detector state back to the client and require it on the next batch.
- Do not execute generated source on the public server. The browser workers run generated code with a time limit; they are experimental runtime isolation, not a security boundary.
- Keep recording fixtures labeled as synthetic or real. Never claim hardware validation from a synthetic fixture.
- Run `mutsu -Ilib t/core.t`, `npm run check`, and `npm run build` for changes that affect the corresponding layers. Build the frontend before building the Docker image.
- Do not publish, deploy, create a remote repository, or modify upstream projects without the user's approval.
