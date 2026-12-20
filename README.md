# Cendrelune

Un jeu de figurines original, à jouer sur téléphone comme autour d'une vraie table. Titre, noms et histoires provisoires.

**État : étape 1, le test visuel.** On choisit une figurine, on désigne une cible, les dés roulent et l'attaque se joue en 3D.

## Travailler dessus
- `npm install`, puis `npm run dev`
- `npm run build` vérifie et fabrique le site dans `dist/`
- `node tools/shots.mjs <dossier> portrait table` : captures de contrôle (un seul navigateur à la fois)
- `node tools/realtime.mjs 45` : mesure de fluidité

- `node tools/portraits.mjs <image.png> 0,5,8` : gros plans de figurines
- `node tools/figurines.mjs <dossier>`, `node tools/decor.mjs <dossier>` : refabriquent les modèles à partir des fichiers d'origine

## Crédits
Projet personnel, sans but commercial. Les modèles 3D viennent de Sketchfab (licences CC BY et CC BY-NC) ; ils ont été allégés, recolorés et réanimés. La liste complète des auteurs est dans `src/credits.json` et dans le jeu, bouton « Crédits ».
Animations : Universal Animation Library de [Quaternius](https://quaternius.com), CC0. Matières du sol : [Poly Haven](https://polyhaven.com), CC0. Police : Grenze Gotisch, Omnibus-Type, OFL.
Moteur d'affichage : [three.js](https://threejs.org), licence MIT. Sons et effets : créés par le code du jeu.
