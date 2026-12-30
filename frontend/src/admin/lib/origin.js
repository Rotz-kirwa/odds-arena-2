// Browser requests use the public route on this deployment. Internal service
// bindings and database credentials must never enter a client bundle.
export const apiOrigin = process.env.REACT_APP_BACKEND_URL || window.location.origin;
export const adminOrigin = process.env.REACT_APP_ADMIN_API_URL || apiOrigin;
