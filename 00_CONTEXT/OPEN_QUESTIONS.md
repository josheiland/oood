# Open questions

Only unresolved decisions belong here. Move resolved items into `DECISIONS.md` and update `PROJECT_BRIEF.md` when needed.

Pruned 2026-10-03. Josh resolved these items: the Episode 002 replacement choice (the 52:25 no-pop-up version, re-uploaded), El Cruce's public number (004), TikTok status (live again), Facebook status (live), and caption uploads (auto-captions for now). Approval questions for episodes that have since been published were dropped as moot. See the 2026-10-03 cleanup entry in `DECISIONS.md`.

## Next releases (003 agents, 004 El Cruce)

- What public title, thumbnail text, release order and dates do the hosts choose for 003 and 004? Josh said both final cuts are ready on 2026-10-03. Title/thumbnail options for 004 are in `01_EPISODES/E004-el-cruce/title-and-thumbnail-options.txt`.
- Has anyone listened to both cuts end to end against the original camera? The technical checks passed, but those are sampled picture and waveform checks, not continuous review.

## Launch and distribution

- Which day, host time budget and channels were used for the October 3–4 announcement, chosen from the [October 1 launch primer](../04_PUBLISHING/codex-public-launch-primer-2026-10-01.md)? What is the future publication schedule?
- Is the show listed on Apple Podcasts?
- Is the working twice-weekly cadence sustainable once editing and clip production are included?
- Which performance signals will trigger format, length, title, or cadence changes?
- What is the repeatable workflow for turning a full episode into short clips and platform-native posts?
- What is the newsletter's specific job (episode recap, standalone analysis, source pack, community channel)? Which email platform and sender address?

## Audience and editorial

- What is the sharpest one-sentence show description?
- How broad should the default audience be versus explicitly targeting leaders/operators?
- Which recurring segments, if any, should become part of the format?
- What role should screen-share demonstrations play while preserving a complete audio experience? Layout C is now the standard for how they look. Whether to use them, and how much, is still open. Evidence: `02_RESEARCH/podcast-video-audio-and-demos-2026-09-25.md`.
- Should each description carry its own TLDR and short vocabulary list, and should a fuller recap live on the website? How will host opinions be distinguished from checked facts?
- Would occasional playful sound effects help the hosts' humor, or distract from it? What, if anything, should indicate progress through a longer video?
- What standards determine whether a news item is consequential enough to cover?
- Which claims from Run Your City experience can be shared publicly?
- How should the show accurately compare skill/workflow capabilities across ChatGPT, Claude, and Gemini?
- When is Composio a credible workaround for multiple accounts? (Checked 2026-09-26: ChatGPT added multiple Google accounts on 2026-08-28; Claude's built-in Gmail connector is still one account. Recheck before publishing.)
- For a future nonprofit-focused episode, which defensible statistics establish sector adoption and effectiveness?

## Production

- Which microphones were ultimately purchased and what are the final gain/filter settings?
- Does a full-length 1080p recording remain synchronized end to end? Earlier sources had duplicate audio mixes and picture blackouts; diagnose OBS before the next long take.
- What is the canonical OBS scene collection and backup process?
- Who owns editing, thumbnails, captions, clips, quality control, and publishing?
- For any demonstrated result, can the outcome be verified in the actual app/account before it's described on air?

## Brand and assets

- Where will the subscribe and recommended-video elements sit on the outro / YouTube end screen? The top show-name label is removed and the three footer lines are 48 pixels higher; confirm placement against the remaining text.
- Which canonical logo/cover exports will be distributed from the adopted September 2026 kit? The written specification is square/two-line; older circular art remains in the source kit.
- Which optional motion treatments, if any, do the hosts want beyond the kit's chapter/lower-third rules? (Pop-ups are out.)
- Pending YouTube Advanced features (requested 2026-09-29): clickable description links, chapters re-read, pinned comment and channel links. The full checklist is preserved in the 2026-09-30 archive at `01_EPISODES/E000-why-were-here/jtan-youtube/advanced-features-todo.md`. Its caption-upload step is superseded by the auto-captions decision.


## Homepage copy choices — 2026-11-25

Resolved by Josh's production instruction. See the November 25 release decision for the chosen copy, navigation and guide cover.

## Episode pages and search (GEO) — 2026-11-29

- ~~Which surname should the site and structured data use for Mary?~~ Resolved 2026-11-29: Josh said keep "Mary Blankemeier" for now. Pages and JSON-LD say "Josh Eiland and Mary Blankemeier".
- Who adds each new episode to `04_PUBLISHING/site-episode-pages/manifest.json` and runs the `--import`, and when (at closeout)? Until someone does, a new episode's card links to YouTube. (jtan offered on 11/29 to do it at each closeout.)
- ~~Should the homepage show all episodes, or link to an all-episodes page, instead of the six newest plus "All on YouTube"?~~ Answered 2026-11-29 (Josh, brief v2): an `/episodes` page lists all of them, and the homepage links to it beside "All on YouTube". Built on `geo-site`, not merged yet.
- **E011's transcript needs cleaning before it goes on the site.** Public 011 ("How to Use AI as a Student Without Getting Dumber", folder `E010-ai-for-busy-students`, `cH2al7Y1QKA`) only has the machine-draft captions, with 63 `[unclear]` flags. Josh asked on 2026-11-29 to hide it: the manifest entry has `hideTranscript`, and the page says "Transcript coming soon". Who cleans it, and from which source (the audio, or YouTube's own captions)? Once a clean caption file is in place, run the `--import`, remove `hideTranscript` and rebuild.
- Are the 15 draft "Try this" boxes on the episode pages right? jtan drafted them from the transcripts on 2026-11-29 (`04_PUBLISHING/site-episode-pages/takeaways/`, all `"status": "draft"`, so each shows a DRAFT tag). Josh and Mary need to check each item, then set `"approved"` and rebuild before merging.
- Homepage cards open the episode page (the v1 behavior). Josh will decide before merging whether to keep that.
