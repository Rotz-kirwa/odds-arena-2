import React, { act } from "react";
import { createRoot } from "react-dom/client";
import AccountNotifications from "./AccountNotifications";
import { useApi } from "../lib/api";

jest.mock("../lib/api", () => ({ useApi: jest.fn() }));
jest.mock("react-router-dom", () => ({
  Link: ({ to, children }) => <a href={to}>{children}</a>,
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let el, root;
beforeEach(() => {
  el = document.createElement("div");
  root = createRoot(el);
  useApi.mockReset();
});
afterEach(() => act(() => root.unmount()));

test.each(["Welcome to Odds Arena", "WELCOME TO ODDSARENA AI!", "🎯 WELCOME TO ODDSARENA AI!"])(
  "shows current prices and keeps the original read action for %s", title => {
    const mark = jest.fn();
    const note = { id: "saved", title, body: "Outdated prices", read: false };
    useApi.mockReturnValue({ data: [{ id: "weekly", name: "Weekly", price: 850, days: 7 }] });
    act(() => root.render(<AccountNotifications notes={[note]} mark={mark} />));
    expect(el.textContent).not.toContain(note.body);
    expect(el.textContent).toContain("KSh 850");
    expect(el.querySelector('a[href="/pricing"]').textContent.trim()).toBe("View pricing insights");
    expect(el.querySelector('a[href="/welcome"]')).toBeTruthy();
    act(() => el.querySelector("button").click());
    expect(mark).toHaveBeenCalledWith("saved");
    expect(mark).toHaveBeenCalledTimes(1);
  }
);

test("read notices stay read and unrelated messages keep their text", () => {
  const note = { id: "other", title: "Premium activated", body: "Your pass is active.", read: true };
  act(() => root.render(<AccountNotifications notes={[note]} />));
  expect(el.textContent).toContain(note.body);
  expect(el.querySelector("button")).toBeNull();
  expect(useApi).not.toHaveBeenCalled();
});

test("the pricing link remains available when the plan list fails", () => {
  useApi.mockReturnValue({ data: [], error: "Offline" });
  const note = { id: "saved", title: "Welcome to Odds Arena", read: true };
  act(() => root.render(<AccountNotifications notes={[note]} />));
  expect(el.querySelector('a[href="/pricing"]')).toBeTruthy();
  expect(el.querySelector("button")).toBeNull();
});
