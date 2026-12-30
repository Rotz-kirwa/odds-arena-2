import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { PayDialog } from "./PayDialog";
import { api } from "../lib/api";

const mockReload = jest.fn();
jest.mock("../lib/me", () => ({ useMe: () => ({ me: { user_id: "u", phone: "0712345678" }, reload: mockReload }) }));
jest.mock("../lib/api", () => ({
  api: { get: jest.fn(), post: jest.fn() },
  useApi: () => ({ data: { stk: true } }), errMsg: () => "Error"
}));
jest.mock("./ui/dialog", () => ({
  Dialog: ({ children }) => children, DialogContent: "section", DialogHeader: "header", DialogTitle: "h2", DialogDescription: "p"
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const plan = { id: "daily", price: 50, days: 1 };
let root, el;
beforeEach(() => {
  jest.useFakeTimers();
  Object.defineProperty(window, "crypto", { configurable: true, value: { randomUUID: () => "a".repeat(32) } });
  localStorage.clear();
  jest.clearAllMocks();
  el = document.createElement("div");
  root = createRoot(el);
  api.post.mockResolvedValue({ data: { id: "order" } });
});
afterEach(() => {
  act(() => root.unmount());
  jest.useRealTimers();
});
async function start() {
  act(() => root.render(<PayDialog plan={plan} />));
  await act(async () => {
    const submit = () => el.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true }));
    submit(); submit();
  });
  expect(api.post).toHaveBeenCalledTimes(1);
}
test("success survives account refresh", async () => {
  api.get.mockResolvedValue({ data: { status: "success" } });
  await start();
  await act(async () => jest.advanceTimersByTime(2000));
  act(() => root.render(<PayDialog plan={{ ...plan }} />));
  expect(mockReload).toHaveBeenCalledTimes(1);
  expect(el.textContent).toContain("Payment confirmed");
  expect(el.querySelector("[data-testid=pay-submit-btn]").disabled).toBe(true);
});
test("close cancels polling and reopening resumes the same order", async () => {
  await start();
  act(() => root.render(<PayDialog plan={null} />));
  await act(async () => jest.advanceTimersByTime(12000));
  expect(api.get).not.toHaveBeenCalled();
  api.get.mockResolvedValue({ data: { status: "queued" } });
  act(() => root.render(<PayDialog plan={plan} />));
  await act(async () => jest.advanceTimersByTime(2000));
  expect(api.get).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledTimes(1);
});
