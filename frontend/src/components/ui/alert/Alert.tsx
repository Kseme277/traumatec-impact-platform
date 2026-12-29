import { Link } from "react-router";

interface AlertProps {
  variant: "success" | "error" | "warning" | "info"; // Alert type
  title: string; // Title of the alert
  message: string; // Message of the alert
  showLink?: boolean; // Whether to show the "Learn More" link
  linkHref?: string; // Link URL
  linkText?: string; // Link text
}

const variantMap = {
  success: { color: "success", icon: "fa-check-circle" },
  error: { color: "danger", icon: "fa-ban" },
  warning: { color: "warning", icon: "fa-exclamation-triangle" },
  info: { color: "info", icon: "fa-info-circle" },
};

const Alert: React.FC<AlertProps> = ({
  variant,
  title,
  message,
  showLink = false,
  linkHref = "#",
  linkText = "Learn more",
}) => {
  const { color, icon } = variantMap[variant];
  return (
    <div className={`callout callout-${color}`} role="alert">
      <h5>
        <i className={`fas ${icon} mr-2`} />
        {title}
      </h5>
      <p className="mb-0">{message}</p>
      {showLink && (
        <Link to={linkHref} className="d-inline-block mt-2 font-weight-bold">
          {linkText}
        </Link>
      )}
    </div>
  );
};

export default Alert;
