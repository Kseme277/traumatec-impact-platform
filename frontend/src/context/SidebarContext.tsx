import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

interface SidebarContextValue {
  /** Menu réduit en icônes (bureau). */
  isCollapsed: boolean;
  /** Menu ouvert en surimpression (mobile). */
  isMobileOpen: boolean;
  toggleSidebar: () => void;
  closeMobile: () => void;
}

const SidebarContext = createContext<SidebarContextValue | undefined>(undefined);

const DESKTOP_MIN_WIDTH = 992;

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= DESKTOP_MIN_WIDTH);

  useEffect(() => {
    const onResize = () => {
      const desktop = window.innerWidth >= DESKTOP_MIN_WIDTH;
      setIsDesktop(desktop);
      if (desktop) setIsMobileOpen(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // AdminLTE pilote la mise en page par des classes sur <body> :
  // « sidebar-collapse » = icônes seules (bureau uniquement), « sidebar-open » = surimpression (mobile).
  useEffect(() => {
    document.body.classList.toggle("sidebar-collapse", isDesktop && isCollapsed);
    document.body.classList.toggle("sidebar-open", !isDesktop && isMobileOpen);
    return () => {
      document.body.classList.remove("sidebar-collapse", "sidebar-open");
    };
  }, [isCollapsed, isMobileOpen, isDesktop]);

  const toggleSidebar = useCallback(() => {
    if (window.innerWidth >= DESKTOP_MIN_WIDTH) {
      setIsCollapsed((prev) => !prev);
    } else {
      setIsMobileOpen((prev) => !prev);
    }
  }, []);

  const closeMobile = useCallback(() => setIsMobileOpen(false), []);

  const value = useMemo(
    () => ({ isCollapsed, isMobileOpen, toggleSidebar, closeMobile }),
    [isCollapsed, isMobileOpen, toggleSidebar, closeMobile],
  );
  return <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>;
}

export function useSidebar(): SidebarContextValue {
  const ctx = useContext(SidebarContext);
  if (!ctx) throw new Error("useSidebar doit être utilisé dans SidebarProvider");
  return ctx;
}
