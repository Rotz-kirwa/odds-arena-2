import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { PayDialog } from "./PayDialog";
import { api, useApi } from "../lib/api";

const mockReload = jest.fn();
jest.mock("../lib/me", () => ({ useMe: () => ({ me: { user_id: "u", phone: "0712345678", sms_picks: true }, reload: mockReload }) }));
jest.mock("../lib/api", () => ({
  api: { get: jest.fn(), post: jest.fn() },
  useApi: jest.fn(), errMsg: () => "Error"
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
  useApi.mockReturnValue({ data: { stk: true } });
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
test("the tick follows the selected method and unavailable cards cannot charge M-Pesa", async () => {
  useApi.mockReturnValue({ data: { stk: true, hosted: true, manual: { type: "bank" } } });
  act(() => root.render(<PayDialog plan={plan} />));
  expect(el.querySelector("[data-testid=pay-mode-hosted]")).toBeNull();
  expect(el.textContent).not.toContain("Lipwa");
  const card = el.querySelector("[data-testid=pay-mode-card]");
  expect(card.textContent).toContain("Visa · Mastercard");
  expect(card.textContent).toContain("Unavailable");
  const mpesa = el.querySelector("[data-testid=pay-mode-stk]");
  const receipt = el.querySelector("[data-testid=pay-mode-code]");
  expect(mpesa.getAttribute("aria-pressed")).toBe("true");
  expect(mpesa.querySelector(".lucide-check")).not.toBeNull();
  act(() => card.click());
  expect(card.getAttribute("aria-pressed")).toBe("true");
  expect(card.querySelector(".lucide-check")).not.toBeNull();
  expect(mpesa.getAttribute("aria-pressed")).toBe("false");
  expect(mpesa.querySelector(".lucide-check")).toBeNull();
  expect(el.querySelector("[data-testid=pay-submit-btn]")).toBeNull();
  expect(el.querySelector("input")).toBeNull();
  await act(async () => el.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true })));
  expect(api.post).not.toHaveBeenCalled();
  act(() => receipt.click());
  expect(receipt.getAttribute("aria-pressed")).toBe("true");
  expect(card.getAttribute("aria-pressed")).toBe("false");
  expect(el.querySelector("[data-testid=pay-code-input]")).not.toBeNull();
  act(() => mpesa.click());
  expect(mpesa.getAttribute("aria-pressed")).toBe("true");
  expect(el.querySelector("[data-testid=pay-phone-input]").value).toBe("0712345678");
  expect(api.post).not.toHaveBeenCalled();
});

test("an existing hosted order can still be verified without reopening Lipwa", async () => {
  localStorage.setItem("oa-payment:u:daily", "hosted");
  api.get.mockResolvedValueOnce({ data: { method: "hosted", url: "https://lipwa.link/example", status: "queued" } });
  act(() => root.render(<PayDialog plan={plan} />));
  await act(async () => jest.advanceTimersByTime(2000));
  expect(el.querySelector("a")).toBeNull();
  expect(mockReload).not.toHaveBeenCalled();
  const input = el.querySelector("[data-testid=pay-reference-input]");
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "ab12345678");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  api.post.mockResolvedValueOnce({ data: { status: "success" } });
  await act(async () => el.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true })));
  expect(api.post).toHaveBeenLastCalledWith("/payments/hosted/confirm", { reference: "AB12345678" });
  expect(mockReload).toHaveBeenCalledTimes(1);
  expect(el.textContent).toContain("Payment confirmed");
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

test("explains picks delivery on the verified phone for daily and longer plans", () => {
  act(() => root.render(<PayDialog plan={plan} />));
  expect(el.textContent).toContain("your verified number ending in 5678");
  expect(el.textContent).not.toContain("midnight");
  act(() => root.render(<PayDialog plan={{ ...plan, id: "weekly", days: 7 }} />));
  expect(el.textContent).toContain("midnight Nairobi time");
});
