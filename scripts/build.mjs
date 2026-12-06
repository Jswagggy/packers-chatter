// Packers Chatter build pipeline (v1: YouTube videos and podcasts).
// Pulls content from configured sources, optionally writes timestamped summaries,
// and writes site/data/feed.json for the static front end.
// Requires Node 20+. Run: node scripts/build.mjs
// Optional env: ANTHROPIC_API_KEY (enables summaries)

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(await readFile(path.join(ROOT, "config/site.json"), "utf8"));
const OUT = path.join(ROOT, "site/data/feed.json");

const warnings = [];
const warn = (msg) => { warnings.push(msg); console.warn("WARN:", msg); };
const isPlaceholder = (v) => !v || String(v).startsWith("REPLACE");

async function getText(url) {
  const res = await fetch(url, { headers: { "User-Agent": "PackersChatterBot/1.0" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

const decode = (s = "") =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
   .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
   .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'").trim();

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : "";
};

const attr = (xml, name, a) => {
  const m = xml.match(new RegExp(`<${name}[^>]*\\s${a}="([^"]+)"`));
  return m ? m[1] : "";
};

// ---------- YouTube (public Atom feed, no API key needed) ----------
async function fetchYouTube(source) {
  if (isPlaceholder(source.channelId)) { warn(`YouTube channel not set: ${source.name}`); return []; }
  const xml = await getText(`https://www.youtube.com/feeds/videos.xml?channel_id=${source.channelId}`);
  return xml.split("<entry>").slice(1, 11).map((e) => {
    const id = tag(e, "yt:videoId");
    return {
      kind: "video",
      source: source.name,
      id,
      title: tag(e, "title"),
      url: `https://www.youtube.com/watch?v=${id}`,
      embed: `https://www.youtube-nocookie.com/embed/${id}`,
      published: tag(e, "published"),
      description: tag(e, "media:description").slice(0, 400),
      summary: []
    };
  });
}

// ---------- Podcasts (RSS 2.0) ----------
async function fetchPodcast(source) {
  if (isPlaceholder(source.feedUrl)) { warn(`Podcast feed not set: ${source.name}`); return []; }
  const xml = await getText(source.feedUrl);
  return xml.split("<item>").slice(1, 11).map((i) => ({
    kind: "podcast",
    source: source.name,
    id: tag(i, "guid") || tag(i, "link"),
    title: tag(i, "title"),
    url: tag(i, "link"),
    audio: attr(i, "enclosure", "url"),
    published: tag(i, "pubDate"),
    description: tag(i, "description").replace(/<[^>]+>/g, "").slice(0, 400),
    summary: []
  }));
}

// ---------- Timestamped summaries via Claude API ----------
async function summarize(item, transcript) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return item.summary;
  const prompt = `You are summarizing a Green Bay Packers video or podcast for fans.
Return ONLY a JSON array of up to ${config.summaries.maxBulletsPerVideo} objects:
{"time":"mm:ss","point":"one-sentence summary of a point made at that time"}
Use the timestamps from the transcript. Stay faithful to what is said. Do not add opinions.

Title: ${item.title}
Transcript (with timestamps):
${transcript.slice(0, 60000)}`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: config.summaries.model,
      max_tokens: 1200,
      messages: [{ role: "user", content: prompt }]
    })
  });
  if (!res.ok) { warn(`Summary API error ${res.status} for ${item.title}`); return []; }
  const data = await res.json();
  const text = data.content?.[0]?.text ?? "[]";
  try {
    return JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  } catch {
    warn(`Could not parse summary JSON for ${item.title}`);
    return [];
  }
}

// Transcript retrieval is provider-specific. Plug in your chosen provider here.
// Should return a string like "[01:23] text..." or null.
async function getTranscript(item) {
  return null;
}

async function runSummaries(videos) {
  if (!config.summaries.enabled || !process.env.ANTHROPIC_API_KEY) return;
  let budget = config.summaries.perRunLimit;
  for (const item of videos) {
    if (budget <= 0) break;
    if (item.summary.length) continue; // keep cached summaries between runs
    const transcript = await getTranscript(item);
    if (!transcript) continue;
    item.summary = await summarize(item, transcript);
    budget--;
  }
}

// Keep summaries from the previous build so each item is only summarized once.
async function loadPrevious() {
  if (!existsSync(OUT)) return new Map();
  try {
    const prev = JSON.parse(await readFile(OUT, "utf8"));
    return new Map([...(prev.videos ?? []), ...(prev.podcasts ?? [])].map((i) => [i.id, i.summary ?? []]));
  } catch { return new Map(); }
}

// ---------- Main ----------
const started = new Date().toISOString();
const prevSummaries = await loadPrevious();
const settle = (p, label) => p.catch((e) => { warn(`${label}: ${e.message}`); return []; });

const videos = (await Promise.all(config.sources.youtube.map((s) => settle(fetchYouTube(s), s.name)))).flat();
const podcasts = (await Promise.all(config.sources.podcasts.map((s) => settle(fetchPodcast(s), s.name)))).flat();
for (const item of [...videos, ...podcasts]) item.summary = prevSummaries.get(item.id) ?? [];
await runSummaries(videos);

const byDate = (a, b) => (b.published > a.published ? 1 : -1);
const feed = {
  generatedAt: started,
  site: config.site,
  videos: videos.sort(byDate),
  podcasts: podcasts.sort(byDate),
  ads: config.ads,
  warnings
};

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(feed, null, 2));
console.log(`Wrote ${OUT}: ${videos.length} videos, ${podcasts.length} podcasts, ${warnings.length} warnings`);
