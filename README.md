# Fuel Stock Manager

Application web en français pour les recharges d’une carte carburant et les consommations par véhicule. Elle utilise la base SQLite gérée du projet. Aucune recharge, consommation ni donnée d’exemple n’est préchargée.

## Premier accès

1. Ouvrir l’application : l’écran de connexion s’affiche automatiquement.
2. Saisir le code d’activation remis séparément et créer le mot de passe du compte **ADMIN** (12 caractères minimum). Le code est inutilisable après l’activation.
3. Vérifier **Paramètres** : prix initial de 715 FCFA/L, seuil critique de 5 000 L et destinataire facultatif pour les demandes de recharge.
4. Enregistrer une recharge avant de saisir ou d’importer des consommations. L’import accepte le modèle Excel avec une date par ligne ; l’aperçu recalcule les montants sans reprendre les formules du classeur.

Les lecteurs consultent et exportent les opérations. Les opérateurs peuvent aussi enregistrer des mouvements. Les administrateurs gèrent les comptes dans **Paramètres → Utilisateurs**, ainsi que les corrections et les annulations. Le module **Transactions** regroupe les sorties de carburant. Les corrections et annulations laissent une trace. Les montants historiques reposent sur le prix enregistré pour chaque mouvement ; le stock est valorisé au prix courant.

Le bouton **Demander une recharge** prépare un brouillon sans envoi automatique. **Installer l’application** utilise l’installation PWA du navigateur ; une connexion au serveur est nécessaire pour consulter et modifier le stock.

## Exploitation

- `bun run dev` : serveur web sur le port géré (`__ports.cjs`).
- `bun run build` et `bun run lint` : compilation et vérifications.
- `bun run db:migrate` : applique les migrations Drizzle à la base configurée par `DATABASE_URL`. Utiliser une base distincte pour les tests ou un nouvel environnement.
- Les secrets sont lus à partir du `.env` racine, notamment `BETTER_AUTH_SECRET` et `FUEL_SETUP_KEY` (code aléatoire de première activation, côté serveur uniquement). Ne pas les préfixer avec `VITE_` ni les partager avec les utilisateurs ordinaires.
