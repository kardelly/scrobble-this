# scrobble this

Scrobbles the songs you play on **YouTube Music** (like Last.fm does), posts a weekly collage of your most-played artists to your **Bluesky** and, if you want, sends every song to **[Teal.fm](https://teal.fm)**.

![Example of the weekly collage](docs/montagem-exemplo.jpg)

*Example with synthetic covers. The #1 artist gets the large tile; the rest sit around it.*

**[Add to Chrome](https://chromewebstore.google.com/detail/scrobble-this/glkfedgppoabeakloedmemadfdlckpkc)** · **Website:** [kardelly.github.io/scrobble-this](https://kardelly.github.io/scrobble-this/) · **On Bluesky:** [@scrobblethis.bsky.social](https://bsky.app/profile/scrobblethis.bsky.social)

## Install

1. Add scrobble this from the [Chrome Web Store](https://chromewebstore.google.com/detail/scrobble-this/glkfedgppoabeakloedmemadfdlckpkc).
2. Sign in to the [panel](https://kardelly.github.io/scrobble-this/painel.html) with your Bluesky account and click "Connect extension".
3. Want the Sunday post? Turn on the weekly post in the panel too.
4. Use [Teal.fm](https://teal.fm)? Turn on "Send to Teal.fm" and your scrobbles also go to your Bluesky account as Teal plays.

## How it works

```
YouTube Music ──► Chrome extension ──► API (Supabase Edge Function) ──► Postgres (Supabase)
  (open tab)       tracks what you      validates and stores              scrobbles
                   actually heard
                                                   │
        GitHub Actions (Sundays) ◄─────────────────┤
          sums up the week ► renders the image ► Edge Function posts to Bluesky
                                                   │
        Supabase pg_cron (every 15 min) ◄──────────┘
          Edge Function writes new scrobbles to your Bluesky account as Teal.fm plays
```

- **Extension:** reads the track playing in the player and only scrobbles it once you've heard half of it (or 4 minutes), the same rule Last.fm uses. If the API is down, it keeps a local queue and retries later.
- **API:** accepts scrobbles signed with a personal token. The database stores only a **hash** of the token.
- **Sign-in and panel:** Bluesky OAuth, asking only to confirm who you are. In the panel you see your history, connect the extension, turn the weekly post and Teal.fm on or off, pick the post language (English or Portuguese) and can delete all your data.
- **Teal.fm:** if you turn it on, every scrobble from then on is also written to your Bluesky account as an `fm.teal.feed.play` record, every 15 minutes or so. It asks Bluesky for one permission (create Teal plays). Records use stable keys, so a retry never creates a duplicate.
- **Weekly post:** adds up the last 7 days, groups by artist, renders a 1080 px image (JPEG under 1 MB) with alt text and posts it to the Bluesky of everyone who turned it on. Weeks with fewer than 5 songs are skipped. The permission to post (create posts and upload images, nothing else) is requested only when you turn the post on.
- **One Bluesky session for both:** the weekly post and Teal.fm share one stored session, encrypted with AES-GCM. Turning one on also asks again for the other's permission if it's on, and the session is revoked only when both are off.

## Layout

| Folder | What's in it |
|---|---|
| `packages/extension` | Chrome extension (Manifest V3, plain JavaScript, English and Portuguese) |
| `packages/collage` | Collage renderer (`sharp`) |
| `packages/weekly` | Weekly summary and the Sunday job |
| `packages/shared` | Tests for the shared rules and the backend |
| `supabase/functions` | `api` (receives scrobbles) and `auth` (sign-in, panel, weekly post, Teal.fm) |
| `supabase/migrations` | Database changes, applied in order |
| `site` | Website, panel and privacy policy (GitHub Pages) |
| `.github/workflows` | Sunday post, manual Teal.fm sync and site deploy |

## Running it yourself

Requirements: Node 22+, a Supabase account and a GitHub account.

```bash
npm install
npm test
```

1. **Backend:** follow [SETUP.md](SETUP.md) to create the tables and deploy the functions.
2. **Extension from source:** in `chrome://extensions`, turn on *Developer mode*, click *Load unpacked* and pick `packages/extension`. Then sign in to the panel with Bluesky and click "Connect extension".
3. **See the example collage:** `npm run sample` writes it to `out/`.

## Weekly post

The Sunday job (`packages/weekly/src/run-all.js`) builds a post for everyone who turned it on and hands each one to the `auth` function, which holds the Bluesky sessions and publishes. Without `--publish` it only builds drafts and counts them.

GitHub Actions (`weekly-post-all.yml`) runs it on Sundays at 8 PM Brasília time (23:00 UTC). It publishes only when the `PUBLISH_WEEKLY` variable is `true`, or when you run it by hand with "publish" checked.

Environment variables (never in the code):

| Variable | Purpose |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | read scrobbles and the list of people |
| `WEEKLY_JOB_SECRET` | `--publish` only: authorizes the job with the publishing function |
| `MIN_TRACKS` | minimum songs in a week (default 5) |

## Teal.fm sync

Supabase `pg_cron` runs every 15 minutes and calls the `auth` function's internal endpoint (`/internal/teal`). The function goes through everyone who turned Teal.fm on, sends up to 50 pending scrobbles per person in one `applyWrites` call and marks them as sent. Only scrobbles played after the person turned it on are sent. The job secret is kept in Supabase Vault. GitHub's own scheduler delayed or skipped runs, so `teal-sync.yml` is now only a manual trigger (`WEEKLY_JOB_SECRET`, prints only counts).

## Privacy and security

- The repository is public: **no key or token** belongs in the code. `.gitignore` already excludes `.env` and `out/`.
- The extension token lives only in the browser; the database keeps just its hash.
- The Actions log is public, so the job prints only counts: no names, handles, DIDs or post content.
- Teal.fm plays live in each person's Bluesky account and are public there, like posts. Turning Teal.fm off stops new ones; plays already sent stay in the account.
- Listening history is personal data. See the [privacy policy](https://kardelly.github.io/scrobble-this/privacidade.html).

## Limitations

- YouTube Music has **no official API** for listening history. The extension reads the player page and may break if Google changes the site.
- It only captures what plays in **desktop Chrome**.

## License

[MIT](LICENSE). An independent project, not affiliated with YouTube, Google, Bluesky or Teal.fm.
