@redirects @app:bajour
Feature: bajour redirects
  What bajour.ch answered on 2026-12-12, recorded before the TanStack
  migration so the port can be proven against it. Production runs master's
  Next build. The 307s are apps/bajour/next.config.js (permanent: false), the
  /profile/subscription 308 the shared next.config.js, the trailing-slash 308s
  Next's own, the 302s handleJwtLogin refusing an invalid ?jwt.

  /a/:id((?!tag|id).*)/:slug is a regex, not a segment match: the lookahead
  excludes every id that merely starts with tag or id (/a/idee/… and
  /a/tagx/… 404) and the id may span segments (/a/1/2/x goes to /a/x).
  Unlike tsri's, bajour's rule does not exclude preview.

  /profile/dashboard goes to /login only with a non-empty ?jwt (Next's `has`
  needs a truthy value); every other query goes to /profile.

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
      | path                                                                     | destination                                                                                                                                                                | status |
      | /profile/subscription                                                    | /profile                                                                                                                                                                   | 308    |
      | /profile/subscription?foo=bar                                            | /profile?foo=bar                                                                                                                                                           | 308    |
      | /home                                                                    | /                                                                                                                                                                          | 307    |
      | /home?x=1                                                                | /?x=1                                                                                                                                                                      | 307    |
      | /HOME                                                                    | /                                                                                                                                                                          | 307    |
      | /a/123/basta-gibt-ihre-nationalratskandidatinnen-bekannt                 | /a/basta-gibt-ihre-nationalratskandidatinnen-bekannt                                                                                                                       | 307    |
      | /a/01a26505-af4f-7e72-9196-0a2656033f7a/achtung-fertig-kerzenziehen      | /a/achtung-fertig-kerzenziehen                                                                                                                                             | 307    |
      | /a/123/foo/bar                                                           | /a/bar                                                                                                                                                                     | 307    |
      | /A/123/achtung-fertig-kerzenziehen                                       | /a/achtung-fertig-kerzenziehen                                                                                                                                             | 307    |
      | /a/preview/achtung-fertig-kerzenziehen                                   | /a/achtung-fertig-kerzenziehen                                                                                                                                             | 307    |
      | /tag/Kurz-News                                                           | /a/tag/Kurz-News                                                                                                                                                           | 307    |
      | /tag/Kurz-News?x=1                                                       | /a/tag/Kurz-News?x=1                                                                                                                                                       | 307    |
      | /profile/dashboard?jwt=abc                                               | /login?jwt=abc                                                                                                                                                             | 307    |
      | /profile/dashboard                                                       | /profile                                                                                                                                                                   | 307    |
      | /profile/dashboard?jwt=                                                  | /profile?jwt=                                                                                                                                                              | 307    |
      | /profile/dashboard?foo=bar                                               | /profile?foo=bar                                                                                                                                                           | 307    |
      | /member-uebersicht                                                       | /mitmachen                                                                                                                                                                 | 307    |
      | /goenner-uebersicht                                                      | /mitmachen                                                                                                                                                                 | 307    |
      | /spende                                                                  | /mitmachen                                                                                                                                                                 | 307    |
      | /spende?x=1                                                              | /mitmachen?x=1                                                                                                                                                             | 307    |
      | /unterstuetzen                                                           | /mitmachen                                                                                                                                                                 | 307    |
      | /a/                                                                      | /a                                                                                                                                                                         | 308    |
      | /a/tag/Kurz-News/                                                        | /a/tag/Kurz-News                                                                                                                                                           | 308    |
      | /author/                                                                 | /author                                                                                                                                                                    | 308    |
      | //spende                                                                 | /spende                                                                                                                                                                    | 308    |
      | /login?jwt=invalid                                                       | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile?jwt=invalid                                                     | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/abc?jwt=invalid                                    | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/deactivated?jwt=invalid                            | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /mitmachen?jwt=invalid                                                   | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |

  Scenario Outline: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                                                      | status |
      | /                                                         | 200    |
      | /?jwt=invalid                                             | 200    |
      | /mitmachen                                                | 200    |
      | /signup                                                   | 200    |
      | /a/basta-gibt-ihre-nationalratskandidatinnen-bekannt      | 200    |
      | /a/id/01a26505-af4f-7e72-9196-0a2656033f7a                | 200    |
      | /a/tag/Kurz-News                                          | 200    |
      | /a                                                        | 200    |
      | /author                                                   | 200    |
      | /author/giacumin-cattelan                                 | 200    |
      | /event                                                    | 200    |
      | /event/10236e6a-a003-4260-94c1-858390554b54               | 200    |
      | /impressum                                                | 200    |
      | /id/qCQaMw8koQ                                            | 200    |
      | /search?q=Basel                                           | 200    |
      | /search?q=2026                                            | 200    |
      | /login?mail=12345                                         | 200    |
      | /a/tag/Kurz-News?page=2                                   | 200    |
      | /author/giacumin-cattelan?page=2                          | 200    |
      | /login                                                    | 200    |
      | /profile                                                  | 200    |
      | /profile/subscription/abc                                 | 200    |
      | /profile/subscription/deactivated                         | 200    |
      | /llms.txt                                                 | 200    |
      | /api/health                                               | 200    |
      | /robots.txt                                               | 200    |
      | /sitemap-full-2025-02-26.xml                              | 200    |
      | /a/idee/basta-gibt-ihre-nationalratskandidatinnen-bekannt | 404    |
      | /a/tagx/foo                                               | 404    |
      | /tag                                                      | 404    |
      | /tag/a/b                                                  | 404    |
      | /profile/dashboard/foo                                    | 404    |
      | /index                                                    | 404    |
      | /this-page-does-not-exist                                 | 404    |
      | /deep/unknown/path                                        | 404    |
      | /404                                                      | 404    |
      | /a/nope-not-a-slug                                        | 404    |
      | /a/id/nope                                                | 404    |
      | /a/tag/nope-not-a-tag                                     | 404    |
      | /id/nope                                                  | 404    |
      | /author/nope-not-an-author                                | 404    |
      | /event/nope                                               | 404    |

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
