import { useEffect, useMemo, useState } from "react";
import { useTipAuth } from "../../context/TipAuthContext";

type UserAvatarProps = {
  size?: "sm" | "md" | "lg";
  className?: string;
};

const sizeClasses = {
  sm: "h-10 w-10 text-sm",
  md: "h-12 w-12 text-sm",
  lg: "h-16 w-16 text-xl",
};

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

  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-500/10 font-semibold text-brand-600 dark:text-brand-400 ${sizeClasses[size]} ${className}`}
      aria-hidden={showImage ? "true" : undefined}
    >
      {showImage ? (
        <img
          src={imageUrl!}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => setImageFailed(true)}
        />
      ) : (
        initials
      )}
    </span>
  );
}
