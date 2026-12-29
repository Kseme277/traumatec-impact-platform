# Comptes de test (démo / recette)

> ⚠️ **Environnement de test uniquement.** Ces mots de passe sont publics dans le dépôt : ne jamais créer
> ces comptes en production (`python3 scripts/seed_demo_users.py --purge` les supprime).

Connexion : `http://localhost:5173` → champ « identifiant » = **nom d'utilisateur** (ou e-mail) + mot de passe.

| Rôle | Identifiant | E-mail | Mot de passe | Ce que voit la personne |
|---|---|---|---|---|
| Administrateur | `demo.admin` | demo.admin@demo.tip.local | `Admin#Demo2026` | Tableau de bord global (participants, présence, enseignants, workflow de tous les événements), administration, catalogue, utilisateurs |
| Support administratif | `demo.support1` | demo.support1@demo.tip.local | `Support#Demo1` | Ses paquets : à soumettre, soumis, rejetés, en validation, en retard ; génération des paquets |
| Support administratif | `demo.support2` | demo.support2@demo.tip.local | `Support#Demo2` | Idem, sur ses propres événements |
| Contrôle procédure | `demo.controle1` | demo.controle1@demo.tip.local | `Controle#Demo1` | File de relecture, « assignés à moi », rejetés, transmis, en retard |
| Contrôle procédure | `demo.controle2` | demo.controle2@demo.tip.local | `Controle#Demo2` | Idem |
| Validateur | `demo.validateur1` | demo.validateur1@demo.tip.local | `Valide#Demo1` | File de validation finale : en attente, approuvés, rejetés, en retard |
| Validateur | `demo.validateur2` | demo.validateur2@demo.tip.local | `Valide#Demo2` | Idem |
| Contrôle + Validateur | `demo.controle.valid` | demo.controle.valid@demo.tip.local | `Double#Demo1` | Tableau de bord combiné (deux rôles) |

## Affectations créées

- **Événements** (ceux qui ont des participants) : les événements à venir sont affectés en alternance à
  `demo.support1` / `demo.support2` (responsable organisateur) ; les événements passés à `demo.admin`.
- **Tâches Kanban** (onglet « Tâches » d'un événement) : réparties selon l'étape — relecture/contrôle →
  contrôleurs, validation → validateurs, le reste → support (1 tâche sur 5 → admin).
- **Paquets documentaires** : un par événement, à chaque stade du workflow (généré, soumis, en relecture,
  rejeté par le contrôle, en validation finale, rejeté par le validateur, approuvé), avec des échéances
  dépassées pour alimenter les compteurs « en retard ». Ce sont des clones de paquets existants
  (identifiés par `rq_job_id = demo-…`) : le ZIP téléchargé n'est donc pas forcément celui de l'événement.

## Gérer ces données

```bash
python3 scripts/seed_demo_users.py            # simulation
python3 scripts/seed_demo_users.py --apply    # (re)crée comptes + affectations (idempotent)
python3 scripts/seed_demo_users.py --purge    # supprime comptes et paquets de test
```

Les participants / présences / tâches de démonstration viennent de `scripts/seed_demo.py`.

## Comment les badges sont envoyés

1. À l'inscription (publique ou saisie), un `badge_code` unique est généré pour le participant.
2. Une tâche de fond (`send_badge_email`) génère le **badge PNG** (`services/events/app/services/badge_image.py`)
   et l'envoie par SMTP avec : l'image en ligne dans l'e-mail, le PNG en pièce jointe et un lien personnel
   `/mon-badge/<code>` (programme, supports numériques). `badge_sent_at` est alors renseigné.
3. Depuis la page **Badges** d'un événement, l'équipe peut renvoyer un badge (`POST …/participants/{id}/badge/send`)
   ou tous (`POST …/badges/send`), ou télécharger les badges en Word pour impression.
4. Si `SMTP_ENABLED=false` (par défaut en dev), rien n'est envoyé : l'inscription réussit et un message est
   journalisé. Le PNG reste consultable via `/api/public/badges/<code>/badge.png`.
