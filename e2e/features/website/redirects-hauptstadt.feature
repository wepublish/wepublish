@redirects @app:hauptstadt
Feature: hauptstadt redirects
  What www.hauptstadt.be answered on 2026-12-12, recorded before the TanStack
  migration so the port can be proven against it. Every rule of
  apps/hauptstadt/next.config.js was permanent (308), as is the shared
  /profile/subscription one; the trailing-slash 308s are Next's own; the 302s
  are handleJwtLogin refusing an invalid ?jwt.

  /a/:id((?!tag|id).*)/:slug is a regex, not a segment match: the lookahead
  excludes every id that merely starts with tag or id (/a/idee/… and /a/tagx/…
  404) but not preview, and the id may span segments (/a/x/y/z goes to /a/z).
  Sources match case-insensitively; the destination keeps its own spelling.
  The /profile/dashboard rule for /login needs a non-empty ?jwt.

  The three non-ASCII tag sources (fachkräftemangel, köniz_spezial,
  «hauptstadt»_auf_der_Bühne) never matched the percent-encoded path a browser
  sends, so they 404 on Next and keep doing so.

  The article rows come from getStaticProps, not next.config.js: every
  Nachtleben article, archived or not, goes to /ausgang-in-bern for good, and
  /archive/<slug> sends an article that is not archived back to /a/<slug>. No
  archived article without the Nachtleben tag existed, so /a/<archived> going
  to /archive/<slug> (307) has no row.

  The "TanStack runtime" outlines are what the port answers differently on
  purpose: Next served the feeds, the sitemap and llms.txt under /api/*
  itself (200) and 404ed the .xml/.json aliases; the TanStack build serves
  the aliases and redirects the legacy /api/* paths to them (301). A query
  value the page cannot read (?from=garbage on /event, ?page=abc) is dropped
  with a 307; production's cached Next page ignored the query (200), a fresh
  Next render of it failed (500).

  Scenario Outline: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path                                                                                          | destination                                                                                                                                                                | status |
      | /profile/subscription                                                                         | /profile                                                                                                                                                                   | 308    |
      | /profile/subscription?foo=bar                                                                 | /profile?foo=bar                                                                                                                                                           | 308    |
      | /profile/dashboard?jwt=abc                                                                    | /login?jwt=abc                                                                                                                                                             | 308    |
      | /profile/dashboard                                                                            | /profile                                                                                                                                                                   | 308    |
      | /profile/dashboard?jwt=                                                                       | /profile?jwt=                                                                                                                                                              | 308    |
      | /a/01a2609a-5fc2-7295-823d-18a092c5c096/hier-wird-rodrigo-abols-mehr-gebraucht-als-in-der-nhl | /a/hier-wird-rodrigo-abols-mehr-gebraucht-als-in-der-nhl                                                                                                                   | 308    |
      | /a/123/hier-wird-rodrigo-abols-mehr-gebraucht-als-in-der-nhl                                  | /a/hier-wird-rodrigo-abols-mehr-gebraucht-als-in-der-nhl                                                                                                                   | 308    |
      | /a/x/y/z                                                                                      | /a/z                                                                                                                                                                       | 308    |
      | /a/preview/foo                                                                                | /a/foo                                                                                                                                                                     | 308    |
      | /p/stadtrat-brief                                                                             | /stadtrat-brief                                                                                                                                                            | 308    |
      | /p/stadtrat-brief?x=1                                                                         | /stadtrat-brief?x=1                                                                                                                                                        | 308    |
      | /l/etikette                                                                                   | /unsere-etikette                                                                                                                                                           | 308    |
      | /l/Etikette                                                                                   | /unsere-etikette                                                                                                                                                           | 308    |
      | /article/hier-wird-rodrigo-abols-mehr-gebraucht-als-in-der-nhl                                | /a/hier-wird-rodrigo-abols-mehr-gebraucht-als-in-der-nhl                                                                                                                   | 308    |
      | /page/stadtrat-brief                                                                          | /stadtrat-brief                                                                                                                                                            | 308    |
      | /l/auftakt                                                                                    | /a/geld-und-geist-one                                                                                                                                                      | 308    |
      | /l/burgerbesitz                                                                               | /a/geld-und-geist-two                                                                                                                                                      | 308    |
      | /l/muehlheim                                                                                  | /a/interview-barbara-muehlheim-burgergemeinde-bern                                                                                                                         | 308    |
      | /l/burgerfinanzen                                                                             | /a/gute-rendite-wenig-klimaschutz                                                                                                                                          | 308    |
      | /l/burgerpolitik                                                                              | /a/burgergemeinde-in-der-politik                                                                                                                                           | 308    |
      | /l/kulturburger                                                                               | /a/kulturburger                                                                                                                                                            | 308    |
      | /l/burgerwald                                                                                 | /a/wald-burgergemeinde-bern-holz-klima-wandel-biodiversitaet-wirtschaft                                                                                                    | 308    |
      | /l/zuenfte                                                                                    | /a/zuenfte                                                                                                                                                                 | 308    |
      | /l/einburgern                                                                                 | /a/einburgern-burgergemeinde                                                                                                                                               | 308    |
      | /l/burgerzukunft                                                                              | /a/vorschlaege-zukunft-burgergemeinde-bern                                                                                                                                 | 308    |
      | /l/liechti                                                                                    | /a/portraet-schauspieler-manfred-liechti-spielt-kneubuehl                                                                                                                  | 308    |
      | /l/kmu                                                                                        | /a/kleiner-machtloser-unternehmer                                                                                                                                          | 308    |
      | /l/keramik                                                                                    | /a/portraetkolumne-eva-vogelsang                                                                                                                                           | 308    |
      | /l/nachtleben                                                                                 | /a/nachtleben                                                                                                                                                              | 308    |
      | /l/vercetti                                                                                   | /a/interview-geld-tommy-vercetti                                                                                                                                           | 308    |
      | /l/lebenshof                                                                                  | /a/burrens-wollen-nicht-mehr-metzgen-lebenshof-liebewil-koeniz                                                                                                             | 308    |
      | /l/downtown                                                                                   | /a/harrys-home-ostermundigen                                                                                                                                               | 308    |
      | /l/lehrplan                                                                                   | /a/aufklarungsunterricht                                                                                                                                                   | 308    |
      | /l/1000grad                                                                                   | /a/ziegelei-rapperswil-ist-auf-russisches-gas-angewiesen                                                                                                                   | 308    |
      | /l/ruecken                                                                                    | /a/fragen-aus-dem-bern-movement-lab                                                                                                                                        | 308    |
      | /l/klima                                                                                      | /a/kultur-und-klima                                                                                                                                                        | 308    |
      | /l/kulturklima                                                                                | /a/kultur-und-klima                                                                                                                                                        | 308    |
      | /l/klimakultur                                                                                | /a/kultur-und-klima                                                                                                                                                        | 308    |
      | /l/prixgaranti                                                                                | /a/phanomen-prix-garanti                                                                                                                                                   | 308    |
      | /abo                                                                                          | /mitmachen                                                                                                                                                                 | 308    |
      | /abo?memberPlanBySlug=x                                                                       | /mitmachen?memberPlanBySlug=x                                                                                                                                              | 308    |
      | /a-stadtrat-brief                                                                             | /a/tag/stadtrat-brief                                                                                                                                                      | 308    |
      | /politik                                                                                      | /a/tag/politik                                                                                                                                                             | 308    |
      | /gesellschaft                                                                                 | /a/tag/gesellschaft                                                                                                                                                        | 308    |
      | /kolumnen                                                                                     | /a/tag/kolumnen                                                                                                                                                            | 308    |
      | /hauptstadt-brief                                                                             | /a/tag/hauptstadt-brief                                                                                                                                                    | 308    |
      | /breitsch_spezial                                                                             | /a/tag/breitsch_spezial                                                                                                                                                    | 308    |
      | /zukunftsangst                                                                                | /a/tag/zukunftsangst                                                                                                                                                       | 308    |
      | /durch_das_berner_bauernjahr                                                                  | /a/tag/durch_das_berner_bauernjahr                                                                                                                                         | 308    |
      | /ostermundigen-spezial                                                                        | /a/tag/ostermundigen-spezial                                                                                                                                               | 308    |
      | /Stadtlandwirtschaft                                                                          | /a/tag/Stadtlandwirtschaft                                                                                                                                                 | 308    |
      | /verkehrswende                                                                                | /a/tag/verkehrswende                                                                                                                                                       | 308    |
      | /zollikofen_spezial                                                                           | /a/tag/zollikofen_spezial                                                                                                                                                  | 308    |
      | /muri_spezial                                                                                 | /a/tag/muri_spezial                                                                                                                                                        | 308    |
      | /geld                                                                                         | /a/tag/geld                                                                                                                                                                | 308    |
      | /bern_west_spezial                                                                            | /a/tag/bern_west_spezial                                                                                                                                                   | 308    |
      | /inklusion                                                                                    | /a/tag/inklusion                                                                                                                                                           | 308    |
      | /altstadt_spezial                                                                             | /a/tag/altstadt_spezial                                                                                                                                                    | 308    |
      | /wabern_spezial                                                                               | /a/tag/wabern_spezial                                                                                                                                                      | 308    |
      | /wahlen_2023                                                                                  | /a/tag/wahlen_2023                                                                                                                                                         | 308    |
      | /bernapark_stettlen                                                                           | /a/tag/bernapark_stettlen                                                                                                                                                  | 308    |
      | /uni_bern_spezial                                                                             | /a/tag/uni_bern_spezial                                                                                                                                                    | 308    |
      | /kehrsatz_spezial                                                                             | /a/tag/kehrsatz_spezial                                                                                                                                                    | 308    |
      | /sommer-serie                                                                                 | /a/tag/sommer-serie                                                                                                                                                        | 308    |
      | /unsichtbare_arbeit                                                                           | /a/tag/unsichtbare_arbeit                                                                                                                                                  | 308    |
      | /wahlen_2024                                                                                  | /a/tag/wahlen_2024                                                                                                                                                         | 308    |
      | /europaplatz_spezial                                                                          | /a/tag/europaplatz_spezial                                                                                                                                                 | 308    |
      | /ittigen_spezial                                                                              | /a/tag/ittigen_spezial                                                                                                                                                     | 308    |
      | /Politik                                                                                      | /a/tag/politik                                                                                                                                                             | 308    |
      | /stadtlandwirtschaft                                                                          | /a/tag/Stadtlandwirtschaft                                                                                                                                                 | 308    |
      | /a/                                                                                           | /a                                                                                                                                                                         | 308    |
      | /a/tag/politik/                                                                               | /a/tag/politik                                                                                                                                                             | 308    |
      | /author/                                                                                      | /author                                                                                                                                                                    | 308    |
      | /abo/                                                                                         | /abo                                                                                                                                                                       | 308    |
      | //politik                                                                                     | /politik                                                                                                                                                                   | 308    |
      | /a/ausgang-in-bern                                                                            | /ausgang-in-bern                                                                                                                                                           | 308    |
      | /a/ausgang-in-bern-261202                                                                     | /ausgang-in-bern                                                                                                                                                           | 308    |
      | /a/id/01a25aa3-c139-7422-b1e5-51433f577f59                                                    | /ausgang-in-bern                                                                                                                                                           | 308    |
      | /archive/hier-wird-rodrigo-abols-mehr-gebraucht-als-in-der-nhl                                | /a/hier-wird-rodrigo-abols-mehr-gebraucht-als-in-der-nhl                                                                                                                   | 307    |
      | /login?jwt=invalid                                                                            | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /mitmachen?jwt=invalid                                                                        | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile?jwt=invalid                                                                          | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/abc?jwt=invalid                                                         | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/deactivated?jwt=invalid                                                 | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |

  Scenario Outline: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                                                     | status |
      | /                                                        | 200    |
      | /?jwt=invalid                                            | 200    |
      | /a/hier-wird-rodrigo-abols-mehr-gebraucht-als-in-der-nhl | 200    |
      | /a/id/01a2609a-5fc2-7295-823d-18a092c5c096               | 200    |
      | /a/tag/politik                                           | 200    |
      | /a/tag/Kultur                                            | 200    |
      | /a/tag/nachtleben                                        | 200    |
      | /archive/ausgang-in-bern-261202                          | 200    |
      | /ausgang-in-bern                                         | 200    |
      | /stadtrat-brief                                          | 200    |
      | /unsere-etikette                                         | 200    |
      | /a                                                       | 200    |
      | /a?page=2                                                | 200    |
      | /author                                                  | 200    |
      | /author/patricia-fridrich                                | 200    |
      | /event                                                   | 200    |
      | /search?q=Bern                                           | 200    |
      | /search?q=2026                                           | 200    |
      | /login?mail=12345                                        | 200    |
      | /login                                                   | 200    |
      | /signup                                                  | 200    |
      | /mitmachen                                               | 200    |
      | /profile                                                 | 200    |
      | /profile/subscription/abc                                | 200    |
      | /profile/subscription/deactivated                        | 200    |
      | /llms.txt                                                | 200    |
      | /api/health                                              | 200    |
      | /api/cookie                                              | 200    |
      | /a/tag/archiviert                                        | 404    |
      | /a/tag/Archiviert                                        | 404    |
      | /archive/nope                                            | 404    |
      | /a/idee/foo                                              | 404    |
      | /a/tagx/foo                                              | 404    |
      | /a/id/x/y                                                | 404    |
      | /l/unknown                                               | 404    |
      | /p/a/b                                                   | 404    |
      | /profile/dashboard/foo                                   | 404    |
      | /fachkr%C3%A4ftemangel                                   | 404    |
      | /k%C3%B6niz_spezial                                      | 404    |
      | /%C2%ABhauptstadt%C2%BB_auf_der_B%C3%BChne               | 404    |
      | /index                                                   | 404    |
      | /this-page-does-not-exist                                | 404    |
      | /deep/unknown/path                                       | 404    |
      | /a/nope-not-a-slug                                       | 404    |
      | /a/id/nope                                               | 404    |
      | /a/tag/nope                                              | 404    |
      | /id/nope                                                 | 404    |
      | /author/nope                                             | 404    |
      | /event/nope                                              | 404    |
      | /404                                                     | 404    |

  Scenario Outline: TanStack runtime: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path                     | destination    | status |
      | /api/sitemap             | /sitemap.xml   | 301    |
      | /api/sitemap/pages       | /sitemap/pages | 301    |
      | /api/rss-feed            | /rss.xml       | 301    |
      | /api/atom-feed           | /atom.xml      | 301    |
      | /api/json-feed           | /feed.json     | 301    |
      | /api/llms                | /llms.txt      | 301    |
      | /event?from=garbage&to=x | /event         | 307    |
      | /a?page=abc              | /a             | 307    |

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
