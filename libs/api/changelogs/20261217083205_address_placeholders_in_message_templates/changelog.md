---
title: Address placeholders in message templates
lead: Message templates can now show the recipient's postal address, as a whole block or line by line, in emails, letters and attached Word documents.
actionRequired: false
---

In a message template, the placeholder list has a new group **Address**:

- **Address block** (`{{user_address_block}}`) prints the whole postal address over several lines, the way a letter prints it: name or company, address addition, street, P.O. box, zip code and city, and the country for addresses abroad.
- **Ready-made lines**: street and number, address addition, P.O. box, zip code and city.
- **The single fields** as they are stored: company, zip code, city, country and the two address lines with their numbers.

A P.O. box is recognised when one of the two address lines names it, for example «Postfach 12» or «Case postale 7». It then has its own placeholder and is no longer part of the address addition.

The placeholders work in every message, automated ones included. For a recipient without an address they stay empty. The preview with sample data shows a sample address.
