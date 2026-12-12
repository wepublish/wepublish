---
title: Les webhooks signalent à d’autres systèmes ce qui se passe ici
lead: Un webhook envoie un message signé à un autre système lorsqu’un article ou une page est publié, qu’une personne s’inscrit ou qu’un abonnement est créé, payé ou résilié. Les webhooks s’activent par média.
---

Les webhooks s’activent par média ; adressez-vous à We.Publish si vous
souhaitez les utiliser. Vous les trouvez ensuite sous **Paramètres →
Webhooks**, si votre rôle peut gérer les webhooks.

- **Configurez un webhook** avec l’adresse du système destinataire et les
  événements qu’il doit recevoir. Une clé de signature vous est montrée une
  seule fois : le destinataire en a besoin pour vérifier qu’un message vient
  bien de vous.
- **Un webhook envoie en votre nom.** Il ne reçoit que les événements dont
  vous pouvez lire les données, et il est mis en pause si vous perdez cette
  autorisation.
- **Les messages contiennent des identifiants, pas de données personnelles.**
  Le nom et l’adresse e-mail s’activent par webhook. Ils quittent alors ce
  système ; assurez-vous qu’un contrat le prévoit avec la personne qui
  exploite le système destinataire.
- **Rien ne se perd en silence.** Chaque message est envoyé une fois. Sous
  **Envois**, vous voyez chaque message avec la réponse du destinataire et
  pouvez le renvoyer si le destinataire ne l’a pas accepté.
- **Événements** présente tout ce qu’un webhook peut signaler, avec un
  exemple.
- Vous pouvez mettre un webhook en pause, envoyer un événement de test et
  remplacer la clé de signature ; l’ancienne reste valable 24 heures.
- **Vous recevez un e-mail lorsqu’un webhook n’envoie plus rien**, parce
  qu’il a été mis en pause ou désactivé. Pour chaque webhook, vous pouvez
  choisir qui d’autre doit le recevoir.
