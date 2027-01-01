# My All In One App

A home page and four small apps, served as plain files with no build step. Saved data lives in Supabase, never in this repository.

- `index.html`: home page
- `peloton/`, `weight/`, `calories/`, `recipes/`, `range/`: the apps; `recipes/share.html` shows one shared recipe without a sign-in
- Recipes in the Espresso category also hold shot settings (beans, grind, grams in and out, time); the fields are in `ESP` in `recipes/index.html`
- Random recipe picks from what the list shows; with no filter it keeps to meals (`isMeal` in `recipes/index.html`)
- `recipes/restore.html`: loads a recipe backup (a zip of `recipes.json` and `photos/`) into the signed-in account
- `shared/app.js`: sign-in and saving, used by every page; `shared/config.js`: which Supabase project to use
- `supabase/setup.sql`: tables, access rules and the photo bucket
- `calories/data/`: food list from Open Food Facts (ODbL) and USDA; the two scripts in `calories/` rebuild it
- `tests/`: browser checks against a local Postgres and PostgREST; see the top of `tests/server.js`

New accounts are created in the Supabase dashboard (Authentication, Users). Sign-ups are meant to be turned off there.

`shared/supabase.js` is `@supabase/supabase-js` 2.121.0, unmodified.
