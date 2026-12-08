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
