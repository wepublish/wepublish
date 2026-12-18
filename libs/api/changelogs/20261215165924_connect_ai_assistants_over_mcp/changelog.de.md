---
title: KI-Assistenten wie Open WebUI und Claude verbinden
lead: Unter Einstellungen → «MCP-Clients» können Admins KI-Assistenten mit dieser Instanz verbinden lassen. Alle melden sich mit dem eigenen Konto an, und der Assistent sieht nur, was diese Person auch im Editor sehen darf.
---

- **Aus, bis es eingeschaltet wird.** We.Publish schaltet MCP pro Instanz ein; bis dahin zeigt die Seite, dass es aus ist. Melde dich beim Support, wenn du es nutzen möchtest.
- **Client anlegen** mit einem Namen und der Redirect-URI, die der Assistent vorgibt. Die Seite zeigt danach die Client-ID, das Secret (nur einmal) und die MCP-URL, die du im Assistenten einträgst. Wird ein Client widerrufen, enden alle seine Verbindungen sofort.
- **Anmelden und zustimmen.** Beim ersten Mal öffnet der Assistent den Editor: Du meldest dich an, siehst, welche Anwendung welche Rechte auf welcher Instanz möchte, und lässt zu oder lehnst ab. Verbinden kann nur, wer sich im Editor anmelden darf. Eine Verbindung endet nach 30 Tagen, oder früher, wenn das Passwort geändert, die Zwei-Faktor-Anmeldung zurückgesetzt oder das Konto deaktiviert wird.
- **Lesen, und ändern nur wo eingeschaltet.** Ein Assistent kann lesen. Daten ändern ist ein eigener Schalter pro Instanz; erst dann führt die Zustimmungsseite «Daten ändern» auf.
- **Nie herausgegeben:** Passwörter, Schlüssel, Tokens und die Zugangsdaten von Zahlungs-, Mail- und anderen Anbietern.
- **Audit-Log:** Jede Änderung auf diesem Weg erscheint als «Person via MCP «Client»».
- Für die Verwaltung der Clients braucht es die neue Berechtigung `CAN_MANAGE_MCP_CLIENTS`; die Admin-Rolle hat sie.
