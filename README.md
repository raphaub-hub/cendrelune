# Cendrelune

Un jeu de figurines original, à jouer sur téléphone comme autour d'une vraie table. Titre, noms et histoires provisoires.

**État : étape 1, le test visuel.** On choisit une figurine, on la repeint, on désigne une cible, les dés roulent et l'attaque se joue en 3D.

## Travailler dessus
- `npm install`, puis `npm run dev`
- `npm run build` vérifie et fabrique le site dans `dist/`
- `node tools/shots.mjs <dossier> portrait table` : captures de contrôle (un seul navigateur à la fois)
- `node tools/realtime.mjs 45` : mesure de fluidité

## Crédits
Modèles et animations : [KayKit](https://kaylousberg.com) par Kay Lousberg (Adventurers, Skeletons, Halloween Bits, Dungeon Remastered), licence CC0.
Moteur d'affichage : [three.js](https://threejs.org), licence MIT. Sons, textures du sol et effets : créés par le code du jeu.
