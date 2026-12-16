---
title: Connecter des assistants IA comme Open WebUI et Claude
lead: Sous Paramètres → « Clients MCP », les admins peuvent permettre à des assistants IA de se connecter à cette instance. Chaque personne se connecte avec son propre compte, et l’assistant peut faire au maximum ce qu’elle peut faire dans l’éditeur.
---

- **Activé par défaut, en lecture seule.** Pour désactiver MCP sur votre instance, contactez le support.
- **Ajouter un client** avec un nom, l’URI de redirection indiquée par l’assistant et le niveau autorisé au maximum. La page affiche ensuite l’ID client, le secret (une seule fois) et l’URL MCP à saisir dans l’assistant. Révoquer un client met fin à toutes ses connexions à la fois.
- **Connexion et consentement.** À la première utilisation, l’assistant ouvre l’éditeur : vous vous connectez, vous voyez quelle application souhaite se connecter à quelle instance, vous choisissez ce qu’elle peut faire, vous acceptez les risques, puis vous autorisez ou refusez. Seules les personnes autorisées à se connecter à l’éditeur peuvent se connecter. Une connexion prend fin après 30 jours, ou plus tôt si le mot de passe est changé, la connexion à deux facteurs réinitialisée ou le compte désactivé.
- **Trois niveaux, dans la limite du client.** « Lecture seule » est le niveau par défaut. « Écriture (restreinte) » permet aussi de modifier, publier et supprimer ; seules les fonctions les plus dangereuses sont bloquées, ce qui ne garantit pas l’absence de dégâts. « Écriture (dangereuse) » ne bloque rien : l’assistant peut faire tout ce que vous pouvez faire, y compris pour les comptes, les rôles et les clés d’accès.
- **Non transmis,** sauf si vous choisissez « Écriture (dangereuse) » : clés, tokens et identifiants des prestataires de paiement, d’e-mail et autres.
- **Journal d’audit :** chaque modification faite ainsi apparaît comme « personne via MCP « client » ».
- La gestion des clients nécessite la nouvelle autorisation `CAN_MANAGE_MCP_CLIENTS` ; le rôle admin l’a.
