<p align="center"><img src="docs/logo.png" alt="SVT Sven Gustav logo" width="420"></p>

# SVT Sven Gustav: SVT Play for older LG TVs

An unofficial SVT Play app for LG smart TVs running **webOS 3.x** (2016 and 2017 models), built after SVT Play stopped working properly on these TVs. It runs entirely on the TV, with no streaming stick, phone or computer needed for watching.

It was built for and tested on an **LG 43UJ630V (2017, webOS 3.5, firmware 06.10.75)**. The menus are in Swedish.

> **Unofficial.** This project is not made, endorsed or supported by SVT or LG. It uses the same public web interfaces as svtplay.se. "SVT" and "SVT Play" are trademarks of Sveriges Television AB.

## What it does

- **Live TV:** SVT1, SVT2, SVT24, SVT Barn and Kunskapskanalen.
- **On-demand:** browse Populärt, Senaste, Sista chansen, 17 categories and Program A–Ö, or search with a large on-screen keyboard.
- **Series done properly:**
  - All seasons and episodes, sorted numerically and labelled like "S2 · Avsnitt 5 · Titel".
  - Daily shows are listed newest first, and extras are kept apart from episodes.
  - Expiry dates ("sista chansen") are shown when SVT provides them.
- **Continue watching:** resume where you stopped, a "Fortsätt titta" row with one tile per series, and ✓ for watched episodes with progress bars.
- **Next episode:** autoplay with a 10-second countdown, continuing into the next season and stopping at the end of the series.
- **Copy-protected titles:**
  - Programmes that the official app on these TVs can no longer play work again.
  - They play through the protection scheme and licence server that SVT's own stream declares, using the TV's built-in EME support (see [How playback works](#how-playback-works)).
- **Swedish subtitles:** switch tracks with ▲/▼ during playback.
- **Netflix-style interface:** a large banner for the focused title, rows of images, programme pages with a backdrop and season picker, and a side menu.
- **Made for the plain remote:** everything works with the arrow keys, OK and Back, with no pointer needed.
- **Fast on a slow TV:**
  - Images are small, queued and loaded only when visible.
  - Lists are cached, so returning to a page is instant.
  - Heavy work is split up and waits until you stop pressing buttons.
- **Self-healing focus:** a watchdog detects a selection that fails to move and repairs it.
- **Diagnostik screen:** a one-screen summary of what works (data sources, playback path, key presses, series data), plus the latest 700 log events. A photo of it is usually enough to find a problem.
- **Settings:** images on, only in lists, or off, and animations on or off.

## How playback works

1. **Programme data** comes from SVT's GraphQL API, the one svtplay.se uses. The requests carry the website's client name (`ua=svtplaywebb-play-render-prod-client`). Reading the web page itself is a fallback.
2. **Video information** comes from `api.svt.se/video/{id}`.
3. **Unprotected streams** (HLS) play in the TV's own player, with [hls.js](https://github.com/video-dev/hls.js) as a fallback.
4. **Protected streams** use SVT's `dash-hbbtv` format, the one made for TVs, through [Shaka Player](https://github.com/shaka-project/shaka-player) and the TV's EME. The key system and licence address are exactly the ones named in SVT's own manifest, and the licence comes from SVT's licence server. As a fallback, LG's documented DRM service and the TV's native player are tried.

There is **no DRM circumvention**: keys are never extracted, logged or stored, and the app sends no fake device or security information. If SVT's licence server refuses a title, the app shows that and stops.

## Install on the TV

The app is installed with LG's official **Developer Mode**. No rooting is needed.

1. Create a free account at [webostv.developer.lge.com](https://webostv.developer.lge.com).
2. On the TV, install **Developer Mode** from the LG Content Store and sign in. Turn **Dev Mode Status** on (the TV restarts), then turn **Key Server** on. Note the IP address and passphrase it shows.
3. On a computer, install [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) and add the TV with that IP address and passphrase.
4. Install [`dist/se.hemma.svtplaylite_0.5.2_all.ipk`](dist/) under **Apps → Install**. That package is 0.5.2 as first published; later fixes in `app/` are not in it until it is built again.
5. Open **SVT Sven Gustav** from the TV's app list.

**Developer Mode expires after about 1,000 hours.** Now and then, open the Developer Mode app on the TV and press **Extend**. If the session runs out, the app is removed and has to be installed again.

## Build from source

The app is plain HTML, CSS and ES5 JavaScript, with no build step. Package it with LG's CLI (this replaces the `.ipk` in `dist/`):

```sh
npm install -g @webos-tools/cli
ares-package app -o dist
```

Keep the code ES5 and avoid newer browser APIs: webOS 3.x runs Chromium 38.

## Run the tests

The tests need [Node.js](https://nodejs.org/) (tested with version 26) and run on a computer, without a TV and without contacting SVT:

```sh
npm install
npm test
```

They load `app/app.js` into a small stand-in for the TV's browser and press the remote's keys: home page, search, series order, resume, next episode, subtitles, saved lists and network failures. They also check that the code is ES5 and uses nothing newer than Chromium 38. They cannot show how the app looks, how fast it is, whether video and DRM play on a TV, or whether SVT has changed its interfaces.

## Compatibility and limitations

- **Tested hardware:** only the LG 43UJ630V (webOS 3.5). Other webOS 3.x TVs will probably work; newer LG TVs should use the official app.
- **SVT can break it.** It depends on SVT's web APIs, which can change without notice.
- **Login requirement:** SVT has announced that the TV app will require login. This app uses the web interfaces, which were not affected as of late 2026.
- **Very long series:** how SVT splits them across pages is not fully confirmed. If the **Serie** line in Diagnostik says **"KAN VARA OFULLSTÄNDIG"**, the episode list may be incomplete.
- **Protected titles** depend on SVT offering the `dash-hbbtv` format with a licence the TV can use.

## Project layout

```
app/                    the webOS app (appinfo.json, index.html, style.css, app.js)
app/lib/                bundled third-party libraries
dist/                   ready-to-install .ipk
docs/                   logo and icon
test/                   tests that run in Node
third_party_licenses/   licences for the bundled libraries
```

## Credits

Knowledge of SVT's interfaces comes from these open-source projects:

- [svtplay-dl](https://github.com/spaam/svtplay-dl)
- [Retrospect](https://github.com/retrospect-addon/plugin.video.retrospect)
- [yt-dlp](https://github.com/yt-dlp/yt-dlp)
- [xbmc-svtplay](https://github.com/kodi-svtplay/xbmc-svtplay)

LG's webOS TV developer documentation covered DRM and the app platform.

Bundled libraries:

| Library | Version | Licence |
|---|---|---|
| [hls.js](https://github.com/video-dev/hls.js) | 1.7.4 | Apache-2.0 |
| [Shaka Player](https://github.com/shaka-project/shaka-player) | 2.5.23 | Apache-2.0 |
| [core-js](https://github.com/zloirock/core-js) | 3.51.0 | MIT |
