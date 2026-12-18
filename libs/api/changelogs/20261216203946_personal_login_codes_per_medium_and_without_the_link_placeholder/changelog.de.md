---
title: Persönliche Login-Codes, pro Medium und ohne Link-Platzhalter
lead: Persönliche Login-Codes für Briefe und E-Mails werden neu pro Medium von We.Publish freigeschaltet, und der Platzhalter für den fertigen Login-Link entfällt. Verwenden Sie stattdessen den Platzhalter für den Login-Code.
---

**Wenn Ihr Medium keine persönlichen Login-Codes verwendet**, ändert sich an Ihrem Versand nichts. Die Einstellungen zu den Login-Codes unter **Einstellungen → Login** und die Login-Code-Platzhalter in den Nachrichtenvorlagen werden nicht mehr angezeigt. Melden Sie sich bei We.Publish, wenn Sie Login-Codes verwenden möchten.

**Wenn Ihr Medium persönliche Login-Codes verwendet:**

- Den Platzhalter `{{purl}}` gibt es nicht mehr. Eine Vorlage oder ein angehängtes Dokument, das ihn noch enthält, verschickt an seiner Stelle eine leere Stelle. Ersetzen Sie ihn durch die Adresse Ihrer Website, gefolgt von `/code/{{purlCode}}`, zum Beispiel `www.example.ch/code/{{purlCode}}`. Die Platzhalter `{{purlCode}}` und `{{purlQr}}` funktionieren wie bisher.
- Ein manueller Versand warnt Sie, wenn eine Vorlage noch `{{purl}}` enthält. Automatische Nachrichten werden nicht geprüft; sehen Sie deren Vorlagen bitte selbst durch.
- Die Vorschau und die Testmail einer Vorlage zeigen neu einen Beispielcode, dessen QR-Code auf Ihre eigene Website führt. Solange Login-Codes in den Einstellungen ausgeschaltet sind, bleiben beide in der Vorschau leer, wie in der Nachricht selbst.
- Auf der Seite einer Person wird ein neu ausgestellter Login-Code nur noch als Code angezeigt, ohne Link.
