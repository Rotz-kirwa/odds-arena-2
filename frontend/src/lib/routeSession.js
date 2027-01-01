import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

// A phone preview may recreate its frame at "/" when the outer page reloads.
const embedded = window.self !== window.top;
const key = embedded ? "oa:preview-route" : "oa:tab-route";
const filters = new Set(["sport", "date", "calendar", "jump", "league", "sort", "q", "saved", "search"]);

function resumablePath({ pathname, search }) {
  if (!/^\/(?!admin\/?$)(?:[a-z-]+|match\/[\w-]+)\/?$/i.test(pathname)) return "";
  // Never persist sign-in callbacks, payment references or temporary credentials.
  if (pathname === "/jackpots") {
    const provider = new URLSearchParams(search).get("provider");
    return ["sportpesa", "betika", "mozzart"].includes(provider) ? pathname + "?provider=" + provider : pathname;
  }
  if (pathname !== "/predictions") return pathname;
  const params = new URLSearchParams(search);
  for (const name of [...params.keys()]) {
    if (!filters.has(name)) params.delete(name);
  }
  return pathname + (params.toString() ? "?" + params : "");
}

export function restoreRoute() {
  const { pathname, search, hash, origin } = window.location;
  if (pathname !== "/" || search || hash) return;
  if (!embedded && window.performance.getEntriesByType?.("navigation")[0]?.type !== "reload") return;

  try {
    const saved = sessionStorage.getItem(key);
    if (!saved) return;
    const url = new URL(saved, origin);
    if (url.origin === origin && saved === resumablePath(url)) {
      window.history.replaceState(window.history.state, "", saved);
    }
  } catch {
    // Storage may be disabled in an embedded or private browsing context.
  }
}

function rememberCurrentURL() {
  try {
    const route = resumablePath(window.location);
    if (route) sessionStorage.setItem(key, route);
    else sessionStorage.removeItem(key);
  } catch {
    // Normal URL navigation remains available without session storage.
  }
}

export function RememberRoute() {
  const { pathname, search } = useLocation();
  useLayoutEffect(rememberCurrentURL, [pathname, search]);
  useLayoutEffect(() => {
    // A reload can interrupt a router transition after the browser URL has changed.
    window.addEventListener("pagehide", rememberCurrentURL);
    return () => window.removeEventListener("pagehide", rememberCurrentURL);
  }, []);
  return null;
}
