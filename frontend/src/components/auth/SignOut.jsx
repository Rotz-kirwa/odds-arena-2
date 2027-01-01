import { Loader2, LogOut } from "lucide-react";
import { useMe } from "../../lib/me";
import { LOGOUT } from "../../constants/testIds/auth";

export default function SignOut({ className = "", testId = LOGOUT.button, redirectUrl = "/", children = "Sign out" }) {
  const { signOut, signingOut } = useMe();
  return (
    <button type="button" disabled={signingOut} aria-busy={signingOut}
      data-testid={testId} onClick={() => signOut(redirectUrl)}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg disabled:opacity-60 ${className}`}>
      {signingOut ? <Loader2 size={16} aria-hidden className="animate-spin" /> : <LogOut size={16} aria-hidden />}
      {signingOut ? "Signing out…" : children}
    </button>
  );
}
