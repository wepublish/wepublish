---
title: Espaces réservés d’adresse dans les modèles de message
lead: Les modèles de message peuvent désormais afficher l’adresse postale du destinataire, en un bloc ou ligne par ligne, dans les e-mails, les courriers et les documents Word joints.
---

Dans un modèle de message, la liste des espaces réservés contient un nouveau groupe **Adresse** :

- **Bloc d’adresse** (`{{user_address_block}}`) imprime toute l’adresse postale sur plusieurs lignes, comme un courrier l’imprime : nom ou entreprise, complément d’adresse, rue, case postale, NPA et localité, ainsi que le pays pour les adresses à l’étranger.
- **Lignes prêtes à l’emploi** : rue et numéro, complément d’adresse, case postale, NPA et localité.
- **Les champs individuels**, tels qu’ils sont saisis : entreprise, NPA, localité, pays et les deux lignes d’adresse avec leurs numéros.

Une case postale est reconnue lorsqu’une des deux lignes d’adresse la mentionne, par exemple « Postfach 12 » ou « Case postale 7 ». Elle a alors son propre espace réservé et ne fait plus partie du complément d’adresse.

Les espaces réservés fonctionnent dans tous les messages, y compris les messages automatiques. Pour un destinataire sans adresse, ils restent vides. L’aperçu avec des données d’exemple affiche une adresse d’exemple.
