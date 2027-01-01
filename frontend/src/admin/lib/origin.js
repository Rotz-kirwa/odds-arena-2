// Browser requests use the public route on this deployment. Internal service
// bindings and database credentials must never enter a client bundle.
const backend = new URL(process.env.REACT_APP_BACKEND_URL || window.location.origin, window.location.origin);
// Keep local HTTP-only cookies on the same site when switching loopback aliases.
const loopback = ["localhost", "127.0.0.1"];
if (loopback.includes(backend.hostname) && loopback.includes(window.location.hostname)) {
  backend.hostname = window.location.hostname;
}
export const apiOrigin = backend.href.replace(/\/$/, "");
export const adminOrigin = process.env.REACT_APP_ADMIN_API_URL || apiOrigin;
