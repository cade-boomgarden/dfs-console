import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { BrowserRouter, Link, NavLink, Route, Routes, useMatch, useParams } from "react-router-dom";
import { api } from "./api";
import { TouchTips } from "./touch";
import Login from "./pages/Login";
import Slates from "./pages/Slates";
import SlateOverview from "./pages/SlateOverview";
import Pool from "./pages/Pool";
import Builder from "./pages/Builder";
import Builds from "./pages/Builds";
import Optimals from "./pages/Optimals";
import SetDetail from "./pages/SetDetail";
import Contests from "./pages/Contests";
import Jobs from "./pages/Jobs";
import Review from "./pages/Review";
import PlayerPage from "./pages/PlayerPage";

const NAV_LINK = "flex items-center justify-center py-1 rounded text-xs touch:min-h-10 touch:text-[13px]";

const qc = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

function SlateNav() {
  const { slateId } = useParams();
  const tabs = [
    ["", "Overview"], ["pool", "Pool"], ["builder", "Builder"],
    ["builds", "Builds"], ["optimals", "Optimals"], ["contests", "Contests"],
  ] as const;
  return (
    <nav className="flex gap-1 max-md:order-last max-md:w-full max-md:h-11 max-md:items-center">
      {tabs.map(([path, label]) => (
        <NavLink key={path} to={`/slate/${slateId}/${path}`} end={path === ""}
          className={({ isActive }) =>
            `${NAV_LINK} px-3 max-md:flex-auto max-md:px-1 ${isActive ? "bg-[var(--raised)] text-[var(--ink)]" : "text-[var(--dim)] hover:text-[var(--ink)]"}`}>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  // Phone: the slate tabs get their own row, and only that row stays on screen
  // while scrolling (the header sticks with its first row out of view).
  const inSlate = useMatch("/slate/:slateId/*") !== null;
  return (
    <div className="min-h-full">
      <header className={`border-b hairline px-3 md:px-4 md:h-11 flex max-md:flex-wrap items-center gap-x-6 sticky ${inSlate ? "max-md:-top-11" : ""} top-0 bg-[var(--bg)] z-10`}>
        <Link to="/" className="font-semibold tracking-widest text-[var(--amber)] text-sm max-md:h-11 touch:h-11 flex items-center">DFS·CONSOLE</Link>
        <Routes>
          <Route path="/slate/:slateId/*" element={<SlateNav />} />
          <Route path="*" element={null} />
        </Routes>
        <div className="ml-auto flex gap-1">
          <NavLink to="/jobs" className={({ isActive }) => `${NAV_LINK} px-3 max-md:px-2.5 ${isActive ? "bg-[var(--raised)]" : "text-[var(--dim)] hover:text-[var(--ink)]"}`}>Jobs</NavLink>
          <NavLink to="/review" className={({ isActive }) => `${NAV_LINK} px-3 max-md:px-2.5 ${isActive ? "bg-[var(--raised)]" : "text-[var(--dim)] hover:text-[var(--ink)]"}`}>Review</NavLink>
          <button className="px-3 max-md:px-2.5 py-1 text-xs touch:text-[13px] text-[var(--dim)] hover:text-[var(--ink)]"
            onClick={() => api.post("/api/auth/logout").then(() => location.assign("/"))}>Sign out</button>
        </div>
      </header>
      <main className="p-3 md:p-4 max-w-[1400px] mx-auto">{children}</main>
    </div>
  );
}

function Gate() {
  const [unauth, setUnauth] = useState(false);
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.get("/api/auth/me") });
  useEffect(() => {
    const h = () => setUnauth(true);
    window.addEventListener("dfs:unauth", h);
    return () => window.removeEventListener("dfs:unauth", h);
  }, []);
  if (me.isLoading) return <div className="p-8 text-[var(--dim)]">Loading…</div>;
  if (me.isError || unauth) return <Login onSuccess={() => { setUnauth(false); me.refetch(); }} />;
  return (
    <Shell>
      <Routes>
        <Route path="/" element={<Slates />} />
        <Route path="/slate/:slateId" element={<SlateOverview />} />
        <Route path="/slate/:slateId/pool" element={<Pool />} />
        <Route path="/slate/:slateId/builder" element={<Builder />} />
        <Route path="/slate/:slateId/builds" element={<Builds />} />
        <Route path="/slate/:slateId/optimals" element={<Optimals />} />
        <Route path="/slate/:slateId/sets/:setId" element={<SetDetail />} />
        <Route path="/slate/:slateId/contests" element={<Contests />} />
        <Route path="/slate/:slateId/player/:playerId" element={<PlayerPage />} />
        <Route path="/jobs" element={<Jobs />} />
        <Route path="/review" element={<Review />} />
      </Routes>
    </Shell>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <TouchTips>
          <Gate />
        </TouchTips>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
