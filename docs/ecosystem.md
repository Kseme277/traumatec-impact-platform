# Écosystème Traumatec

TIP n'est qu'un composant de l'écosystème. D'autres produits coexistent avec **leur propre stack** et **leur propre dépôt**.

## Cartographie

```mermaid
flowchart TB
    subgraph tip_repo [Dépôt traumatec-impact-platform]
        TIP_FE[Frontend React + AdminLTE 3.2]
        TIP_GW[Nginx Gateway]
        TIP_MS[Microservices FastAPI]
        TIP_DB[(PostgreSQL TIP)]
    end

    subgraph guides_repo [Dépôt séparé — Guides procédures]
        G_FE[Next.js App]
        G_API[API Next.js / backend]
        G_DB[(DB Guides)]
    end

    GOOGLE[Google Identity]

    TIP_FE --> TIP_GW --> TIP_MS --> TIP_DB
    TIP_FE --> GOOGLE
    G_FE --> G_API --> G_DB
```

| Produit | Dépôt | Stack | Rôle |
|---------|-------|-------|------|
| **TIP** (AOA-DocGen) | `traumatec-impact-platform` | React, FastAPI, PostgreSQL | Paquets documentaires, Processing Team |
| **Guides procédures** | *autre repo* | **Next.js**, stack propre | Procédures métier, templates consultables |

## Intégration TIP ↔ Guides

**Aucune.** La documentation et les guides sont dans l'application GuideHub elle-même ; TIP n'a plus de pont d'authentification, de proxy ni d'API vers GuideHub. Seul un lien externe « Documentation » (nouvel onglet) est possible via `VITE_DOCS_URL`.

## Deux façons d'étendre l'écosystème

### 1. Module backend TIP (Python)

Pour étendre **DocGen / événements / admin** dans ce produit :

→ Copier `services/_template/` — voir [services/README.md](../services/README.md)

### 2. Nouvelle application Traumatec (autre langage)

Pour un produit autonome comme **Guides (Next.js)** :

- Créer un **nouveau dépôt**
- Choisir son propre mécanisme d'authentification (TIP utilise Google Identity + jeton de session, ADR-011)
- Exposer une URL dédiée ; TIP ne proxy pas l'API de l'application externe
- Au besoin, ajouter un simple lien dans TIP via `VITE_DOCS_URL`

Voir [ADR-009](decisions/009-external-apps-nextjs-guides.md) (abandonné).

Pas de greffage Next.js dans le `docker-compose.yml` TIP.
