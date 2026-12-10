# Galerie Android : premier lot
Sur une fiche repas, l’icône paysage ouvre le sélecteur système de photos (Android 13+), sans ajouter la caméra aux choix. Si ce sélecteur n’est pas disponible, on utilise le sélecteur de documents filtré sur les images. Seule la photo explicitement sélectionnée est lue ; le JPEG d’aperçu est réduit et reste en mémoire. Ni analyse IA, ni création d’une entrée à zéro calorie, ni envoi réseau.
L’interface 15 embarque les contrôles de l’interface distribuée 14 et active la galerie seulement avec le nouveau pont. Le canal et les données existantes ne sont pas modifiés.

## Vérification sur le Pixel
1. Installer une APK signée avec le même certificat et dotée d’un code de version compatible. Ne pas désinstaller l’app existante pour faire ce test.
2. Ouvrir Journal → Midi, puis l’icône galerie : les photos doivent s’ouvrir directement.
3. Choisir une photo portrait, vérifier l’orientation de la miniature, puis rouvrir le sélecteur et annuler : l’aperçu précédent doit rester visible. Essayer « Retirer la photo » et vérifier que le journal n’a pas changé.

## Clé API personnelle
Dans Paramètres → Clé API OpenAI, la boîte Android permet d’enregistrer, remplacer ou supprimer sa propre clé. Le champ est masqué et n’est jamais prérempli. Le stockage local utilise AES-GCM avec une clé de chiffrement non exportée d’Android Keystore. La WebView reçoit uniquement un booléen de présence : ni clé brute dans le JavaScript, ni appel réseau. Vérifier sur appareil les trois opérations et le statut après relance. Un éventuel futur service partagé utilisera des clés côté serveur, pas une clé intégrée à l’APK.

## Connexions reprises
Le pont Withings présent sur main reste en place. Le suivi des pas reprend la branche existante feat/pas-android (Google Fit et NOLATR via Santé Connect, Android 14+, permission demandée depuis le journal). Aucune nouvelle intégration cloud ni permission automatique. Vérifier les compteurs sur le Pixel avec une source qui transmet effectivement ses pas.

## Accueil photo (interface 16)
Le parcours de la maquette apparaît dans le journal natif : déclencheur centré, galerie en bas à droite, texte ou dictée clavier, ajout direct, crayon pour modifier et suppression. Les petites images et les descriptions sont enregistrées localement par date, séparément des calories du catalogue. Pas de valeur nutritionnelle fictive ni d’envoi de photo. Les connexions et les anciennes entrées restent disponibles. Le paquet de test NutritionCoach Photo est séparé de l’app existante et du premier APK de test.

## Variante personnelle « NutritionCoach API Test »

Cette APK isolée n'écrase ni l'application habituelle ni NutritionCoach Photo.
Elle charge uniquement l'interface embarquée : pas de mise à jour web sur cet
essai. La compilation preview habituelle ne permet aucun appel à OpenAI.
Le bouton **Analyser** envoie uniquement la photo recompressée et/ou la
description du brouillon à OpenAI, sans profil, poids, horaire, journal ni pas.
Pas d'appel automatique, pas de relance automatique, 10 tentatives par jour
au maximum dans cette installation. L'estimation n'est ni enregistrée ni
décomptée dans le journal.

Utiliser uniquement une clé de projet dédiée à ce test personnel, aux
permissions limitées à Responses. La clé saisie est chiffrée par Android
Keystore, n'est pas embarquée dans l'APK et n'est jamais transmise au JavaScript.
Le client interroge l'URL OpenAI fixe en HTTPS, sans suivre de redirection.
Cette variante ne doit pas servir à distribuer une clé OpenAI ni comme
architecture de production : utiliser le service côté serveur pour cela.
L'appel réel utilise les crédits API du projet. Aucun appel réel n'est lancé
par les tests automatisés.

## Variante « NutritionCoach Repas Test »

Cette APK de test est distincte des essais précédents et de l'application
habituelle. Après activation locale d'une clé de projet, une nouvelle photo
ou une description libre stable pendant trois secondes entraîne une seule
analyse automatique par brouillon. Le bouton Analyser permet de relancer.
Aucun appel n'est refait pour corriger une portion ou compléter une valeur.

Le résultat regroupe les aliments par catégorie. Il affiche des estimations
d'énergie, de protéines, de glucides, de lipides et de fibres, ainsi que sucres,
saturés et sel. Un blanc reste inconnu ; les agrégats partiels sont signalés.
Les données proviennent du modèle, pas d'une correspondance vérifiée avec
une fiche officielle. L'utilisateur peut éditer, ajouter ou supprimer une
ligne. Après enregistrement, seules les calories connues sont ajoutées au
total quotidien et les macros affichées ne couvrent que les repas détaillés.

La sauvegarde portable via le sélecteur Android ne contient que le profil et
l'objectif, pas de clé, de repas, de photos ni d'historique des pesées. Choix
entre fichier local et fournisseur installé, par exemple Google Drive. Aucune
connexion Google dans l'app et aucune synchronisation automatique.
