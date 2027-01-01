# Odds Arena admin

This folder supports the local public site's `/admin` route. The independent
dashboard lives in its own Git repository, checked out at `admin/` in the
workspace. Run `npm start` there to serve it on port 3001.

Both entry points use the same email code sign-in and API. Production sign-in
uses `ADMIN_ORIGIN`. The backend checks the two configured Clerk identities
and their email code sessions. See the main README for the server settings.
