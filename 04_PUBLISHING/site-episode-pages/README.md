# Site episode pages: inputs

Inputs for `scripts/build-episode-pages.js`, which writes the episode pages, `sitemap.xml` and `llms.txt` in `website/` (see `website/README.md`).

- `manifest.json`: one entry per public episode. `slug` is part of the page URL, so keep it once live. `folder` and `captions` point at the caption file of the version actually on YouTube (relative to `01_EPISODES/`), and `version` says which cut that is and which README confirmed it. `spotify` is the episode's own Spotify link where we have one (checked against Spotify's oEmbed title); otherwise the page uses the show link.
- `sources/<youtube id>.json`: snapshots made by `--import`. Each holds the YouTube title, length and published description (read from the public watch page, with the date read), the Apple Podcasts episode link (from Apple's public lookup API, matched by title), and the transcript cues with the caption file's path, SHA-256 and version. The build reads only these, so it runs without the episode folders or the network.

First import 2026-11-29 by jtan, from `~/oood/01_EPISODES` (the E005 to E015 folders are not in Git yet). No transcript is in the repo for 009, the bonus workshop recording (`yhVYY1N7hDg`), so its page has the summary and chapters but no transcript.

Refresh everything: `node scripts/build-episode-pages.js --import --episodes-dir ~/oood/01_EPISODES`. Build only: `node scripts/build-episode-pages.js`.
