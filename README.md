# Cactus Rodeo — independent Cloudflare Workers edition

This is a self-contained copy of the current Cactus Rodeo game. It includes the animated saloon, custom cards/chairs, bots, private multiplayer rooms, virtual play-money (no real money), player profiles, and the original source and art. No ChatGPT account or paid API is required for gameplay or hosting. It does not contain the old site's private database, account records or credentials.

## Deploy from GitHub (recommended)

This repository is ready for **Cloudflare Workers Builds**, not static GitHub Pages or Cloudflare Pages. The game needs its Worker API and D1 storage.

1. Sign in to [Cloudflare](https://dash.cloudflare.com/) and stay on **Workers Free**.
2. Open **Workers & Pages → Create → Workers → Connect to GitHub** (or **Import a repository**). Authorize Cloudflare to access only this repository.
3. Select `ljteodoro/Cactus-Rodeo-Card-Game`, production branch `main`, and name the Worker **cactus-rodeo**.
4. Use repository root as the root directory, `npm run build` as Build command, and `npm run deploy` as Deploy command. If prompted, use Node.js 24. The Wrangler config enables auto-provisioning of its D1 binding; accept a new D1 database named **cactus-rodeo-db** if the setup prompts.
5. The build token needs **Workers Scripts: Edit**, **D1: Edit**, and standard account read permissions. If the default token does not have D1 Edit, configure this build's token in Cloudflare before retrying. Never post API tokens in this repository.
6. Deploy. The deploy command first publishes the Worker (automatically provisioning D1 if necessary), then applies schema migrations. Wait until the whole build is successful before testing games. Only use the exact `workers.dev` URL displayed in the dashboard.
7. See the Google Search section below to submit the sitemap once the Worker is live.

No credit card, paid plan or custom domain is needed for the game within Workers Free and D1 Free limits. Builds may stop if the Free quota is exceeded. The repository contains all original source/assets/tests and build instructions; the large generated bundle in `dist/` is recreated by `npm run build`.

## Deploy on Workers Free from a local computer

1. Create or sign in to a free [Cloudflare account](https://dash.cloudflare.com/). In the Cloudflare dashboard, keep **Workers Free**; do not buy a custom domain or select a paid plan.
2. Install Node.js 22 or later (24 recommended) from https://nodejs.org/ if needed. Extract this ZIP, open the folder in Terminal, PowerShell or a code editor terminal.
3. Run `npm run deploy:free`. Confirm FREE, choose a new Worker name (default cactus-rodeo), and follow the official Wrangler account authorization prompts. The script builds the game, provisions/reuses a D1 database, creates the DB binding and applies the SQL migrations, then deploys. Wrangler's install/login may require browser approval; script does not add paid products.
4. Wrangler prints your exact live HTTPS `workers.dev` address. Share that link with friends. Do not guess the URL. Test one guest bot game and one private room with two to five browsers, including play-money and profile creation.

The original ChatGPT Site is not changed. The new Worker has fresh, separate storage; ChatGPT profiles and saved tables do not transfer. Players may play as guests or create a new profile protected by a private, randomly generated recovery key. Save that key securely to restore on other devices, and never share it.

### Manual alternative

Run the following in the project folder (the official Wrangler CLI is downloaded via npm):

```sh
npx wrangler@4 login
npx wrangler@4 d1 create cactus-rodeo-db
```

Create `wrangler.json` using the actual UUID printed by Wrangler:

```json
{
  "name": "cactus-rodeo",
  "main": "dist/server/index.js",
  "compatibility_date": "2025-06-01",
  "workers_dev": true,
  "preview_urls": false,
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "cactus-rodeo-db",
      "database_id": "REPLACE_WITH_DATABASE_UUID",
      "migrations_dir": "drizzle"
    }
  ]
}
```

Then run:

```sh
npm run build
npx wrangler@4 d1 migrations apply DB --remote
npx wrangler@4 deploy
```

### Stay free

Do not upgrade the Cloudflare account or buy a domain. Cloudflare Workers Free has daily request quotas and D1 has daily query limits and storage limits. Exceeding a free quota can temporarily interrupt service. The game pauses polling in hidden tabs and skips unchanged game payloads to use fewer resources. For a larger public launch consider abuse protections and monitor dashboard usage.

Official documentation:
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/d1/reference/migrations/

## Get on Google Search

The new public Worker automatically serves canonical and social metadata, a public `/robots.txt` and `/sitemap.xml`. Private invitation URLs are noindex and APIs are excluded from crawling.

1. Open https://search.google.com/search-console, create a URL-prefix property for the exact deployed HTTPS hostname, and choose HTML tag verification.
2. Copy **only** the verification token in the content attribute. Add it under the deployed Worker's **Settings > Variables and Secrets** as a plain-text variable named `GOOGLE_SITE_VERIFICATION`. Alternatively add it to `wrangler.json` as `"vars": {"GOOGLE_SITE_VERIFICATION": "YOUR_TOKEN"}` and redeploy.
3. Verify ownership in Search Console.
4. Submit `sitemap.xml` under Sitemaps (or the full URL). Use URL inspection to request indexing of the homepage.

Search Console is free, but indexing or ranking is not guaranteed and can take days to weeks. https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl

## Google Analytics 4 (optional)

1. The production domain https://cactusrodeogame.com uses GA4 web stream Measurement ID `G-ZPMBY2RQSW`. Disable Enhanced Measurement for this stream in https://analytics.google.com/ (manual page views and gameplay events are already implemented; automatic form/link/history tracking is not needed).
2. The public Measurement ID is embedded as the production default (not an API key). To change it, set the production Worker plain-text variable `GA_MEASUREMENT_ID` to another valid Measurement ID. To disable tracking, set the variable to an empty string or `off`. Preview and alternate Worker hostnames remain untracked.
3. Visit the public domain in a fresh private browser window, choose Allow analytics, and check GA4 Reports > Realtime. Declining never blocks gameplay; you can change your choice using Analytics settings in the lobby, guide footer, or in-game rules. Preview/alternate Worker and private invite URLs are not tracked. The reported counts represent consenting visitors, not every visitor.
4. Events: `page_view`, `game_started`, `round_completed`, `room_created`, `room_joined`, `invite_shared`. Custom event parameter `game_mode` is one of `bot`, `party`, or `friend`; register it as an event-scoped custom dimension if you want mode breakdowns. No player names, profile IDs, room codes, recovery keys, or cards are passed as custom event parameters. Ad consent is denied and Google Signals/ad personalization disabled in the tag. Optional UTM campaign tags are retained when they contain ordinary URL-safe campaign values.


### Google Tag Manager

The production site also loads container `GTM-PMQ5F5HJ` after the visitor grants analytics consent. It shares the consent-aware data layer with the existing direct GA4 integration. Do not add another GA4 configuration/page-view or gameplay tag for the same stream in GTM; that can double-count data. Keep all tags in the container limited to analytics and require appropriate consent. Revoking analytics reloads the page so the container is unloaded; the game's existing session recovery resumes active play. No GTM noscript iframe is used, because it would bypass the opt-in choice.

## Tests

Run `npm test` with Node 24. This exercises bot and multiplayer mechanics, betting, profile stats, secure recovery keys, cookie-based authentication, forged identity header and cross-origin rejection, and SEO endpoints using SQLite as a D1 test double. The ZIP contains a built copy; GitHub builds the same bundle from source using npm run build. Remote deployments need Cloudflare authorization and a fresh D1 database.

### Friend rooms

One code seats up to five people, including the host. The host starts with at least two players. Anyone who joins after a round starts is dealt into the next round when the current players choose Rematch.
