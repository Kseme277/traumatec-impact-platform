import GlobalSearch from "../components/header/GlobalSearch";
import LanguageDropdown from "../components/header/LanguageDropdown";
import NotificationDropdown from "../components/header/NotificationDropdown";
import { useSidebar } from "../context/SidebarContext";
import { useTipAuth } from "../context/TipAuthContext";
import UserDropdown from "../features/auth/UserDropdown";
import HeaderToolButtons from "./HeaderToolButtons";

/**
 * Bandeau supérieur AdminLTE (navbar). Contrat des composants enfants :
 * chacun rend un <li className="nav-item …"> à insérer dans <ul className="navbar-nav">.
 * GlobalSearch rend un <form className="form-inline …">.
 */
const AppHeader: React.FC = () => {
  const { toggleSidebar } = useSidebar();
  const { hasAnyRole } = useTipAuth();
  const showNotifications = hasAnyRole(
    "administrateur",
    "support_administratif",
    "controle_procedure",
    "validateur",
  );

  return (
    <nav className="main-header navbar navbar-expand navbar-dark">
      <ul className="navbar-nav">
        <li className="nav-item">
          <button type="button" className="nav-link btn btn-link" onClick={toggleSidebar} aria-label="Menu">
            <i className="fas fa-bars" />
          </button>
        </li>
      </ul>

      <GlobalSearch />

      <ul className="navbar-nav ml-auto align-items-center">
        <HeaderToolButtons />
        <LanguageDropdown />
        {showNotifications ? <NotificationDropdown /> : null}
        <UserDropdown />
      </ul>
    </nav>
  );
};

export default AppHeader;
