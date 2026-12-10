# NutritionCoach stable (Android)

- L'application stable utilise l'identifiant fixe `ch.nutritioncoach.stable`.
  Les anciens essais s'installent à côté et ne sont ni remplacés ni effacés.
- L'APK doit être signée à chaque livraison native avec le même certificat et
  un code de version strictement croissant. La CI ne possède pas la clé privée
  et produit uniquement une APK stable non signée. Le fichier distribué doit
  passer `ApkVerifier` après signature, avec comparaison d'empreinte. Utiliser
  Java 17+ et `apksig` 8.7.3 : `java -cp apksig-8.7.3.jar tools/SignStableApk.java
  <PKCS12> <fichier-mot-de-passe> <entrée.apk> <sortie.apk>`. Ne distribuer que
  le fichier de sortie si la vérification réussit.
- Les mises à jour de l'interface sont distribuées via le canal séparé
  `ui-stable`. L'APK vérifie la signature ECDSA d'une version et de son
  condensat SHA-256, puis le fichier HTML. Même une copie locale mise en cache
  est vérifiée à son chargement. Une interface qui ne signale pas qu'elle a
  démarré à temps est écartée. Le profil, les repas et les paramètres sont
  stockés ailleurs et ne sont pas remplacés par l'interface.
- Préparer avec `python tools/sign_ui.py interface.html 19 dossier --key <clé>
  --passfile <fichier>`. Vérifier le parcours hors ligne, la saisie, la
  sauvegarde et la compatibilité du pont Android avant de publier ensemble
  `channel.json` et `ui-19.html`. Ne jamais publier les clés privées.
- La sauvegarde portable actuelle permet de transférer profil et objectif
  depuis une version équipée de l'export. Elle n'importe pas un journal
  d'un autre identifiant Android ni une clé API. Conserver les anciens
  essais tant que leurs données restent utiles.
- Le prochain travail API doit mesurer la reconnaissance et les inconnues sur
  photo, plats composés et texte libre, puis comparer coût et qualité. Une
  fiche locale fiable prime sur une estimation ; remplacer un aliment ne
  doit envoyer que cette ligne si aucun résultat local n'est disponible.

## Sauvegarde complète et aliments personnels
La version native 1.0.1 garde le même identifiant et certificat stables.
Elle conserve les préférences historiques sans migration ni réinitialisation.
Les nouveaux aliments valorisés sont mémorisés après l’enregistrement du repas,
dans une base personnelle locale distincte des données suisses officielles.
La sauvegarde complète rassemble profil, objectif, pesées, journal manuel,
repas avec photos et catalogue personnel dans un seul JSON, sans clé API.
La restauration ajoute les éléments absents ; les entrées déjà présentes
sur l’appareil ont priorité et un second import ne les duplique pas.
Un brouillon non enregistré doit être enregistré avant la mise à jour ou
la sauvegarde. L’export du profil seul reste lisible via l’ancien import.
