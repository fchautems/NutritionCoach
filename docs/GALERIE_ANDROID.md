# Galerie Android : premier lot
Sur une fiche repas, l’icône paysage ouvre le sélecteur système de photos (Android 13+), sans ajouter la caméra aux choix. Si ce sélecteur n’est pas disponible, on utilise le sélecteur de documents filtré sur les images. Seule la photo explicitement sélectionnée est lue ; le JPEG d’aperçu est réduit et reste en mémoire. Ni analyse IA, ni création d’une entrée à zéro calorie, ni envoi réseau.
L’interface 15 embarque les contrôles de l’interface distribuée 14 et active la galerie seulement avec le nouveau pont. Le canal et les données existantes ne sont pas modifiés.

## Vérification sur le Pixel
1. Installer une APK signée avec le même certificat et dotée d’un code de version compatible. Ne pas désinstaller l’app existante pour faire ce test.
2. Ouvrir Journal → Midi, puis l’icône galerie : les photos doivent s’ouvrir directement.
3. Choisir une photo portrait, vérifier l’orientation de la miniature, puis rouvrir le sélecteur et annuler : l’aperçu précédent doit rester visible. Essayer « Retirer la photo » et vérifier que le journal n’a pas changé.
