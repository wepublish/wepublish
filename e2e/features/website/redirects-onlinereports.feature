@redirects @app:onlinereports
Feature: onlinereports redirects
  What onlinereports.ch answered on 2026-12-12, recorded before the TanStack
  migration so the port can be proven against it. Production runs master's
  Next build. The /profile/subscription 308 is the shared next.config.js, the
  trailing-slash 308s Next's own, the 302s to /login handleJwtLogin refusing
  an invalid ?jwt.

  The *.html rows are the old site's URLs, handled by apps/onlinereports/proxy.ts
  before the port: a path in redirectMap.ts answers 301 (the map is matched on
  the raw path, case sensitive, and the query string is dropped); any other
  valid *.html path is checked against archiv2.onlinereports.ch, which today
  redirects everything to the new site, so it answers 302 to the archive.
  Paths that fail the proxy's validation fall through to the 404 page.

  The "TanStack runtime" outlines are what the port answers differently on
  purpose: Next served the feeds, the sitemap and llms.txt under /api/*
  itself (200) and 404ed the .xml/.json aliases; the TanStack build serves
  the aliases and redirects the legacy /api/* paths to them (301).

  Scenario Outline: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path                                                      | destination                                                                                                                                                                | status |
      | /profile/subscription                                     | /profile                                                                                                                                                                   | 308    |
      | /profile/subscription?foo=bar                             | /profile?foo=bar                                                                                                                                                           | 308    |
      | /Profile/Subscription                                     | /profile                                                                                                                                                                   | 308    |
      | /a/                                                       | /a                                                                                                                                                                         | 308    |
      | /a/tag/Politik/                                           | /a/tag/Politik                                                                                                                                                             | 308    |
      | /author/                                                  | /author                                                                                                                                                                    | 308    |
      | /bestellen.10.0.html/                                     | /bestellen.10.0.html                                                                                                                                                       | 308    |
      | /login?jwt=invalid                                        | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile?jwt=invalid                                      | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /mitmachen?jwt=invalid                                    | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/abc?jwt=invalid                     | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/deactivated?jwt=invalid             | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /bestellen.10.0.html                                      | /newsletter                                                                                                                                                                | 301    |
      | /Gelesen-gedacht.21.0.html                                | /a/tag/Gelesen%20&%20gedacht                                                                                                                                               | 301    |
      | /Gast-Kommentar.15.0.html                                 | /a/tag/Politik                                                                                                                                                             | 301    |
      | /Kommentar.17.0.html                                      | /a/tag/Politik                                                                                                                                                             | 301    |
      | /Faits-divers.24.0.html                                   | /a/tag/Kultur%20&%20Gesellschaft                                                                                                                                           | 301    |
      | /Kreative.25.0.html                                       | /a/tag/Kultur%20&%20Gesellschaft                                                                                                                                           | 301    |
      | /Konsum.12.0.html                                         | /a/tag/Kultur%20&%20Gesellschaft                                                                                                                                           | 301    |
      | /OEkologie.13.0.html                                      | /a/tag/Kultur%20&%20Gesellschaft                                                                                                                                           | 301    |
      | /Gesellschaft.14.0.html                                   | /a/tag/Kultur%20&%20Gesellschaft                                                                                                                                           | 301    |
      | /Kultur.16.0.html                                         | /a/tag/Kultur%20&%20Gesellschaft                                                                                                                                           | 301    |
      | /Wirtschaft.19.0.html                                     | /a/tag/Wirtschaft                                                                                                                                                          | 301    |
      | /Politik.18.0.html                                        | /a/tag/Politik                                                                                                                                                             | 301    |
      | /News.20.0.html                                           | /a/tag/news                                                                                                                                                                | 301    |
      | /News.117+M5dafe69e252.0.html                             | /a/komitee-lanciert-abstimmungskampagne-gegen-birsigpark-in-binningen                                                                                                      | 301    |
      | /News.117+M5c0a4597561.0.html                             | /a/erhebung-jedes-dritte-kind-in-baselland-spricht-ungenuegend-deutsch                                                                                                     | 301    |
      | /Melanie-Nussbaumer-Mit-links.1779+M5346980ddb8.0.html    | /a/kolumne-mit-links-von-melanie-nussbaumer-adolescence-wir-muessen-hinschauen                                                                                             | 301    |
      | /News.109+M558080683c2.0.html                             | /a/barockoper-dido-and-aeneas-von-henry-purcell-am-theater-basel                                                                                                           | 301    |
      | /News.117+M5a49bacda02.0.html                             | /a/mann-in-birsfelden-von-auto-erfasst-schwer-verletzt                                                                                                                     | 301    |
      | /News.117+M555fc1e20d2.0.html                             | /a/harley-lenker-stirbt-bei-kollision-mit-einem-peugeot-in-kilchberg-bl                                                                                                    | 301    |
      | /News.109+M509f746e181.0.html                             | /a/lisa-mathys-im-onlinereports-monatsgespraech-die-sp-ist-nicht-der-gegenpol-zur-svp                                                                                      | 301    |
      | /News.117+M55766a3819a.0.html                             | /a/frau-prallt-in-rheinfelden-mit-auto-gegen-kirchenmauer-und-stirbt                                                                                                       | 301    |
      | /Carmela-Monsanto-Achtung-Satire.1383+M5df8cf6cc1b.0.html | /a/kolumne-achtung-satire-von-carmela-monsanto-sekt-kaviar-und-inseln                                                                                                      | 301    |
      | /News.117+M50e1498e54c.0.html                             | /a/der-baselbieter-uni-standort-dreispitz-ist-vorerst-vom-tisch                                                                                                            | 301    |
      | /News.117+M5539b068cb3.0.html                             | /a/julia-baumgartner-soll-praesidentin-der-basler-sp-werden                                                                                                                | 301    |
      | /News.117+M5fcd005733b.0.html                             | /a/toetungsdelikt-im-jahr-2000-baselbieter-staatsanwaltschaft-erhebt-anklage                                                                                               | 301    |
      | /News.109+M51e8796862a.0.html                             | /a/buchbesprechung-musikleben-im-baselbiet-von-sigfried-schibli                                                                                                            | 301    |
      | /News.99+M57cb535dc3e.0.html                              | /a/buechercheck-daniel-izquierdo-haenni-gefaehrliches-wasser                                                                                                               | 301    |
      | /News.99+M58f291cacc3.0.html                              | /a/basel-stadt-stephanie-eymann-und-ex-kapo-chef-martin-roth-einigen-sich                                                                                                  | 301    |
      | /Max-Kaufmann-Aus-meiner-Bubble.1348+M5f27be250fe.0.html  | /a/kolumne-aus-meiner-bubble-von-max-kaufmann-jogging-der-lauf-ins-buenzlitum                                                                                              | 301    |
      | /News.99+M5c19808a871.0.html                              | /a/grossrat-oliver-bolliger-ist-neuer-praesident-von-basta-in-basel-stadt                                                                                                  | 301    |
      | /News.99+M5a8f6621ea0.0.html                              | /a/auch-die-rechnung-2024-des-kantons-basel-stadt-schliesst-ueber-budget-ab                                                                                                | 301    |
      | /News.99+M598d831d15c.0.html                              | /a/unfall-mit-bus-an-der-hochbergerstrasse-in-basel-vier-verletzte                                                                                                         | 301    |
      | /News.109+M5dd475a3b47.0.html                             | /a/altlasten-ist-das-basler-klybeck-mit-chemiemuell-aufgeschuettet                                                                                                         | 301    |
      | /News.109+M53fbdb8d59f.0.html                             | /a/basel-riesenprojekt-laesst-alten-strassenbaeumen-an-der-missionsstrasse-keine-chance                                                                                    | 301    |
      | /News.99+M5287388f414.0.html                              | /a/kanton-baselland-mit-157-millionen-gewinn-statt-defizit                                                                                                                 | 301    |
      | /News.99+M529ade74402.0.html                              | /a/ksbl-reduziert-defizit-um-18-millionen-franken                                                                                                                          | 301    |
      | /News.99+M58efbc94da2.0.html                              | /a/ceo-florian-faber-verlaesst-mch-group-trotz-gewinn                                                                                                                      | 301    |
      | /News.99+M5e6580e674c.0.html                              | /a/asiatische-hornisse-in-beiden-basel-57-nester-entfernt                                                                                                                  | 301    |
      | /News.109+M5237ff81e52.0.html                             | /a/der-spartuechtige-verleger-peter-wanner-rettet-den-schwarzbueb                                                                                                          | 301    |
      | /Andrea-Strahm-Alles-mit-scharf.986+M526d231d639.0.html   | /a/kolumne-alles-mit-scharf-von-andrea-strahm-moskau-einfach                                                                                                               | 301    |
      | /News.109+M5099222f5d8.0.html                             | /a/stephan-breitenmoser-es-ist-kein-zufall-dass-der-esc-in-basel-stattfindet                                                                                               | 301    |
      | /News.109+M5899fa9d409.0.html                             | /a/wie-gehen-das-wallis-und-basel-stadt-mit-giftmuell-um-ein-vergleich                                                                                                     | 301    |
      | /News.99+M502ce058d23.0.html                              | /a/basler-standortpaket-sp-sagt-ja-und-veraergert-juso                                                                                                                     | 301    |
      | /News.109+M51e93f9596f.0.html                             | /a/pascal-ryf-es-kommt-bewegung-ins-rennen-um-maya-grafs-nachfolge-im-staenderat                                                                                           | 301    |
      | /News.99+M56c9c0c0aa1.0.html                              | /a/naturpark-baselbiet-die-sache-zieht-sich-hin                                                                                                                            | 301    |
      | /News.109+M54c0b53d88c.0.html                             | /a/bundeshausreports-graf-fuerchtet-handysucht-imark-will-auf-dem-pannenstreifen-fahren                                                                                    | 301    |
      | /News.99+M56fddb7c3dc.0.html                              | /a/grosser-rat-basel-stadt-jo-vergeat-wird-fraktionspraesidentin-der-gruenen                                                                                               | 301    |
      | /News.109+M589bde3e380.0.html                             | /a/altlasten-im-klybeck-investoren-reagieren-auf-verbreitete-sorgen                                                                                                        | 301    |
      | /News.109+M5a6d3dc622a.0.html                             | /a/uni-finanzierung-gruenliberale-katja-christ-will-traegerkantone-entlasten                                                                                               | 301    |
      | /Das-aktuelle-Bild.130+M56999676c11.0.html                | /a/das-wort-zum-bild-der-efeubaum                                                                                                                                          | 301    |
      | /Marc-Schinzel-Schinzel-Pommes.1368+M5d81088d204.0.html   | /a/kolumne-von-marc-schinzel-unterwegs-im-nahen-osten                                                                                                                      | 301    |
      | /News.109+M5ab30d03739.0.html                             | /a/fasnacht-baselland-leere-beizen-in-gelterkinden-und-sissach                                                                                                             | 301    |
      | /News.99+M537c683b41d.0.html                              | /a/astrophysiker-maurizio-falanga-56-jaehrig-gestorben                                                                                                                     | 301    |
      | /Kultur.111+M5468ba67451.0.html                           | /a/die-oper-das-schlaue-fuechslein-am-theater-basel                                                                                                                        | 301    |
      | /News.99+M5e54be9cdb5.0.html                              | /a/1-5-millionen-menschen-haben-basler-museen-besucht                                                                                                                      | 301    |
      | /News.99+M5d34f5ecf8d.0.html                              | /a/basel-stadt-will-88-meter-hochhaus-bauen                                                                                                                                | 301    |
      | /Das-aktuelle-Bild.130+M5c7d4787bc4.0.html                | /a/das-wort-zum-bild-wo-die-zitronen-bluehn                                                                                                                                | 301    |
      | /Gesellschaft.112+M55f08ea25cc.0.html                     | /a/kevin-schlaepfer-die-sprache-in-der-garderobe-ist-immer-noch-derb                                                                                                       | 301    |
      | /Das-aktuelle-Bild.130+M5667e56e40e.0.html                | /a/das-wort-zum-bild-jo-biden-schaffts                                                                                                                                     | 301    |
      | /Gesellschaft.112+M56d6639c28f.0.html                     | /a/ukw-ausstieg-die-srg-zahlt-die-zeche-fuer-den-entscheid-des-bundesrats                                                                                                  | 301    |
      | /Das-aktuelle-Bild.130+M55c49062200.0.html                | /a/das-wort-zum-bild-fuenf-sterne-insektenhotel                                                                                                                            | 301    |
      | /Politik.110+M526ac19d1be.0.html                          | /a/weil-er-gemeindepraesident-ist-bekommt-ferdinand-pulver-keine-iv-mehr                                                                                                   | 301    |
      | /Gesellschaft.112+M5c30b40ffe3.0.html                     | /a/letizia-elia-wir-profitieren-stark-vom-esc-auch-ohne-uebertriebene-preise                                                                                               | 301    |
      | /Das-aktuelle-Bild.130+M54c0450be29.0.html                | /a/das-wort-zum-bild-velos-vs-autos-wer-gewinnt                                                                                                                            | 301    |
      | /Politik.110+M5ba7a69aa54.0.html                          | /a/maya-graf-es-koennte-eine-chance-sein-die-allianz-im-westen-zu-erweitern                                                                                                | 301    |
      | /Gesellschaft.112+M53da67d9687.0.html                     | /a/minu-im-onlinereports-monatsgespraech-heute-ist-weihnachten-laut                                                                                                        | 301    |
      | /Das-aktuelle-Bild.130+M5d8a6b5fe53.0.html                | /a/das-wort-zum-bild-santiglaus-ohne-sack                                                                                                                                  | 301    |
      | /Wirtschaft.98+M58255c5ca83.0.html                        | /a/stephan-fricker-engelberger-macht-raumschutz-fuer-sein-unispital-punkt                                                                                                  | 301    |
      | /Das-aktuelle-Bild.130+M5125201622a.0.html                | /a/das-wort-zum-bild-100-jahre-statt-100-punkte                                                                                                                            | 301    |
      | /bestellen.10.0.html?x=1                                  | /newsletter                                                                                                                                                                | 301    |
      | /News.117+M5dafe69e253.0.html                             | https://archiv2.onlinereports.ch/News.117+M5dafe69e253.0.html                                                                                                              | 302    |
      | /Politik.110+M5abcdef0123.0.html                          | https://archiv2.onlinereports.ch/Politik.110+M5abcdef0123.0.html                                                                                                           | 302    |
      | /BESTELLEN.10.0.html                                      | https://archiv2.onlinereports.ch/BESTELLEN.10.0.html                                                                                                                       | 302    |
      | /News.117%2BM5dafe69e252.0.html                           | https://archiv2.onlinereports.ch/News.117%2BM5dafe69e252.0.html                                                                                                            | 302    |
      | /x.html?y=1                                               | https://archiv2.onlinereports.ch/x.html                                                                                                                                    | 302    |

  Scenario Outline: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                                                                   | status |
      | /                                                                      | 200    |
      | /?jwt=invalid                                                          | 200    |
      | /mitmachen                                                             | 200    |
      | /a/gezaenk-in-der-baselbieter-mitte-marcel-zimmermann-verlaesst-partei | 200    |
      | /a/komitee-lanciert-abstimmungskampagne-gegen-birsigpark-in-binningen  | 200    |
      | /a/id/01a2644b-051d-7641-8cf7-6ae125dfa8b6                             | 200    |
      | /a/tag/Politik                                                         | 200    |
      | /a/tag/Gelesen%20&%20gedacht                                           | 200    |
      | /a/tag/news                                                            | 200    |
      | /a                                                                     | 200    |
      | /author                                                                | 200    |
      | /author/niccolo-ballato                                                | 200    |
      | /event                                                                 | 200    |
      | /search?q=Basel                                                        | 200    |
      | /login                                                                 | 200    |
      | /signup                                                                | 200    |
      | /profile                                                               | 200    |
      | /profile/subscription/abc                                              | 200    |
      | /profile/subscription/deactivated                                      | 200    |
      | /newsletter                                                            | 200    |
      | /datenschutz                                                           | 200    |
      | /id/cm99ojiy60000nw0728ny31ia                                          | 200    |
      | /llms.txt                                                              | 200    |
      | /api/health                                                            | 200    |
      | /404                                                                   | 404    |
      | /index                                                                 | 404    |
      | /this-page-does-not-exist                                              | 404    |
      | /deep/unknown/path                                                     | 404    |
      | /a/nope-not-a-slug                                                     | 404    |
      | /a/id/nope                                                             | 404    |
      | /a/tag/nope                                                            | 404    |
      | /id/nope                                                               | 404    |
      | /author/nope                                                           | 404    |
      | /event/nope                                                            | 404    |
      | /foohtml                                                               | 404    |
      | /foo.HTML                                                              | 404    |
      | /http%3A%2F%2Fevil.com%2Fx.html                                        | 404    |
      | /not-valid-%40.html                                                    | 404    |

  Scenario Outline: TanStack runtime: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path               | destination    | status |
      | /api/sitemap       | /sitemap.xml   | 301    |
      | /api/sitemap/pages | /sitemap/pages | 301    |
      | /api/rss-feed      | /rss.xml       | 301    |
      | /api/atom-feed     | /atom.xml      | 301    |
      | /api/json-feed     | /feed.json     | 301    |
      | /api/llms          | /llms.txt      | 301    |

  Scenario Outline: TanStack runtime: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path           | status |
      | /sitemap.xml   | 200    |
      | /sitemap/pages | 200    |
      | /rss.xml       | 200    |
      | /atom.xml      | 200    |
      | /feed.json     | 200    |
