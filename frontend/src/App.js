import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { Toaster } from "./components/ui/sonner";
import ClerkAuthProvider from "./components/auth/ClerkAuthProvider";
import { MeProvider } from "./lib/me";
import Layout from "./components/Layout";
import HomePage from "./pages/Home";
import PredictionsPage from "./pages/Predictions";
import JackpotsPage from "./pages/Jackpots";
import ResultsPage from "./pages/Results";
import PricingPage from "./pages/Pricing";
import AboutPage from "./pages/About";
import BlogPage from "./pages/Blog";
import AuthPage from "./pages/Auth";
import MatchPage from "./pages/Match";
import AccountPage from "./pages/Account";
import AdminPage from "./pages/admin/Admin";

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <ClerkAuthProvider>
          <MeProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/predictions" element={<PredictionsPage />} />
                <Route path="/jackpots" element={<JackpotsPage />} />
                <Route path="/results" element={<ResultsPage />} />
                <Route path="/pricing" element={<PricingPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/blog" element={<BlogPage />} />
                <Route path="/match/:id" element={<MatchPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/admin/*" element={<AdminPage />} />
              </Route>
              <Route path="/sign-in/*" element={<AuthPage mode="login" />} />
              <Route path="/sign-up/*" element={<AuthPage mode="join" />} />
              <Route path="/login" element={<Navigate to="/sign-in" replace />} />
              <Route path="/join" element={<Navigate to="/sign-up" replace />} />
            </Routes>
          </MeProvider>
        </ClerkAuthProvider>
        <Toaster theme="dark" position="top-center" />
      </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
