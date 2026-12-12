---
title: Le message « Échec du renouvellement » se répète à l’intervalle choisi
lead: Dans un flux d’abonnement, vous définissez désormais à quelle fréquence le message « Échec du renouvellement » repart, séparément pour l’e-mail et la lettre. Les lettres concernant un renouvellement échoué partent maintenant une fois par facture, sauf réglage contraire.
---

Lorsque le prélèvement automatique d’un renouvellement échoue, il est retenté chaque nuit. Jusqu’ici, le message « Échec du renouvellement » partait après chaque tentative échouée.

À l’étape « Échec du renouvellement » d’un flux, vous choisissez maintenant, pour chaque canal de distribution, entre « Une seule fois » et « Répéter tous les … jours ».

- **E-mail** : rien ne change, chaque jour, jusqu’à ce que vous le modifiiez.
- **Lettre** : elle part désormais une fois par facture. Indiquez un nombre de jours à l’étape si elle doit être répétée.

Le prélèvement lui-même reste tenté chaque nuit.

L’étape indique aussi qui elle peut atteindre. Le message ne part que pour les moyens de paiement dont le prestataire de paiement a activé « Paiements hors session » (Intégrations). Pour tous les autres moyens de paiement, une facture par exemple, rien n’est prélevé automatiquement et le message n’est jamais envoyé. Un flux sans un tel moyen de paiement affiche un avertissement ; un flux avec les deux types les énumère.
