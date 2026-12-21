# Deploying the web app (Cloudflare)

The web version of the app is a static Expo export served by a Cloudflare Worker
named `poststreak-app` (static assets, config in `wrangler.jsonc`). Any path that
isn't a real file, such as `/connect/finalize`, serves `index.html`, so deep links load the app.

## Redeploy

1. `npx wrangler login` (once; use the Cloudflare account that owns `poststreak-app`).
2. Export the four public values the build bakes in. They are not secrets, but never put
   anything else here:
   ```bash
   export EXPO_PUBLIC_API_URL=https://poststreak.app
   export EXPO_PUBLIC_SUPABASE_URL=...        # same as poststreak-web NEXT_PUBLIC_SUPABASE_URL
   export EXPO_PUBLIC_SUPABASE_ANON_KEY=...   # same as poststreak-web NEXT_PUBLIC_SUPABASE_ANON_KEY
   export EXPO_PUBLIC_PRELAUNCH=off           # required: 'off' keeps the web app open, as it is live today
   ```
   `EXPO_PUBLIC_PRELAUNCH` decides who can use the live web app. With `on`, every visitor to
   app.poststreak.app is sent to the waitlist at poststreak.app, and only the team gets in
   (open the app once with `?team=1`). The live web app has run with `off` since 17 Dec 2026,
   so keep `off` unless the team decides to close the web app again.
3. `npm run deploy:web`

The script refuses to run if a variable is missing or `EXPO_PUBLIC_PRELAUNCH` isn't `on` or
`off`, and refuses to deploy if the bundle
contains a secret-looking value. The first run gives a `*.workers.dev` URL.

## Notes
- Optional, temporary: `EXPO_PUBLIC_THEME_SWITCH=1` shows the round look button (Light → Dark → Studio) to everyone, for comparing looks. It doesn't turn on the rest of design mode. Leave it out once a look is chosen.
- `EXPO_PUBLIC_API_URL` has no default on purpose: a build without it throws at runtime.
- Rollback: redeploy an earlier commit, or use Workers > poststreak-app > Deployments in the dashboard.
