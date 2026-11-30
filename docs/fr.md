# Umbrel

Surveillez votre serveur domestique [Umbrel](https://umbrel.com) depuis Gladys, et démarrez ou arrêtez ses apps. Gladys dialogue directement avec umbrelOS sur votre réseau local : pas de cloud, pas de compte supplémentaire.

## Ce que vous obtenez

- **Un appareil « Umbrel »** : en ligne / hors ligne, charge et température du processeur, mémoire et stockage utilisés (en % et en Go), stockage libre, durée de fonctionnement, version d'umbrelOS, mise à jour disponible, nombre d'apps démarrées.
- **Un appareil par app installée** (Nextcloud, Bitcoin Node, Jellyfin…) : un interrupteur marche/arrêt qui démarre et arrête l'app, et le processeur et la mémoire qu'elle utilise.
- **Des déclencheurs, des actions de scène et un widget de tableau de bord** (voir plus bas).

Nécessite umbrelOS 1.0 ou plus récent (Umbrel Home, Umbrel Pro, Raspberry Pi ou tout ordinateur sous umbrelOS).

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Umbrel** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** de l'intégration :

- **Adresse de l'Umbrel** : l'adresse IP de votre Umbrel, par exemple `192.168.1.20`. Vous la trouvez dans votre box, ou dans les **Paramètres** d'umbrelOS. Un nom d'hôte ou une URL complète (`http://192.168.1.20:80`) fonctionnent aussi. **`umbrel.local` ne fonctionne pas** : ce nom mDNS ne peut pas être résolu depuis le conteneur de l'intégration. Donnez une IP fixe à votre Umbrel dans votre box pour qu'elle ne change pas.
- **Mot de passe umbrelOS** : le mot de passe du compte propriétaire, celui saisi sur la page de connexion d'umbrelOS. Il reste dans Gladys et n'est envoyé qu'à votre Umbrel.
- **Intervalle de rafraîchissement** : la fréquence de lecture de l'Umbrel, 60 secondes par défaut (30 secondes minimum).

Enregistrez, puis cliquez sur **Tester la connexion** : le message indique la version d'umbrelOS et le nombre d'apps installées. Ouvrez enfin l'onglet **Découverte** et ajoutez les appareils voulus.

La **double authentification** doit être désactivée dans les **Paramètres** d'umbrelOS : un code 2FA change toutes les 30 secondes, Gladys ne peut pas le saisir à votre place.

Après un mot de passe refusé, l'intégration arrête d'essayer (umbrelOS bloque le compte après trop de tentatives) : corrigez le mot de passe et enregistrez, ou cliquez sur **Tester la connexion**.

## Scènes et tableaux de bord

### Déclencheurs

- **Umbrel en ligne ou hors ligne** : l'Umbrel ne répond plus sur le réseau (après deux lectures ratées de suite), ou répond de nouveau. Filtre : l'état. Variable : `status` (`online` / `offline`).
- **App Umbrel démarrée ou arrêtée** : une app a démarré ou s'est arrêtée hors de Gladys (depuis umbrelOS, après un plantage ou une mise à jour). Filtres : l'app, le nouvel état. Variables : `app_name`, `app_id`, `state` (`running` / `stopped`).
- **Mise à jour umbrelOS disponible** : une nouvelle version d'umbrelOS est disponible. Émis une fois par version, vérifié toutes les 6 heures. Variables : `version`, `current_version`.

Pour éviter les boucles de scènes, ce que Gladys demande elle-même (démarrer une app avec l'interrupteur ou une scène, redémarrer l'Umbrel) n'émet pas ces déclencheurs.

### Actions

- **Démarrer / Arrêter / Redémarrer une app Umbrel** : choisissez l'app. Sortie : `state`, l'état de l'app après l'action.
- **Lire l'Umbrel maintenant** : sorties `online`, `cpu_usage`, `cpu_temperature`, `memory_usage`, `storage_usage` (en %), `running_apps`, `update_available`, pour les actions suivantes de la scène (par exemple « si le stockage dépasse 90 %, envoie-moi un message »).
- **Redémarrer l'Umbrel** / **Éteindre l'Umbrel** : par exemple pour éteindre proprement l'Umbrel quand votre onduleur signale une coupure de courant.

### Widget de tableau de bord

Le widget **Umbrel** affiche des jauges processeur, mémoire et stockage, la température du processeur, les apps installées avec leur état, la connexion, la version d'umbrelOS, l'état des mises à jour et la durée de fonctionnement. Son bouton **Actualiser** lit l'Umbrel immédiatement.

## Aide

Une question ou un problème ? Demandez sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-umbrel/issues).
