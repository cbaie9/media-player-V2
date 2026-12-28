#!/usr/bin/env python3
"""
Renomme les fichiers d'un dossier au format <nom>-<page>.<ext> dont le numéro
de page contient 1 à 3 chiffres vers <nom>-<page sur 6 chiffres>.<ext>.

Exemple :
  set4img_sep2026_tnm-73.jxl  ->  set4img_sep2026_tnm-000073.jxl

Usage :
  python tools/pad_page_numbers.py "C:\\chemin\\vers\\dossier"
  python tools/pad_page_numbers.py ./comics --dry-run
"""

import argparse
import re
import sys
from pathlib import Path

# <nom>-<page 1-3 chiffres>.<ext>
MOTIF_PAGE = re.compile(r"^(?P<name>.+)-(?P<page>\d{1,3})\.(?P<ext>[A-Za-z0-9]+)$")

# Exclut le format chapitre <nom>-<page4-6>-<chapitre1-3>.<ext>
MOTIF_CHAPITRE = re.compile(r"^.+-[0-9]{4,6}-[0-9]{1,3}\.[A-Za-z0-9]+$")


def parse_args():
    parser = argparse.ArgumentParser(
        description=(
            "Renomme les fichiers <nom>-<page>.<ext> (page de 1 à 3 chiffres) "
            "en <nom>-<page:06d>.<ext>."
        )
    )
    parser.add_argument(
        "dossier",
        help="Dossier contenant les fichiers à renommer (chemin relatif ou absolu).",
    )
    parser.add_argument(
        "--pad",
        type=int,
        default=6,
        choices=[4, 5, 6],
        help="Nombre de chiffres du numéro de page en sortie (défaut : 6).",
    )
    parser.add_argument(
        "--recursive",
        action="store_true",
        help="Parcourt aussi les sous-dossiers.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Affiche les changements sans les appliquer.",
    )
    return parser.parse_args()


def main():
    args = parse_args()
    dossier = Path(args.dossier).expanduser().resolve()

    if not dossier.is_dir():
        print(f"Erreur : le dossier '{dossier}' n'existe pas ou n'est pas un dossier.")
        sys.exit(1)

    fichiers = dossier.rglob("*") if args.recursive else dossier.iterdir()

    operations = []
    ignores_chapitres = 0
    deja_valides = 0

    for f in sorted(fichiers):
        if not f.is_file():
            continue

        if MOTIF_CHAPITRE.match(f.name):
            ignores_chapitres += 1
            continue

        m = MOTIF_PAGE.match(f.name)
        if not m:
            continue

        name = m.group("name")
        page = int(m.group("page"))
        ext = m.group("ext")
        nouveau_nom = f"{name}-{page:0{args.pad}d}.{ext}"

        if nouveau_nom == f.name:
            deja_valides += 1
            continue

        operations.append(
            {
                "source": f,
                "cible": f.with_name(nouveau_nom),
                "ancien_nom": f.name,
                "nouveau_nom": nouveau_nom,
            }
        )

    # Détection des doublons de cible (ex: foo-1.jpg et foo-001.jpg)
    compteurs = {}
    for op in operations:
        compteurs[op["cible"]] = compteurs.get(op["cible"], 0) + 1

    print(f"Dossier          : {dossier}")
    print(f"Fichiers à traiter : {len(operations)}")
    if ignores_chapitres:
        print(f"Fichiers chapitre ignorés : {ignores_chapitres}")
    if deja_valides:
        print(f"Fichiers déjà valides : {deja_valides}")
    print("-" * 60)

    renommes = 0
    ignores = 0

    for op in operations:
        source = op["source"]
        cible = op["cible"]
        ancien_nom = op["ancien_nom"]
        nouveau_nom = op["nouveau_nom"]

        if compteurs[cible] > 1:
            print(f"[!] {ancien_nom} -> {nouveau_nom} (cible en double, ignoré)")
            ignores += 1
            continue

        if cible.exists():
            print(f"[!] {ancien_nom} -> {nouveau_nom} (cible existe déjà, ignoré)")
            ignores += 1
            continue

        if args.dry_run:
            print(f"[dry] {ancien_nom} -> {nouveau_nom}")
            renommes += 1
            continue

        try:
            source.rename(cible)
            print(f"[+] {ancien_nom} -> {nouveau_nom}")
            renommes += 1
        except OSError as e:
            print(f"[Erreur] {ancien_nom} : {e}")
            ignores += 1

    print("-" * 60)
    if args.dry_run:
        print(f"Dry-run : {renommes} renommage(s) simulé(s), {ignores} ignoré(s).")
    else:
        print(f"Terminé : {renommes} renommage(s), {ignores} ignoré(s).")


if __name__ == "__main__":
    main()
