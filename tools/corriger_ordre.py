#!/usr/bin/env python3
import re
import argparse
import uuid
from pathlib import Path

def parse_args():
    parser = argparse.ArgumentParser(
        description="Corrige l'ordre d'une ou plusieurs séries renommées par erreur via un tri alphabétique.\n"
                    "Format d'entrée : <nom>-<num:4,5ou6_chiffres>.<ext>\n"
                    "Format de sortie : <nouveau_nom>-<num_original:0X>.<ext>"
    )
    parser.add_argument(
        "dossier",
        help="Chemin du dossier contenant les images (ex: C:\\Users\\...\\test_folder)"
    )
    parser.add_argument(
        "--new-name",
        default=None,
        help="Nouveau nom pour la série (optionnel). Si omis, le nom actuel est conservé."
    )
    parser.add_argument(
        "--pad",
        type=int,
        default=6,
        choices=[4, 5, 6],
        help="Nombre de chiffres pour le numéro de sortie (défaut: 6)."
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
        print(f"Erreur : Le dossier '{dossier}' n'existe pas.")
        return

    # Regex mise à jour pour accepter 4, 5 ou 6 chiffres
    motif = re.compile(r"^(.+)-(\d{4,6})\.([a-zA-Z0-9]+)$")

    fichiers = []
    
    # 1. Analyse des fichiers
    for f in dossier.iterdir():
        if f.is_file():
            m = motif.match(f.name)
            if m:
                fichiers.append({
                    "path": f,
                    "prefixe_actuel": m.group(1),
                    "num_actuel": int(m.group(2)),
                    "ext": m.group(3)
                })

    if not fichiers:
        print(f"Aucun fichier correspondant au format '<nom>-<num:4-6_chiffres>.<ext>' trouvé dans '{dossier}'.")
        return

    # 2. Regroupement par préfixe (nom de série)
    groupes = {}
    for f in fichiers:
        if f["prefixe_actuel"] not in groupes:
            groupes[f["prefixe_actuel"]] = []
        groupes[f["prefixe_actuel"]].append(f)

    print(f"Dossier      : {dossier}")
    print(f"Fichiers     : {len(fichiers)}")
    print(f"Séries       : {len(groupes)}")
    print("-" * 60)

    operations = []

    # 3. Traitement par série
    for prefixe, liste_fichiers in groupes.items():
        max_num = max(f["num_actuel"] for f in liste_fichiers)
        taille_serie = len(liste_fichiers)

        if max_num != taille_serie:
            print(f"[Attention] Série '{prefixe}' : Le numéro max ({max_num}) ne correspond pas au nombre de fichiers ({taille_serie}).")
            print("            La correspondance alphabétique pourrait être inexacte.")

        # Création de la liste alphabétique pour cette série
        # Ex pour 15 : ['1', '10', '11', '12', '13', '14', '15', '2', '3', '4', '5', '6', '7', '8', '9']
        liste_alphabétique = sorted([str(i) for i in range(1, max_num + 1)])

        for f in liste_fichiers:
            num_actuel = f["num_actuel"]
            
            # On retrouve le numéro original via l'index alphabétique
            if num_actuel <= len(liste_alphabétique):
                num_original = int(liste_alphabétique[num_actuel - 1])
            else:
                num_original = num_actuel

            # Nom du préfixe final
            prefixe_final = args.new_name if args.new_name else f["prefixe_actuel"]
            
            # Application du padding demandé (par défaut 6)
            nom_final = f"{prefixe_final}-{num_original:0{args.pad}d}.{f['ext']}"
            
            # Nom temporaire unique
            nom_temporaire = f"__temp_{uuid.uuid4().hex[:8]}_{f['path'].name}"
            
            operations.append({
                "ancien": f["path"].name,
                "temp": nom_temporaire,
                "final": nom_final,
                "path": f["path"]
            })

    # Vérification de sécurité pour éviter les collisions
    final_names = [op["final"] for op in operations]
    if len(final_names) != len(set(final_names)):
        print("Erreur critique : Collision détectée entre les noms finaux générés !")
        return

    # 4. Exécution
    if args.dry_run:
        print("Mode DRY-RUN (aucune modification réelle) :")
        for op in sorted(operations, key=lambda x: x["final"]):
            print(f"[dry] {op['ancien']}  -->  {op['final']}")
    else:
        print("Renommage en cours (en 2 étapes pour éviter les écrasements)...")
        
        # Étape 1 : Renommer vers le nom temporaire
        for op in operations:
            chemin_temp = dossier / op["temp"]
            op["path"].rename(chemin_temp)
            
        # Étape 2 : Renommer du nom temporaire vers le nom final
        for op in operations:
            chemin_temp = dossier / op["temp"]
            chemin_final = dossier / op["final"]
            
            if chemin_final.exists():
                print(f"[!] Conflit : {op['final']} existe déjà. Restauration de {op['ancien']}.")
                chemin_temp.rename(dossier / op["ancien"])
            else:
                chemin_temp.rename(chemin_final)
                print(f"[+] {op['ancien']}  -->  {op['final']}")
            
        print("\nTerminé ! L'ordre a été corrigé.")

if __name__ == "__main__":
    main()