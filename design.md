# Fuel Stock Manager — direction visuelle

ERP francophone inspiré du logo fourni : bleu marine `#0b2249`, bleu actif `#1b56d7`, accent chaleureux orange `#f5a638`, gris bleuté de fond `#f3f6fb`, surfaces blanches, séparations `#e4eaf2`. États : rouge critique, ambre faible, vert normal. Contraste accessible et unités explicites.

Manrope pour la titraille et DM Sans pour l'interface ; chiffres tabulaires. Bureau : navigation blanche fixe de 248 px, en-tête compact et contenu sur grille. Grande carte de stock marine avec jauge linéaire et arcs de compteur à droite, suivie d'une alerte contextualisée puis d'indicateurs blancs. Graphique et synthèse financière en deux colonnes, opérations sous la ligne de flottaison. Rythme de 8 px, radius 12–16 px, contours fins et ombres discrètes.

Les vues de registre gardent les mêmes marges et composants : bouton bleu primaire, contrôles blancs, filtres et listes lisibles, écrans vides explicites. Les formulaires s'ouvrent dans une boîte modale avec fermeture au clavier. Mobile : panneau de navigation rabattable, cartes empilées, tables à défilement. L’espace de gestion ne s’affiche qu’après connexion. L'installation passe par le navigateur.

Connexion : écran dédié sans navigation ni aperçu du stock. Carte blanche et formulaire à droite, panneau marine à gauche avec motif de jauge et identité du produit ; sur mobile, le panneau se replie en bandeau. L’activation ADMIN reprend la même page et le même formulaire d’accès.

Navigation par profil : Paramètres et Journal d’audit sont réservés aux administrateurs et absents des menus des autres profils. La rubrique Recharges reste consultable par le lecteur et le responsable recharge, mais est masquée pour l’opérateur. Les accès directs aux pages non autorisées renvoient au tableau de bord. L’opérateur saisit les sorties et peut préparer une demande de recharge, mais ne peut pas enregistrer une recharge.

Le profil « Responsable recharge », attribué par un administrateur dans Paramètres → Utilisateurs, peut enregistrer les recharges sans pouvoir saisir ni importer les sorties. Le brouillon de demande contient un lien vers le formulaire de recharge, accessible après connexion aux seuls administrateurs et responsables recharge. Le lien ne contient ni identifiant ni autorisation et ne déclenche aucune opération à lui seul.

Chez l’administrateur, Paramètres regroupe deux vues : « Carte carburant » et « Utilisateurs ». Le registre des sorties est intitulé « Transactions », sans changement des mouvements ni du format d’import.

Animation : révélation progressive du tableau de bord, jauge liée au stock réel et la grande goutte se détache entièrement, percute la surface puis se reforme (pause disponible). Les cartes filtrent la liste récente ; la courbe peut être explorée au survol, au toucher et au clavier. Les animations respectent la préférence de mouvement réduit.

Le tableau de bord actualise ses données toutes les 10 secondes tant que l’onglet est visible. Après une actualisation réussie, une impulsion souligne les valeurs réelles et un reflet parcourt la courbe, sans déplacer la sélection. Le bouton de pause et la préférence de mouvement réduit ne suspendent pas les mises à jour des données.

Transactions : ATC obligatoire pour la livraison de ciment seulement. Pour les autres motifs, la référence est facultative et le serveur la génère si elle manque ; l’aperçu Excel indique les références qui seront attribuées.

Import Excel : réservé aux administrateurs. Les opérateurs gardent la saisie manuelle. Les ATC ou références déjà actifs sont ignorés sans écraser les opérations ; dans le fichier, seule la première ligne valide par référence est retenue. L’aperçu compte séparément les nouvelles lignes et les doublons, et ne calcule le volume et le montant que pour les nouvelles lignes.

Reçus de station : registre privé visible par tous les profils connectés. Liste blanche sous l’en-tête du module, recherche par fichier, date, référence ou véhicule, opérations associées lisibles sous chaque nom. Aperçu et téléchargement distincts. L’administrateur seul importe un PDF, JPEG ou PNG et associe un fichier à une ou plusieurs opérations existantes dans un formulaire modal. Les sélections restent visibles en filtrant. Les pièces jointes ne modifient aucun mouvement ni le stock.

Journal d’audit : événements les plus récents d’abord, regroupés par jour. Dans le registre, les badges séparent les mouvements, imports, paramètres et comptes ; l’action, la référence, l’auteur et un résumé métier restent visibles sans ouvrir la fiche. Recherche et filtre par catégorie. La fiche remplace les données techniques par des champs en français, des valeurs en litres et FCFA et une comparaison « Avant / Après » limitée aux champs modifiés. Les événements de création affichent directement les valeurs enregistrées. Sur mobile, les événements s’affichent en liste, sans défilement horizontal.

Dans l’import d’un reçu, le bouton de sélection groupée se place à droite du compteur. Il agit sur tous les résultats des filtres actifs (y compris ceux sous « Afficher plus »), sans modifier les sélections hors filtre. Les opérations déjà justifiées sont exclues du sélecteur et les nouveaux rattachements en double sont refusés côté serveur. Les anciennes pièces restent consultables.

Assistant : une bulle bleue « Assistant » en bas à droite, uniquement dans l’espace connecté. Panneau compact à en-tête marine, conversations en français, questions rapides et champ de saisie ; l’état de chargement et le mode guidé sont explicites. Le panneau reste utilisable sur mobile et se ferme au clavier sans perdre la conversation en cours. La session ne conserve pas la conversation après déconnexion.

Correction d’un import de reçu : action rouge « Supprimer » visible seulement pour l’administrateur, avec confirmation, nom du fichier, nombre d’opérations et motif. Le retrait libère les opérations sans modifier les transactions ni le stock ; le journal garde la trace du retrait. Un échec de suppression du fichier dans le stockage est signalé séparément du retrait du registre.

Utilisateurs : la fenêtre « Modifier le compte » affiche l’identifiant actuel dans un champ éditable, avec une note sur la reconnexion. Le compte principal ADMIN reste protégé. Un changement d’identifiant est visible avant/après dans le journal, sans changer le mot de passe ni réécrire l’historique.

Après import Excel ou saisie manuelle, la fiche d’une transaction est en lecture seule pour les profils non administrateurs. Seul l’administrateur voit les actions de modification et d’annulation ; l’API applique la même restriction. Les autres profils gardent l’accès à la fiche et aux justificatifs.

Chaque recharge ouvre un nouveau cycle de stock, sans report du reliquat. Les cumuls restent calculés depuis l’origine ; la jauge mesure le reste de la dernière recharge. Dans Recharges et dans les exports, les colonnes distinguent stock et valeur avant recharge, quantité et montant crédités, puis stock après recharge. L’historique est recalculé dans l’ordre des dates d’opération, puis de saisie ; la valeur historique avant recharge utilise le prix enregistré pour cette recharge. Le formulaire affiche une référence de base en lecture seule, générée d’après la date (`RECHJJ-MM-AA`), avec suffixe à l’enregistrement si nécessaire. Les sorties datées et les corrections sont contrôlées dans le cycle concerné.

Gestion des accès : la liste des utilisateurs conserve sa présentation. Un module dédié ouvre la fiche sur l’onglet « Autorisations » : cases regroupées par domaine, profil indiqué comme modèle initial, verrou explicite sur le droit protégé du compte ADMIN. Dans les registres, une pastille ambre distingue les mouvements « En attente » ; la fiche porte le bouton Valider, séparé de Modifier et Annuler. Ces règles remplacent les anciens accès réservés par rôle ; les profils restent des modèles initiaux.
