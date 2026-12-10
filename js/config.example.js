/*
 * Popcorn Pact configuration
 *
 * LOCAL DEVELOPMENT ONLY. Copy this file to js/config.js and paste your key there.
 * js/config.js is in .gitignore, so your key is never committed to GitHub.
 * On Vercel, leave this out and set the TMDB_API_KEY environment variable instead.
 *
 * Either kind of key works:
 *   - API Key (v3)               e.g. 1a2b3c4d5e6f...
 *   - API Read Access Token (v4) e.g. eyJhbGciOiJIUzI1NiJ9...
 * Get one free at https://www.themoviedb.org/settings/api
 *
 * With a key here, visitors see movies immediately and are never asked for a key.
 * Note: anything in this file is visible to anyone who opens the site's source.
 * TMDB keys are read-only, so that's normal for a TMDB site, but don't put other secrets here.
 */
window.REELMARK_CONFIG = {
  tmdbKey: '',
};
