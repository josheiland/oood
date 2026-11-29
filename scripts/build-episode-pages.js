#!/usr/bin/env node
// Builds one page per published episode, so search engines and AI tools can read the show as plain text:
//   website/episodes/<number>-<slug>.html   title, date, video, summary, chapters and the full transcript
//   website/sitemap.xml and website/llms.txt
//   the `page` field on each saved episode in website/config.js, and the no-JS homepage cards in
//   website/index.html, so episode cards open the episode's page (YouTube when it has no page yet)
//
// Inputs:
//   website/config.js                                      saved public episodes (scripts/sync-site-episodes.js)
//   04_PUBLISHING/site-episode-pages/manifest.json         slug, and the caption file of the uploaded version
//   04_PUBLISHING/site-episode-pages/sources/<id>.json     one snapshot per episode, made by --import
//   04_PUBLISHING/site-episode-pages/takeaways/<id>.json   optional "Try this" box (takeaways and prompts
//                                                          from the transcript). "status": "draft" shows a
//                                                          DRAFT tag; only "approved" boxes go in the JSON-LD
//
// node scripts/build-episode-pages.js
//     Builds from the snapshots. No network, safe to rerun, writes only files whose content changed.
//     Only episodes in config.js (public, not in `hiddenVideos`) with a manifest entry and a snapshot get
//     a page. Stale pages this script made are removed.
// node scripts/build-episode-pages.js --import [--episodes-dir DIR]
//     First refreshes the snapshots: the published description and length from the YouTube watch page
//     (falls back to the saved description file), the Apple Podcasts episode link, and the transcript
//     from each manifest caption file under DIR (default: this repo's 01_EPISODES). A snapshot whose
//     caption file is missing keeps its old transcript.
// A manifest entry with "hideTranscript" keeps that transcript off its page ("Transcript coming soon").
// Add --dry-run to report changes without writing.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { readConfig, configBlock, htmlBlock, replaceBetween, esc } = require('./sync-site-episodes.js');

const ROOT = path.join(__dirname, '..');
const SITE = path.join(ROOT, 'website');
const DATA = path.join(ROOT, '04_PUBLISHING', 'site-episode-pages');
const MANIFEST = path.join(DATA, 'manifest.json');
const SOURCES = path.join(DATA, 'sources');
const TAKEAWAYS = path.join(DATA, 'takeaways');
const PAGES = path.join(SITE, 'episodes');
const ORIGIN = 'https://outofourdepth.com';
const GENERATOR = 'scripts/build-episode-pages.js';
const SHOW = 'Out of Our Depth';
const SHOW_LINE = 'Out of Our Depth: AI for Normal People with Josh Eiland and Mary Blankemeier';
const APPLE_SHOW_ID = '6819080935';
const RSS = 'https://anchor.fm/s/1174fa1b0/podcast/rss';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128 Safari/537.36';

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const IMPORT = args.includes('--import');
const dirArg = args.indexOf('--episodes-dir');
const EPISODES_DIR = dirArg >= 0 ? path.resolve(args[dirArg + 1]) : path.join(ROOT, '01_EPISODES');

function fail(message) {
  console.error(`build-episode-pages: ${message}`);
  process.exit(1);
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const pad = (n) => String(n).padStart(2, '0');
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

// ---------- time and text helpers ----------

function clock(seconds) {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

function isoDuration(seconds) {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `PT${h ? `${h}H` : ''}${m ? `${m}M` : ''}${s % 60}S`;
}

function parseClock(t) {
  return t.split(':').map(Number).reduce((total, part) => total * 60 + part, 0);
}

// Episodes go out from California, so dates are Pacific.
function longDate(iso) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(iso));
}

function sentences(text) {
  return norm(text).split(/(?<=[.!?…]["'”’)]?)\s+(?=["'“‘(]?[A-Z0-9])/).filter(Boolean);
}

// ---------- description: summary and chapters ----------

const CHAPTER_LINE = /^\(?(\d{1,2}:\d{2}(?::\d{2})?)\)?\s*[-–—:]?\s+(.+)$/;

function parseDescription(description) {
  const lines = description.replace(/\r/g, '').split('\n');
  const chapters = [];
  let firstChapterLine = -1;
  lines.forEach((line, i) => {
    const m = line.trim().match(CHAPTER_LINE);
    if (m) {
      if (firstChapterLine < 0) firstChapterLine = i;
      chapters.push({ start: parseClock(m[1]), title: m[2].trim() });
    }
  });
  // The summary comes from the paragraphs before the chapters (or before a "Chapters" heading).
  let introEnd = firstChapterLine < 0 ? lines.length : firstChapterLine;
  const heading = lines.findIndex((l) => /^chapters:?$/i.test(l.trim()));
  if (heading >= 0 && heading < introEnd) introEnd = heading;
  const paragraphs = lines.slice(0, introEnd).join('\n').split(/\n\s*\n/).map(norm).filter(Boolean)
    .filter((p) => !/^#/.test(p) && !/https?:\/\//.test(p));
  return { chapters, paragraphs };
}

// Two or three sentences, word for word from the opening of the published description. Whole opening
// paragraphs are taken until there are at least two sentences and 30 words, never more than three sentences.
function autoSummary(paragraphs) {
  const out = [];
  for (const p of paragraphs) {
    for (const s of sentences(p)) {
      if (out.length >= 3) break;
      out.push(s);
    }
    const words = out.join(' ').split(' ').length;
    if (out.length >= 3 || (out.length >= 2 && words >= 30)) break;
  }
  return out.join(' ');
}

// Whole sentences from the summary, about 160 characters. A short opener ("So are we.") gets the next
// sentence too, and a long first sentence is kept whole rather than cut.
function metaDescription(summary) {
  let out = '';
  for (const s of sentences(summary)) {
    const next = out ? `${out} ${s}` : s;
    if (out && next.length > 160 && out.length >= 90) break;
    out = next;
    if (out.length >= 160) break;
  }
  return out;
}

// ---------- transcript ----------

function parseSrt(text) {
  const cues = [];
  for (const block of text.replace(/^﻿/, '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = block.split('\n');
    const timeLine = lines.findIndex((l) => l.includes('-->'));
    if (timeLine < 0) continue;
    const m = lines[timeLine].match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!m) continue;
    const start = +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
    const words = norm(lines.slice(timeLine + 1).join(' ').replace(/<[^>]+>/g, ''));
    // Drop cues that only describe the theme music; keep everything said, including [unclear].
    if (!words || /^\[[^\]]*music[^\]]*\]$/i.test(words)) continue;
    cues.push([Math.round(start * 10) / 10, words]);
  }
  return cues;
}

// Caption cues are a few words each. Join them into readable paragraphs under each chapter heading,
// starting a new paragraph at a speaker change (a leading "-") or after about 40 seconds at a sentence end.
function transcriptSections(cues, chapters) {
  const marks = chapters.length ? chapters : [{ start: 0, title: 'Transcript' }];
  const sections = marks.map((c) => ({ ...c, paragraphs: [] }));
  let si = 0;
  let para = null;
  let last = null;
  for (const [start, raw] of cues) {
    const turn = /^-\s*/.test(raw);
    let words = raw.replace(/(^|\s)-\s*(?=\S)/g, '$1').trim();
    let moved = false;
    while (si + 1 < sections.length && start >= sections[si + 1].start - 0.5) {
      si += 1;
      para = null;
      moved = true;
    }
    // A chapter can start mid-sentence. Finish that sentence in the paragraph before the heading.
    if (moved && last && !/[.!?]["'”’)]?$/.test(last.text)) {
      const m = words.match(/^(.*?[.!?]["'”’)]?)\s+(\S.*)$/);
      if (m && m[1].split(' ').length <= 12) {
        last.text += ` ${m[1]}`;
        words = m[2];
      }
    }
    if (!words) continue;
    const longEnough = para && start - para.start >= 40 && /[.!?]["'”’)]?$/.test(para.text);
    if (!para || longEnough || (turn && start - para.start >= 8)) {
      para = { start, text: words };
      sections[si].paragraphs.push(para);
    } else {
      para.text += ` ${words}`;
    }
    last = para;
  }
  return sections.filter((s) => s.paragraphs.length);
}

// ---------- import ----------

async function fetchYouTube(id) {
  const r = await fetch(`https://www.youtube.com/watch?v=${id}`, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } });
  if (!r.ok) throw new Error(`YouTube ${r.status}`);
  const html = await r.text();
  const m = html.match(/ytInitialPlayerResponse\s*=\s*(\{.*?\});(?:var|<\/script>)/s);
  if (!m) throw new Error('no player response');
  const player = JSON.parse(m[1]);
  const details = player.videoDetails || {};
  if (player.playabilityStatus?.status !== 'OK' || details.isPrivate) throw new Error('not public');
  return { title: details.title, lengthSeconds: Number(details.lengthSeconds), description: details.shortDescription || '' };
}

async function fetchAppleEpisodes() {
  try {
    const r = await fetch(`https://itunes.apple.com/lookup?id=${APPLE_SHOW_ID}&entity=podcastEpisode&limit=200`);
    if (!r.ok) return [];
    const data = await r.json();
    return (data.results || []).filter((x) => x.wrapperType === 'podcastEpisode');
  } catch (err) {
    return [];
  }
}

const titleKey = (s) => String(s).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

function savedDescription(folder) {
  for (const name of ['description.txt', 'description-and-chapters.txt', 'ready/description-and-chapters.txt']) {
    const file = path.join(EPISODES_DIR, folder, name);
    if (fs.existsSync(file)) return { text: fs.readFileSync(file, 'utf8'), source: `01_EPISODES/${folder}/${name}` };
  }
  return null;
}

async function importSnapshots(manifest, savedById) {
  fs.mkdirSync(SOURCES, { recursive: true });
  const apple = await fetchAppleEpisodes();
  const today = new Date().toISOString().slice(0, 10);
  for (const m of manifest.episodes) {
    const file = path.join(SOURCES, `${m.id}.json`);
    const old = fs.existsSync(file) ? readJson(file) : {};
    const snap = { id: m.id, title: old.title, lengthSeconds: old.lengthSeconds, description: old.description, descriptionSource: old.descriptionSource, apple: old.apple || null, spotify: m.spotify || null, transcript: old.transcript || null };
    try {
      const yt = await fetchYouTube(m.id);
      Object.assign(snap, { title: yt.title, lengthSeconds: yt.lengthSeconds, description: yt.description, descriptionSource: `YouTube watch page, read ${today}` });
    } catch (err) {
      const saved = m.folder && savedDescription(m.folder);
      if (saved && !snap.description) Object.assign(snap, { description: saved.text, descriptionSource: saved.source });
      console.log(`  ${m.id}: YouTube unreachable (${err.message}), ${snap.description ? 'kept the existing description' : 'no description'}`);
      if (!snap.title) snap.title = savedById.get(m.id)?.title;
    }
    const match = apple.find((a) => titleKey(a.trackName) === titleKey(snap.title || savedById.get(m.id)?.title || ''));
    if (match) snap.apple = match.trackViewUrl.replace(/[?&]uo=\d+$/, '');
    if (m.captions && m.folder) {
      const capFile = path.join(EPISODES_DIR, m.folder, m.captions);
      if (fs.existsSync(capFile)) {
        const raw = fs.readFileSync(capFile, 'utf8');
        snap.transcript = {
          source: `01_EPISODES/${m.folder}/${m.captions}`,
          sha256: crypto.createHash('sha256').update(raw).digest('hex'),
          version: m.version,
          cues: parseSrt(raw),
        };
      } else {
        console.log(`  ${m.id}: ${capFile} not found, kept the existing transcript`);
      }
    } else {
      snap.transcript = null;
    }
    writeIfChanged(file, `${JSON.stringify(snap, null, 1)}\n`, 'snapshot');
  }
}

// ---------- "Try this" box ----------

// Each item names the transcript moment it came from (`t`, a cue start in seconds) and the words said there
// (`quote`). The build checks every quote against the snapshot's transcript, so a box can't drift from what
// was said on air.
function loadTakeaways(id, snap) {
  const file = path.join(TAKEAWAYS, `${id}.json`);
  if (!fs.existsSync(file)) return null;
  const box = readJson(file);
  if (box.videoId !== id) fail(`${file}: videoId is not ${id}`);
  if (!['draft', 'approved'].includes(box.status)) fail(`${file}: status must be "draft" or "approved"`);
  const cues = snap.transcript?.cues || [];
  const key = (x) => String(x).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const check = (item, kind) => {
    if (!item.text || typeof item.t !== 'number' || !item.quote) fail(`${file}: a ${kind} needs text, t and quote`);
    const i = cues.findIndex((c) => c[0] === item.t);
    const window = i < 0 ? '' : key(cues.slice(i, i + 30).map((c) => c[1]).join(' '));
    if (!window.includes(key(item.quote))) fail(`${file}: the quote for "${item.text.slice(0, 40)}" is not in the transcript at ${item.t}s`);
  };
  (box.takeaways || []).forEach((x) => check(x, 'takeaway'));
  (box.prompts || []).forEach((x) => check(x, 'prompt'));
  if (!(box.takeaways || []).length && !(box.prompts || []).length) return null;
  return box;
}

function renderTry(box, at) {
  const time = (t) => `<a class="ep-time" href="${at(t)}" target="_blank" rel="noopener" data-seek="${Math.floor(t)}" aria-label="Play from ${clock(t)}">${clock(t)}</a>`;
  const draft = box.status === 'draft'
    ? ' <span class="ep-draft" title="Drafted from the transcript, waiting for Josh and Mary to check it">Draft</span>'
    : '';
  const takeaways = (box.takeaways || []).length
    ? `
          <ul class="ep-try__list">
${box.takeaways.map((x) => `            <li><span>${esc(x.text)}</span> ${time(x.t)}</li>`).join('\n')}
          </ul>`
    : '';
  const prompts = (box.prompts || []).length
    ? `
          <h3>Prompts to copy</h3>
${box.prompts.map((x, i) => `          <div class="ep-prompt">
            <p class="ep-prompt__k">${esc(x.label || `Prompt ${i + 1}`)} ${time(x.t)}</p>
            <p class="ep-prompt__text" id="prompt-${i + 1}">${esc(x.text)}</p>
            <button class="ep-copy" type="button" data-copy="prompt-${i + 1}" hidden>Copy prompt</button>
          </div>`).join('\n')}`
    : '';
  return `
        <section class="ep-box ep-try${box.status === 'draft' ? ' ep-try--draft' : ''}" aria-labelledby="try-title">
          <h2 id="try-title">Try this${draft}</h2>${takeaways}${prompts}
        </section>`;
}

// Only approved boxes go in the structured data.
function tryLd(box, url, title) {
  if (!box || box.status !== 'approved') return null;
  const items = [...(box.takeaways || []).map((x) => x.text), ...(box.prompts || []).map((x) => `Prompt: ${x.text}`)];
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    '@id': `${url}#try-this`,
    name: `Try this: takeaways from ${title}`,
    about: { '@id': `${url}#episode` },
    numberOfItems: items.length,
    itemListElement: items.map((name, i) => ({ '@type': 'ListItem', position: i + 1, name })),
  };
}

// ---------- page ----------

const PEOPLE = [
  { '@type': 'Person', name: 'Josh Eiland' },
  { '@type': 'Person', name: 'Mary Blankemeier' },
];

function jsonLd(obj) {
  // Safe inside <script>: no "</" can close the tag early.
  return JSON.stringify(obj, null, 1).replace(/</g, '\\u003c');
}

function nav(current) {
  return `  <header class="h-nav">
    <div class="h-wrap h-nav__inner">
      <a class="h-wm" href="/" aria-label="Out of Our Depth home"><span class="h-wm__k">Out of our</span><span>Depth</span></a>
      <nav class="h-links" aria-label="Main"><a href="/episodes"${current === 'episodes' ? ' aria-current="page"' : ''}>Episodes</a><a href="/guide">Study guide</a><a href="/builds">Builds</a><a href="/#about">About</a></nav>
      <a class="h-btn h-btn--sm" href="https://www.youtube.com/@OutOfOurDepthPod" data-link="youtube" target="_blank" rel="noopener">Watch the show</a>
    </div>
  </header>`;
}

const FOOTER = `  <footer class="h-foot">
    <div class="h-wrap">
      <p class="h-foot__big" aria-hidden="true">AI for normal <span class="h-blue">people</span></p>
      <div class="h-foot__row">
        <nav class="h-foot__links" aria-label="Footer"><a href="/episodes">Episodes</a><a href="/guide">Study guide</a><a href="/builds">Builds</a><a href="/#about">About</a><a href="mailto:hi@outofourdepth.com">hi@outofourdepth.com</a></nav>
        <nav class="h-foot__social topbar__social" aria-label="Find us" data-socials></nav>
      </div>
      <p class="h-foot__sign">Can&#x27;t lie, Claude built this</p>
    </div>
  </footer>
  <script src="/config.js"></script>
  <script src="/main.js"></script>
  <script src="/episode.js"></script>`;

// Shared <head> for the generated pages: title, description, canonical, Open Graph, fonts, CSS, JSON-LD.
function pageHead({ title, description, url, ogType, ogTitle, image, imageWidth, imageHeight, lds }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="generator" content="${GENERATOR}">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="theme-color" content="#FBF1E5">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="${ogType}">
  <meta property="og:site_name" content="${SHOW}">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(ogTitle)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:image" content="${image}">
  <meta property="og:image:width" content="${imageWidth}">
  <meta property="og:image:height" content="${imageHeight}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@OutOfOurDepthX">
  <link rel="icon" type="image/png" sizes="32x32" href="/images/favicon-32.png">
  <link rel="apple-touch-icon" href="/images/apple-touch-icon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Teachers:wght@400..800&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/home.css">
  <link rel="stylesheet" href="/episode.css">
${lds.filter(Boolean).map((x) => `  <script type="application/ld+json">
${jsonLd(x)}
  </script>`).join('\n')}`;
}

// Previous and next episode (public order), and a pointer to the first episode for newcomers.
function moreEpisodes(ep, ctx) {
  const card = (p, label, cls) => p
    ? `            <a class="ep-more__link ep-more__link--${cls}" href="${p.ep.page}"><span class="ep-more__k">${label} ${p.ep.number}</span><span class="ep-more__t">${esc(p.ep.title)}</span></a>`
    : '';
  const links = [card(ctx.prev, 'Previous episode', 'prev'), card(ctx.next, 'Next episode', 'next')].filter(Boolean).join('\n');
  const start = ctx.starter && ctx.starter.ep.id !== ep.id
    ? `
          <p class="ep-start">New here? <a href="${ctx.starter.ep.page}">Start with episode ${ctx.starter.ep.number}</a></p>`
    : '';
  return `        <nav class="ep-more" aria-label="More episodes">
          <div class="ep-more__row">
${links}
          </div>${start}
        </nav>`;
}

// The homepage's email sign-up, unchanged: same markup and fields, so main.js wires it up the same way and
// it posts to /api/subscribe exactly as the homepage does (without JS the API redirects to /?subscribed=1).
const NOTES_FORM = `        <section class="ep-box ep-notes" aria-labelledby="notes-title">
          <h2 id="notes-title">Get the notes</h2>
          <form class="h-form" action="/api/subscribe" method="post" data-notes novalidate>
            <div class="h-form__row">
              <label class="visually-hidden" for="notes-email">Email address</label>
              <input class="h-input" id="notes-email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="Your email" required>
              <button class="h-btn" type="submit">Send me the notes</button>
            </div>
            <input class="notes__hp" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">
            <p class="h-note">Written by us, when we have something worth sharing</p>
            <p class="notes__status" data-notes-status role="status" aria-live="polite"></p>
          </form>
        </section>`;

function renderPage(ep, snap, ctx) {
  const url = `${ORIGIN}${ep.page}`;
  const title = ep.title;
  const watch = `https://www.youtube.com/watch?v=${ep.id}`;
  const at = (s) => `${watch}&amp;t=${Math.floor(s)}`;
  const { chapters, paragraphs } = parseDescription(snap.description || '');
  const summary = ctx.summary || autoSummary(paragraphs);
  if (!summary) fail(`no summary for ${ep.id}: its description has no opening paragraph`);
  const meta = metaDescription(summary);
  const date = longDate(ep.published);
  const thumb = `https://i.ytimg.com/vi/${ep.id}/maxresdefault.jpg`;
  const spotify = snap.spotify || ctx.cfg.spotify;
  const apple = snap.apple || ctx.cfg.applePodcasts;
  const hidden = Boolean(ctx.hideTranscript);
  const sections = snap.transcript && !hidden ? transcriptSections(snap.transcript.cues, chapters) : [];
  const box = ctx.takeaways || null;
  const tryBox = box ? renderTry(box, at) : '';
  const tryData = tryLd(box, url, title);

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'PodcastEpisode',
    '@id': `${url}#episode`,
    url,
    name: title,
    episodeNumber: Number(ep.number),
    datePublished: ep.published,
    description: summary,
    inLanguage: 'en',
    partOfSeries: { '@type': 'PodcastSeries', '@id': `${ORIGIN}/#podcast`, name: SHOW, url: `${ORIGIN}/` },
    timeRequired: snap.lengthSeconds ? isoDuration(snap.lengthSeconds) : undefined,
    video: {
      '@type': 'VideoObject',
      name: title,
      description: summary,
      thumbnailUrl: thumb,
      uploadDate: ep.published,
      duration: snap.lengthSeconds ? isoDuration(snap.lengthSeconds) : undefined,
      embedUrl: `https://www.youtube.com/embed/${ep.id}`,
      url: watch,
    },
    sameAs: [watch, snap.spotify, snap.apple].filter(Boolean),
  };

  const chapterList = chapters.length
    ? `
        <section class="ep-box" aria-labelledby="chapters-title">
          <h2 id="chapters-title">Chapters</h2>
          <ol class="ep-chapters">
${chapters.map((c) => {
    const inTranscript = sections.some((s) => s.start === c.start);
    const read = inTranscript ? ` <a class="ep-read" href="#t-${c.start}" data-read aria-label="Read the transcript of ${esc(c.title)}">Read</a>` : '';
    return `            <li><a class="ep-ch" href="${at(c.start)}" target="_blank" rel="noopener" data-seek="${Math.floor(c.start)}"><span class="ep-time">${clock(c.start)}</span> ${esc(c.title)}</a>${read}</li>`;
  }).join('\n')}
          </ol>
        </section>`
    : '';

  // The transcript sits in a closed <details>, so the page stays short, but its text is in the HTML for
  // search engines, AI tools and find-in-page. episode.js opens it when a chapter's "Read" link is used.
  const transcript = sections.length
    ? `
        <section class="ep-transcript" aria-labelledby="transcript-title">
          <h2 id="transcript-title">Transcript</h2>
          <details class="ep-tx" id="transcript" data-transcript>
            <summary>Read the full transcript</summary>
            <p class="ep-note">Made from our captions for the version on YouTube, so a few words may be off. Click a time to play the video from there.</p>
${sections.map((s) => `            <h3 id="t-${s.start}">${esc(s.title)}</h3>
${s.paragraphs.map((p) => `            <p><a class="ep-time" href="${at(p.start)}" target="_blank" rel="noopener" data-seek="${Math.floor(p.start)}">${clock(p.start)}</a> ${esc(p.text)}</p>`).join('\n')}`).join('\n')}
          </details>
        </section>`
    : `
        <section class="ep-transcript" aria-labelledby="transcript-title">
          <h2 id="transcript-title">Transcript</h2>
          <p class="ep-note">${hidden ? 'Transcript coming soon. We&#x27;re cleaning it up. Until then, turn on captions in the YouTube player.' : 'No transcript for this one yet. Turn on captions in the YouTube player.'}</p>
        </section>`;

  return `${pageHead({
    title: `${title} | ${SHOW} episode ${ep.number}`,
    description: meta,
    url,
    ogType: 'video.episode',
    ogTitle: title,
    image: thumb,
    imageWidth: 1280,
    imageHeight: 720,
    lds: [ld, tryData],
  })}
  <script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
  <script defer src="/_vercel/insights/script.js"></script>
</head>
<body class="home ep-page">
  <a class="skip-link" href="#transcript-title">Skip to the transcript</a>
${nav('episodes')}
  <main>
    <article class="h-wrap ep-wrap">
      <header class="ep-head">
        <p class="h-mono"><a href="/episodes">Episode ${ep.number}</a></p>
        <h1>${esc(title)}</h1>
        <p class="ep-show"><a href="/">${SHOW}</a>: AI for Normal People with Josh Eiland and Mary Blankemeier</p>
        <p class="ep-date">Published <time datetime="${ep.published}">${date}</time>${snap.lengthSeconds ? `, ${Math.round(snap.lengthSeconds / 60)} minutes` : ''}</p>
      </header>
      <div class="ep-video">
        <iframe id="player" data-player src="https://www.youtube-nocookie.com/embed/${ep.id}?enablejsapi=1" title="${esc(title)} on YouTube" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
      </div>
      <p class="ep-listen"><a class="h-btn" href="${watch}" target="_blank" rel="noopener">Watch on YouTube</a> <a class="ep-alt" href="${esc(spotify)}" target="_blank" rel="noopener">Spotify</a> <a class="ep-alt" href="${esc(apple)}" target="_blank" rel="noopener">Apple Podcasts</a></p>
      <div class="ep-body">
        <section class="ep-summary" aria-label="What this episode is about">
          <p>${esc(summary)}</p>
        </section>${tryBox}${chapterList}${transcript}
${moreEpisodes(ep, ctx)}
        <section class="ep-box ep-about" aria-labelledby="about-show">
          <h2 id="about-show">About the show</h2>
          <p>${SHOW_LINE}. Underprepared newlyweds at Stanford Business School, learning AI out loud and sharing what we learn in plain English. New episodes every week.</p>
          <p><a href="/episodes">All episodes</a> <a href="/guide">Free AI from 0 to 1 study guide</a></p>
        </section>
${NOTES_FORM}
      </div>
    </article>
  </main>

${FOOTER}
</body>
</html>
`;
}

// ---------- /episodes: every public episode, newest first ----------

// One line for a card: the summary's first sentence, plus the next when the first is a short opener.
function oneLine(summary) {
  const [first, second] = sentences(summary);
  return first.length < 60 && second ? `${first} ${second}` : first;
}

function shortDate(iso) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(iso));
}

function renderEpisodesPage(pages) {
  const url = `${ORIGIN}/episodes`;
  const list = pages.slice().sort((a, b) => b.ep.number.localeCompare(a.ep.number));
  const description = `Every episode of ${SHOW}, the AI for Normal People podcast with Josh Eiland and Mary Blankemeier, newest first. Each page has a summary, chapters and a way to try it yourself.`;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${url}#page`,
    url,
    name: `All episodes of ${SHOW}`,
    description,
    isPartOf: { '@type': 'PodcastSeries', '@id': `${ORIGIN}/#podcast`, name: SHOW, url: `${ORIGIN}/` },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: list.length,
      itemListElement: list.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${ORIGIN}${p.ep.page}`, name: p.ep.title })),
    },
  };
  const cards = list.map(({ ep, snap, summary }, i) => {
    const minutes = snap.lengthSeconds ? `, ${Math.round(snap.lengthSeconds / 60)} min` : '';
    return `        <a class="ep ep-card" href="${ep.page}">
          <span class="ep__thumb"><img src="https://i.ytimg.com/vi/${ep.id}/maxresdefault.jpg" alt="" width="1280" height="720"${i > 2 ? ' loading="lazy"' : ''}></span>
          <span class="ep__meta label">Episode ${ep.number}</span>
          <h2 class="ep__title">${esc(ep.title)}</h2>
          <span class="ep-card__date"><time datetime="${ep.published}">${shortDate(ep.published)}</time>${minutes}</span>
          <span class="ep-card__sum">${esc(oneLine(summary))}</span>
        </a>`;
  }).join('\n');
  return `${pageHead({
    title: `All episodes | ${SHOW}: AI for Normal People`,
    description,
    url,
    ogType: 'website',
    ogTitle: `All episodes of ${SHOW}`,
    image: `${ORIGIN}/images/og-v7.png`,
    imageWidth: 1200,
    imageHeight: 630,
    lds: [ld],
  })}
  <script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
  <script defer src="/_vercel/insights/script.js"></script>
</head>
<body class="home ep-page ep-index">
  <a class="skip-link" href="#all-episodes">Skip to the episodes</a>
${nav('episodes')}
  <main>
    <section class="h-sec ep-index__sec" aria-labelledby="all-episodes">
      <div class="h-wrap">
        <div class="h-head ep-index__head">
          <div>
            <h1 id="all-episodes">All <span class="h-blue">episodes</span></h1>
            <p class="ep-index__intro"><a href="/">${SHOW}</a>: AI for Normal People with Josh Eiland and Mary Blankemeier. ${list.length} episodes, newest first.</p>
          </div>
          <a class="h-mono h-head__all" href="https://www.youtube.com/@OutOfOurDepthPod/videos" data-link="youtube-videos" target="_blank" rel="noopener">All on YouTube <span aria-hidden="true">&rarr;</span></a>
        </div>
        <div class="ep-grid">
${cards}
        </div>
      </div>
    </section>
  </main>

${FOOTER}
</body>
</html>
`;
}

// ---------- homepage structured data, sitemap, llms.txt ----------

function seriesLd(cfg) {
  const commented = (cfg.__source.match(/url:\s*'(https:\/\/www\.(?:tiktok|facebook)\.com\/[^']+)'/g) || [])
    .map((s) => s.replace(/^url:\s*'|'$/g, ''));
  const sameAs = [cfg.youtube, cfg.spotify, cfg.applePodcasts, ...(cfg.socials || []).map((s) => s.url), ...commented];
  return {
    '@context': 'https://schema.org',
    '@type': 'PodcastSeries',
    '@id': `${ORIGIN}/#podcast`,
    name: SHOW,
    alternateName: 'Out of Our Depth: AI for Normal People',
    description: 'Out of Our Depth is the AI for Normal People podcast with Josh Eiland and Mary Blankemeier, newlyweds at Stanford Business School learning AI out loud. Every week they dig into the hot topics in AI, test the tools and share back what they learn in plain English.',
    url: `${ORIGIN}/`,
    image: `${ORIGIN}/images/og-v7.png`,
    inLanguage: 'en',
    webFeed: RSS,
    author: PEOPLE,
    actor: PEOPLE,
    sameAs: [...new Set(sameAs.filter(Boolean))],
  };
}

function sitemap(pages) {
  const urls = [
    { loc: `${ORIGIN}/` },
    { loc: `${ORIGIN}/guide` },
    { loc: `${ORIGIN}/builds` },
    { loc: `${ORIGIN}/episodes` },
    ...pages.map((p) => ({ loc: `${ORIGIN}${p.ep.page}`, lastmod: p.ep.published.slice(0, 10) })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
}

function llms(pages) {
  return `# Out of Our Depth

> ${SHOW_LINE}. A weekly video podcast on YouTube, Spotify and Apple Podcasts. Josh and Mary are newlyweds at Stanford Business School who learn AI out loud: they dig into the hot topics in AI, test tools like ChatGPT and Claude on camera, and explain what they learn in plain English for people with no tech background.

Each episode page has the summary, chapters and, for most episodes, the full transcript as plain text. [All episodes](${ORIGIN}/episodes) lists them newest first.

## Episodes

${pages.map((p) => `- [${p.ep.number}: ${p.ep.title}](${ORIGIN}${p.ep.page})`).join('\n')}

## More

- [AI from 0 to 1 study guide](${ORIGIN}/guide): a free plain-English guide to 52 AI words, with 10 debate questions and a PDF version
- [Builds](${ORIGIN}/builds): things the hosts built with AI, with prompts to copy
- [YouTube](https://www.youtube.com/@OutOfOurDepthPod), [Spotify](https://open.spotify.com/show/5uqWe60E7Vi3MfQtJki7b1), [Apple Podcasts](https://podcasts.apple.com/us/podcast/out-of-our-depth/id6819080935)
- Contact: hi@outofourdepth.com
`;
}

function setHomepageLd(html, ld) {
  const block = `  <script type="application/ld+json" data-generated="${GENERATOR}">\n${jsonLd(ld)}\n  </script>\n`;
  const re = /  <script type="application\/ld\+json" data-generated="[^"]*">\n[\s\S]*?\n  <\/script>\n/;
  if (re.test(html)) return html.replace(re, block);
  if (!html.includes('</head>')) fail('index.html has no </head>');
  return html.replace('</head>', `${block}</head>`);
}

// ---------- write ----------

const written = [];
function writeIfChanged(file, content, label) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (old === content) return false;
  written.push(`${old === null ? 'new' : 'updated'} ${label || ''} ${path.relative(ROOT, file)}`.replace(/\s+/g, ' '));
  if (!DRY_RUN) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return true;
}

async function main() {
  const manifest = readJson(MANIFEST);
  const configFile = path.join(SITE, 'config.js');
  const indexFile = path.join(SITE, 'index.html');
  const configSource = fs.readFileSync(configFile, 'utf8');
  const cfg = readConfig(configSource);
  cfg.__source = configSource;
  const hidden = new Set(cfg.hiddenVideos || []);
  const all = cfg.episodes || [];
  const saved = all.filter((ep) => ep && ep.id && !hidden.has(ep.id));
  const savedById = new Map(saved.map((ep) => [ep.id, ep]));

  const slugs = new Set();
  for (const m of manifest.episodes) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(m.slug)) fail(`bad slug "${m.slug}"`);
    if (slugs.has(m.slug)) fail(`duplicate slug "${m.slug}"`);
    slugs.add(m.slug);
  }

  if (IMPORT) {
    console.log(`build-episode-pages: importing from ${EPISODES_DIR}`);
    await importSnapshots(manifest, savedById);
  }

  const byId = new Map(manifest.episodes.map((m) => [m.id, m]));
  const pages = [];
  for (const ep of all) {
    delete ep.page;
    const m = byId.get(ep.id);
    const snapFile = path.join(SOURCES, `${ep.id}.json`);
    if (hidden.has(ep.id) || !m || !fs.existsSync(snapFile)) continue;
    const snap = readJson(snapFile);
    if (m.summary && !norm(snap.description).includes(norm(m.summary))) {
      fail(`the manifest summary for ${ep.id} is not word for word from its published description`);
    }
    ep.page = `/episodes/${ep.number}-${m.slug}`;
    pages.push({ ep, snap, m });
  }

  // Pages
  const keep = new Set();
  const ordered = pages.slice().sort((a, b) => a.ep.number.localeCompare(b.ep.number));
  ordered.forEach(({ ep, snap, m }, i) => {
    const file = path.join(SITE, `${ep.page}.html`);
    keep.add(file);
    const ctx = { cfg, summary: m.summary, hideTranscript: m.hideTranscript, takeaways: loadTakeaways(ep.id, snap), prev: ordered[i - 1], next: ordered[i + 1], starter: ordered[0] };
    writeIfChanged(file, renderPage(ep, snap, ctx), 'page');
  });
  if (fs.existsSync(PAGES)) {
    for (const name of fs.readdirSync(PAGES)) {
      const file = path.join(PAGES, name);
      if (!name.endsWith('.html') || keep.has(file)) continue;
      if (!fs.readFileSync(file, 'utf8').includes(`content="${GENERATOR}"`)) continue;
      written.push(`removed stale page ${path.relative(ROOT, file)}`);
      if (!DRY_RUN) fs.unlinkSync(file);
    }
  }

  // config.js `page` fields and the no-JS homepage cards
  const nextConfig = replaceBetween(configSource, '// episodes:start', '// episodes:end', configBlock(all), 'config.js');
  const check = readConfig(nextConfig).episodes || [];
  const same = check.length === all.length && check.every((ep, i) => ep.id === all[i].id && ep.title === all[i].title && ep.page === all[i].page);
  if (!same) fail('the rewritten config.js does not round-trip; not writing it');
  writeIfChanged(configFile, nextConfig, 'config');

  let html = fs.readFileSync(indexFile, 'utf8');
  html = replaceBetween(html, '<!-- episodes:start', '<!-- episodes:end', htmlBlock(saved, cfg.siteTitles || {}), 'index.html');
  html = setHomepageLd(html, seriesLd(cfg));
  writeIfChanged(indexFile, html, 'homepage');

  for (const p of pages) p.summary = p.m.summary || autoSummary(parseDescription(p.snap.description || '').paragraphs);
  writeIfChanged(path.join(SITE, 'episodes.html'), renderEpisodesPage(pages), 'episodes page');
  writeIfChanged(path.join(SITE, 'sitemap.xml'), sitemap(pages), 'sitemap');
  writeIfChanged(path.join(SITE, 'llms.txt'), llms(pages), 'llms.txt');

  const noTranscript = pages.filter((p) => !p.snap.transcript).map((p) => p.ep.number);
  const hiddenTranscript = pages.filter((p) => p.snap.transcript && p.m.hideTranscript).map((p) => p.ep.number);
  const noPage = saved.filter((ep) => !ep.page).map((ep) => ep.number);
  console.log(`build-episode-pages: ${pages.length} episode pages` +
    (noTranscript.length ? `, no transcript for ${noTranscript.join(', ')}` : '') +
    (hiddenTranscript.length ? `, transcript hidden for ${hiddenTranscript.join(', ')}` : '') +
    (noPage.length ? `, no page yet for ${noPage.join(', ')}` : ''));
  for (const w of written) console.log(`  ${w}`);
  if (!written.length) console.log('  no changes');
  if (DRY_RUN && written.length) console.log('  (dry run: nothing written)');
}

if (require.main === module) main().catch((err) => fail(err.stack || String(err)));
module.exports = { renderPage, loadTakeaways, tryLd };
