# Sécurité de la plateforme : référentiels, état et procédures

Dernier audit : 30 décembre 2026. Objectif visé : **OWASP ASVS 4.0.3 niveau 2** (applications contenant des données personnelles),
en s'appuyant sur l'OWASP Top 10 (2021), NIST SP 800-63B (mots de passe et sessions), les OWASP Cheat Sheets (stockage des mots de passe, Docker,
sessions) et le RGPD pour les données des participants.

Légende : ✅ en place et vérifié · 🟡 partiel · ⬜ à faire.

## 1. OWASP Top 10 (2021)

| # | Risque | Mesures dans la plateforme | État |
|---|---|---|---|
| A01 | Contrôle d'accès défaillant | Jeton vérifié sur chaque route ; rôles relus en base à chaque requête (un rôle retiré ou un compte désactivé agit immédiatement) ; périmètre du support par événement (garde serveur) ; contrôleur et validateur limités aux paquets assignés ; administration réservée à l'administrateur ; 403 sur l'accès direct par identifiant (IDOR) | ✅ |
| A02 | Défaillances cryptographiques | Mots de passe : scrypt N=2^15, r=8, p=3 (OWASP) avec migration automatique des anciens hachages ; clés d'API : SHA-256 seulement ; identifiants d'intégration : Fernet (AES) + HKDF ; secret de session ≥ 32 caractères exigé ; HTTPS + HSTS en production ; codes de badge et de certificat tirés avec `secrets` (50 et 60 bits) | ✅ |
| A03 | Injection | Requêtes SQL paramétrées ; les rares fragments SQL dynamiques sont construits côté serveur sans donnée utilisateur (revue complète) ; pas de `innerHTML` / `eval` côté interface ; export CSV neutralisant les formules (`_safe_cell`) | ✅ |
| A04 | Conception non sécurisée | Limitation de débit applicative et nginx ; une seule inscription par e-mail / téléphone et événement ; QR ne contenant que le code ; clé d'API en lecture unique | 🟡 |
| A05 | Mauvaise configuration | Production : seuls nginx (80/443) exposés ; développement : bases, Redis, MinIO et services liés à `127.0.0.1` ; Redis protégé par mot de passe ; conteneurs sans privilèges (UID 10001) ; en-têtes de sécurité (CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP) ; `server_tokens off` | ✅ |
| A06 | Composants vulnérables | `npm audit` production : 0 vulnérabilité ; `pip-audit` sans alerte ouverte après mise à jour de Pillow, aiosmtplib et retrait de pypdf (inutilisé) ; CI hebdomadaire et Dependabot | ✅ (une alerte Pillow sans correctif publié) |
| A07 | Identification et authentification | Google (jeton vérifié : signature, audience, émetteur, e-mail vérifié) ou mot de passe ; blocage après 5 échecs ; mot de passe ≥ 12 caractères, liste noire, pas d'identifiant dedans ; déconnexion **révoquant** les jetons sur tous les appareils ; réinitialisation et changement de mot de passe révoquent les autres sessions ; invitations et liens de réinitialisation à usage unique et expirants | ✅ (MFA : voir §4) |
| A08 | Intégrité des logiciels et des données | Entrées externes authentifiées par clé d'API (permission dédiée) ; jetons signés pour ONLYOFFICE ; verrous de version des dépendances ; scan des secrets en CI | 🟡 |
| A09 | Journalisation et supervision | Journal d'audit des actions sensibles (connexions réussies et échouées, exports, circuit des paquets, catalogue, clés, identifiants) ; alertes aux administrateurs sur les échecs de connexion | 🟡 (pas de supervision centralisée) |
| A10 | SSRF | URL d'intégration saisie par l'administrateur seulement, schéma http(s) imposé, adresses de métadonnées cloud refusées ; aucune récupération d'URL fournie par un visiteur | ✅ |

## 2. ASVS 4.0.3 : points clés

- **V2 Authentification** : mots de passe ≥ 12 caractères (2.1.1), pas d'exigence de composition excessive (2.1.9), vérification contre une liste de mots de passe courants (2.1.7, liste courte), stockage par KDF coûteux (2.4.1), limitation des essais (2.2.1). MFA (2.8) : ⬜.
- **V3 Sessions** : jetons signés à durée limitée (12 h, 30 jours si « rester connecté »), **révocation côté serveur** à la déconnexion et au changement de mot de passe (3.3.1, 3.3.2), jeton non lisible par les autres origines.
- **V4 Contrôle d'accès** : décisions côté serveur (4.1.1), principe du moindre privilège par rôle, protection contre l'IDOR (4.2.1).
- **V5 Validation** : requêtes paramétrées (5.3.4), validation de type par Pydantic, fichiers téléversés validés (type, taille).
- **V7 Journalisation** : audit des événements d'authentification et de contrôle d'accès (7.1, 7.2), sans mot de passe ni jeton dans les journaux.
- **V8 Protection des données** : export de données personnelles tracé ; secrets absents de la base (clés d'API hachées, identifiants chiffrés) ; accès aux participants limité au périmètre.
- **V9 Communications** : TLS 1.2+ en production, HSTS.
- **V13 API** : authentification sur toutes les routes non publiques (contrôle automatisé), limitation de débit, réponses d'erreur sans détail interne.
- **V14 Configuration** : conteneurs non-root, ports internes non exposés, dépendances à jour, secrets hors dépôt (`.env` ignoré, scan de l'historique : aucun secret).

## 3. Réalisé lors de l'audit de décembre 2026

1. Routes publiques de badge, vérification de certificat et page d'événement : limitation de débit ; adresse IP client fiable (`X-Real-IP`, plus de contournement par `X-Forwarded-For`).
2. Suivis d'import (événements, catalogue) : authentification obligatoire (ils étaient ouverts).
3. Périmètre du support administratif sur toutes les routes de participants, badges, présence, certificats, analyses.
4. Contrôleur et validateur limités aux paquets qui leur sont assignés (listes et accès direct).
5. Mots de passe : scrypt renforcé et migré à la connexion, longueur 12, liste noire.
6. Sessions : révocation serveur (`sessions_valid_after`), route `POST /api/auth/logout`, révocation au changement et à la réinitialisation du mot de passe.
7. Clés d'API hachées, identifiants d'intégration chiffrés, entrée externe authentifiée par clé.
8. Infrastructure : ports de développement liés à `127.0.0.1`, mot de passe Redis, conteneurs non-root, limitation de débit nginx sur l'authentification et les pages publiques, CSP plus stricte en mode rapport, COOP.
9. Dépendances : mise à jour de react-router, retrait de swiper (inutilisé, faille critique), Pillow 13, aiosmtplib 5, retrait de pypdf (inutilisé).
10. Intégration continue : audit des dépendances, recherche de secrets, scan Trivy, Dependabot (`.github/`).

## 4. Écarts connus et feuille de route (par priorité)

1. ⬜ **Authentification multifacteur** (TOTP) au moins pour les administrateurs.
2. ⬜ **Jeton de session en cookie `HttpOnly` + `SameSite`** à la place de `sessionStorage` / `localStorage` (réduit l'impact d'une faille XSS) ; implique une protection CSRF.
3. ⬜ **CSP stricte** : retirer `'unsafe-inline'` et `'unsafe-eval'` (la version stricte est déjà publiée en `Report-Only` : surveiller la console, corriger, puis l'appliquer).
4. ⬜ **Limites de débit partagées (Redis)** : elles sont aujourd'hui en mémoire par processus, donc remises à zéro au redémarrage.
5. ⬜ **Sauvegardes** de PostgreSQL et MinIO, chiffrées, avec un test de restauration planifié.
6. ⬜ **Chiffrement au repos** des volumes (disque ou base) ; mot de passe PostgreSQL / MinIO différents par environnement.
7. ⬜ **RGPD** : registre des traitements, durées de conservation et purge des participants, procédure de droit d'accès / effacement.
8. ⬜ **Supervision** : journaux centralisés, alertes (échecs de connexion en rafale, 5xx), surveillance des certificats TLS.
9. ⬜ **Test d'intrusion externe** avant l'ouverture au public ; revue des images (scan Trivy des conteneurs construits).
10. 🟡 Détection de mots de passe compromis (Have I Been Pwned, k-anonymat) : à ajouter à la validation.

## 5. Procédures

- **Compromission d'un compte** : désactiver le compte (Administration → Utilisateurs) ; ses jetons cessent immédiatement d'être acceptés. Pour une déconnexion forcée sans désactivation : `UPDATE identity.utilisateurs SET sessions_valid_after = now() WHERE id = …;`.
- **Compromission générale** : changer `SESSION_JWT_SECRET` (tous les jetons deviennent invalides ; les identifiants d'intégration chiffrés devront être ressaisis, sauf si `INTEGRATIONS_ENCRYPTION_KEY` est défini et inchangé).
- **Clé d'API divulguée** : Administration → Clés d'API → désactiver ou régénérer ; l'ancienne clé cesse de fonctionner aussitôt. Consulter la colonne « Dernière utilisation » et l'audit (`integration.participation`, nom de la clé).
- **Rotation du mot de passe Redis / base** : modifier `.env`, puis `docker compose up -d` (les services sont recréés avec la nouvelle valeur).
- **Mise en production** : vérifier `DEBUG=false`, HTTPS actif, aucun port interne publié (`docker compose -f docker-compose.yml -f docker-compose.prod.yml config`), secrets générés (`openssl rand -hex 48`).

## 6. Vérifications automatisées

- `python scripts/check_security_live.py` : 20 contrôles sur la plateforme en marche (authentification, rôles, périmètres, clés d'API, révocation de session, mots de passe, limitation de débit).
- `python scripts/test_security.py` : tests unitaires (limitation de débit, IP client, secret faible, codes aléatoires, QR).
- CI (`.github/workflows/security.yml`) : `pip-audit`, `npm audit`, recherche de secrets, Trivy ; Dependabot hebdomadaire.
