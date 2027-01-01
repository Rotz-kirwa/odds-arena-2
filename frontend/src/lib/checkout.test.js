import { authPath, checkoutPath, checkoutPlan, checkoutReturn } from "./checkout";

const all = { id: "weekly", days: 7, sports: ["football", "basketball", "jackpots"] };
const daily = { id: "jp", days: 1, slug: "daily-jackpot", sports: ["jackpots"] };

test("unlock only selects the right single-sport daily plan", () => {
  const other = { ...daily, id: "other", slug: "another" };
  expect(checkoutPlan([all, other, daily], "jackpots")).toBe(daily);
  expect(checkoutPlan([all, daily], "football")).toBeUndefined();
  expect(checkoutPlan([all, daily], "plan:weekly")).toBe(all);
  expect(checkoutPlan([all, daily], "plan:expired")).toBeUndefined();
});

test("checkout round trips through sign-in with filters intact", () => {
  const location = { pathname: "/predictions", search: "?sport=basketball&q=A%26B" };
  const path = checkoutPath(location, "basketball");
  const url = new URL(authPath("/sign-in?email", path), window.location.origin);
  expect(checkoutReturn(url.search)).toBe(path);
  expect(checkoutPath(new URL(path, window.location.origin))).toBe(location.pathname + location.search);
});

test.each(["//external.test?checkout=football", "https://external.test", "/sign-in?checkout=football",
  "/pricing?check=reference&checkout=football", "/jackpots"])("rejects invalid checkout return %s", path => {
  expect(checkoutReturn("?checkoutReturn=" + encodeURIComponent(path))).toBeUndefined();
});
