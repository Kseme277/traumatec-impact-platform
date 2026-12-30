# Programmes des paquets : inventaire et remplissage

Le programme livré dans le paquet est le **vrai fichier `02_*` du modèle** (même nom que dans `Packages/<TYPE>/`),
rempli avec l'onglet « Programme » de l'événement (table `events.event_presentations`).
Aucun fichier séparé n'est ajouté au ZIP.

## Inventaire (un fichier programme par type)

| Type | Fichier (`Packages/<TYPE>/`) | Format | Structure du programme | Champs remplis |
|---|---|---|---|---|
| FET | `02_Modèle Programme_Cours chirugical.docx` | docx | 3 jours (Lundi/Mardi/Mercredi), chacun en 2 tableaux (matin/après-midi), colonnes TEMPS / SUJETS / QUI (+ « Salle XX » sur certains) | titre du jour, une ligne par présentation : heure, titre, intervenant |
| OP_C | `02_Modèle Programme_Cours chirugical.docx` (identique à FET) | docx | idem FET | idem |
| NONOP_C | `02_Modèle Programme_ Cours Nonop.docx` | docx | « Jour 1/2/3 », 5 tableaux, HEURE / SUJETS / QUI en cellules fusionnées | idem (« Jour N – date ») |
| ORP_C | `02_Programme PBO_Cours AO Alliance—…Bloc Opératoire .docx` | docx | « Jour 1/2/3 », 2 tableaux par jour, TEMPS / SUJET / QUI | idem |
| IEC_S | `02_Modèle_Programme_IEC.docx` (était `.doc`) | docx converti | 1 jour (« Mardi 04 avril 2023 »), TEMPS / SUJET / QUI | idem |
| OP_S | `02_Modèle_Programme_Op S.docx` (était `.doc`) | docx converti | 1 jour (« Date »), TEMPS / SUJET / QUI | idem |
| PBO_S | `02_Modèle_Programme_PBO.docx` (était `.doc`) | docx converti | 1 jour (« Date »), TEMPS / SUJET / QUI | idem |

Tous les modèles contiennent aussi, hors tableaux, des placeholders `{{Nom de l'événement}}`, `{{Date…}}`, `{{Ville}}`, `{{Pays}}`,
`{{Nom du responsable}}`, `{{Nom de l'Ens. N}}` et des zones surlignées (lieu, date) : ils restent traités par le moteur existant
(remplacement docx ; `programme_doc_replace.py` ne reste que pour d'anciens `.doc`).

## Conversion des anciens `.doc`

Un `.doc` binaire ne peut pas recevoir un nombre variable de lignes. IEC_S, OP_S et PBO_S ont donc été convertis une fois en `.docx` :

```
soffice --headless --convert-to docx "02_Modèle_Programme_PBO.doc"
```

Les `.docx` remplacent les `.doc` dans `Packages/<TYPE>/` et `package-zips/<TYPE>.zip`, et le modèle actif en base / MinIO a été
mis à jour (nom, chemin, champs de remplacement). `soffice` n'est pas dans les conteneurs : un nouveau paquet contenant un
programme `.doc` doit être converti **avant** l'import du ZIP.

### Sources dans `Template/` (décembre 2026)

Les sources officielles `Template/Paquet_Sem/*/02_*` sont désormais aussi en **`.docx`** (les `.doc` ont été retirés de git) :
`scripts/sync_template_to_packages.py` recopie `Template/` vers `Packages/` et réintroduisait sinon les `.doc`.

Pourquoi : le remplissage binaire d'un `.doc` (`programme_doc_replace.py`) doit garder la même longueur de texte. Un titre long
déplaçait le caractère `\x01` qui ancre le logo (logo perdu), tronquait le titre et mélangeait les polices. Le `.docx` remplace le
texte proprement : logo conservé, titre complet, mise en forme intacte.

**Test de non-régression** : `python scripts/test_programme_cover.py` génère les trois programmes séminaire et vérifie que
les images (logo) sont conservées, que le titre complet est présent et qu'aucun `{{…}}` ne reste (hors bloc enseignants).
Il demande les dépendances du service docgen (`python-docx`, `docxtpl`, `docxcompose`).

Après changement de modèle, **régénérer le paquet** (les paquets déjà générés restent en `.doc`) et, si le catalogue garde ses
propres copies, réimporter les paquets.

## Algorithme de remplissage (`services/docgen/app/services/docgen/programme_table_fill.py`)

Appelé par `render_package_document` pour le rôle `programme` (docx), uniquement si l'événement a des présentations.

1. Détecte les tableaux « jour » (ligne d'en-tête TEMPS/HEURE + SUJET) et regroupe ceux d'un même jour (matin / après-midi).
2. Jour *n* de l'événement (décalage par rapport à `start_date`) -> jour *n* du modèle. Plus de jours que dans le modèle : le dernier jour est cloné.
   Jours du modèle au-delà de la durée de l'événement : supprimés. Jour sans présentation : contenu du modèle conservé.
3. Remplace les lignes du corps du premier tableau du jour par une ligne par présentation, ordre (jour, position), en clonant une ligne modèle
   (ligne normale ; ligne « PAUSE/déjeuner » si le titre en est une ; ligne « Module … » si le titre commence par Module). Les autres tableaux du jour sont supprimés.
4. Colonnes : heure `début–fin`, titre, intervenant ; colonne annexe « Salle XX » = salle ou vide. Surlignage retiré sur les cellules remplies.
5. En-tête, logos, mise en page et textes hors tableaux jour sont conservés. Sans présentation : comportement précédent (champs de l'événement seulement).

Téléchargement : `GET /api/v1/generations/events/{id}/programme` renvoie ce même fichier (nom et format du modèle) ; le bouton
« Télécharger le programme » de l'onglet Programme l'utilise.

## Limites connues

- Les noms d'enseignants du tableau « Collège d'enseignants » (`{{Nom de l'Ens. N}}`) ne sont pas encore alimentés depuis les présentations.
- Colonne heure étroite : `08:30–09:00` passe parfois sur deux lignes.
