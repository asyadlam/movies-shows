# Two-minute demo script

Say it in your own words; these are the beats. Live site: https://movies-shows-one.vercel.app

**1. Open the demo (15 s)**
- "This is a personal tracker for movies and TV. Signed out, it's a labeled demo: the banner says the data is made up."
- Point at the tabs, stats and genre chips. "Everything here works on sample data; searching works for anyone."

**2. Search "dirty dancing" (25 s)**
- Click Add a title, type `dirty dancing`.
- "Two different things come back: the 1987 movie from TMDB and the 1988 TV series from TVMaze. Each is labeled Movie or TV series."
- "The kind comes from the source and is never guessed or merged, so a film and a series with the same name both show up."

**3. Search "severance" (15 s)**
- "Same idea, but here the show is far more famous than an obscure same-name movie. Exact title matches are ranked by prominence: TVMaze's weight and TMDB's popularity, put on one scale. So the series is first."
- If there's a note under the results about a source: "If one source is down, the panel says so instead of looking like no matches. I added that after the iTunes movie index silently returned zero for everything."

**4. Sign in and add a title (30 s)**
- Pick a result. "Signed out, saving asks me to sign in. Nothing from the demo is ever saved to an account."
- Sign in (or sign up). Add a TV show: "TV seasons are pre-filled from TVMaze."
- Open it: use the season stepper, Mark season complete, and note the progress line on the card changing.
- On a Want to Watch title, tap Start watching.

**5. Export (10 s)**
- Click Export JSON. "It downloads in the same format Import accepts, so I can move a library between accounts. CSV is there for spreadsheets. It's all built in the browser."

**6. Privacy and the grants bug (25 s)**
- "Each account only sees its own titles. That's Postgres row-level security, and I tested it live with two accounts, in both directions."
- "The interesting bug: sign-up worked but every request failed with 'permission denied for table'. Row-level security only filters rows. The role also needs table grants, and tables made by SQL don't get them. I added the grants, then took away the extra default privileges, so the app can only do what it needs."

**Close (5 s)**
- "Next.js and TypeScript on the front, Supabase for auth and data, two public APIs behind one adapter, and unit tests for the parts that can break quietly."

## If something goes wrong
- Search shows a source note: that's the per-source reporting working; say so.
- Supabase project paused (Free plan, after about a week idle): resume it from the Supabase dashboard before the demo.
- Not verified yet, so don't claim it: password-reset email delivery.
