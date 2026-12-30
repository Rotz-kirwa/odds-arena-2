import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import "./admin.css";
import { AdminAuthProvider, useStaff } from "./lib/session";
import { Shell, NAV } from "./Shell";
import { SignInScreen, Denied } from "./SignInScreen";
const Overview = lazy(() => import("./pages/Overview"));
const PredictionsAdmin = lazy(() => import("./pages/Predictions"));
const JackpotsAdmin = lazy(() => import("./pages/Jackpots"));
const UsersAdmin = lazy(() => import("./pages/Users"));
const PaymentsAdmin = lazy(() => import("./pages/Payments"));
const PackagesAdmin = lazy(() => import("./pages/Packages"));
const ContentAdmin = lazy(() => import("./pages/Content"));
const SystemAdmin = lazy(() => import("./pages/System"));

const Gate = () => {
  const { me, loaded, signedIn } = useStaff();
  if (!loaded) return <div className="oa-admin min-h-screen grid place-items-center" data-testid="admin-loading"><span className="w-8 h-8 rounded-full border-2 border-white/10 border-t-[#2edb4b] animate-spin" /></div>;
  if (!signedIn) return <SignInScreen />;
  if (!me?.staff) return <Denied />;
  const admin = me.role === "admin";
  return (
    <Shell items={NAV.filter((n) => admin || n[3] === "editor")}>
      <Suspense fallback={<p role="status">Loading dashboard…</p>}><Routes>
        <Route index element={<Overview admin={admin} />} />
        <Route path="predictions" element={<PredictionsAdmin />} />
        <Route path="jackpots" element={<JackpotsAdmin />} />
        <Route path="content" element={<ContentAdmin />} />
        {admin && <Route path="users" element={<UsersAdmin />} />}
        {admin && <Route path="payments" element={<PaymentsAdmin />} />}
        {admin && <Route path="packages" element={<PackagesAdmin />} />}
        {admin && <Route path="system" element={<SystemAdmin />} />}
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes></Suspense>
    </Shell>
  );
};

/** Standalone Odds Arena admin. Mount it at /admin/* with its own router; it shares no code with the public site. */
export default function AdminApp() {
  return (
    <AdminAuthProvider>
      <Gate />
      <Toaster theme="dark" position="top-right" richColors />
    </AdminAuthProvider>
  );
}
