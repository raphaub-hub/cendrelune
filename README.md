# Cendrelune

Un jeu de figurines original, à jouer sur téléphone comme autour d'une vraie table. Titre, noms et histoires provisoires.

**État :** partie à deux, sur un même téléphone ou sur deux téléphones ; trois armées au choix, mêlées, tirs, magie et soins mis en scène en 3D.

## Les armées
Sur l'accueil, toucher un blason passe à l'armée suivante. À deux téléphones, celui qui crée la partie choisit les deux armées. Chaque armée a un chef, un magicien et trois escouades (troupe, lourds, tireurs), pour environ 640 points.
- **Les Vivants** : l'abbaye et ses gardes, le Médecin des Fosses.
- **Les Morts** : squelettes, chevaliers noyés, Frère Silence.
- **La Horde** : orcs et gobelins. Grand-Croc (chef), Vieux-Os (chaman), les Crocs-Rouges (troupe sauvage), les Brise-Murs (lourds), les Piqueurs (gobelins lanceurs de javelots).

Seules les figurines des deux armées de la partie sont chargées, pour ménager la mémoire des téléphones.

## Grands pouvoirs
Chaque armée a un grand pouvoir, une fois par partie ; l'utiliser est l'action du personnage pour ce tour.
- **Morts, Frère Silence : Invocation.** Une compagnie de 5 Relevés surgit de terre devant lui ; elle agit au tour suivant. Si l'adversaire la détruit, il marque ses points.
- **Horde, Grand-Croc : Cri de guerre.** Les alliés à moins de 24 cm lancent jusqu'à 3 dés de plus au corps à corps, jusqu'à la fin du tour.
- **Vivants, Médecin des Fosses : Bénédiction.** Chaque allié à moins de 24 cm reçoit 3 dés de soin : chaque 4 ou plus rend un point de vie ou relève une figurine.

## Partie gardée
La partie est enregistrée sur le téléphone après chaque action. Si la page se ferme, l'accueil propose « Reprendre la partie ». C'est aussi vrai à deux téléphones : chacun reprend de son côté, avec le même code. Le geste « retour » ne quitte pas la table, et le navigateur demande confirmation avant de fermer la page.

## Jouer à deux téléphones
Sur l'accueil, « Jouer à deux téléphones ». L'un touche « Créer une partie » et lit le code de 4 chiffres à l'autre, qui le tape puis touche « Rejoindre ». Celui qui crée joue les Vivants, l'autre les Morts. Chacun voit la table de son côté ; les coups et les dés passent d'un téléphone à l'autre, et chacun voit les combats de l'adversaire. Si la liaison tombe, elle se rétablit d'elle-même. La liaison est directe entre les téléphones (WebRTC, bibliothèque PeerJS) : le serveur public gratuit de PeerJS sert seulement à se trouver grâce au code. Aucun compte, aucune donnée personnelle.

## Travailler dessus
- `npm install`, puis `npm run dev`
- `npm run build` vérifie et fabrique le site dans `dist/`
- `node tools/shots.mjs <dossier> portrait table` : captures de contrôle (un seul navigateur à la fois)
- `node tools/partie.mjs <dossier> [url]` : joue un morceau de partie au doigt et mesure la fluidité
- `node tools/duo.mjs [dossier]` : partie à deux téléphones simulée par deux pages reliées sans réseau (coups, grands pouvoirs, page rechargée puis reprise)
- `node tools/equilibre.mjs 400 vivants horde` : parties automatiques, pour l'équilibre d'un affrontement (les trois sont réglés autour de 50 %)
- `ARMEES=morts,horde node tools/shots.mjs …` ou `… tools/duo.mjs` : choisir les armées des captures et du test à deux téléphones
- `node tools/gabarit.mjs <image.jpg> <modèle.glb>` : vues de face et de profil quadrillées, pour placer les os d'un modèle sans squelette
- `node tools/epreuve.mjs 60` : enchaîne des combats au hasard pour vérifier qu'aucune scène ne se bloque
- `node tools/absurde.mjs 150` : parties au hasard ; après chaque action, vérifie que la table reste possible (décor, contacts, vies, portées)
- `node tools/poses.mjs <image> <escouade> <clips>` : planche d'une animation
- `node tools/sons.mjs <sources> <outils>` : refabrique `public/sons.bin`

- `node tools/portraits.mjs <image.png> 0,5,8` : gros plans de figurines
- `node tools/figurines.mjs <dossier>`, `node tools/decor.mjs <dossier>` : refabriquent les modèles à partir des fichiers d'origine

## Crédits
Projet personnel, sans but commercial. Les modèles 3D viennent de Sketchfab (licences CC BY et CC BY-NC) ; ils ont été allégés, recolorés et réanimés. La liste complète des auteurs est dans `src/credits.json` et dans le jeu, bouton « Crédits ».
Animations : Universal Animation Library de [Quaternius](https://quaternius.com), CC0. Matières du sol : [Poly Haven](https://polyhaven.com), CC0. Police : Grenze Gotisch, Omnibus-Type, OFL.
Moteur d'affichage : [three.js](https://threejs.org), licence MIT. Bruitages : [OpenGameArt](https://opengameart.org), tous CC0 (RPG Sound Pack d'artisticdude, 80 CC0 RPG SFX et 100 CC0 metal and wood SFX de rubberduck, épées de StarNinjas, Medieval Sound Effects, 150 Combat Sound Effects, War Horns, Horde War Drums, entre autres).
