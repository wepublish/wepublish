---
title: Connecter des assistants IA comme Open WebUI et Claude
lead: Sous Paramètres → « Clients MCP », les admins peuvent permettre à des assistants IA de se connecter à cette instance. Chaque personne se connecte avec son propre compte, et l’assistant ne voit que ce qu’elle peut voir dans l’éditeur.
---

- **Désactivé tant qu’il n’est pas activé.** We.Publish active MCP par instance ; d’ici là, la page indique qu’il est désactivé. Contacte le support si tu souhaites l’utiliser.
- **Ajouter un client** avec un nom et l’URI de redirection indiquée par l’assistant. La page affiche ensuite l’ID client, le secret (une seule fois) et l’URL MCP à saisir dans l’assistant. Révoquer un client met fin à toutes ses connexions à la fois.
- **Connexion et consentement.** À la première utilisation, l’assistant ouvre l’éditeur : tu te connectes, tu vois quelle application demande quels droits sur quelle instance, puis tu autorises ou refuses. Seules les personnes autorisées à se connecter à l’éditeur peuvent se connecter. Une connexion prend fin après 30 jours, ou plus tôt si le mot de passe est changé, la connexion à deux facteurs réinitialisée ou le compte désactivé.
- **Lire, et modifier seulement là où c’est activé.** Un assistant peut lire. Modifier des données est un réglage distinct par instance ; ce n’est qu’alors que la page de consentement indique « Modifier les données ».
- **Jamais transmis :** mots de passe, clés, tokens et identifiants des prestataires de paiement, d’e-mail et autres.
- **Journal d’audit :** chaque modification faite ainsi apparaît comme « personne via MCP « client » ».
- La gestion des clients nécessite la nouvelle autorisation `CAN_MANAGE_MCP_CLIENTS` ; le rôle admin l’a.
