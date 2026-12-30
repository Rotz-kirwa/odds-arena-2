# Odds Arena Admin (standalone)

The admin lives entirely in this folder. The public app imports its query client factory. The dashboard has its own
sign-in, layout, styles (`admin.css`), UI kit (`ui.jsx`) and server connection (`lib/api.js`).
Today it is served at `/admin` on the main site.

## Moving it to its own project
1. Create a React project (React 19, react-router-dom 7, Tailwind) and add these packages:
   `@clerk/react @clerk/ui @tanstack/react-query @radix-ui/react-dialog axios framer-motion lucide-react recharts sonner`.
2. Copy this folder to `src/admin/` and render it from the new app:
   ```jsx
   <BrowserRouter><Routes><Route path="/admin/*" element={<AdminApp />} /><Route path="*" element={<Navigate to="/admin" />} /></Routes></BrowserRouter>
   ```
Wrap the router in a React Query `QueryClientProvider` configured with a new `QueryClient`. The main app already supplies this in `src/index.js`.

3. Set the following in the new project's frontend `.env`:
   - `REACT_APP_ADMIN_API_URL`: the Odds Arena site address, e.g. `https://oddsarena.brave`.
   - `REACT_APP_ADMIN_SITE_URL`: optional, used for the "View live site" link.
4. On the Odds Arena server, add the admin's address to `CORS_ORIGINS`.

### Sign-in limitation
Staff sign in through the Odds Arena sign-in service (Clerk). That service only trusts the main
site's domain in production, so sign-in on a different domain needs that domain authorised for
the same Clerk instance. Until then, use the admin at `https://oddsarena.brave/admin`.
