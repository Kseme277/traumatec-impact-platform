import { useEffect, useMemo, useState } from "react";
import { useTipAuth } from "../../context/TipAuthContext";

type UserAvatarProps = {
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
};

const sizePx = { sm: 32, md: 40, lg: 64, xl: 112 };

function buildInitials(prenom: string, nom: string, email: string): string {
  const first = prenom.trim();
  const last = nom.trim();
  if (first && last) return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  if (first.length >= 2) return first.slice(0, 2).toUpperCase();
  if (first) return first.charAt(0).toUpperCase();
  if (email) return email.charAt(0).toUpperCase();
  return "U";
}

/** Photo Google (avatar_url) du profil TIP, sinon initiales. */
export default function UserAvatar({ size = "sm", className = "" }: UserAvatarProps) {
  const { tipUser } = useTipAuth();
  const [imageFailed, setImageFailed] = useState(false);

  const imageUrl = tipUser?.avatar_url?.trim() || null;
  const initials = useMemo(
    () => buildInitials(tipUser?.prenom ?? "", tipUser?.nom ?? "", tipUser?.email ?? ""),
    [tipUser],
  );

  useEffect(() => {
    setImageFailed(false);
  }, [imageUrl]);

  const showImage = Boolean(imageUrl) && !imageFailed;
  const px = sizePx[size];

  return (
    <span
      className={`d-inline-flex align-items-center justify-content-center rounded-circle overflow-hidden font-weight-bold bg-info text-white flex-shrink-0 ${className}`}
      style={{ width: px, height: px, fontSize: px * 0.4 }}
      aria-hidden={showImage ? "true" : undefined}
    >
      {showImage ? (
        <img
          src={imageUrl!}
          alt=""
          referrerPolicy="no-referrer"
          className="w-100 h-100"
          style={{ objectFit: "cover" }}
          onError={() => setImageFailed(true)}
        />
      ) : (
        initials
      )}
    </span>
  );
}
