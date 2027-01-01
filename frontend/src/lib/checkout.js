const dailySlugs = { football: "daily-football", basketball: "daily-basketball", jackpots: "daily-jackpot" };

export function checkoutPlan(plans, choice) {
  if (choice.startsWith("plan:")) return plans.find(p => p.id === choice.slice(5));
  if (!Object.hasOwn(dailySlugs, choice)) return;
  const daily = plans.filter(p => p.days === 1 && p.sports?.length === 1 && p.sports[0] === choice);
  return daily.find(p => p.slug === dailySlugs[choice]) || (daily.length === 1 ? daily[0] : undefined);
}

export function checkoutPath({ pathname, search, hash = "" }, choice) {
  const params = new URLSearchParams(search);
  params.delete("check");
  if (choice) {
    params.set("checkout", choice);
  } else {
    params.delete("checkout");
  }
  const query = params.toString();
  return pathname + (query ? "?" + query : "") + hash;
}

export function authPath(path, checkout) {
  return checkout ? path + (path.includes("?") ? "&" : "?") + "checkoutReturn=" + encodeURIComponent(checkout) : path;
}

// Only resume a local checkout. Never forward an arbitrary redirect to the auth provider.
export function checkoutReturn(search) {
  const path = new URLSearchParams(search).get("checkoutReturn");
  if (!/^\/(?:jackpots|predictions|match\/[\w-]+|pricing)?\/?\?/.test(path) || path.startsWith("//")) return;
  const url = new URL(path, window.location.origin);
  if (url.searchParams.get("checkout") && !url.searchParams.has("check")) return path;
}
