# Packers Chatter (v1: Videos and Podcasts)

A fan site that collects videos and podcasts from top Packers content creators, with timestamped summaries under each one. Ads are supported through a network with category blocks.

## What's in the folder

- `config/site.json` holds the creators, podcast feeds, and ad settings.
- `scripts/build.mjs` pulls the latest videos and episodes and writes `site/data/feed.json`. No npm install needed; it runs on Node 20 or newer.
- `site/` is the static site: `index.html`, `styles.css`, `app.js`.
- `.github/workflows/build.yml` rebuilds and deploys every 3 hours on GitHub Pages.

## Run it locally

```
node scripts/build.mjs
npx serve site
```

Open the URL the server prints. Opening `index.html` straight from disk won't load the feed.

## Setup checklist

1. **Creators' YouTube channel IDs.** Find each channel ID (on the channel's About page, or View Source and search `channelId`) and paste it into `sources.youtube` in `config/site.json`. The YouTube feed needs no API key.
2. **Podcast RSS URLs.** Add each show's RSS feed under `sources.podcasts`.
3. **Summaries (optional for launch).** Summaries need an `ANTHROPIC_API_KEY` (store it as a GitHub secret) and a transcript source. The `getTranscript()` function in `build.mjs` is a stub, so implement it with a transcript library or service. Until then, items show "Summary pending."
4. **Ads.** Apply to a network (Raptive, Mediavine, or Google AdSense), put its ID in `ads.network`, and block the categories in `ads.blockedCategories` in the network's dashboard. Networks run their own brand-safety filters too, so check there as well. Paste each slot's ad tag into `site/index.html`.
5. **Deploy.** Push the folder to a GitHub repo, set Pages to use GitHub Actions, and point `packers.chatter.com` at it with a CNAME record.

## Things to know

- Creators' content is shown as embedded players and short paraphrased summaries, each linking to the original. Don't republish full transcripts or clips, and let creators know they're featured.
- The footer states that the site is not affiliated with the Packers, the NFL, or any creator. Keep that line.
- Social posts, player quotes, injuries, salary cap, and the Pro Shop were removed from v1. They can be added as later versions.
