# NutritionCoach : essai privé de l’analyse repas

Ce service Python 3.10+ conserve la clé OpenAI côté serveur. Il ne sauvegarde pas
les requêtes. Il n'envoie que la photo et/ou la description au fournisseur, avec
`store: false` (ce réglage n'exclut pas les journaux de sécurité du fournisseur).
Aucun profil, poids, pas ni horaire n'est envoyé. Les quantités retournées sont
des estimations ; les calories seront calculées à partir du catalogue, pas inventées.

Démarrage local : fournir `OPENAI_API_KEY` et un `NUTRITIONCOACH_TOKEN` aléatoire
d'au moins 32 caractères via le gestionnaire de secrets, puis lancer
`python backend/meal_api.py`. Le service écoute uniquement sur 127.0.0.1:8766.
Un vrai essai peut entraîner des coûts. Pour Android, prévoir un point d'accès
HTTPS privé avec certificat valide, derrière un proxy avec limites et sans logs
de corps. Ne pas exposer le serveur de test directement sur Internet.

Contrat : `POST /v1/meal` avec `Authorization: Bearer <jeton du service>` et
un corps JSON `{"description":"Poulet curry"}`, `{"jpeg":"<base64>"}` ou les
deux. Pour la photo, envoyer un JPEG redimensionné et réencodé sans EXIF.
La réponse contient une liste `aliments` (nom, préparation, grammes ou null,
incertitude) et une `note`. Le client doit garder une validation explicite
et ne pas relancer automatiquement en cas de refus, d'erreur ou de quota.

Limite locale de 20 tentatives par 24 h, en mémoire : complément à un plafond
de dépenses côté fournisseur, pas un substitut. Aucun déploiement et aucun
branchement de ce service dans l'APK n'est inclus dans ce POC.

Tests sans clé, sans données personnelles ni appel facturé :
`python -m unittest discover -s backend -v`.
