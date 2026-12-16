@redirects @app:tsri
Feature: tsri redirects
  What tsri.ch answered on 2026-12-11, recorded before the TanStack migration
  so the port can be proven against it. Production runs master's Next build
  (3b49fd7318, the merge of #3489 that removed the /mitmachen route: the path
  is now the CMS page "mitmachen"). The 307s are apps/tsri/next.config.js
  (permanent: false), the /profile/subscription 308 the shared next.config.js,
  the trailing-slash 308s Next's own (the CMS category links end in a slash),
  the 302s handleJwtLogin refusing an invalid ?jwt.

  /a/:id((?!tag|preview|id).*)/:slug is a regex, not a segment match: the
  lookahead excludes every id that merely starts with tag, preview or id
  (/a/idee/… 404s) and the id may span segments (/a/1/2/x goes to /a/x).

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
      | path                                                                                                 | destination                                                                                                                                                                | status |
      | /profile/subscription                                                                                | /profile                                                                                                                                                                   | 308    |
      | /profile/subscription?foo=bar                                                                        | /profile?foo=bar                                                                                                                                                           | 308    |
      | /a/123/zuercher-stimmvolk-wird-ueber-entsorgungscoupons-entscheiden                                  | /a/zuercher-stimmvolk-wird-ueber-entsorgungscoupons-entscheiden                                                                                                            | 307    |
      | /a/01a25fdb-0aa5-7b54-8656-48f7c054fe2f/zuercher-stimmvolk-wird-ueber-entsorgungscoupons-entscheiden | /a/zuercher-stimmvolk-wird-ueber-entsorgungscoupons-entscheiden                                                                                                            | 307    |
      | /a/123/foo/bar                                                                                       | /a/bar                                                                                                                                                                     | 307    |
      | /zh/rubrik/politik                                                                                   | /a/tag/politik                                                                                                                                                             | 307    |
      | /zh/rubrik/politik?x=1                                                                               | /a/tag/politik?x=1                                                                                                                                                         | 307    |
      | /redaktion                                                                                           | /author                                                                                                                                                                    | 307    |
      | /redaktion?foo=bar                                                                                   | /author?foo=bar                                                                                                                                                            | 307    |
      | /agenda                                                                                              | /event                                                                                                                                                                     | 307    |
      | /account/profile                                                                                     | /profile                                                                                                                                                                   | 307    |
      | /account/subscriptions                                                                               | /profile                                                                                                                                                                   | 307    |
      | /fluchtmigration-cricket                                                                             | /a/schnuppertraining-cricket-der-populaerste-sport-afghanistans                                                                                                            | 307    |
      | /fluchtmigration-podium-arbeitsmarkt                                                                 | /a/podium-wie-zugaenglich-ist-unser-arbeitsmarkt                                                                                                                           | 307    |
      | /fluchtmigration-mitmachmarkt                                                                        | /a/mitmachmarkt-wo-kann-ich-mich-engagieren                                                                                                                                | 307    |
      | /tipp                                                                                                | /a/crowdfunding-tsueritipp                                                                                                                                                 | 307    |
      | /wohnen2025                                                                                          | /a/save-the-date-fokus-wohnen-2025                                                                                                                                         | 307    |
      | /a/                                                                                                  | /a                                                                                                                                                                         | 308    |
      | /a/tag/politik/                                                                                      | /a/tag/politik                                                                                                                                                             | 308    |
      | /author/                                                                                             | /author                                                                                                                                                                    | 308    |
      | /login?jwt=invalid                                                                                   | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile?jwt=invalid                                                                                 | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/abc?jwt=invalid                                                                | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/deactivated?jwt=invalid                                                        | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |

  Scenario Outline: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                                                                 | status |
      | /                                                                    | 200    |
      | /?jwt=invalid                                                        | 200    |
      | /mitmachen                                                           | 200    |
      | /mitmachen?jwt=invalid                                               | 200    |
      | /a/zuercher-stimmvolk-wird-ueber-entsorgungscoupons-entscheiden      | 200    |
      | /a/tag/wohnen                                                        | 200    |
      | /a/id/01a25fdb-0aa5-7b54-8656-48f7c054fe2f                           | 200    |
      | /a                                                                   | 200    |
      | /author                                                              | 200    |
      | /event                                                               | 200    |
      | /search?q=Velo                                                       | 200    |
      | /search?q=2026                                                       | 200    |
      | /login?mail=12345                                                    | 200    |
      | /a/tag/wohnen?page=2                                                 | 200    |
      | /author/dagmar-schraeder?page=2                                      | 200    |
      | /login                                                               | 200    |
      | /profile                                                             | 200    |
      | /profile/subscription/abc                                            | 200    |
      | /profile/subscription/deactivated                                    | 200    |
      | /llms.txt                                                            | 200    |
      | /api/health                                                          | 200    |
      | /a/preview/foo                                                       | 404    |
      | /a/idee/zuercher-stimmvolk-wird-ueber-entsorgungscoupons-entscheiden | 404    |
      | /zh/rubrik                                                           | 404    |
      | /redaktion/foo                                                       | 404    |
      | /account                                                             | 404    |
      | /signup                                                              | 404    |
      | /index                                                               | 404    |
      | /this-page-does-not-exist                                            | 404    |
      | /deep/unknown/path                                                   | 404    |
      | /a/nope-not-a-slug                                                   | 404    |
      | /a/id/nope                                                           | 404    |
      | /a/tag/nope                                                          | 404    |
      | /id/nope                                                             | 404    |
      | /author/nope                                                         | 404    |
      | /event/nope                                                          | 404    |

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
