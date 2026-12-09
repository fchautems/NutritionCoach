# Reprise prioritaire — lot nocturne du 8–9 décembre 2026

État vérifié le 2026-12-09, passage 3/3 terminé ; lot clos. Le corps historique ci-dessous est ancien et ne doit pas servir de base de livraison.

- Base : PR Android #21 ouverte, brouillon, `feat/galerie-photo-native`, commit `f4a87baca396a00f7f33b2add72bbb3767e81216`. Version native déclarée : 1.0.2, code 20.
- Canal courant : `ui-stable`, UI 25, protocole 2, tête `b958ea61cfd7e098033fd30b85075fabc3460ae0`. SHA-256 HTML et signature ECDSA vérifiés avec la clé publique Android ; HTML identique à la PR. Ne pas reprendre `ui-channel`.
- Candidat distinct : `work/night-2026-12-08-basis`. Correctif d’interface uniquement : reprise prudente de la note mémorisée, origine inconnue explicite après relecture, invalidation du repère généré après modification effective/ajout/suppression. Aucun changement natif, de schéma ou de requête IA.
- Contrôles : passage 1, 63 réussis et 3 TODO reproduits ; passage 2, 72/72 tests DOM réussis, aucun TODO, dont les trois régressions corrigées et six tests supplémentaires. Les 10 tests du lot réussissent aussi en Europe/Zurich. Pont Android et réponses IA simulés, photo factice, aucune API payante ni donnée réelle.
- Défauts confirmés : libellé de base perdu à la relecture JSON (quiche mémorisée et photo) ; note ancienne « 160 g, portion mémorisée » encore présente après correction à 80 g. Zéro protéines et fibres inconnues conservés séparément après sauvegarde/réouverture/correction.
- Reprise détaillée et limites : `docs/NIGHT_BATCH_2026-12-08.md`.
- Changements vérifiés : note conservée affichée seulement pour un aliment unique et des quantités compatibles ; note globale/contradictoire non attribuée ; aucun poids mesuré ni source photo/OSAV déduit. Les notes libres restent intactes. Les trois TODO du passage 1 sont maintenant des tests ordinaires réussis.
- Passage 3 : 72/72 tests DOM, 26/26 tests JVM du cœur (SharedPreferences simulées), parcours Chromium 158 aux formats 360×800 et 412×915, ainsi qu’en hauteur réduite à 460 px. Relecture par UI 25, journal historique et par repas, catalogue personnel, garde-fou de sauvegarde et JSON unique vérifiés. Trois nouveaux tests JVM couvrent note/0/null et archive idempotente, limite photo sans perte, refus de fusion d’archive trop volumineuse sans écrasement.
- Limites : aucun appareil réel, émulateur Android, APK, sélecteur natif de fichier ni Drive testé. Activity/Brain/Dot Cloud/DM non disponibles ; le point de reprise GitHub est à jour. Aucun poids réel, photo réelle ou credential sauvegardé.
- Proposition : candidat d’interface UI 26 sur APK stable 1.0.2, sans nouvel APK. Non signé et non diffusé. Un vrai champ durable par aliment reste à regrouper avec une future évolution native.
- Prochaine action : revue du candidat seulement à la demande de Fréd. Lot arrêté après ce troisième passage ; aucune fusion, publication stable, livraison APK, ni cadence hebdomadaire.

---

# NutritionCoach — état du projet

Dernière mise à jour : 2026-11-25

## Reprise du 25 novembre 2026 — reconnaissance photographique

### État vérifié
- Le manifeste du canal `ui-channel` annonce toujours l’interface 14, protocole 1.
- Le socle sur `main` est Android Java/Gradle. `MainActivity` charge le HTML dans une WebView qui bloque les requêtes réseau et les accès fichiers/contenus ; le pont `NutritionHost` ne propose pas de capture photo ni d’analyse de repas.
- `JournalStore` conserve les entrées dans `entries_v1` (SharedPreferences) : identifiant, date, repas, libellé, kcal entières. Le catalogue JS repose sur 131 aliments OSAV V7.1, identifiants et kcal/100 g avec états de préparation ; le contrat historique n’enregistre pas de macros structurées. L’interface publiée utilise déjà recherche, portions et calcul local.
- Aucun code ni APK modifié pour cette reprise ; aucun essai API, test appareil ou mesure de coût effectué.

### Direction produit confirmée
- Priorité : photo d’une assiette, analyse automatique, corrections facultatives, validation unique du repas. Détecter aliments, préparations et sauces, estimer quantités et nutriments ; afficher les incertitudes, notamment ingrédients cachés.
- Sélecteurs d’aliments corrigibles ; ajout/suppression d’éléments ; taille petite/normale/grande indépendante par aliment, normale = quantité estimée sur la photo ; coefficients à valider. Nombre global de portions par pas de 0,5, initialement 1, sans nouvelle photo.
- Conserver le journal, le profil, les pesées, l’objectif, la saisie manuelle, le fonctionnement hors ligne et le canal de mises à jour. Recalculer les calories et protéines/glucides/lipides localement après chaque correction, sans nouvel appel API.
- Exploiter ensuite les macros, calories, objectifs et évolution du poids pour le coaching et les propositions de menus. Ne pas inventer de macros pour les anciennes entrées inconnues.

### Proposition technique (à valider)
- Conserver Android Java et HTML/JS. Ajouter un petit service Python (FastAPI proposé) authentifié en HTTPS ; appel vision OpenAI côté serveur uniquement, clé dédiée en variable d’environnement, jamais dans l’APK, le dépôt ou l’interface. Maintenir la WebView isolée ; capture photo native et communication via un pont Android étendu.
- POC avec GPT-5.4 mini et Responses API / Structured Outputs ; schéma validé côté serveur, identifiant OSAV résolu localement, état de préparation, estimation de grammes et signal d’incertitude. Distinguer les valeurs OSAV des estimations de secours hors catalogue. Étendre la base locale OSAV aux macros et aux aliments utiles ; ne pas réutiliser des valeurs nutritionnelles d’un aliment remplacé.
- Étendre le stockage et le pont en préservant les champs historiques, avec ajout atomique d’un repas et prévention du double enregistrement. La nouvelle APK devra conserver identifiant, certificat et données ; vérifier sauvegarde/restauration et repli vers une interface compatible. Ne pas réactiver les tâches automatiques arrêtées.
- Hébergement et authentification du service, disponibilité du projet API/crédits, coefficients de taille et qualité/coût réels de l’analyse : non vérifiés / à déterminer. Le service ne doit recevoir que les données nécessaires ; prévoir limites de taille/fréquence et ne pas conserver les photos par défaut.

### Prochaine action prioritaire
Valider la proposition puis réaliser un POC Python isolé sur des photos de repas représentatives avec une clé API dédiée ; vérifier reconnaissance, JSON, quantités et coût avant toute modification Android. Les vérifications antérieures ci-dessous restent utiles mais ne sont plus la priorité produit.

## État vérifié

- 2026-11-09. Lot final d’interface 14 sur `main` ([#8](https://github.com/fchautems/NutritionCoach/pull/8), [#9](https://github.com/fchautems/NutritionCoach/pull/9), [#10](https://github.com/fchautems/NutritionCoach/pull/10), [#11](https://github.com/fchautems/NutritionCoach/pull/11), [#12](https://github.com/fchautems/NutritionCoach/pull/12), [#13](https://github.com/fchautems/NutritionCoach/pull/13), [#14](https://github.com/fchautems/NutritionCoach/pull/14), [#17](https://github.com/fchautems/NutritionCoach/pull/17), [#18](https://github.com/fchautems/NutritionCoach/pull/18), [#19](https://github.com/fchautems/NutritionCoach/pull/19), [#20](https://github.com/fchautems/NutritionCoach/pull/20)). Raccourcis de repas et de date, recherche plus souple, récents par repas, portions décimales, liste des aliments du repas et confirmation des ajouts. Livraison via [le canal intégré](https://github.com/fchautems/NutritionCoach/tree/ui-channel), avec les APK déjà installées.

- 2026-11-09. [Interface 13 publiée sur le canal intégré](https://github.com/fchautems/NutritionCoach/commit/6dab1aaedac009be4e78df3d9d813255428709af) après fusion de la [PR #15](https://github.com/fchautems/NutritionCoach/pull/15). Elle passe à 131 aliments hors ligne et conserve les écrans des pas et de la sauvegarde selon le pont Android installé. Elle s’applique avec l’APK existante.

- 2026-11-09. L’utilisateur confirme que l’interface 12 fonctionne sur son Pixel et donne la priorité à un catalogue nettement plus large et à l’usage quotidien.

- 2026-11-08. [Interface 12 publiée sur le canal intégré](https://github.com/fchautems/NutritionCoach/commit/440000305825cc0a165904e01ddc3b7eb92d7ef2) après fusion de la PR #7. La livraison assemble les aliments récents et les écrans des pas et de la sauvegarde du profil à partir de l’interface de la V0.7. Les fonctions natives s’affichent selon les capacités du pont Android installé. Le canal utilise le protocole 1 et dépasse les versions embarquées 10 et 11. Les PR Android #5 et #6 suivent leur revue séparée.

- V0.1.0 Android Java, minSdk 26, sans compte ni permission Internet.
- Le POC sait enregistrer un aliment et ses kcal, afficher le total par jour, naviguer par date, modifier l’objectif et supprimer une entrée. Le journal reste local.
- Tests et compilation V0.1 réussis dans le [run 42369769381](https://github.com/fchautems/NutritionCoach/actions/runs/42369769381). [APK V0.1 publiée](https://github.com/fchautems/NutritionCoach/releases/tag/v0.1.0).
- Le test utilisateur confirme que la V0.1 fonctionne sur téléphone et que le journal affiche une entrée et son total. Les autres scénarios sur téléphone restent à vérifier.

- V0.3 en usage sur téléphone. La capture du 2026-11-07 montre un aliment saisi à Midi et l’interface 2 chargée.
- V0.3 codée : formulaire de profil local au premier lancement, puis journal du jour et accès à Petit-déjeuner, Midi et Soir. La saisie reste manuelle. La date, l’objectif, la suppression et les anciennes entrées sont conservés.
- Socle Android V0.3 : interface embarquée pour le hors-ligne, canal HTTPS versionné, vérification automatique au lancement et bouton de vérification dans les paramètres.

- Interface 3 publiée sur le canal existant. 49 aliments hors ligne, 8 catégories avec pictogrammes intégrés, recherche, portions en grammes et calories calculées. Saisie manuelle en secours. Les paramètres ont deux actions et une fermeture.

- Sur `main`, l’aperçu V0.4 embarque l’interface 3 comme base et y ajoute le profil détaillé, l’estimation de maintien et l’objectif de poids. Les données supplémentaires sont enregistrées dans le profil Android existant. Le pont V0.3 reste compatible avec la partie historique de cette interface.

## Décisions et changements

- 2026-11-09. Les tâches horaires d’amélioration et quotidiennes de publication sont désactivées à la demande de Fréd. Les préversions Android #5 et #6 restent en brouillon et le bilan des pas #16 dépend de cette préversion.

- 2026-11-09. Le passage de coordination quotidien à 18 h 30, heure suisse, vérifie et publie les lots d’interface prêts sur le canal intégré. La tâche horaire prépare les changements en PR. Une diffusion exige une vérification du lot final et de la conservation des données. Les préversions Android suivent leur revue séparée.

- 2026-11-09. Extension du catalogue hors ligne à 131 fiches avec 82 aliments supplémentaires. Les catégories « Plats préparés », « Boissons » et « Sauces et en-cas » accélèrent le choix sans recherche. Les libellés, valeurs et portions des 49 fiches historiques sont préservés. [Source, unités et états de pesée](docs/CATALOGUE_PORTIONS.md#extension-du-catalogue-courant-du-9-novembre-2026).

- 2026-11-08. Activation de la tâche horaire d’amélioration. Chaque passage reprend la branche par défaut, vérifie les PR et le canal diffusé, puis propose les changements vérifiés sur une branche `auto/nutritioncoach-*` via une PR. La fusion et la diffusion suivent le flux de coordination.
- 2026-11-08. Après avoir choisi un repas, « Aliments récents » propose jusqu’à trois aliments distincts reconnus dans le journal, par ordre d’ajout. Chaque raccourci reprend l’état de pesée et la dernière portion, modifiables avant validation. La reconnaissance utilise le libellé du catalogue et les kcal enregistrées. Les anciens formats et les saisies libres sans correspondance restent visibles dans le journal. Le pont, le stockage et les valeurs OSAV restent identiques.

- 2026-11-08. La conservation du profil, de l’objectif et du journal est un critère de livraison. Utiliser le canal intégré pour les changements d’interface. Si une APK est nécessaire, vérifier l’identifiant, le certificat et le code de version, puis tester l’installation par-dessus la version distribuée avec des données existantes. V0.5 et V0.6 ont le même identifiant d’aperçu et le même certificat. Les deux APK désactivent la sauvegarde Android. Avant toute procédure nécessitant une désinstallation, livrer et vérifier un export et une restauration du profil, de l’objectif et du journal.

- 2026-11-07. Passage du POC à de petites itérations testables. [Spécifications et lots](docs/SPECIFICATIONS.md).
- Premier lot implémenté : bilan plus visible, journal compact et saisie manuelle dans un dialogue. Les repas par type, les portions et les favoris sont des lots séparés.
- Variante `preview` avec son propre identifiant Android. La CI construit les aperçus et publie uniquement sur tag afin de conserver les anciens APK.
- 2026-11-07. Priorité confirmée avant les repas et portions : une installation Android de départ, mises à jour courantes automatiques et bouton « Vérifier les mises à jour ». Socle Android et interface web versionnée proposés.
- 2026-11-07. Direction visuelle affinée : fourchette cerclée, couleurs adoucies, tuiles alimentaires illustrées et relief léger sur les commandes. Nouvelle maquette des deux écrans avec une palette bleu denim, crème et abricot proposée. La date et le réglage de l’objectif sont représentés.

- 2026-11-07. Bleu denim retenu par défaut. Framboise explorée comme maquette. Withings et thèmes alternatifs reportés. Le lot repas est découpé en profil et saisie manuelle, puis catalogue et portions.

- 2026-11-07. Les estimations utilisent la [base suisse des valeurs nutritives de l’OSAV V7.1](https://www.naehrwertdaten.ch/fr/telechargement/). L’interface 3 conserve le protocole 1 et enregistre le libellé avec la portion et les kcal calculées via le pont existant.

- 2026-11-07. L’objectif calorique du journal reste modifiable et toute proposition issue du poids cible demande une confirmation. La tendance utilise des pesées datées et le poids issu d’un profil ancien reste disponible. [Méthode et essai sur téléphone](docs/PROFIL_OBJECTIF.md).

- 2026-11-07. [Profil intégré](https://github.com/fchautems/NutritionCoach/pull/4), puis [branche d’itération fusionnée dans `main`](https://github.com/fchautems/NutritionCoach/pull/1). L’APK V0.4 signée a été installée sur le Pixel, où le profil détaillé s’ouvre.

- 2026-11-07. [Interface 5 publiée sur le canal intégré](https://github.com/fchautems/NutritionCoach/commit/9880935899f74519473be856b951c3b58c1f7d99). L’objectif calorique du profil est proposé à partir de la dépense estimée, du poids cible et de l’échéance éventuelle, puis appliqué au journal sur confirmation. Les 49 fiches adoptent des portions propres à chaque aliment et trois états de pesée complémentaires. [Audit des portions](docs/CATALOGUE_PORTIONS.md).
- 2026-11-07. [Étude Withings](docs/WITHINGS.md) intégrée à la documentation. Le premier essai porte sur le transfert des pesées de Withings vers Health Connect sur le Pixel.

- 2026-11-08. Interface 6. Un seul bouton enregistre le profil. Si une cible calculée diffère de celle du journal, la confirmation affiche les deux valeurs et propose d’appliquer ou de garder l’objectif actuel.
- 2026-11-08. Aperçu Android V0.5. Import local en lecture seule du poids Withings via Health Connect sur Android 14 et plus, à l’ouverture après autorisation et sur demande. L’utilisateur choisit si la dernière pesée doit servir de poids actuel. La tendance rassemble les pesées importées et manuelles.

## Contrôles et limites

- 2026-11-09. Les 11 contrôles Android de PR sont réussis. Les 25 tests DOM passent sur les sources et sur le candidat du canal, en Europe/Zurich et America/Los_Angeles. Le retour hors ligne 13 → candidat → 13 avec pont Android simulé relit une nouvelle saisie et conserve le journal historique, le profil, l’objectif et les pesées. Le toucher, le clavier et TalkBack restent à vérifier sur le Pixel.

- 2026-11-09. Interface 13. La [CI Android de la PR #15](https://github.com/fchautems/NutritionCoach/actions/runs/42603582833) et les 11 tests DOM des sources passent. Les 16 tests du candidat assemblé sur l’interface 12 passent en Europe/Zurich et America/Los_Angeles. Le test avec pont simulé vérifie la relecture hors ligne d’une saisie du nouveau catalogue par la 12 ainsi que la conservation du journal, du profil, de l’objectif et des pesées. Après expiration du cache GitHub, les URL HTTPS utilisées par l’APK servent le manifeste 13 et le HTML correspondant, dont le SHA-256 concorde. L’installation sur le Pixel reste à confirmer.

- 2026-11-09. Les 83 valeurs ajoutées, dont les deux états du riz complet, concordent avec le classeur OSAV V7.1. Les 11 tests DOM des sources et les 16 tests du candidat dérivé de l’interface 12 passent. Le retour à la 12 relit une saisie du nouveau catalogue et conserve le journal, le profil, l’objectif et les pesées avec pont simulé. Le toucher sur Pixel reste à vérifier après diffusion. Les boissons ajoutées se pèsent en grammes et les plats composés restent des estimations génériques.

- 2026-11-08. Interface 12. Les 14 tests DOM passent avec le HTML diffusé, dont les pas, les entrées récentes et la sauvegarde/restauration via pont simulé. Deux contrôles de relecture hors ligne couvrent les passages 9 → 12 → 9 et 11 → 12 → 11 avec conservation du journal, du profil, de l’objectif et des pesées. Le manifeste et le HTML sont servis en HTTP 200 sans redirection par l’URL utilisée par l’APK. L’empreinte SHA-256 concorde. Le lancement de Chromium tactile est bloqué par l’environnement. Une capture du Pixel confirme que l’interface 12 est active, que les paramètres la signalent à jour et que les commandes de sauvegarde et de restauration sont visibles. La capture ne valide ni leur exécution ni la reprise d’une portion.

- 2026-11-08. Le manifeste HTTPS du canal indique l’interface 9, protocole 1. Le SHA-256 du HTML correspond au manifeste et les octets correspondent à l’interface de départ sur `main`. Dix tests DOM passent avec les récents, dont un test sur le pont V0.3 qui vérifie le tri, la déduplication, l’état cuit, l’annulation, l’ajout et la suppression. Un contrôle hors ligne avec pont simulé valide le passage interface 9 → candidate → 9 avec le même profil, objectif et historique. L’application locale du changement sur la branche de la PR #6 réussit avec ses 14 tests DOM, y compris les pas et la sauvegarde. Le rendu et le toucher restent à vérifier sur le Pixel. Les tests Android Gradle relèvent de la CI, le SDK étant absent de cet environnement.

- La V0.1 est signée avec une clé debug générée par le runner CI. Une nouvelle APK signée avec une autre clé ne peut pas la remplacer en conservant son journal.
- Les 2 tests unitaires du calcul quotidien passent. APK d’aperçu compilée localement avec le SDK Android 35, archive et signature vérifiées. Identifiant vérifié : `ch.nutritioncoach.preview`.
- Vérification Gradle du lot 01 : tests unitaires, compilation de la variante `preview` et artefact réussis dans le [run 42370829278](https://github.com/fchautems/NutritionCoach/actions/runs/42370829278).
- L’aperçu V0.2 est distinct de la V0.1 et ouvre un journal indépendant. L’interface et les scénarios d’installation, d’ajout et de navigation restent à vérifier sur téléphone.

- V0.3 : cinq tests JUnit réussis, parcours de l’interface vérifié avec le pont Android simulé et stockage Java vérifié avec préférences simulées. Compilation locale, archive, ressources et certificat APK vérifiés. Même identifiant et certificat que la V0.2 distribuée.
- CI V0.3 réussie : tests, compilation Gradle et artefact dans le [run 42373121667](https://github.com/fchautems/NutritionCoach/actions/runs/42373121667). Le canal HTTPS sert l’interface 2 et le SHA-256 téléchargé correspond au manifeste.
- Interface 3 : manifeste HTTPS et empreinte vérifiés sur le canal public. Test DOM avec pont simulé dans les deux sens, 2 → 3 → 2, avec le même profil, le même objectif, une entrée historique et une saisie manuelle de la V2. La V2 relit aussi l’ajout fait par le catalogue de la V3. Le chargement de la V3 sur téléphone reste à confirmer.

- Profil V0.4 : neuf tests JUnit et quatre tests DOM réussis. [CI de la PR #4 réussie](https://github.com/fchautems/NutritionCoach/actions/runs/42378225698). Compilation locale avec le SDK Android 35 et certificat vérifié identique à celui de l’aperçu V0.3 distribué. L’ouverture du profil détaillé sur le Pixel a été confirmée. Le scénario complet de conservation du journal reste à vérifier.

- Interface 5 : six tests DOM réussis, y compris maintien de l’ancien journal, confirmation de l’objectif, pâtes sèches et cuites, et saisie décimale. Le pont Android existant est utilisé.

- Interface 6 et V0.5. Sept tests DOM et dix tests JUnit réussis. APK compilée avec le SDK 35. L’identifiant, le certificat de l’aperçu V0.4 et les permissions de lecture sont vérifiés. L’utilisateur confirme que l’import a abouti sur son Pixel. L’attribution des mesures dans le cas d’une balance partagée reste à vérifier.

- 2026-11-08. Le pilote sur Pixel importe un historique ancien, mais des pesées plus récentes manquent. L’interface 7 distingue la dernière pesée importée de la dernière pesée enregistrée dans Withings. Les sept tests d’interface passent, y compris le tri d’un historique reçu dans le désordre.

- 2026-11-08. Le lecteur Android a été testé avec Santé Connect simulé et un historique réparti sur plusieurs pages. Une pesée récente de source Withings est lue avec ou sans l’autorisation d’historique. Une pesée récente d’une autre source est exclue par le filtre prévu. Il reste à identifier les données écrites sur le Pixel, auxquelles le test n’a pas accès.

- 2026-11-08. L’interface 8 ajoute un diagnostic Withings dans les paramètres, compatible avec le pont de l’APK V0.5. Il distingue une nouvelle lecture de Santé Connect de l’historique importé. Huit tests d’interface passent, dont une lecture vide malgré l’historique, une lecture sans ajout et l’arrivée d’une pesée récente. Le pont expose la source Withings sans identifiant de profil ni détail sur le lot lu.

- 2026-11-08. Sur le Pixel, le diagnostic de l’interface 8 indique que Santé Connect renvoie des pesées Withings sans nouvel ajout. L’historique local contient 243 mesures et s’arrête au 1er février 2026. Une pesée du 7 novembre est visible dans Withings. Sur le Pixel, Santé Connect affiche la même pesée Withings du 1er février et aucune entrée de poids pour novembre, alors que la pesée du 7 novembre est visible dans Withings. La pesée récente est absente en amont de l’import NutritionCoach. L’onglet Accès du poids sur le Pixel inclut Withings dans les applications autorisées à écrire. Après réautorisation de l’export depuis Withings, l’utilisateur indique que la dernière mesure visible reste celle du 1er février. L’envoi d’une nouvelle mesure après la reconnexion et l’attribution des mesures importées à un profil restent à vérifier.

- 2026-11-08. L’interface 9 permet d’ouvrir la liste complète des pesées Withings importées depuis le profil et le diagnostic, de la plus récente à la plus ancienne. Neuf tests d’interface passent, dont l’affichage et le tri de 243 pesées reçues dans le désordre. Une capture du Pixel confirme que la liste complète s’ouvre et que la première ligne reste le 1er février 2026, avec 243 pesées enregistrées.

- 2026-11-08. L’interface 9 n’est pas apparue sur le Pixel au premier essai. Le manifeste et le fichier HTML ont été téléchargés en HTTP 200, sans redirection, depuis l’URL utilisée par l’APK. Le protocole 1 et l’empreinte SHA-256 concordent. Une capture du Pixel confirme ensuite que l’interface 9 est active et que la vérification indique que l’interface est à jour. Le message d’import indique toujours qu’aucune nouvelle pesée Withings n’a été trouvée.

## Prochaine action

- Sur le Pixel, appliquer l’interface 14 depuis « Paramètres → Vérifier les mises à jour », puis essayer un ajout depuis le catalogue et une saisie manuelle, avec et sans TalkBack.

- Sur le Pixel, ouvrir un repas, reprendre une portion récente, l’ajuster et confirmer que le profil et le journal sont accessibles hors ligne. Vérifier aussi les pas et l’exécution de la sauvegarde et de la restauration sur V0.7.
- Withings en pause. À la reprise, tester une pesée prise après la reconnexion, d’abord dans Withings puis dans Santé Connect, et vérifier la confirmation des calories. [Parcours Withings](docs/WITHINGS.md#pilote-android-v05).
