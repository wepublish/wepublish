---
title: Webhooks melden anderen Systemen, was hier geschieht
lead: Ein Webhook sendet eine signierte Meldung an ein anderes System, wenn ein Artikel oder eine Seite publiziert wird, sich jemand registriert oder ein Abo erstellt, bezahlt oder gekündigt wird. Webhooks werden pro Medium eingeschaltet.
---

Webhooks werden pro Medium eingeschaltet; melden Sie sich bei We.Publish, wenn
Sie sie nutzen möchten. Danach finden Sie sie unter **Einstellungen →
Webhooks**, sofern Ihre Rolle Webhooks verwalten darf.

- **Richten Sie einen Webhook ein** mit der Adresse des empfangenden Systems
  und den Ereignissen, die es erhalten soll. Sie sehen einmalig einen
  Signaturschlüssel: Der Empfänger braucht ihn, um zu prüfen, dass eine Meldung
  wirklich von Ihnen stammt.
- **Ein Webhook sendet in Ihrem Namen.** Er erhält nur Ereignisse, deren Daten
  Sie selbst lesen dürfen, und wird pausiert, wenn Sie diese Berechtigung
  verlieren.
- **Meldungen enthalten IDs, keine Personendaten.** Name und E-Mail-Adresse
  lassen sich pro Webhook einschalten. Sie verlassen dann dieses System;
  regeln Sie das vertraglich mit dem Betreiber des empfangenden Systems.
- **Nichts geht stillschweigend verloren.** Jede Meldung wird einmal
  gesendet. Unter **Zustellungen** sehen Sie jede Meldung mit der Antwort des
  Empfängers und können sie erneut senden, wenn der Empfänger sie nicht
  angenommen hat.
- **Ereignisse** zeigt alles, was ein Webhook melden kann, mit einem Beispiel.
- Sie können einen Webhook pausieren, ein Testereignis senden und den
  Signaturschlüssel ersetzen; der alte bleibt 24 Stunden gültig.
- **Sie erhalten eine E-Mail, wenn ein Webhook nicht mehr sendet**, weil er
  pausiert oder abgeschaltet wurde. Pro Webhook können Sie wählen, wer sie
  zusätzlich erhalten soll.
