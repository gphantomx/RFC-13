# Run for a Cause 13

Next.js volunteer portal for Street Cause. The database-backed application is at the root and the independent sample walkthrough is at /demo. All demo records are synthetic.

Use Node.js 24, run npm ci and npm run build, and follow [LOCAL-SETUP.md](LOCAL-SETUP.md) for first-time setup and tests. No administrator password is included.

The test server requires persistent SQLite storage. The separate static demo can be built with node build-preview.mjs. Live payments, email and production hosting require additional configuration and verification.
