---
title: Ein Redigier-Assistent prüft Ihre Artikel
lead: Ein neuer Knopf im Artikel-Editor lässt eine KI den Artikel aus mehreren Blickwinkeln prüfen und markiert die Hinweise direkt an den Blöcken. Sie bestimmen, welcher KI-Dienst antwortet und worauf jeder Prüfer achtet.
---

- **Artikel prüfen:** Öffnen Sie einen Artikel und klicken Sie in der
  Kopfzeile auf **Redigieren**. Mehrere Fachassistenten lesen den Artikel
  gleichzeitig. Mit **Anhalten** brechen Sie eine laufende Prüfung ab; was bis
  dahin gefunden wurde, bleibt.
- **Hinweise direkt im Text:** Wie Kommentare in einer Textverarbeitung stehen
  die Hinweise am Rand, auf der Höhe der Stelle, um die es geht; die Stelle
  selbst ist markiert. Ein Klick auf das Symbol öffnet den Hinweis, die Pfeile
  führen zum nächsten. **Erledigt** hakt ihn ab und geht gleich weiter.
  Hinweise zum ganzen Artikel stehen ganz oben.
  ![Ein offener Hinweis im Text mit einer Formulierung zum Übernehmen](./finding-de.webp)
- **Rückmeldung auf einen Blick:** **Redigieren** zeigt eine Rückmeldung an die
  Autor:in in höchstens vier Sätzen. **Ausführliche Rückmeldung** klappt auf,
  was jeder einzelne Fachassistent zum Text meint.
  ![Die Rückmeldung an die Autor:in, darunter der Filter](./feedback-de.webp)
- **Filter:** Am gleichen Ort bestimmen Sie, welche Hinweise im Text
  erscheinen. Jeder ist nach Relevanz von 0 bis 100 % bewertet; zu Beginn sehen
  Sie etwa die relevantere Hälfte. Sie können auch einzelne
  Fachassistenten wählen oder **Erledigte anzeigen**.
- **Weiterschreiben nach der Prüfung:** Die Hinweise bleiben an ihren Stellen,
  auch wenn Sie den Artikel speichern, publizieren und später wieder öffnen.
  Ist die zitierte Stelle inzwischen anders, steht beim Hinweis **Stelle
  geändert**.
- **Vorschlag übernehmen:** Bringt ein Hinweis eine konkrete Formulierung mit,
  setzt **Übernehmen** sie anstelle der zitierten Stelle in den Text ein und
  hakt den Hinweis ab. **Rückgängig** nimmt die Änderung zurück. Kommt die
  Stelle mehrfach vor, wird nichts ersetzt; der Editor markiert stattdessen
  die Stellen.
- **Vorschlag von der KI umsetzen lassen:** Beschreibt ein Hinweis nur, was zu
  ändern ist, schreibt **Mit KI umsetzen** die Änderung mit einem Klick in den
  Text. **Rückgängig** nimmt sie zurück. Braucht es eine Abklärung oder einen
  Entscheid, ändert die KI nichts und sagt, was zu tun ist. Lesen Sie die
  Änderung vor der Publikation gegen.
- **Den Assistenten anlernen:** **Künftig ignorieren** macht aus einem Hinweis
  eine Regel für alle kommenden Prüfungen. Die KI formuliert sie; Sie passen den
  Text an und speichern ihn. Alle Regeln stehen unter **Artikel → Redigier-Assistent →
  Regeln**, die neueste zuoberst, jeweils mit Angabe, wer sie wann hinzugefügt
  oder geändert hat. Dort bearbeiten Sie eine Regel, schalten sie aus oder
  löschen sie.
- **Hausregeln aus Ihren Artikeln:** Unter **Regeln** liest ein eigener
  Assistent auf Wunsch Ihre publizierten Artikel und schlägt die Regeln vor,
  die er darin erkennt, geschriebene wie ungeschriebene. Sie entscheiden, welche
  gelten. Bei mehr als 200 Artikeln liest er höchstens 200 aus den letzten zwei
  Jahren, ausgewogen nach Tags, Autor:innen, Rubrik, Länge und Zeit. Weil das
  Lesen kostet, startet es nie von selbst: Sie sehen zuerst eine Schätzung,
  können jederzeit anhalten und später fortsetzen.
- **Prüfstand in der Artikelliste:** Die Spalte **Redigier-Assistent** zeigt zu
  jedem Artikel, ob er geprüft ist und wie viele Hinweise offen sind. Dort
  starten Sie auch eine Prüfung, wiederholen sie oder halten sie an, ohne den
  Artikel zu öffnen. Geprüft wird die zuletzt gespeicherte Fassung.
- **Blickwinkel:** Rechtschreibung und Grammatik, Faktencheck, Stil Ihres
  Mediums (gemessen an Ihren Hausregeln), die journalistischen Richtlinien des Schweizer Presserats sowie Sprache.
  Drei weitere sind vorbereitet, aber ausgeschaltet: Aufbau und Titel, die
  Sicht der Leser:innen und rechtliche Risiken.
- **Prompts anpassen:** Unter **Artikel → Redigier-Assistent** bearbeiten Sie den
  gemeinsamen Grund-Prompt und den Prompt jedes Fachassistenten,
  schalten Fachassistenten ein oder aus und legen eigene an. Administrator:innen und
  Redaktor:innen haben standardmässig Zugriff; für andere Rollen vergeben Sie
  die neuen Berechtigungen für den Redigier-Assistenten.
- **Zuerst einen KI-Dienst verbinden:** Der Assistent braucht eine Integration
  unter **Integrationen → KI**. Neu sind dort **Claude (Anthropic)**,
  **OpenAI**, **Google Gemini** und **We.Assist**, der KI-Dienst von
  We.Publish. Tragen Sie den API-Schlüssel ein: Das Formular prüft ihn sofort,
  sagt verständlich, was nicht stimmt, und listet die Modelle auf, die Sie
  wählen können. Für We.Assist erstellen Sie den Schlüssel auf
  chat.wepublish.cloud unter **Einstellungen → Konto → API-Schlüssel**, oder
  Sie verwenden einen Gateway-Schlüssel von We.Publish.
- Die Hinweise sind Vorschläge einer KI und können falsch sein. Für eine
  Prüfung wird der Artikeltext an den gewählten KI-Dienst gesendet.
