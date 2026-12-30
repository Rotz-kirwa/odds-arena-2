import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { Shell, NAV } from "../src/admin/Shell";
import Predictions from "../src/admin/pages/Predictions";
import Payments from "../src/admin/pages/Payments";
import Packages from "../src/admin/pages/Packages";
import Users from "../src/admin/pages/Users";
import Content from "../src/admin/pages/Content";
import Jackpots from "../src/admin/pages/Jackpots";
import System from "../src/admin/pages/System";
import Overview from "../src/admin/pages/Overview";

createRoot(document.getElementById("root")).render(
  <QueryClientProvider client={new QueryClient()}>
    <BrowserRouter><Shell items={NAV}>
      <Routes>
        <Route path="/admin" element={<Overview admin />} />
        <Route path="/admin/predictions" element={<Predictions />} />
        <Route path="/admin/payments" element={<Payments />} />
        <Route path="/admin/users" element={<Users />} />
        <Route path="/admin/packages" element={<Packages />} />
        <Route path="/admin/content" element={<Content />} />
        <Route path="/admin/jackpots" element={<Jackpots />} />
        <Route path="/admin/system" element={<System />} />
      </Routes>
    </Shell></BrowserRouter>
  </QueryClientProvider>
);
