#!/usr/bin/env python3
import re
import argparse
from pathlib import Path

def parse_args():
    parser = argparse.ArgumentParser(
        description="Renomme une série d'images en corrigeant l'ordre numérique.\n"
                    "Format d'entrée : <id>_p<num>-<nom>.<ext>\n"
                    "Format de sortie : <nom>-<num:06d>.<ext>"
    )
    parser.add_argument(
        "dossier",
        help="Chemin du dossier contenant les images (ex: C:\\Users\\...\\test_folder)"
    )
    parser.add_argument(
        "--new-name",
        default=None,
        help="Nouveau nom pour la série (optionnel). Si omis, le nom original est conservé."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Affiche les changements sans les appliquer."
    )
    return parser.parse_args()

def main():
    args = parse_args()
    dossier = Path(args.dossier).expanduser().resolve()

    if not dossier.is_dir():
        print(f"Erreur : Le dossier '{dossier}' n'existe pas ou n'est pas un dossier.")
        return

    # Regex pour l'ancien format : {id}_p{numero}-{nom}.{ext}
    # Exemple : 15115151_p1-test1.png
    motif = re.compile(r"^(\d+)_p(\d+)-(.+)\.([a-zA-Z0-9]+)$")

    fichiers = []
    
    # 1. Analyse des fichiers
    for f in dossier.iterdir():
        if f.is_file():
            m = motif.match(f.name)
            if m:
                fichiers.append({
                    "path": f,
                    "id_serie": m.group(1),
                    "page": int(m.group(2)), # Conversion en entier pour le tri
                    "nom_serie": m.group(3),
                    "ext": m.group(4)
                })

    if not fichiers:
        print(f"Aucun fichier correspondant au format attendu trouvé dans '{dossier}'.")
        return

    # 2. Tri numérique par numéro de page
    fichiers.sort(key=lambda x: x["page"])

    # 3. Détermination du nom de la série
    # On prend le nom du premier fichier par défaut, ou celui fourni par l'utilisateur
    nom_serie_final = args.new_name if args.new_name else fichiers[0]["nom_serie"]

    print(f"Dossier      : {dossier}")
    print(f"Fichiers     : {len(fichiers)}")
    print(f"Nom de série : {nom_serie_final}")
    print("-" * 50)

    # 4. Renommage
    for f in fichiers:
        # Format de sortie : {nom_serie}-{numero:06d}.{ext}
        # On utilise la page originale pour garantir que 1 reste 1, 10 reste 10, etc.
        nouveau_nom = f"{nom_serie_final}-{f['page']:06d}.{f['ext']}"
        nouveau_chemin = dossier / nouveau_nom

        if f["path"].name == nouveau_nom:
            print(f"[=] {f['path'].name} (déjà correct)")
            continue

        if nouveau_chemin.exists():
            print(f"[!] {f['path'].name} -> {nouveau_nom} (cible existe déjà, ignoré)")
            continue

        if args.dry_run:
            print(f"[dry] {f['path'].name} -> {nouveau_nom}")
        else:
            try:
                f["path"].rename(nouveau_chemin)
                print(f"[+] {f['path'].name} -> {nouveau_nom}")
            except Exception as e:
                print(f"[Erreur] Impossible de renommer {f['path'].name} : {e}")

if __name__ == "__main__":
    main()