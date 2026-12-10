# Prototype Withings direct · décembre 2026

L’ancienne APK lisait Santé Connect, pas le cloud Withings. Les pesées récentes manquaient déjà dans Santé Connect. Le prototype isole la lecture du poids en utilisant les paramètres de [Measure – Getmeas](https://developer.withings.com/api-reference/) et la stratégie officielle [lastupdate](https://developer.withings.com/developer-guide/v3/tutorials/how-to-compute-lastupdate/). Il n’a aucun accès réel, ne demande aucun identifiant et ne remplace pas l’intégration Android actuelle. La documentation du portail montre une route différente de la référence détaillée : valider la route réelle avec le compte de démonstration avant livraison.

- Tester d’abord avec l’utilisateur de démonstration : enregistrement gratuit de l’application et redirection HTTPS exacts, URL et session OAuth avec état aléatoire à usage unique, échange du code et renouvellement côté serveur, accès strictement en lecture. Ne pas placer le secret OAuth dans l’APK, le dépôt ou une URL. Ne pas mêler le transport des pesées au service d’analyse OpenAI.
- Valider avec le compte de démonstration les champs effectivement renvoyés, dont l’attribution, les poids de saisie manuelle et les suppressions. Aucun effacement n’est implémenté.
- Historique paginé puis lecture incrémentale avec léger chevauchement. Stocker le curseur seulement après une écriture réussie. Fusion atomique par compte Withings + identifiant de groupe, sans écraser les entrées manuelles ou d’autres sources. Réconcilier les anciennes mesures Santé Connect par date et valeur, sans effacer les originaux.
- Ensuite seulement prévoir le bouton « Connecter Withings » et une autorisation sur le vrai compte, puis comparer une pesée récente connue et une nouvelle. Aucune donnée de santé dans les logs ou les sauvegardes de jetons.

Tests simulés : `cd backend && python -m unittest -v test_withings_weight_prototype`.

## Renouvellement et test réel
Le filtre sortant est `meastypes=1`, `category=1`, sur `POST /measure` selon la référence détaillée. Obtenir une réponse de démo non vide avant d'entériner ces hypothèses. Le consentement `user.metrics` de Withings est plus large que le poids ; le service NutritionCoach ne doit récupérer ou retenir que le poids et les dates nécessaires. Le flux de démo utilise une app enregistrée, pas le compte personnel de Fréd.

Withings remplace le jeton de renouvellement à chaque échange. Sérialiser l'échange par compte sur tous les processus et enregistrer durablement la paire avant la première utilisation du nouvel accès. La validation de démo inclut un échange forcé suivi d'une lecture. Le prototype vérifie l'ordre et l'isolation avec un stockage simulé ; le stockage chiffré, les appels réseau, la consommation à usage unique de l'état côté serveur et le test réel restent à faire. Lancer les deux suites : `cd backend && python -m unittest -v test_withings_weight_prototype test_withings_oauth_prototype`.
