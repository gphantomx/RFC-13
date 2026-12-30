# RFC 13 local full-stack portal

Open http://127.0.0.1:3014 for the database-backed application. The independent sample walkthrough is at http://127.0.0.1:3014/demo. No shared or default password is shipped. Use fictitious data while testing.

## Start locally

Use Node 24 and PowerShell in this directory. Run npm ci on a fresh checkout and npm run build after code changes. Start the local server with these settings.

    $env:RFC_SETUP="local"
    $env:RFC_PAYMENTS="sandbox"
    $env:RFC_BASE_URL="http://127.0.0.1:3014"
    npm.cmd start -- -p 3014

The local server binds to loopback. The database defaults to .local-data/accounts.sqlite inside this OneDrive folder. For private data choose a separate directory outside synced folders using RFC_DATA_DIR before starting any processes. Changing the directory selects a different database. SQLite is experimental in this Node version. Keep setup and sandbox off any shared or public host.

## First use

1. Choose Set up administrator on the login page. This option is available only for the local setup host while no ADMIN user exists. Use a ten-digit phone and a unique test password. Sign in.
2. Set the event details, approved public copy, terms and official HTTPS resource links in Settings.
3. Add L8, L6, L4 and L2 in that order using Add volunteer. Assign each person to their immediate senior. L1 registration becomes available after an active L2 exists. Accounts created individually use the password entered by the administrator.
4. Alternatively use Import to preview a CSV or XLSX with Name, Phone, Email, College, Level and Reports to. Use an existing volunteer ID or a phone number for Reports to. A new parent in the same sheet must be referenced by phone. Imports are limited to 2,500 rows and 5 MB. Imported accounts need reset email delivery before first sign-in. Review the queue promptly because reset links expire in 30 minutes.
5. Register an L1, approve the request as the assigned L2, then sign in as the L1 and accept the terms.
6. Create a sale. Open the checkout link on this computer and complete the test payment. Refresh status to see the ticket or receipt. Only a pass can be admitted. Use Check-in as an admin or assigned scanner. Loopback links are local to this computer.
7. Compare team results and download reports from Reports. Reports use IST. Unrecorded historical timestamps are blank.

## Integrations

The local preview uses simulated checkout. Without RFC_PAYMENTS new orders are disabled. A separate razorpay-test mode accepts test keys only. Its configuration uses RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET. The callback endpoint is /api/webhook. Provider testing, reconciliation and production deployment remain open. Never configure live credentials here.

SMTP_HOST, SMTP_USER, SMTP_PASS and RFC_BASE_URL configure the manual email queue. Delivery uses TLS on port 465. No mail is sent automatically. Configure the correct public test URL before creating any mail. Only the administrator can trigger delivery. SMTP was not connected during development.

The five resource settings can also be supplied through RFC_L1_KIT, RFC_L2_KIT, RFC_DONOR_KIT, RFC_SC_MAIN_DECK and RFC_OPEN_LIBRARIES. Local guides are provided until official material is supplied.

## Verification

Run npm test and npm run build. Python tests use Playwright Chromium and openpyxl. Run python tests/fullstack.py and python tests/accounts.py with ports 3021 and 3018 free for temporary databases. Run python tests/preview.py with the local app running on 3014.

The implementation is suitable for local evaluation. Outstanding work includes operational hosting, external provider verification, approved public content, queue automation, backups, data retention, large-scale load testing, event rehearsal, admin transfers, scanner reporting and leaderboard image generation.
