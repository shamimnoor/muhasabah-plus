# Running checks

Use Node.js 22 or newer and install the locked dependencies with `npm ci`.

Run the offline unit tests and server-side type checks. The unit tests also confirm that
every file the app refers to exists with exactly the same letter case, because Netlify
serves paths case-insensitively but local development and other hosts do not:

```sh
npm test
npm run typecheck
```

For browser tests, install Chromium once and start the Netlify development server:

```sh
npx playwright install chromium
netlify dev --port 8889
```

The local development database starts empty. While `netlify dev` is running, apply the
migrations once, or the journal, preferences and settings endpoints answer with 503:

```sh
env -u NETLIFY_DB_URL netlify db migrations apply
```

In another terminal, run `npm run test:ui`, or run `npm run check` to include the
unit tests and TypeScript checks. Browser tests cover mobile and desktop flows
and use stubbed services where appropriate; they do not verify live payment
processing, account authentication, AI translation, or push delivery.

Run `npm audit` to check dependency advisories. Keep `drizzle-orm` and
`drizzle-kit` on the Netlify-compatible `beta` release, with matching exact
versions. Their default stable releases do not include the required database
adapter. Review compatibility before changing these pins, and preserve applied
database migrations.
