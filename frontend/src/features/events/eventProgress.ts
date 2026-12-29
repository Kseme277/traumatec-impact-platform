import type { Evenement } from "./types";
import { validateEventForGeneration } from "./eventGenerationReadiness";

/**
 * AVANCEMENT D'UN ÉVÉNEMENT
 *
 * Source principale : serveur (progress_percent = tâches faites / total, voir serverEventProgress).
 * Ce qui suit est le REPLI (anciens serveurs sans tâches) :
 *
 * pourcentage = round(étapes franchies / 6 * 100)
 *
 * Les 6 étapes (toutes déduites des données déjà présentes dans Evenement) :
 *  1. registered     : dossier enregistré (toujours vrai : l'événement existe)
 *  2. inProgress     : statut dossier TIP in_progress | ready | generated
 *  3. fieldsComplete : champs obligatoires complets (même règle que la génération)
 *  4. generated      : paquet généré (statut TIP "generated" ou workflow de paquet connu)
 *  5. controlled     : contrôle effectué (workflow procedure_approved, under_final_validation,
 *                      validator_rejected ou approved)
 *  6. validated      : validation finale (workflow approved)
 *
 * Couleur de la barre : danger < 30, warning < 70, info < 100, success = 100.
 */
export type EventProgressStepKey =
  | "registered"
  | "inProgress"
  | "fieldsComplete"
  | "generated"
  | "controlled"
  | "validated";

export type EventProgressColor = "danger" | "warning" | "info" | "success";

export interface EventProgressStep {
  key: EventProgressStepKey;
  /** Clé i18n du libellé. */
  labelKey: string;
  done: boolean;
}

export interface EventProgress {
  percent: number;
  done: number;
  total: number;
  color: EventProgressColor;
  steps: EventProgressStep[];
}

const CONTROLLED_WORKFLOWS = new Set([
  "procedure_approved",
  "under_final_validation",
  "validator_rejected",
  "approved",
]);

export function progressColor(percent: number): EventProgressColor {
  if (percent < 30) return "danger";
  if (percent < 70) return "warning";
  if (percent < 100) return "info";
  return "success";
}

/**
 * Progression serveur (tâches faites / total) ; null si le serveur ne l'a pas fournie
 * (ancienne API) : l'appelant retombe alors sur computeEventProgress (repli à 6 étapes).
 */
export function serverEventProgress(event: Evenement): { percent: number; done: number; total: number; color: EventProgressColor } | null {
  if (typeof event.tasks_total !== "number" || event.tasks_total <= 0) return null;
  const done = event.tasks_done ?? 0;
  const percent = event.progress_percent ?? Math.round((done / event.tasks_total) * 100);
  return { percent, done, total: event.tasks_total, color: progressColor(percent) };
}

export function computeEventProgress(event: Evenement): EventProgress {
  const workflow = event.latest_package_workflow ?? null;
  const status = event.status;
  const fieldsComplete = validateEventForGeneration(event, (key) => key).length === 0;
  const generated = status === "generated" || Boolean(workflow);

  const steps: EventProgressStep[] = [
    { key: "registered", labelKey: "widgets.stepRegistered", done: true },
    {
      key: "inProgress",
      labelKey: "widgets.stepInProgress",
      done: status === "in_progress" || status === "ready" || status === "generated",
    },
    { key: "fieldsComplete", labelKey: "widgets.stepFieldsComplete", done: fieldsComplete },
    { key: "generated", labelKey: "widgets.stepGenerated", done: generated },
    {
      key: "controlled",
      labelKey: "widgets.stepControlled",
      done: workflow !== null && CONTROLLED_WORKFLOWS.has(workflow),
    },
    { key: "validated", labelKey: "widgets.stepValidated", done: workflow === "approved" },
  ];
  const done = steps.filter((s) => s.done).length;
  const percent = Math.round((done / steps.length) * 100);
  return { percent, done, total: steps.length, color: progressColor(percent), steps };
}
