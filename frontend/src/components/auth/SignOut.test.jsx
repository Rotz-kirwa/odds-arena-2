import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { useAuth } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { MeProvider } from "../../lib/me";
import { AuthAvailable, PhoneAuth } from "./ClerkAuthProvider";
import SignOut from "./SignOut";

jest.mock("@clerk/react", () => ({ useAuth: jest.fn() }));
jest.mock("@tanstack/react-query", () => ({ useQuery: jest.fn() }));
jest.mock("sonner", () => ({ toast: { error: jest.fn() } }));
jest.mock("../../lib/api", () => ({ api: { defaults: {}, post: jest.fn() }, setTokenGetter: jest.fn() }));
jest.mock("./ClerkAuthProvider", () => {
  const { createContext } = jest.requireActual("react");
  return { AuthAvailable: createContext(false), PhoneAuth: createContext({}) };
});

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const signOut = jest.fn();
let root, el;

beforeEach(() => {
  jest.resetAllMocks();
  el = document.createElement("div");
  root = createRoot(el);
  useAuth.mockReturnValue({ isLoaded: true, isSignedIn: true, signOut });
  useQuery.mockReturnValue({ data: { user_id: "member" } });
});
afterEach(() => act(() => root.unmount()));

function render(phoneCookie = false, redirectUrl = "/") {
  act(() => root.render(
    <AuthAvailable.Provider value={true}>
      <PhoneAuth.Provider value={{ onfon: phoneCookie, phone_session: phoneCookie }}>
        <MeProvider><SignOut redirectUrl={redirectUrl} /></MeProvider>
      </PhoneAuth.Provider>
    </AuthAvailable.Provider>
  ));
  return el.querySelector("button");
}

test("Clerk sign-out works even if account details fail to load", async () => {
  useQuery.mockReturnValue({ isError: true });
  const button = render();
  await act(async () => button.click());
  expect(signOut).toHaveBeenCalledWith({ redirectUrl: "/" });
  expect(api.post).not.toHaveBeenCalled();
});

test("clears a second phone session before leaving Clerk", async () => {
  let complete;
  api.post.mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
  const button = render(true, "/sign-up");
  act(() => button.click());
  expect(button.disabled).toBe(true);
  expect(api.post).toHaveBeenCalledWith("/phone/logout", {}, { withCredentials: true });
  expect(signOut).not.toHaveBeenCalled();
  await act(async () => complete({ data: { ok: true } }));
  expect(signOut).toHaveBeenCalledWith({ redirectUrl: "/sign-up" });
});

test("sign-out can be retried after an error", async () => {
  signOut.mockRejectedValueOnce(new Error("offline"));
  const button = render();
  await act(async () => button.click());
  expect(toast.error).toHaveBeenCalledTimes(1);
  expect(button.disabled).toBe(false);
  await act(async () => button.click());
  expect(signOut).toHaveBeenCalledTimes(2);
});
