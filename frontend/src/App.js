import "@/App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { Toaster } from "./components/ui/sonner";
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

function App() {
  return (
    <MotionConfig reducedMotion="user">
    <BrowserRouter>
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
        </Route>
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/join" element={<AuthPage mode="join" />} />
      </Routes>
      <Toaster theme="dark" position="top-center" />
    </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
