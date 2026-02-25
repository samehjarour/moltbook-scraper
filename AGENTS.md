# AGENTS.md

## Cursor Cloud specific instructions

This is a **Moltbook Scraper** — an Apify Actor (Node.js) that scrapes [moltbook.com](https://www.moltbook.com). It is a single-package project, not a monorepo.

### Running the scraper

- **Start**: `node src/main.js` (or `npm start`)
- The Apify SDK automatically manages local storage in `./storage/` (gitignored).
- Without explicit input, the scraper defaults to `scrapeMode: "all"` and `maxItems: 100`.
- To supply custom input locally, create `storage/key_value_stores/default/INPUT.json` before running, or use the `apify` CLI: `npx apify-cli run -i '{"scrapeMode":"stats","maxItems":5}'`.
- The scraper requires **internet access** to moltbook.com — there are no local mocks.

### Scraping modes

Without an API key, the scraper cascades: Cheerio (fast HTML) -> Playwright (browser). In practice, moltbook.com requires JS rendering, so Playwright is typically used as the fallback.

### Playwright

Playwright + Chromium must be installed. After `npm install`, run `npx playwright install chromium --with-deps` if browsers are missing. The scraper runs headless by default.

### Tests and lint

- `npm test` currently runs a no-op placeholder (`echo "No tests yet"`).
- No linter is configured in the project. There is no ESLint, Prettier, or similar setup.

### Key files

See README.md for the full project structure. Entry point is `src/main.js`.
