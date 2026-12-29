import { Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import "./admin.css";
import { AdminAuthProvider, useStaff } from "./lib/session";
import { Shell, NAV } from "./Shell";
import { SignInScreen, Denied } from "./SignInScreen";
import Overview from "./pages/Overview";
import PredictionsAdmin from "./pages/Predictions";
import JackpotsAdmin from "./pages/Jackpots";
import UsersAdmin from "./pages/Users";
import PaymentsAdmin from "./pages/Payments";
import PackagesAdmin from "./pages/Packages";
import ContentAdmin from "./pages/Content";
import SystemAdmin from "./pages/System";

const Gate = () => {
  const { me, loaded, signedIn } = useStaff();
  if (!loaded) return <div className="oa-admin min-h-screen grid place-items-center" data-testid="admin-loading"><span className="w-8 h-8 rounded-full border-2 border-white/10 border-t-[#2edb4b] animate-spin" /></div>;
  if (!signedIn) return <SignInScreen />;
  if (!me?.staff) return <Denied />;
  const admin = me.role === "admin";
  return (
    <Shell items={NAV.filter((n) => admin || n[3] === "editor")}>
      <Routes>
        <Route index element={<Overview admin={admin} />} />
        <Route path="predictions" element={<PredictionsAdmin />} />
        <Route path="jackpots" element={<JackpotsAdmin />} />
        <Route path="content" element={<ContentAdmin />} />
        {admin && <Route path="users" element={<UsersAdmin />} />}
        {admin && <Route path="payments" element={<PaymentsAdmin />} />}
        {admin && <Route path="packages" element={<PackagesAdmin />} />}
        {admin && <Route path="system" element={<SystemAdmin />} />}
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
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
