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

## Passage 2 — à faire

Reprendre cette branche, comparer la PR et le canal en lecture seule. Choisir le minimum utile : afficher les faits de la note effectivement conservée pour les anciennes fiches, indiquer l’origine non enregistrée quand absente, et empêcher qu’une édition conserve un ancien repère trompeur. Ne pas inférer une origine par photo ou par nom ; ne pas recycler un ancien repère après édition. Examiner aussi les repas à plusieurs aliments afin de ne pas attribuer une note globale à chacun. Convertir les trois TODO en vrais tests, compléter selon les cas de régression, exécuter la suite. Un vrai champ par aliment nécessitant modification native/validation archive peut attendre une version Android regroupée. Ne changer la requête IA que sur gain démontré par simulation.

## Passage 3 — à faire

Revoir le rendu mobile et les parcours pertinents (sans prétendre à un appareil réel). Contrôler conservation du journal, aliments mémorisés, fichier unique sauvegarde/restauration, idempotence et exclusion des secrets avec données synthétiques. Tester la limite photo si utile sans forcer un APK. Mettre ce point de reprise et PROJECT_STATE.md à jour. Envoyer un seul bilan français court dans le DM demandé si cette capacité existe ; sinon exposer clairement la limite de livraison. Désactiver uniquement le lot nocturne `Automation_268f0b64ca508191b0c1c7fb9f73103d` après le troisième passage ; aucune nouvelle automation.
