// Packers Chatter front end (v1). Reads data/feed.json written by scripts/build.mjs.
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = (s) => { const d = new Date(s); return isNaN(d) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); };

let feed = null;
try {
  feed = await (await fetch("data/feed.json", { cache: "no-store" })).json();
} catch (e) {
  feed = { videos: [], podcasts: [], warnings: ["Could not load feed data."] };
}

const view = document.getElementById("view");

const bulletsHtml = (summary = []) => summary.length
  ? `<ul class="summary" aria-label="Timestamped summary">${summary.map((b) =>
      `<li><time>${esc(b.time)}</time><span>${esc(b.point)}</span></li>`).join("")}</ul>`
  : `<p class="muted">Summary pending.</p>`;

function renderVideos() {
  if (!feed.videos.length) return empty("No videos yet. Add channel IDs in config/site.json.");
  return `<h1>Videos</h1><div class="grid">${feed.videos.map((v) => `<article class="card video">
    <div class="meta">${esc(v.source)} · ${fmtDate(v.published)}</div>
    <h3>${esc(v.title)}</h3>
    <iframe loading="lazy" src="${esc(v.embed)}" title="${esc(v.title)}" allowfullscreen></iframe>
    ${bulletsHtml(v.summary)}
    <p><a href="${esc(v.url)}" target="_blank" rel="noopener">Watch on YouTube</a></p>
  </article>`).join("")}</div>`;
}

function renderPodcasts() {
  if (!feed.podcasts.length) return empty("No podcast episodes yet. Add RSS feeds in config/site.json.");
  return `<h1>Podcasts</h1><div class="grid">${feed.podcasts.map((p) => `<article class="card">
    <div class="meta">${esc(p.source)} · ${fmtDate(p.published)}</div>
    <h3>${esc(p.title)}</h3>
    ${p.audio ? `<audio controls preload="none" src="${esc(p.audio)}" style="width:100%"></audio>` : ""}
    ${p.summary?.length ? bulletsHtml(p.summary) : `<p class="muted">${esc(p.description)}</p>`}
    ${p.url ? `<p><a href="${esc(p.url)}" target="_blank" rel="noopener">Episode page</a></p>` : ""}
  </article>`).join("")}</div>`;
}

function empty(msg) { return `<div class="card"><p class="muted">${esc(msg)}</p></div>`; }

const routes = { videos: renderVideos, podcasts: renderPodcasts };

function route() {
  const name = location.hash.replace("#/", "") || "videos";
  const render = routes[name] || renderVideos;
  document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("active", a.dataset.tab === name));
  const warn = feed.warnings?.length ? `<div class="warn">Some sources need attention: ${feed.warnings.map(esc).join("; ")}</div>` : "";
  view.innerHTML = warn + render();
  window.scrollTo({ top: 0 });
}

// Ad slots fill only when a network is configured (paste the network's tags here).
function mountAds() {
  const net = feed.ads?.network;
  if (!net || net.startsWith("REPLACE")) return;
  document.querySelectorAll(".ad-slot").forEach((el) => { el.dataset.network = net; });
}

document.getElementById("updated").textContent = feed.generatedAt ? `Last updated ${fmtDate(feed.generatedAt)}` : "";
window.addEventListener("hashchange", route);
mountAds();
route();
