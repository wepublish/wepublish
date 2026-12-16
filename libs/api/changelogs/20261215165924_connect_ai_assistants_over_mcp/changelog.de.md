---
title: KI-Assistenten wie Open WebUI und Claude verbinden
lead: Unter Einstellungen → «MCP-Clients» können Admins KI-Assistenten mit dieser Instanz verbinden lassen. Alle melden sich mit dem eigenen Konto an, und der Assistent kann höchstens, was diese Person auch im Editor darf.
---

- **Standardmässig an, aber nur zum Lesen.** Wenn du MCP für deine Instanz ausschalten möchtest, melde dich beim Support.
- **Client anlegen** mit einem Namen, der Redirect-URI, die der Assistent vorgibt, und der Stufe, die höchstens erlaubt ist. Die Seite zeigt danach die Client-ID, das Secret (nur einmal) und die MCP-URL, die du im Assistenten einträgst. Wird ein Client widerrufen, enden alle seine Verbindungen sofort.
- **Anmelden und zustimmen.** Beim ersten Mal öffnet der Assistent den Editor: Du meldest dich an, siehst, welche Anwendung sich mit welcher Instanz verbinden möchte, wählst, was sie darf, bestätigst die Risiken und lässt zu oder lehnst ab. Verbinden kann nur, wer sich im Editor anmelden darf. Eine Verbindung endet nach 30 Tagen, oder früher, wenn das Passwort geändert, die Zwei-Faktor-Anmeldung zurückgesetzt oder das Konto deaktiviert wird.
- **Drei Stufen, höchstens bis zur Grenze des Clients.** «Nur lesen» ist der Standard. «Schreiben (eingeschränkt)» darf auch ändern, veröffentlichen und löschen; nur die gefährlichsten Funktionen sind gesperrt, was keine Garantie ist, dass nichts passiert. «Schreiben (gefährlich)» sperrt nichts: Der Assistent darf alles, was du darfst, auch bei Konten, Rollen und Zugangsschlüsseln.
- **Nicht herausgegeben,** ausser du wählst «Schreiben (gefährlich)»: Schlüssel, Tokens und die Zugangsdaten von Zahlungs-, E-Mail- und anderen Anbietern.
- **Audit-Log:** Jede Änderung auf diesem Weg erscheint als «Person via MCP «Client»».
- Für die Verwaltung der Clients braucht es die neue Berechtigung `CAN_MANAGE_MCP_CLIENTS`; die Admin-Rolle hat sie.
