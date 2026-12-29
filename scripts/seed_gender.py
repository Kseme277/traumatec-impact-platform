#!/usr/bin/env python3
"""Renseigne le genre (events.participants.gender : F / M / X) des participants et enseignants existants.

Usage (depuis la racine du dépôt, stack Docker lite lancée, migration 030 appliquée) :

    python3 scripts/seed_gender.py            # simulation : affiche la répartition prévue, n'écrit rien
    python3 scripts/seed_gender.py --apply    # renseigne le genre manquant (idempotent : ne touche pas aux valeurs déjà saisies)
    python3 scripts/seed_gender.py --verify   # contrôle : aucun genre manquant, répartition plausible (~55 % F)
    python3 scripts/seed_gender.py --apply --force   # écrase aussi les valeurs existantes (déconseillé)

Heuristique : dictionnaire de prénoms courants (francophones, anglophones, africains), puis préfixes
(« Marie- » -> F, « Jean- » -> M). Si le prénom est inconnu ou mixte, répartition pseudo-aléatoire
STABLE (hash du nom complet, ~55 % F / 45 % M) : relancer le script donne toujours le même résultat.
Données de démonstration uniquement : ces valeurs sont indicatives, pas une identification réelle.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import subprocess
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COMPOSE = os.getenv(
    "TIP_COMPOSE", "docker compose -f docker-compose.yml -f docker-compose.lite.yml"
).split()
FEMALE_SHARE = 55  # % de femmes pour les prénoms inconnus ou mixtes

FEMALE = set("""
marie mercy blessing precious saron linda hana cynthia beatrice doris esther patience tigist nadege ama annick
memory mireille efua carine liya akosua lindiwe ariette estelle nokuthula josiane nomsa christelle abena esi
busisiwe audrey karen saouwada grace florence afia meron gifty rahel bethlehem comfort adwoa selam flore
sandrine prisca laure nyasha sarah mary jane anna elizabeth rose ruth joy faith hope gloria sylvie isabelle
claire aline brigitte chantal danielle edith eliane fatima aminata awa mariam rachel rebecca helen janet
jennifer jessica juliet lydia monica nancy patricia sophie stella susan vivian winifred yvonne zainab
agnes alice amina angela bernadette catherine charlotte cecilia diana eunice felicia georgina hannah ivy
judith lilian lucy martha mabel naomi priscilla rita sandra sheila tabitha theresa veronica zenebech
tsion bezawit hiwot mekdes selamawit tsehay chiamaka ngozi chioma amara thandiwe nomvula zodwa lerato palesa
rudo chipo tsitsi nyasha tariro vimbai ruvimbo kudzai
""".split())
MALE = set("""
collins fidelis elvis wilfred peter nelson limbani raymond larry dawit tinashe samuel rodrigue kojo landry
roland biruk paul thabo emmanuel felix gilbert kwabena eloge oumarou daniel kwesi romario albert boris yonas
ghislain celestin brandon andy ferdinand charles tony natnael giovany standly jerome jorel idrissou kevin
yaw kofi ivo henok serge takudzwa eyob herve kwame aime patrick sipho abebe tafadzwa ernest farai tendai
gift blaise arnaud john james david michael joseph george richard thomas mark simon stephen victor vincent
william alexandre alain andre antoine bruno christian didier dominique eric etienne francois gaston guy
jacques laurent marc michel nicolas pascal philippe pierre rene robert sylvain thierry yves ibrahim
moussa mamadou ousmane abdoulaye amadou issa mohamed ahmed ali omar hassan yusuf bernard cyrille
gabriel isaac jonathan joshua kelvin lawrence lionel martin moses nicholas noah oscar prince ronald
steve timothy tobias walter amanuel bereket dagmawi kaleb mulugeta tesfaye abel yohannes girma solomon
chikondi_m kondwani frank gerald innocent justice
""".split())
FEMALE_PREFIX = ("marie-", "anne-", "rose-", "ange-")
MALE_PREFIX = ("jean-", "paul-", "pierre-", "louis-", "jean ")


def _fold(value: str) -> str:
    text = unicodedata.normalize("NFKD", value or "")
    return "".join(c for c in text if not unicodedata.combining(c)).strip().lower()


def guess_gender(first_name: str | None, last_name: str | None = "") -> str:
    """Retourne 'F' ou 'M' : dictionnaire de prénoms, sinon hash stable (~55 % F)."""
    first = _fold(first_name or "")
    if first.startswith(FEMALE_PREFIX):
        return "F"
    if first.startswith(MALE_PREFIX):
        return "M"
    token = first.split(" ")[0].split("-")[0]
    for candidate in (first, token):
        if candidate in FEMALE:
            return "F"
        if candidate in MALE:
            return "M"
    digest = hashlib.sha1(f"{first}|{_fold(last_name or '')}".encode()).hexdigest()
    return "F" if int(digest[:8], 16) % 100 < FEMALE_SHARE else "M"


def psql(sql: str, *, rows: bool = False):
    cmd = [*COMPOSE, "exec", "-T", "postgres", "psql", "-U", "tip", "-d", "tip", "-v", "ON_ERROR_STOP=1", "-q"]
    if rows:
        cmd += ["-At", "-F", "\x1f"]
    proc = subprocess.run(cmd, input=sql, text=True, capture_output=True, cwd=ROOT)
    if proc.returncode != 0:
        raise RuntimeError(f"psql a échoué : {proc.stderr.strip()[:800]}")
    return [line.split("\x1f") for line in proc.stdout.splitlines() if line.strip()] if rows else proc.stdout


def lit(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def distribution() -> dict[str, int]:
    rows = psql("SELECT COALESCE(gender, '-'), count(*) FROM events.participants GROUP BY 1 ORDER BY 1", rows=True)
    return {r[0]: int(r[1]) for r in rows}


def apply(force: bool, write: bool) -> None:
    where = "" if force else "WHERE gender IS NULL"
    rows = psql(f"SELECT id, COALESCE(first_name, ''), COALESCE(last_name, full_name) FROM events.participants {where}", rows=True)
    plan = {r[0]: guess_gender(r[1] or r[2].split(" ")[-1], r[2]) for r in rows}
    f = sum(1 for g in plan.values() if g == "F")
    print(f"{len(plan)} participants à renseigner : {f} F / {len(plan) - f} M" + ("" if write else "  (simulation, utilisez --apply)"))
    if not write or not plan:
        return
    ids = list(plan)
    for g in ("F", "M"):
        group = [i for i in ids if plan[i] == g]
        for k in range(0, len(group), 400):
            chunk = ",".join(lit(i) for i in group[k : k + 400])
            psql(f"UPDATE events.participants SET gender = {lit(g)} WHERE id IN ({chunk}) AND ({'TRUE' if force else 'gender IS NULL'});")
    print("Genre renseigné.")


def verify() -> bool:
    dist = distribution()
    total = sum(dist.values())
    missing = dist.get("-", 0)
    women = dist.get("F", 0)
    share = women / (total - missing) * 100 if total - missing else 0
    print(f"Répartition : {dist} (total {total}) ; femmes {share:.1f} %")
    ok = True
    if missing:
        print(f"ECHEC : {missing} participants sans genre")
        ok = False
    if total >= 50 and not 40 <= share <= 70:
        print("ECHEC : part de femmes hors de la fourchette plausible 40-70 %")
        ok = False
    print("OK" if ok else "Contrôle en échec")
    return ok


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--apply", action="store_true", help="écrit en base")
    parser.add_argument("--verify", action="store_true", help="contrôle la répartition")
    parser.add_argument("--force", action="store_true", help="écrase aussi les valeurs déjà renseignées")
    args = parser.parse_args()
    if args.apply or not args.verify:
        apply(args.force, args.apply)
    if args.verify:
        return 0 if verify() else 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
