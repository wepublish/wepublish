---
title: Codes de connexion personnels, par média et sans l’espace réservé du lien
lead: Les codes de connexion personnels pour les courriers et les e-mails sont désormais activés par média par We.Publish, et l’espace réservé du lien de connexion prêt à l’emploi disparaît. Utilisez à la place l’espace réservé du code de connexion.
---

**Si votre média n’utilise pas les codes de connexion personnels**, rien ne change dans vos envois. Les paramètres des codes de connexion sous **Paramètres → Connexion** et les espaces réservés correspondants dans les modèles de message ne sont plus affichés. Contactez We.Publish si vous souhaitez utiliser les codes de connexion.

**Si votre média utilise les codes de connexion personnels :**

- L’espace réservé `{{purl}}` n’existe plus. Un modèle ou un document joint qui le contient encore envoie un vide à sa place. Remplacez-le par l’adresse de votre site suivie de `/code/{{purlCode}}`, par exemple `www.example.ch/code/{{purlCode}}`. Les espaces réservés `{{purlCode}}` et `{{purlQr}}` fonctionnent comme avant.
- Un envoi manuel vous avertit lorsqu’un modèle contient encore `{{purl}}`. Les messages automatiques ne sont pas vérifiés ; veuillez contrôler leurs modèles vous-même.
- L’aperçu et l’e-mail de test d’un modèle affichent désormais un code d’exemple dont le code QR mène à votre propre site. Tant que les codes de connexion sont désactivés dans les paramètres, les deux restent vides dans l’aperçu, comme dans le message.
- Sur la page d’une personne, un code de connexion nouvellement émis est affiché uniquement sous forme de code, sans lien.
