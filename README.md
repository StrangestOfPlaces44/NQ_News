# NQ / MNQ weekly report

The page is built from live data when someone visits, and Vercel caches it for about an hour.

## Settings
- `FINNHUB_API_KEY` (Vercel > Project > Settings > Environment Variables): turns on earnings. Redeploy after adding it.

## Upkeep (in api/index.js)
- `WATCH`: earnings symbols shown.
- `CLOSURES` and `LAST_CLOSURE_YEAR`: add next year's holidays each December.
- Contract roll dates are calculated. Confirm against CME's table.
