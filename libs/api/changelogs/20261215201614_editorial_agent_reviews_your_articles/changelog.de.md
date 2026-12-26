---
title: Ein Redigier-Agent prüft Ihre Artikel
lead: Ein neuer Knopf im Artikel-Editor lässt eine KI den Artikel aus mehreren Blickwinkeln prüfen und markiert die Hinweise direkt an den Blöcken. Sie bestimmen, welcher KI-Dienst antwortet und worauf jeder Prüfer achtet.
---

- **Artikel prüfen:** Öffnen Sie einen Artikel und klicken Sie in der
  Kopfzeile auf **Redigieren**. Mehrere Sub-Agenten lesen den Artikel
  gleichzeitig und melden ihre Hinweise in einer Seitenleiste. Blöcke mit
  Hinweisen erhalten einen farbigen Balken und eine Marke; ein Klick auf die
  Marke zeigt die Hinweise zu diesem Block. Haken Sie **Erledigt** an, sobald
  Sie einen Hinweis bearbeitet haben; er verschwindet dann. **Erledigte
  anzeigen** im Filter holt ihn zurück.
- **Rückmeldung auf einen Blick:** Zuoberst in der Seitenleiste steht eine
  Rückmeldung an die Autor:in in höchstens vier Sätzen. Jeder Hinweis ist nach
  Relevanz von 0 bis 100 % bewertet, die wichtigsten stehen zuoberst.
  Zu Beginn sehen Sie nur etwa die relevantere Hälfte; mit dem Regler zeigen
  Sie mehr oder weniger an, oder Sie wählen im Filter einzelne Sub-Agenten. Die
  Markierungen im Text folgen dem Filter.
- **Direkt zur Stelle:** Klicken Sie auf einen Hinweis (oder auf **Im Text
  zeigen**), und der Editor springt zur zitierten Stelle und markiert sie. Auf
  einem breiten Bildschirm bleibt die Seitenleiste neben dem Artikel offen;
  auf einem schmaleren schliesst sie sich, damit Sie die Stelle sehen. Mit
  Escape entfernen Sie die Markierung.
- **Vorschlag übernehmen:** Bringt ein Hinweis eine konkrete Formulierung mit,
  setzt **Übernehmen** sie anstelle der zitierten Stelle in den Text ein und
  hakt den Hinweis ab. **Rückgängig** in der Bestätigung nimmt die Änderung
  zurück. Kommt die Stelle mehrfach vor, wird nichts ersetzt; der Editor
  markiert stattdessen die Stellen.
- **Vorschlag von der KI umsetzen lassen:** Beschreibt ein Hinweis nur, was zu
  ändern ist, schreibt **Mit KI umsetzen** die Änderung mit einem Klick in den
  Text. Die geänderte Stelle wird markiert, und **Rückgängig** nimmt die
  Änderung zurück. Braucht es eine Abklärung oder einen
  Entscheid, ändert die KI nichts und sagt, was zu tun ist. Lesen Sie die
  Änderung vor der Publikation gegen.
- **Den Agenten anlernen:** **Künftig ignorieren** macht aus einem Hinweis
  eine Regel für alle kommenden Prüfungen; den Text können Sie vor dem
  Speichern anpassen. Alle Regeln stehen unter **Artikel → Redigier-Agent →
  Regeln**, die neueste zuoberst, jeweils mit Angabe, wer sie wann hinzugefügt
  oder geändert hat. Dort bearbeiten Sie eine Regel, schalten sie aus oder
  löschen sie.
- **Blickwinkel:** Rechtschreibung und Grammatik, Faktencheck, Stil Ihres
  Mediums und der Autor:innen (im Vergleich mit Ihren letzten Publikationen),
  die journalistischen Richtlinien des Schweizer Presserats sowie Sprache.
  Drei weitere sind vorbereitet, aber ausgeschaltet: Aufbau und Titel, die
  Sicht der Leser:innen und rechtliche Risiken.
- **Prompts anpassen:** Unter **Artikel → Redigier-Agent** bearbeiten Sie den
  gemeinsamen Grund-Prompt und den Prompt jedes Sub-Agenten, schalten
  Sub-Agenten ein oder aus und legen eigene an. Administrator:innen und
  Redaktor:innen haben standardmässig Zugriff; für andere Rollen vergeben Sie
  die neuen Berechtigungen für den Redigier-Agenten.
- **Zuerst einen KI-Dienst verbinden:** Der Agent braucht eine Integration
  unter **Integrationen → KI**. Neu sind dort **Claude (Anthropic)**,
  **OpenAI**, **Google Gemini** und **We.Assist**, der KI-Dienst von
  We.Publish. Tragen Sie den API-Schlüssel ein: Das Formular prüft ihn sofort,
  sagt verständlich, was nicht stimmt, und listet die Modelle auf, die Sie
  wählen können. Für We.Assist erstellen Sie den Schlüssel auf
  chat.wepublish.cloud unter **Einstellungen → Konto → API-Schlüssel**, oder
  Sie verwenden einen Gateway-Schlüssel von We.Publish.
- Die Hinweise sind Vorschläge einer KI und können falsch sein. Für eine
  Prüfung wird der Artikeltext an den gewählten KI-Dienst gesendet.
