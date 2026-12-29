import { useTranslation } from "../../i18n/useTranslation";

export default function ImportFlowDiagram() {
  const { t } = useTranslation();

  return (
    <div className="card card-outline card-info">
      <div className="card-body">
        <h4 className="h6 font-weight-bold mb-1">{t("imports.flowTitle")}</h4>
        <p className="small text-muted mb-3">{t("imports.flowDesc")}</p>
        <pre className="bg-light border p-3 small mb-3" style={{ overflowX: "auto" }}>
{`flowchart TB
  subgraph templates [Templates documentaires]
    A[Cours / Séminaire / Faculty] --> B[Type ex. OP_C]
    B --> C[Version ZIP active]
    C --> D[Fichiers Word/Excel]
  end

  subgraph events [Import événements]
    E1[Télécharger tip-import-evenements.xlsx] --> E2[Remplir Projects.xlsx]
    E2 --> E3[Importer plan annuel]
    E3 --> E4[Événements TIP]
  end

  subgraph participants [Import certificats]
    P1[Télécharger tip-import-participants-certificats.xlsx] --> P2[Remplir participants]
    P2 --> P3[Importer sur événement]
    P3 --> P4[Génération certificats]
  end

  E4 --> P3
  D --> P4`}
        </pre>
        <div className="row">
          <div className="col-sm-4">
            <div className="callout callout-warning mb-2">
              <p className="small font-weight-bold mb-1">1. {t("imports.flowStepTemplates")}</p>
              <p className="small text-muted mb-0">{t("imports.flowStepTemplatesDesc")}</p>
            </div>
          </div>
          <div className="col-sm-4">
            <div className="callout callout-info mb-2">
              <p className="small font-weight-bold mb-1">2. {t("imports.flowStepEvents")}</p>
              <p className="small text-muted mb-0">{t("imports.flowStepEventsDesc")}</p>
            </div>
          </div>
          <div className="col-sm-4">
            <div className="callout callout-success mb-2">
              <p className="small font-weight-bold mb-1">3. {t("imports.flowStepParticipants")}</p>
              <p className="small text-muted mb-0">{t("imports.flowStepParticipantsDesc")}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
