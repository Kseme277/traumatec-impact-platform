# Bootstrap administrateur — automatique

L'admin initial est **créé automatiquement** au démarrage du service `identity` si :

1. `BOOTSTRAP_ADMIN_EMAIL` est défini dans `.env`
2. Aucun utilisateur avec cet email n'existe déjà en base

## Configuration `.env`

```env
BOOTSTRAP_ADMIN_EMAIL=admin@traumatec.org
BOOTSTRAP_ADMIN_NOM=Nkoa
BOOTSTRAP_ADMIN_PRENOM=Dominique
```

## Comportement

L'administrateur est créé sans mot de passe. Il se connecte avec le compte Google dont l'adresse
est exactement `BOOTSTRAP_ADMIN_EMAIL`. Au démarrage, le lien d'activation est écrit dans les logs
du service `identity` (et envoyé par e-mail si `SMTP_ENABLED=true`).

## Vérification

```bash
docker compose logs identity | grep -i bootstrap
```

Puis connexion avec Google sur http://localhost:8080/

Guide complet : [docs/CONFIGURATION.md](../CONFIGURATION.md)
