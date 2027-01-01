import React, { act } from "react";
import { createRoot } from "react-dom/client";
import WelcomePage from "./Welcome";
import { api, useApi } from "../lib/api";

const mockProfile = jest.fn();
const mockAccount = { phoneNumbers: [] };
jest.mock("react-router-dom", () => ({ Link: "a" }));
jest.mock("@clerk/react", () => ({
  useUser: () => ({ user: mockAccount }),
  useClerk: () => ({ openUserProfile: mockProfile }),
}));
jest.mock("../lib/me", () => ({
  useMe: () => ({ loaded: true, signedIn: true, me: { user_id: "new" } }),
}));
jest.mock("../lib/api", () => ({ api: { post: jest.fn() }, useApi: jest.fn() }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let el, root;
beforeEach(() => {
  jest.clearAllMocks();
  el = document.createElement("div");
  root = createRoot(el);
  useApi.mockReturnValue({ data: { available: true, message: "Welcome" } });
  mockAccount.phoneNumbers = [];
});
afterEach(() => act(() => root.unmount()));

test("the guide formats the AI welcome and shares the complete plain text", () => {
  const title = "🎯 WELCOME TO ODDSARENA AI!";
  const tagline = "OddsArena AI — Intelligence Behind Every Prediction.";
  const message = "Your account is ready! 🚀\n\n⚡ CHOOSE YOUR PREDICTION PLAN\n\n⚽ Football Daily — KSh 50 (24 Hours)" +
    "\n\n🤖 POWERED BY ADVANCED AI\n\n🌐 https://oddsarena.pro\n\n" + tagline;
  useApi.mockReturnValue({ data: { title, message, available: false } });
  act(() => root.render(<WelcomePage />));
  expect(el.querySelector("h1").textContent).toBe(title);
  expect(el.querySelector("p").textContent).toBe(message);
  expect(el.querySelectorAll("strong")).toHaveLength(2);
  expect(el.querySelector("em").textContent).toBe(tagline);
  expect(el.querySelector("p a").href).toBe("https://oddsarena.pro/");
  const share = el.querySelector('a[href^="https://wa.me/"]');
  expect(new URL(share.href).searchParams.get("text")).toBe(title + "\n\n" + message);
});

test("without a sender the WhatsApp link only shares the welcome text", () => {
  useApi.mockReturnValue({ data: { message: "KSh 100 & more", available: false } });
  act(() => root.render(<WelcomePage />));
  const link = el.querySelector("a[href]");
  expect(new URL(link.href).searchParams.get("text")).toBe("KSh 100 & more");
  expect(api.post).not.toHaveBeenCalled();
});

test("WhatsApp requires consent for the currently verified phone", async () => {
  const verified = phoneNumber => ({ verification: { status: "verified" }, phoneNumber });
  act(() => root.render(<WelcomePage />));
  act(() => el.querySelector("button").click());
  expect(mockProfile).toHaveBeenCalledTimes(1);
  mockAccount.phoneNumbers = [verified("+12015550100")];
  act(() => root.render(<WelcomePage />));
  expect(el.querySelector("button").disabled).toBe(true);
  act(() => el.querySelector("input").click());
  mockAccount.phoneNumbers = [verified("+12015550101")];
  act(() => root.render(<WelcomePage />));
  expect(el.querySelector("button").disabled).toBe(true);
  expect(api.post).not.toHaveBeenCalled();
  act(() => el.querySelector("input").click());
  api.post.mockResolvedValue({ data: { status: "accepted" } });
  await act(async () => el.querySelector("button").click());
  expect(api.post).toHaveBeenCalledWith("/me/welcome/whatsapp", { consent: true, phone: "+12015550101" });
  expect(el.textContent).toContain("WhatsApp accepted");
  expect(el.querySelector("button")).toBeNull();
});
