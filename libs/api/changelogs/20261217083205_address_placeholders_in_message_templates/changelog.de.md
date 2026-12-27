---
title: Adress-Platzhalter in Mitteilungsvorlagen
lead: Mitteilungsvorlagen können neu die Postadresse der Empfängerin oder des Empfängers anzeigen, als ganzen Block oder Zeile für Zeile, in E-Mails, Briefen und angehängten Word-Dokumenten.
---

In einer Mitteilungsvorlage hat die Liste der Platzhalter eine neue Gruppe **Adresse**:

- **Adressblock** (`{{user_address_block}}`) druckt die ganze Postadresse auf mehreren Zeilen, so wie ein Brief sie druckt: Name oder Firma, Adresszusatz, Strasse, Postfach, PLZ und Ort sowie das Land bei Adressen im Ausland.
- **Fertige Zeilen**: Strasse und Nummer, Adresszusatz, Postfach, PLZ und Ort.
- **Die einzelnen Felder**, wie sie erfasst sind: Firma, PLZ, Ort, Land und die beiden Adresszeilen mit ihren Nummern.

Ein Postfach wird erkannt, wenn eine der beiden Adresszeilen es nennt, zum Beispiel «Postfach 12» oder «Case postale 7». Es hat dann einen eigenen Platzhalter und gehört nicht mehr zum Adresszusatz.

Die Platzhalter funktionieren in jeder Mitteilung, auch in den automatischen. Bei Empfängerinnen und Empfängern ohne Adresse bleiben sie leer. Die Vorschau mit Beispieldaten zeigt eine Beispieladresse.
