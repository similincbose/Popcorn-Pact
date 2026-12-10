# Popcorn Pact — Movie Tracker

Explore trending and popular movies, search, filter by genre and decade, and keep a personal
watchlist with "watched" status and your own 1–5 star ratings. Built with plain HTML, CSS and
JavaScript (no build step) on top of the [TMDB API](https://developer.themoviedb.org/).

Your watchlist and ratings are stored in the browser (localStorage). There are no accounts.

## How the API key stays secret

| Where it runs | Where the key lives | Visible to visitors? |
|---|---|---|
| Your computer (local development) | `js/config.js` (in `.gitignore`, never committed) | Only you |
| Vercel (live site) | `TMDB_API_KEY` environment variable | No |

On Vercel the browser never talks to TMDB with a key. It calls `/api/tmdb`
([api/tmdb.js](api/tmdb.js)), a small serverless function that adds the key on the server and
forwards only the read-only movie endpoints this site uses.

## Run locally

1. Copy the example config and paste your TMDB key into it:
   ```bash
   cp js/config.example.js js/config.js
   ```
2. Start a local server in this folder:
   ```bash
   python3 -m http.server 5173
   ```
3. Open http://localhost:5173

## Deploy to Vercel

1. Push this folder to a GitHub repository. `js/config.js` is ignored, so your key is not uploaded.
2. On [vercel.com](https://vercel.com) → **Add New… → Project** → import the repository.
   Framework preset: **Other**. Leave the build and output settings empty.
3. Before you deploy, open **Environment Variables** and add:
   - Name: `TMDB_API_KEY`
   - Value: your TMDB API key (v3) or API Read Access Token (v4)
4. Click **Deploy**.

If you add or change the variable after deploying, redeploy (Deployments → ⋯ → Redeploy) so it
takes effect.

This product uses the TMDB API but is not endorsed or certified by TMDB.
