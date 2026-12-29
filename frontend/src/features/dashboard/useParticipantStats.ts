import { fetchGlobalParticipantStats } from "../../api/participantsStats";
import { useTipSWR } from "../../lib/swr";

/** Stats globales participants (admin / support), filtrables par année et pays. */
export function useParticipantStats(year = "", country = "") {
  const { data, isLoading, error } = useTipSWR(
    ["participants-global-stats", year, country] as const,
    (token) => fetchGlobalParticipantStats(token, { year, country }),
  );
  return { stats: data ?? null, isLoading: isLoading && !data, error };
}
