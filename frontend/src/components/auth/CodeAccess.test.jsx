import React, { act } from "react";
import { createRoot } from "react-dom/client";
import CodeAccess from "./CodeAccess";

const mockNavigate = jest.fn();
const mockSignIn = {};
jest.mock("react-router-dom", () => ({ Link: "a", useNavigate: () => mockNavigate }));
jest.mock("@clerk/react", () => ({ useSignIn: () => ({ signIn: mockSignIn }) }));
jest.mock("../../lib/me", () => ({ useMe: () => ({ signedIn: false }) }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let el, root;
function factor() {
  return {
    sendCode: jest.fn().mockResolvedValue({}),
    verifyCode: jest.fn().mockResolvedValue({}),
    submitPassword: jest.fn().mockResolvedValue({}),
  };
}
beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockSignIn, {
    create: jest.fn().mockResolvedValue({}),
    finalize: jest.fn(async ({ navigate }) => { navigate(); return {}; }),
    resetPasswordEmailCode: factor(), resetPasswordPhoneCode: factor(),
    emailCode: factor(), phoneCode: factor(), status: "needs_first_factor",
  });
  el = document.createElement("div");
  root = createRoot(el);
});
afterEach(() => act(() => root.unmount()));

function submit(values) {
  return act(async () => {
    for (const [key, value] of Object.entries(values)) el.querySelector(`[name="${key}"]`).value = value;
    el.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

test.each([true, false])("password reset verifies the code first, phone=%s", async phone => {
  act(() => root.render(<CodeAccess reset />));
  if (phone) act(() => el.querySelectorAll('[aria-pressed]')[1].click());
  const method = phone ? mockSignIn.resetPasswordPhoneCode : mockSignIn.resetPasswordEmailCode;
  await submit({ identifier: phone ? "+1 (201) 555-0111" : "member@example.com" });
  expect(mockSignIn.create).toHaveBeenCalledWith({ identifier: phone ? "+12015550111" : "member@example.com" });
  expect(method.sendCode).toHaveBeenCalledTimes(1);
  expect(el.querySelector('[value="resend"]').disabled).toBe(true);
  method.verifyCode.mockResolvedValueOnce({ error: { code: "form_code_incorrect" } });
  await submit({ code: "000000" });
  expect(el.querySelector('[role="alert"]')).toBeTruthy();
  expect(el.querySelector('[name="password"]')).toBeNull();
  mockSignIn.status = "needs_new_password";
  await submit({ code: "123456" });
  const password = "new-test-password";
  await submit({ password, confirmation: "mismatch" });
  expect(method.submitPassword).not.toHaveBeenCalled();
  mockSignIn.status = "complete";
  await submit({ password, confirmation: password });
  expect(method.submitPassword).toHaveBeenCalledWith({ password, signOutOfOtherSessions: true });
  expect(mockNavigate).toHaveBeenCalledWith("/account", { replace: true });
});

test("code sign-in never resets a password or skips additional factors", async () => {
  act(() => root.render(<CodeAccess reset={false} />));
  await submit({ identifier: "member@example.com" });
  expect(mockSignIn.emailCode.sendCode).toHaveBeenCalledTimes(1);
  expect(mockSignIn.resetPasswordEmailCode.sendCode).not.toHaveBeenCalled();
  mockSignIn.status = "needs_second_factor";
  await submit({ code: "123456" });
  expect(mockSignIn.finalize).not.toHaveBeenCalled();
  expect(mockNavigate).toHaveBeenCalledWith("/sign-in?email", { replace: true });
});

test("an invalid identifier does not disclose the account lookup response", async () => {
  act(() => root.render(<CodeAccess reset />));
  mockSignIn.create.mockResolvedValue({ error: { longMessage: "Account missing" } });
  await submit({ identifier: "missing@example.com" });
  expect(el.textContent).not.toContain("Account missing");
  expect(mockSignIn.resetPasswordEmailCode.sendCode).not.toHaveBeenCalled();
});
