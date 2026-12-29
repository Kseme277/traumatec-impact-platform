import { Outlet } from "react-router";
import CommandAssistant from "../components/assistant/CommandAssistant";
import CommandAssistantFab from "../components/assistant/CommandAssistantFab";
import AppTutorial from "../components/tutorial/AppTutorial";
import { CommandAssistantProvider } from "../context/CommandAssistantContext";
import { SidebarProvider, useSidebar } from "../context/SidebarContext";
import { TutorialProvider } from "../context/TutorialContext";
import AppFooter from "./AppFooter";
import AppHeader from "./AppHeader";
import AppSidebar from "./AppSidebar";

const LayoutContent: React.FC = () => {
  const { isMobileOpen, closeMobile } = useSidebar();

  return (
    <div className="wrapper">
      <AppHeader />
      <AppSidebar />
      {isMobileOpen ? <div id="sidebar-overlay" onClick={closeMobile} /> : null}
      <div className="content-wrapper">
        <section className="content">
          <Outlet />
        </section>
      </div>
      <AppFooter />
      <CommandAssistantFab />
      <CommandAssistant />
      <AppTutorial />
    </div>
  );
};

const AppLayout: React.FC = () => (
  <TutorialProvider>
    <CommandAssistantProvider>
      <SidebarProvider>
        <LayoutContent />
      </SidebarProvider>
    </CommandAssistantProvider>
  </TutorialProvider>
);

export default AppLayout;
