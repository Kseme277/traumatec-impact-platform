import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { fetchEvents } from "../api/events";
import { getTutorialSteps, OVERVIEW_TOUR_ID, type TutorialStepConfig } from "../config/tutorialSteps";
import { getApiToken } from "../lib/apiToken";
import { useAuth } from "./AuthContext";
import { useTipAuth } from "./TipAuthContext";

interface TutorialContextValue {
  isActive: boolean;
  stepIndex: number;
  steps: TutorialStepConfig[];
  currentStep: TutorialStepConfig | null;
  tourId: string;
  /** Lance la visite générale (sans argument) ou la visite d'un module. */
  startTutorial: (tourId?: string) => void;
  stopTutorial: () => void;
  nextStep: () => void;
  prevStep: () => void;
}

const TutorialContext = createContext<TutorialContextValue | null>(null);

/** Remplace :eventId par un événement existant ; sans événement, retombe sur la liste. */
function resolveRoute(route: string, eventId: string | null): string {
  if (!route.includes(":eventId")) return route;
  return eventId ? route.replace(":eventId", eventId) : "/evenements";
}

export function TutorialProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { isAdmin } = useTipAuth();
  const { getToken } = useAuth();
  const [isActive, setIsActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [tourId, setTourId] = useState(OVERVIEW_TOUR_ID);
  const [eventId, setEventId] = useState<string | null>(null);

  const steps = useMemo(() => getTutorialSteps(isAdmin, tourId), [isAdmin, tourId]);
  const currentStep = isActive ? (steps[stepIndex] ?? null) : null;

  const goToStep = useCallback(
    (index: number) => {
      const step = steps[index];
      if (!step) return;
      if (step.route) {
        navigate(resolveRoute(step.route, eventId));
      }
      setStepIndex(index);
    },
    [eventId, navigate, steps],
  );

  const startTutorial = useCallback(
    (nextTourId: string = OVERVIEW_TOUR_ID) => {
      const tourSteps = getTutorialSteps(isAdmin, nextTourId);
      setTourId(nextTourId);
      setStepIndex(0);
      setIsActive(true);
      const needsEvent = tourSteps.some((s) => s.route?.includes(":eventId"));
      void (async () => {
        let id = eventId;
        if (needsEvent && !id) {
          try {
            const token = await getApiToken(getToken);
            const list = await fetchEvents(token);
            id = list.items?.[0]?.id ?? null;
            setEventId(id);
          } catch {
            id = null;
          }
        }
        const first = tourSteps[0];
        if (first?.route) navigate(resolveRoute(first.route, id));
      })();
    },
    [eventId, getToken, isAdmin, navigate],
  );

  const stopTutorial = useCallback(() => {
    setIsActive(false);
    setStepIndex(0);
  }, []);

  const nextStep = useCallback(() => {
    if (stepIndex >= steps.length - 1) {
      stopTutorial();
      return;
    }
    goToStep(stepIndex + 1);
  }, [goToStep, stepIndex, steps.length, stopTutorial]);

  const prevStep = useCallback(() => {
    if (stepIndex <= 0) return;
    goToStep(stepIndex - 1);
  }, [goToStep, stepIndex]);

  const value = useMemo(
    () => ({
      isActive,
      stepIndex,
      steps,
      tourId,
      currentStep,
      startTutorial,
      stopTutorial,
      nextStep,
      prevStep,
    }),
    [currentStep, isActive, nextStep, prevStep, startTutorial, stepIndex, steps, stopTutorial, tourId],
  );

  return <TutorialContext.Provider value={value}>{children}</TutorialContext.Provider>;
}

export function useTutorial() {
  const context = useContext(TutorialContext);
  if (!context) {
    throw new Error("useTutorial must be used within TutorialProvider");
  }
  return context;
}
