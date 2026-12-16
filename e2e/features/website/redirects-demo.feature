@redirects @app:demo
Feature: demo redirects
  What demo.wepublish.works answered on 2026-12-12, recorded before the
  TanStack migration so the port can be proven against it. demo has no
  production; staging runs master's Next build (39428cf28a). demo's own
  next.config.js has no redirects: the /profile/subscription 308 is the
  shared next.config.js (case-insensitive, query kept), the trailing- and
  double-slash 308s are Next's own, the 302s handleJwtLogin refusing an
  invalid ?jwt (/mitmachen too: SubscribePage.getInitialProps runs it).
  One 308 collapses every run of slashes, the next drops the trailing one;
  a public/ file's trailing slash 308s too. Routes match case-sensitively
  (/Profile is a CMS slug lookup, 404). Rows for those, /confirm-email and
  /profile/gift-codes re-checked on staging and the local Next build
  2026-12-13.

  /404 is pages/404.tsx served as a page: 404, although the CMS has a page
  with the slug "404" that /$slug would otherwise answer with 200.

  The "TanStack runtime" outlines are what the port answers differently on
  purpose: Next served the feeds, the sitemap and llms.txt under /api/*
  itself (200) and 404ed the .xml/.json aliases; the TanStack build serves
  the aliases and redirects the legacy /api/* paths to them (301).

  Scenario Outline: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path                                          | destination                                                                                                                                                                | status |
      | /profile/subscription                         | /profile                                                                                                                                                                   | 308    |
      | /profile/subscription?foo=bar                 | /profile?foo=bar                                                                                                                                                           | 308    |
      | /PROFILE/Subscription                         | /profile                                                                                                                                                                   | 308    |
      | /a/                                           | /a                                                                                                                                                                         | 308    |
      | /mitmachen/                                   | /mitmachen                                                                                                                                                                 | 308    |
      | /impressum/                                   | /impressum                                                                                                                                                                 | 308    |
      | /a/tag/Politik/                               | /a/tag/Politik                                                                                                                                                             | 308    |
      | /author/?page=2                               | /author?page=2                                                                                                                                                             | 308    |
      | /a//hallo-welt                                | /a/hallo-welt                                                                                                                                                              | 308    |
      | /a//                                          | /a/                                                                                                                                                                        | 308    |
      | /a///                                         | /a/                                                                                                                                                                        | 308    |
      | /a//b/                                        | /a/b/                                                                                                                                                                      | 308    |
      | /a/?x=1                                       | /a?x=1                                                                                                                                                                     | 308    |
      | /profile/subscription/deactivated/            | /profile/subscription/deactivated                                                                                                                                          | 308    |
      | /favicon.ico/                                 | /favicon.ico                                                                                                                                                               | 308    |
      | /robots.txt/                                  | /robots.txt                                                                                                                                                                | 308    |
      | /confirm-email                                | /login                                                                                                                                                                     | 302    |
      | /login?jwt=invalid                            | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile?jwt=invalid                          | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /mitmachen?jwt=invalid                        | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/abc?jwt=invalid         | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/deactivated?jwt=invalid | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |

  Scenario Outline: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                                        | status |
      | /                                           | 200    |
      | /?jwt=invalid                               | 200    |
      | /mitmachen                                  | 200    |
      | /impressum                                  | 200    |
      | /ueber-uns                                  | 200    |
      | /agenda                                     | 200    |
      | /id/7b0a2d9b-ca09-47db-ba13-ecebf221a2f8    | 200    |
      | /a/hallo-welt                               | 200    |
      | /a/id/01a15a01-7528-7b05-ba34-1d20ee905132  | 200    |
      | /a/tag/Politik                              | 200    |
      | /a                                          | 200    |
      | /author                                     | 200    |
      | /author/nerd                                | 200    |
      | /event                                      | 200    |
      | /event/5f75a1a8-853e-408c-bb5b-cc45c43a3168 | 200    |
      | /search?q=Dorf                              | 200    |
      | /login                                      | 200    |
      | /login?intended=/profile                    | 200    |
      | /signup                                     | 200    |
      | /signup?jwt=invalid                         | 200    |
      | /profile                                    | 200    |
      | /profile/subscription/abc                   | 200    |
      | /profile/subscription/deactivated           | 200    |
      | /profile/gift-codes                         | 200    |
      | /confirm-email?token=invalid                | 200    |
      | /llms.txt                                   | 200    |
      | /api/health                                 | 200    |
      | /404                                        | 404    |
      | /index                                      | 404    |
      | /this-page-does-not-exist                   | 404    |
      | /deep/unknown/path                          | 404    |
      | /a/nope-not-a-slug                          | 404    |
      | /a/id/nope                                  | 404    |
      | /a/tag/nope                                 | 404    |
      | /id/nope                                    | 404    |
      | /author/nope                                | 404    |
      | /event/nope                                 | 404    |
      | /Profile                                    | 404    |
      | /LOGIN                                      | 404    |
      | /A                                          | 404    |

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
      | path         | status |
      | /sitemap.xml | 200    |
      | /rss.xml     | 200    |
      | /atom.xml    | 200    |
      | /feed.json   | 200    |
