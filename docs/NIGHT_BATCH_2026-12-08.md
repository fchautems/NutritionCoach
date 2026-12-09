# NutritionCoach — point de reprise partagé, nuit du 8–9 décembre 2026

## Cadre

Trois passages : 1 diagnostic, 2 correctif candidat, 3 ergonomie/non-régression et bilan unique privé. Silence aux passages 1 et 2. Ne pas publier, fusionner, basculer ui-stable, signer ou envoyer un APK. Ne pas appeler une API payante. Aucun secret, vraie photo ou vraie donnée de santé dans ce lot.

Dépôt : fchautems/NutritionCoach. Branche de travail : `work/night-2026-12-08-basis`, issue de `f4a87baca396a00f7f33b2add72bbb3767e81216` (PR #21, brouillon ouvert). Activity demandée : `TaskTopic_0d7838b4d8a881958246f51628259813`. DM du bilan final : `6b1042af8da483ebbca916f8881d8fe0`.

## Passage 1 — 2026-12-08, terminé

### Base réellement vérifiée

- PR #21 via connecteur GitHub : ouverte et brouillon, branche `feat/galerie-photo-native`. Pas de fusion.
- `app/build.gradle` : versionName 1.0.2, versionCode 20 ; livraison antérieure déclarée par Fréd, pas de contrôle d’un APK binaire dans ce passage.
- `ui-stable` : commit `b958ea61cfd7e098033fd30b85075fabc3460ae0`, protocole 2, version 25.
- HTML UI 25 SHA-256 : `0d4c0967ec9f66738ad4ee49d36a70727b1e2d444b7488423668d9e269fc4c38`.
- Vérification cryptographique ECDSA/SHA-256 par Node crypto avec la clé publique RELEASE_KEY de UiSignature.java : réussie. Empreinte HTML concordante. Les octets du HTML UI 25 sont identiques au HTML de la PR.
- PROJECT_STATE.md était daté du 25 novembre et parlait de l’ancien canal ; section prioritaire ajoutée pour éviter ce retour en arrière. Lecture de docs/CANAL_STABLE.md effectuée.

### Exécutions et observations

Commande (dépendance jsdom 26.1.0 installée hors dépôt) :

`NODE_PATH=/tmp/nutritioncoach-night-deps/node_modules node --test tests/profile-ui.test.cjs`

- Base : 62 tests réussis, 0 échec, 0 TODO.
- Avec quatre nouveaux tests : 66 tests au total, 63 réussis, 0 échec ordinaire, 3 TODO reproduisant les défauts. Ces trois TODO ne sont PAS des validations réussies.
- Tous les essais sont DOM jsdom avec pont Android simulé. La photo est la chaîne factice `YWJj`, pas une image réelle. Les réponses IA sont synthétiques ; aucun appel externe d’analyse.
- Quiche 1/4 et 1/8 : le test préexistant confirme la reprise explicite de référence 140 g / 290 kcal / 12 g protéines pour le quart ; après confirmation, le huitième devient 70 g / 145 kcal / 6 g protéines, sans appel. L’ancien huitième 125 g / 260 kcal n’est pas écrasé sans confirmation.
- Fondue : tests préexistants réussis. Repère individuel 180 g pour une fondue estimée à 350 g ; pain compté à part. Un poids explicitement saisi à 350 g reste 350 g. Fondue chinoise et cas ambigus exclus du garde-fou. Pas de validation de la justesse nutritionnelle réelle ni de reconnaissance d’un caquelon partagé à partir d’une vraie photo.
- Unités : deux tranches 80 g / 200 kcal deviennent une tranche 40 g / 100 kcal ; protéines divisées, fibres null inchangées. Poids explicite et changement manuel du poids testés ; suppression de fraction devenue trompeuse.
- Pour 100 g : quiche mémorisée 200 kcal/100 g, portion mémorisée 160 g donne 320 kcal ; 80 g explicitement saisis donnent 160 kcal. Origine non enregistrée reste indiquée dans la note, sans attribution OSAV.
- Nouveau round-trip : enregistrement JSON, nouvelle instance de l’interface, lecture JSON indépendante, crayon. Protéines à zéro restent zéro ; fibres null restent inconnues ; 160 g/320 kcal deviennent 80 g/160 kcal à la correction et le repas est mis à jour sans duplication.

### Trois régressions ciblées confirmées

1. Quiche mémorisée : `.nutrition-basis` existe avant sauvegarde mais disparaît après relecture JSON/crayon, alors que `nutrition.note` conserve « Mes aliments : 160 g, portion mémorisée · ≈ 200 kcal / 100 g. Origine des valeurs non enregistrée. ».
2. Photo simulée : `.nutrition-basis` disparaît aussi après sauvegarde/réouverture. La note est vide ; la présence d’une photo ne prouve pas la provenance de chaque aliment, notamment après édition. Le test exige une indication honnête, pas la reconstruction « d’après la photo ».
3. Quiche mémorisée réouverte, corrigée de 160 à 80 g : commitFoodEdit ne vide la note que si draftFromCatalogue est vrai, ce qui n’est plus le cas après relecture. La note « 160 g, portion mémorisée » survit malgré le nouveau poids 80 g. Le nouveau TODO échoue sur cette contradiction.

### Accès manquants et limites

- `/agent_notes/nutritioncoach-stable-release.md` absent de cet environnement ; recherche du nom dans les fichiers sauvegardés sans résultat correspondant. Ne pas prétendre l’avoir relu. Pas de MODEL_GUIDE.md ni AGENTS.md trouvés dans le dépôt.
- Aucun outil Dot Cloud / attachement d’environnement, Brain, Activity ni envoi de DM ChatGPT exposé dans cette session. Recherche de plugin Dot Cloud sans correspondance. Ne pas affirmer une mise à jour Activity ou un DM effectué. Conserver ce document pour synchronisation si ces accès reviennent.
- Clone Git HTTPS disponible, push Git direct sans authentification disponible : utiliser les écritures du connecteur GitHub pour conserver la branche candidate, sans credentials locaux.
- SDK Android/Gradle non disponibles ici ; tests Java natifs, compilation, émulateur et téléphone réel non exécutés au passage 1. Les essais d’export/restauration natifs restent à faire indépendamment si des dépendances publiques suffisent. Pas de demande de manipulation du Pixel ou du PC.

## Passage 2 — 2026-12-09, terminé

### Changement concret

Correctif limité à l’interface HTML, sur la branche candidate existante. Aucun changement de version native, de contrat JSON, de sauvegarde, de requête IA ou de canal stable.

- Après relecture JSON/crayon, l’ancienne note structurée produite par UI 25 peut redevenir un repère visible sous une quiche mémorisée. Conditions : un aliment unique, poids strictement positif, poids et densité énergétique compatibles avec les valeurs formatées de la note. Le libellé indique explicitement « note conservée » et « Origine des valeurs non enregistrée ». La note n’est pas une preuve de recette, de source officielle ou de poids mesuré.
- Si aucun repère enregistré n’est exploitable (notamment photo sauvegardée avec note vide), le libellé indique « Origine des valeurs non enregistrée. ». Ne pas prétendre restaurer la provenance photo que le schéma natif n’a pas sauvegardée par aliment.
- La note générée est invalidée à la validation d’une modification effective, à l’ajout ou à la suppression d’un aliment. Ainsi le « 160 g, portion mémorisée » ancien ne survit pas à la correction à 80 g ; les calories modifiées ne gardent pas un ancien repère pour 100 g.
- Une note globale ou dont les quantités contredisent les lignes n’est pas présentée comme un repère actuel. Les notes libres et commentaires sont préservés et affichés comme texte, sans attribution automatique aux aliments ni interprétation HTML.
- Choix conservateur : si les arrondis de la note ne concordent pas avec les valeurs relues, afficher l’origine inconnue plutôt que reconstruire un repère douteux. Aucun nouveau clic ni appel IA ajouté.

### Vérifications exécutées

- PR #21 relue par le connecteur : toujours ouverte/brouillon, tête `f4a87baca396a00f7f33b2add72bbb3767e81216`.
- `git ls-remote` et fetch : tête ui-stable toujours `b958ea61cfd7e098033fd30b85075fabc3460ae0`. Signature ECDSA et SHA-256 de l’UI 25 revérifiés avec la clé publique Android : réussis. Aucun changement du canal.
- Suite complète : 72 tests DOM réussis, 0 échec, 0 TODO. Les trois régressions du premier passage passent désormais en tests ordinaires.
- Six tests supplémentaires couvrent note contradictoire ou globale (dont masse nulle), poids saisi avec énergie zéro ou inconnue, modification des calories sans changement du poids avec nouvelle réouverture, ajout/suppression, conservation d’une note libre et absence d’injection HTML.
- Les 10 tests nommés « nuit : » passent également sous `TZ=Europe/Zurich`.
- `git diff --check` réussi. Données, poids et réponses IA exclusivement synthétiques ; aucun appel payant, aucune clé personnelle utilisée.
- Dépendance de test disponible ici : `NODE_PATH=/workspace/scratch/4883b95b2335/nc-test-deps/node_modules` (jsdom 26.1.0). Réinstaller hors dépôt si cet emplacement est nettoyé.

Les tests sont des tests DOM avec pont Android simulé. Aucune compilation Android, aucun test d’archive natif, aucun émulateur ni téléphone réel au passage 2. Le fichier unique de sauvegarde/restauration et l’ergonomie mobile restent au troisième passage. La requête IA est conservée : les défauts reproduits concernent le cycle de vie de l’interface et les notes, aucun gain de requête n’est démontré.

### Point de reprise

Au passage 3, reprendre la branche candidate, puis faire la revue ergonomique et les contrôles de données possibles indépendamment du Pixel. Annuler une correction ou confirmer sans changer les champs conserve la note et le repère existants ; ce parcours est aussi testé après nouvelle réouverture. Le HTML candidat fait 274 929 octets, sous la limite de chargement de 512 Kio.

Un vrai champ durable par aliment peut être regroupé avec la future version native ; ce lot ne prétend pas rétablir une provenance qui n’existe plus dans les anciennes données. Les accès Activity/Brain/Dot Cloud/DM restent non exposés dans cette session ; ne pas prétendre les avoir actualisés. Aucun APK envoyé, aucune PR fusionnée, aucun canal basculé.

## Passage 3 — 2026-12-09, terminé

### Vérification mobile réellement exécutée

Chromium headless **158.0.8127.0**, contrôlé par Playwright **1.62.1** avec pont Android simulé, réseau de page interdit. Formats tactiles **360×800** et **412×915**, locale fr-CH et fuseau Europe/Zurich. Il s’agit d’une simulation de navigateur de bureau, pas d’une WebView Android ni d’un téléphone.

- Quiche mémorisée : relecture JSON, crayon, libellé issu de la note conservée, poids 160 → 80 g, validation, enregistrement, nouvelle page puis réouverture. Résultat 160 kcal, protéines 0 et fibres null conservés ; un seul repas, une seule sauvegarde. Aucun ancien repère « 160 g » après modification.
- Ligne et libellé sans débordement horizontal : largeurs de ligne environ 288,8 et 340,8 px. Cible du crayon mesurée **45,6×45,6 px CSS** dans les deux formats.
- Ouverture de l’éditeur : focus sur le titre, pas sur un champ ; détails nutritionnels fermés. Pas de clavier imposé par l’interface à l’ouverture. Aucun test de clavier physique/Android.
- Hauteur réduite à **460 px** pour éprouver l’espace disponible : ouverture des détails, saisie de 170 kcal et validation atteignable par défilement. Cela simule l’encombrement, pas un vrai clavier.
- Après correction : relecture avec le HTML précédent UI 25, même total, ancienne saisie sans type de repas et saisie du midi toujours consultables. Le catalogue personnel et le profil/objectif sont inchangés dans le pont simulé.
- La demande de sauvegarde complète est bloquée tant qu’un repas reste ouvert ; après fermeture, export et import invoquent les deux opérations attendues. Les octets de l’archive sont testés séparément en JVM, pas simulés par ce parcours de navigateur.
- Aucune erreur JavaScript ni requête réseau inattendue. Captures synthétiques inspectées : repère sur écran étroit et large, éditeur en hauteur réduite. Les retours à la ligne restent lisibles ; aucun changement esthétique supplémentaire justifié.
- Le premier essai de navigateur cherchait une entrée de midi dans la section des anciennes saisies, puis dans un volet encore fermé : correction du scénario de test pour ouvrir le bon repas et son volet ; aucun défaut produit ni changement de l’application lié à cela.

Le Chromium système était incomplet et le téléchargement Playwright standard refusé (HTTP 403). Le binaire de test a pu être obtenu par le paquet public **@sparticuz/chromium 158.0.1** ; la vérification mobile a donc été exécutée malgré ce premier blocage.

### Journal, aliments mémorisés et fichier unique

**26 tests JVM réussis** (23 préexistants + 3 nouveaux), avec Java 21, JUnit 4.13.2 et org.json 20240303. Le code Java du cœur est compilé par ECJ en niveau Java 17 ; les préférences sont des doubles en mémoire. Le SDK Android est absent : les signatures Intent et AtomicFile sont des substituts de compilation qui lèvent une exception si appelés, donc ni le sélecteur de fichier ni l’IO Android ne sont prétendument validés.

- Nouveau test : quiche mémorisée 160 g / 320 kcal, note générée UI 25, protéines 0, fibres inconnues et photo factice. Export du fichier unique, lecture validée, restauration deux fois, une seule entrée, note exacte et valeurs préservées, fiche personnelle à 200 kcal/100 g. Réexport structurellement identique. Un marqueur synthétique de credential chiffré n’est pas exporté.
- Nouveau test de limite photo : neuf images factices de près de 400 000 caractères acceptées, dixième sauvegarde refusée sans toucher au journal existant ; suppression d’une entrée puis nouvel ajout réussi. Limite native inchangée à 4 000 000 caractères. Ce constat n’a déclenché aucun APK.
- Nouveau test d’import : archives source et destination valides séparément, mais fusion dépassant la limite photo ; restauration refusée, journal et photos de destination strictement inchangés.
- Tests préexistants réussis : archive complète, conflits favorisant les données locales, import répété sans doublons, exclusion des secrets, rollback en cas d’échec, rejet d’un document invalide ; ancien profil/journal et pesées synthétiques préservés ; parsing IA simulé, inconnues, signature de canal et limites de lecture.
- Suite DOM complète revérifiée sous Europe/Zurich : **72/72 réussis**, aucun TODO ni échec. Les deux parcours de navigateur et le runner JVM sont conservés pour reproduction.

### Reproduire sans téléphone ni API payante

- DOM : `NODE_PATH=<dépendances>/node_modules TZ=Europe/Zurich node --test tests/profile-ui.test.cjs` ; jsdom 26.1.0.
- JVM : `python3 tools/test_core_jvm.py` ; Java 17+ requis. Le runner télécharge uniquement des dépendances Maven publiques versionnées, vérifie leurs SHA-256, compile les sources du cœur puis exécute les tests. Option `--cache <dossier>` pour réutiliser les jars. Aucune clé API.
- Navigateur : rendre disponibles Playwright 1.62.1 et @sparticuz/chromium 158.0.1 via NODE_PATH, puis `node tests/mobile-offline.cjs`. Captures facultatives via `NC_SCREENSHOTS=<dossier temporaire>`. Les données et réponses du pont sont synthétiques ; les assertions interdisent les appels IA et les requêtes de page.

### État final et limites de livraison

PR #21 relue : ouverte, brouillon, tête toujours `f4a87baca396a00f7f33b2add72bbb3767e81216`. Canal ui-stable toujours UI 25, tête `b958ea61cfd7e098033fd30b85075fabc3460ae0` ; SHA-256 et signature ECDSA revérifiés. Aucune modification du produit au troisième passage : uniquement tests, runners et état partagé. `git diff --check` réussi.

**Proposition : candidat UI 26, utilisable avec le contrat de l’APK 1.0.2, sans nouvel APK.** Le candidat reste non signé, non fusionné et non diffusé. La provenance par aliment qui n’a pas été sauvegardée reste inconnue ; le vrai champ durable et sa migration d’archive attendent une future évolution native regroupée.

Aucun test sur appareil réel, émulateur Android, installation APK, vrai sélecteur de fichier ou Drive. Aucune vraie photo ni vraie donnée de santé ni credential conservé.

L’ancienne note `/agent_notes/nutritioncoach-stable-release.md`, Dot Cloud, Brain, Activity et l’envoi de DM ChatGPT ne sont toujours pas accessibles. Une recherche complémentaire de capacités Activity/Brain/messagerie n’a renvoyé aucun outil adapté. Ne pas prétendre avoir actualisé Activity ni envoyé le bilan au DM `6b1042af8da483ebbca916f8881d8fe0` ; bilan final dans la conversation d’exécution faute de canal de livraison disponible. Ce document et PROJECT_STATE.md sont le point de reprise partagé vérifiable.

Lot terminé après le troisième passage. La tâche `Automation_268f0b64ca508191b0c1c7fb9f73103d` est désactivée ; clôture confirmée par le service Automations le 2026-12-09. Aucune cadence hebdomadaire ni nouvelle automation. Reprendre seulement sur instruction de Fréd.
