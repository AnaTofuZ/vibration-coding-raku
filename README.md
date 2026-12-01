# Vibration Coding for Raku

**Stop vibe coding. Start vibration coding.**

A separate Raku/mutsu implementation of the Vibration Coding prototype. Move a phone to record acceleration, replay recordings on a PC, turn detected pulses into Perl 5 or Raku source, and run completed source in a browser worker. The app currently offers `Brainf**k`, Token, Morse, and hold-to-select input. Waveform-to-code generation is still a research task.

Each mode shows an animated example of the phone gesture and the resulting input. The examples stop moving when the browser requests reduced motion.

## Run locally

Requirements: Node.js/npm, Docker, and `mutsu` 1.0.0 for the core tests. The Docker image includes mutsu and Cro; a host mutsu install is not needed to run the app.

```sh
cd vibration-coding-raku
npm ci
npm run check
npm run build
docker build -t vibration-coding-raku:local .
docker run --rm -p 3000:3000 vibration-coding-raku:local
```

Open <http://localhost:3000/> for English or <http://localhost:3000/ja> for Japanese. On a PC, use **Demo pulses** or load one of the JSON files in `t/fixtures/`, then press **Replay**. The API health check is <http://localhost:3000/api/health>.

For a phone, publish port 3000 through an HTTPS reverse proxy or a temporary HTTPS tunnel under your control, then open its URL in the phone's browser. `http://<LAN-IP>:3000` can display the page, but DeviceMotion requires a secure context on current browsers. Tap **Start sensor** to grant motion access where prompted. Record at least 30 quiet samples and calibrate before recording motion. Sensor permission, sampling, and vibration feedback vary by browser and device. No external deployment is included in this repository.

## Recording format

Recordings are JSON objects with `version: "v1"`, `source: "linear"` or `"includingGravity"`, and a `samples` array of `{t,x,y,z}`. `t` is Unix time in milliseconds from `Date.now()`; axes are acceleration in m/s² from DeviceMotion. `linear` excludes gravity; `includingGravity` includes it. The browser retains the latest 6,000 samples and displays the latest 300 on Canvas. Export with **Copy JSON** or **Download JSON**, and import with **Load recording**. The server receives batches of at most 500 samples.

The real excerpts in `t/fixtures/` came from a Pixel 9a running Chrome; the exact phone motion during capture is unknown. `synthetic-motion.json` was constructed for tests. These fixtures do not validate the new Raku app on a live sensor.

## Tests

```sh
mutsu -Ilib t/core.t
npm run check
npm run build
```

The current macOS mutsu 1.0.0 build aborts while loading Cro; run the HTTP app in the Docker image. See [architecture](docs/architecture.md) and [compatibility](docs/compatibility.md).
