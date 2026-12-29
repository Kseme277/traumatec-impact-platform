import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { getApiToken } from "../../lib/apiToken";
import { fetchParticipantPhotoUrl } from "../../api/registration";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

interface Props {
  participantId: string;
  name: string;
  hasPhoto: boolean;
  size?: number;
}

/** Photo du participant (récupérée avec le jeton) ou initiales. */
export default function ParticipantAvatar({ participantId, name, hasPhoto, size = 96 }: Props) {
  const { getToken } = useAuth();
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!hasPhoto) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    void (async () => {
      try {
        const token = await getApiToken(getToken);
        const u = await fetchParticipantPhotoUrl(token, participantId);
        if (cancelled) {
          if (u) URL.revokeObjectURL(u);
          return;
        }
        objectUrl = u;
        setUrl(u);
      } catch {
        /* initiales */
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [participantId, hasPhoto, getToken]);

  if (url) {
    return <img src={url} alt={name} className="img-circle elevation-1" style={{ width: size, height: size, objectFit: "cover" }} />;
  }
  return (
    <div
      className="img-circle elevation-1 d-flex align-items-center justify-content-center text-white font-weight-bold"
      style={{ width: size, height: size, background: "var(--tip-navbar-bg)", fontSize: size / 3 }}
      aria-label={name}
    >
      {initials(name) || "?"}
    </div>
  );
}
