# LoveApp

Un espace privé pour Mathéo et Léna : agenda partagé, souvenirs photo/vidéo, liste de films, notes façon petit réseau social, musique du moment et appels vidéo.

## Démarrer le site

Prérequis : Node.js 20 ou plus récent.

```powershell
npm install
npm run dev
```

La commande démarre aussi le serveur API et les événements temps réel en arrière-plan. Sans certificat local, le site s'ouvre sur `http://localhost:5173`. Pour utiliser la caméra et le micro depuis un téléphone sur le même Wi-Fi, configure HTTPS local une seule fois :

1. Installe [mkcert](https://github.com/FiloSottile/mkcert) sur le PC, puis ouvre PowerShell dans le dossier du projet.
2. Crée et fais approuver l'autorité locale sur le PC, puis génère le certificat pour l'adresse Wi-Fi du PC :

   ```powershell
   mkcert -install
   New-Item -ItemType Directory -Force server\local-https
   mkcert -cert-file server\local-https\cert.pem -key-file server\local-https\key.pem localhost 127.0.0.1 10.156.69.109
   ```

   Remplace `10.156.69.109` si l'adresse IPv4 Wi-Fi du PC a changé (`ipconfig`). Les certificats et clés restent locaux et sont exclus de Git.
3. Pour que le téléphone fasse confiance au certificat, copie **uniquement** `%LOCALAPPDATA%\mkcert\rootCA.pem` sur le téléphone (par câble USB, par exemple), puis installe-le comme certificat d'autorité de certification dans les réglages Android (Sécurité et confidentialité → Plus de paramètres de sécurité → Chiffrement et identifiants → Installer un certificat → Certificat CA; le libellé peut varier). N'envoie jamais `rootCA-key.pem` : cette clé privée permettrait d'émettre des certificats de confiance.
4. Relance `npm run dev`, puis ouvre `https://10.156.69.109:5173` sur le téléphone connecté au même Wi-Fi. Le certificat est automatiquement chargé par Vite lorsqu'il est présent. Autorise Node.js uniquement sur un réseau privé de confiance; ne l'autorise pas sur un Wi-Fi public. Le Wi-Fi détecté sur ce PC est actuellement classé « Public » : utilise un réseau privé de confiance pour connecter le téléphone. Certains Wi-Fi isolent les appareils entre eux et ne permettent pas cette connexion.

Cette configuration ne publie pas LoveApp sur Internet. Les deux appareils doivent rester sur le même réseau local. Le téléphone doit faire confiance à l'autorité mkcert; cette étape manuelle est requise par Android.

En production, `npm run start` construit le site puis lance le serveur web/API sur `http://localhost:3001`. Le serveur sert le site et l’API depuis la même adresse.

## Comptes de départ

Deux comptes sont créés au premier démarrage :

| Identifiant | Nom affiché | Mot de passe provisoire |
|---|---|---|
| `matheo` ou `Mathéo` | Mathéo | `Love2026!` |
| `lena` ou `Léna` | Léna | `Love2026!` |

Le changement du mot de passe provisoire est obligatoire avant d’accéder aux données. Le mot de passe choisi est enregistré sous forme de dérivé scrypt salé dans `server/data/loveapp.json`, jamais en clair. Les comptes ne sont initialisés qu’à la première création de ce fichier.

Pour choisir un autre mot de passe provisoire avant le premier démarrage, définissez la variable d’environnement `LOVEAPP_INITIAL_PASSWORD`. Le fichier JSON contient les comptes et les données partagées; il est exclu de Git. Faites-en une copie de sauvegarde pour conserver votre espace.

Les images et vidéos téléversées (50 Mo maximum par fichier) sont conservées dans `server/uploads/`. Les notes, dates, films et préférences musicales sont sauvegardés dans le fichier JSON. Les sessions restent actives jusqu’à la déconnexion ou au redémarrage du serveur.

## Fonctionnalités

### Connexion et espace partagé

- Écran de connexion pour Mathéo et Léna; les identifiants acceptent aussi les accents.
- Premier mot de passe temporaire identique pour les deux comptes et remplacement obligatoire à la première connexion.
- Sessions HTTP-only; les routes privées et les fichiers média sont accessibles après connexion.
- Une seule base de données commune : les ajouts faits par l’un apparaissent sur le compte de l’autre.

### Dates, agenda et messages

- Créer des rendez-vous avec un titre, une date/heure et des détails.
- Consulter les prochaines dates et leur calendrier dans LoveApp.
- Écrire plusieurs petits messages associés à chaque date; le nom de l’auteur est conservé.
- Relier un souvenir photo/vidéo à un rendez-vous.

### Galerie privée

- Téléverser des photos ou vidéos et ajouter une légende.
- Parcourir la galerie et lire les vidéos dans le site.
- Associer les médias à une date et supprimer un souvenir.
- Le tableau de bord peut afficher un souvenir récent ou en choisir un au hasard.

### Galerie secrète protégée par PIN

- Une deuxième galerie séparée, accessible depuis **Galerie secrète** dans la navigation.
- Chaque ouverture demande le PIN à quatre chiffres `0607`.
- Le PIN est contrôlé par le serveur; une autorisation `HttpOnly` distincte donne accès aux médias et à la liste pendant 30 minutes maximum.
- Une tentative invalide ne déverrouille rien; cinq erreurs consécutives limitent les nouveaux essais pendant 15 minutes. Le bouton **Verrouiller**, la déconnexion et le redémarrage du serveur terminent aussi l’accès.
- Ses médias sont enregistrés séparément dans `server/data/private-uploads/` et ses informations dans `privateGallery` du JSON. Ils ne sont jamais renvoyés par l’API de la galerie normale ni par le tableau de bord.
- Le PIN peut être changé avant de lancer le serveur en définissant `LOVEAPP_GALLERY_PIN` sur une nouvelle valeur de quatre chiffres. La valeur par défaut demandée est `0607`.

Le code PIN est une protection d’accès adaptée à un espace personnel, pas un coffre-fort contre quelqu’un qui a accès au serveur, à ses fichiers ou à votre appareil déverrouillé. Gardez le serveur et son fichier JSON privés; utilisez HTTPS hors de votre réseau local.

### Films — liste, visionnage et historique

1. **Construire votre liste commune** : ajouter le titre d’un film, d’un documentaire ou d’une série, et facultativement son adresse vidéo directe.
2. **Suivre la progression à deux** : choisir `À voir`, `En cours` ou `Vu`. Les films terminés rejoignent l’historique avec leur date de visionnage; ils peuvent être remis dans la liste.
3. **Préparer une séance** : démarrer une vidéo depuis la liste ou coller son lien dans la salle de cinéma. Il faut une URL directe vers un fichier vidéo MP4/WebM que les deux personnes ont le droit de consulter. Le navigateur doit pouvoir lire la vidéo et les deux appareils doivent pouvoir accéder au même lien.
4. **Regarder de façon synchronisée** : les événements temps réel partagent le lien, la lecture, la pause et la position courante entre les deux appareils. Les commandes du lecteur restent disponibles sur chacun.
5. **Se parler pendant le film** : l’appel audio/vidéo LoveApp est indépendant du lecteur; chacun peut activer sa caméra et son micro et regarder la vidéo en même temps.

Les services de vidéo à la demande (Netflix, Disney+, etc.), les pages web de plateformes et les vidéos protégées par DRM ne peuvent pas être intégrés ou copiés dans ce lecteur. Utilisez les fonctions officielles de visionnage à deux de ces services, ou un fichier/lien direct légalement accessible par vous deux. Le navigateur ne télécharge pas le film sur le serveur LoveApp.

### Notes, musique et appel vidéo

- Publier des notes privées, aimer une note et commenter les messages.
- Partager le titre et l’artiste de la musique écoutée, ainsi qu’un statut d’écoute en cours.
- Voir si le partenaire est connecté en direct.
- Appeler l’autre en audio/vidéo avec WebRTC, accepter ou refuser un appel entrant, et raccrocher.
- L’appel utilise la caméra et le micro du navigateur; leur autorisation est demandée par l’appareil.
- Sur téléphone, la vidéo demande une qualité modérée (480p, jusqu’à 24 images/s) pour limiter la charge et la bande passante. LoveApp tente de garder l’écran allumé pendant l’appel quand le navigateur le permet, et relance la connexion WebRTC après une courte coupure réseau ou une reconnexion du serveur.
- En cas d’échec, LoveApp signale si la permission caméra/micro, l’acceptation ou la connexion réseau bloque l’appel. Si l’appel n’est pas décroché, l’attente expire après 45 secondes.

## Application Android

Le projet Android séparé se trouve dans `..\loveapp-mobile`. L’app charge le site à l’adresse saisie au premier lancement. Utilise `https://<IP-du-PC>:5173` après avoir créé le certificat local et installé l'autorité `rootCA.pem` sur le téléphone. La configuration réseau Android autorise les certificats installés par l'utilisateur dans WebView, en plus des autorités système; Android demandera aussi les permissions caméra et microphone. `http://localhost` est accepté pour un essai sur le même ordinateur; `http://<IP-du-PC>:5173` sur un autre appareil ne l’est pas. Aucun domaine ou serveur payant n'est nécessaire sur le réseau local.

## Installation sur iPhone (PWA)

LoveApp peut être ajoutée à l’écran d’accueil depuis Safari, sans App Store ni compte Apple Developer. Le site doit être publié en HTTPS avec son backend accessible sur la même origine. `npm run start` sert le build et l’API en HTTP sur le serveur; en production, place-le derrière un proxy ou hébergement qui termine TLS et transmet `X-Forwarded-Proto: https`. Pour un autre hébergement, publie le contenu de `dist` et conserve le proxy HTTPS `/api` et `/socket.io` vers le serveur LoveApp.

Sur l’iPhone, ouvre l’adresse HTTPS de LoveApp dans Safari, touche **Partager**, puis **Ajouter à l’écran d’accueil** et confirme avec **Ajouter**. L’icône LoveApp apparaît alors sur l’écran d’accueil et son lancement ouvre le site en mode autonome.

Le service worker accompagne l’installation et applique immédiatement ses mises à jour, sans intercepter les requêtes ni mettre en cache le site, les sessions, les API ou les médias privés. LoveApp reste donc en ligne et continue d’utiliser le même serveur et les mêmes comptes; aucune fonctionnalité hors connexion n’est simulée.

## Limites et déploiement

- Les comptes et le contenu sont stockés dans un JSON local : c’est pratique pour un espace privé sur un serveur unique, mais il faut sauvegarder le fichier et le dossier des médias.
- Le serveur doit rester lancé pour que les deux appareils se voient et synchronisent leurs films. Les deux personnes doivent se connecter au même serveur LoveApp.
- STUN est activé par défaut. LoveApp tente de rétablir automatiquement l’appel après une coupure, mais cela ne peut pas contourner les règles réseau : certains réseaux mobiles, VPN, pare-feux ou routeurs exigent un relais TURN. Dans ce cas, configurez un serveur TURN joignable par les deux téléphones, via HTTPS. Avant le démarrage du serveur, définissez `LOVEAPP_TURN_SERVERS` sur un tableau JSON de serveurs TURN, par exemple `[{"urls":"turn:turn.example.net:3478","username":"loveapp","credential":"mot-de-passe-turn"}]`. Utilisez vos propres identifiants TURN; ne les publiez pas et ne les mettez pas dans le dépôt. La configuration est fournie au navigateur uniquement après connexion. L’HTTPS local et STUN seuls ne garantissent pas les appels entre réseaux différents; un serveur TURN distant peut entraîner des frais.
- Le serveur de développement Vite est prévu pour le réseau local de confiance. Le HTTPS configuré avec mkcert n'est valable que pour les appareils qui font confiance à cette autorité et ne rend pas le site accessible hors du réseau local. Pour exposer LoveApp sur Internet, il faut une configuration de production et un service HTTPS public.

## Vérification

```powershell
npm test
npm run build
npm run lint
```
