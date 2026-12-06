import { useEffect } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Home } from "./pages/Home.tsx";
import { GeneratedGuide, LibraryGuide } from "./pages/GuidePage.tsx";
import { Investigate } from "./pages/Investigate.tsx";
import { Method } from "./pages/Method.tsx";

export function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0); // a new page starts at the top, e.g. the guide after an investigation
  }, [pathname]);

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-paper">Skip to content</a>
      <header className="border-b border-rule bg-ground">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 text-[17px] font-extrabold tracking-tight">
            <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden>
              <path d="M1 11h8l4-8h12" stroke="currentColor" strokeWidth="2.5" fill="none" />
              <circle cx="9" cy="11" r="2.4" className="fill-ground" stroke="currentColor" strokeWidth="2" />
            </svg>
            Pathfinder
          </Link>
          <nav className="flex gap-5 text-[15px] font-semibold">
            <NavLink to="/" end className={({ isActive }) => (isActive ? "text-ink" : "text-slate hover:text-ink")}>Guides</NavLink>
            <NavLink to="/method" className={({ isActive }) => (isActive ? "text-ink" : "text-slate hover:text-ink")}>How we check</NavLink>
          </nav>
        </div>
      </header>
      <main id="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/guides/:slug" element={<LibraryGuide />} />
          <Route path="/g/:id" element={<GeneratedGuide />} />
          <Route path="/investigate" element={<Investigate />} />
          <Route path="/method" element={<Method />} />
          <Route path="*" element={<p className="py-24 text-center text-slate">Page not found. <Link to="/" className="underline">Back to guides</Link></p>} />
        </Routes>
      </main>
    </div>
  );
}
