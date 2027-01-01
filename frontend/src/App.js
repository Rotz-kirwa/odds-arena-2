import "@/App.css";
import { lazy, Suspense, Component } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { Toaster } from "./components/ui/sonner";
import ClerkAuthProvider from "./components/auth/ClerkAuthProvider";
import { MeProvider } from "./lib/me";
import { RememberRoute } from "./lib/routeSession";
import Layout from "./components/Layout";
import { loadPredictions } from "./lib/routes";
import HomePage from "./pages/Home";
const AuthPage = lazy(() => import("./pages/Auth"));
const PredictionsPage = lazy(loadPredictions);
const JackpotsPage = lazy(() => import("./pages/Jackpots"));
const ResultsPage = lazy(() => import("./pages/Results"));
const PricingPage = lazy(() => import("./pages/Pricing"));
const AboutPage = lazy(() => import("./pages/About"));
const BlogPage = lazy(() => import("./pages/Blog"));
const MatchPage = lazy(() => import("./pages/Match"));
const AccountPage = lazy(() => import("./pages/Account"));
const WelcomePage = lazy(() => import("./pages/Welcome"));

const PublicSite = () => (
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
          <Route path="/welcome" element={<WelcomePage />} />
        </Route>
        <Route path="/sign-in/*" element={<AuthPage mode="login" />} />
        <Route path="/forgot-password" element={<AuthPage mode="reset" />} />
        <Route path="/sign-in-code" element={<AuthPage mode="code" />} />
        <Route path="/sign-up/*" element={<AuthPage mode="join" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
        <Route path="/login" element={<Navigate to="/sign-in" replace />} />
        <Route path="/join" element={<Navigate to="/sign-up" replace />} />
      </Routes>
    </MeProvider>
    <Toaster theme="dark" position="top-center" />
  </ClerkAuthProvider>
);

class PageBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <main className="p-8" role="alert">This page could not be displayed. <button className="oa-chip" onClick={() => window.location.reload()}>Reload</button> <a href="/">Home</a></main> : this.props.children;
  }
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <PageBoundary><Suspense fallback={<div className="p-8 text-green" role="status">Loading page…</div>}><BrowserRouter>
        <RememberRoute />
        <PublicSite />
      </BrowserRouter></Suspense></PageBoundary>
    </MotionConfig>
  );
}

export default App;
