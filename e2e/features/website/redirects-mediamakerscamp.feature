@redirects @app:mediamakerscamp
Feature: mediamakerscamp redirects
  What mediamakerscamp.ch answered on 2026-12-12, recorded before the
  TanStack migration so the port can be proven against it. The app has no
  next.config.js redirects of its own: the /profile/subscription 308 is the
  shared next.config.js, the trailing-slash 308s Next's own, the 302s
  handleJwtLogin refusing an invalid ?jwt. The CMS has pages, authors and a
  404 page, but no articles, tags or events yet.

  Tagged master-only: /llms.txt (#3322), /profile/gift-codes (#3481) and
  /confirm-email (#3130) postdate the production deploy, which answers 404
  there; run against production with --grep-invert @master-only.

  Tagged needs-master-api: master's page and article queries fail against
  the production API (GRAPHQL_VALIDATION_FAILED on blocksChangeAt and the
  gift code blocks, it lags master's schema), so a server built from master
  answers these wrongly until the API is redeployed; run against such a
  server with --grep-invert @needs-master-api.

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
      | /teilnahme/                                   | /teilnahme                                                                                                                                                                 | 308    |
      | /teilnahme/?x=1                               | /teilnahme?x=1                                                                                                                                                             | 308    |
      | /mitmachen/                                   | /mitmachen                                                                                                                                                                 | 308    |
      | /author/olga-baranova/                        | /author/olga-baranova                                                                                                                                                      | 308    |
      | /profile/subscription/deactivated/            | /profile/subscription/deactivated                                                                                                                                          | 308    |
      | /login?jwt=invalid                            | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile?jwt=invalid                          | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /mitmachen?jwt=invalid                        | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/abc?jwt=invalid         | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile/subscription/deactivated?jwt=invalid | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |

  Scenario Outline: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                              | status |
      | /mitmachen                        | 200    |
      | /a                                | 200    |
      | /author                           | 200    |
      | /author/olga-baranova             | 200    |
      | /event                            | 200    |
      | /search?q=Camp                    | 200    |
      | /login                            | 200    |
      | /login?intended=/profile          | 200    |
      | /signup                           | 200    |
      | /signup?jwt=invalid               | 200    |
      | /profile                          | 200    |
      | /profile/subscription/abc         | 200    |
      | /profile/subscription/deactivated | 200    |
      | /api/health                       | 200    |
      | /a/tag/nope                       | 404    |
      | /author/nope                      | 404    |
      | /event/nope                       | 404    |
      | /deep/unknown/path                | 404    |
      | /404                              | 404    |

  Scenario Outline: <path> keeps its search value as a string
    When I request "<path>" without following redirects
    Then the response status is <status>

    Examples:
      | path                      | status |
      | /search?q=2026            | 200    |
      | /login?mail=12345         | 200    |
      | /mitmachen?mail=12345     | 200    |
      | /profile?emailConfirmed=1 | 200    |

  @needs-master-api
  Scenario Outline: Content: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                          | status |
      | /                             | 200    |
      | /?jwt=invalid                 | 200    |
      | /teilnahme                    | 200    |
      | /programm                     | 200    |
      | /kontakt                      | 200    |
      | /ueber-uns                    | 200    |
      | /teilnehmende                 | 200    |
      | /id/cmqggq7vs000z01p28jkl7r03 | 200    |
      | /this-page-does-not-exist     | 404    |
      | /index                        | 404    |
      | /p/mitmachen                  | 404    |
      | /a/nope-not-a-slug            | 404    |
      | /a/id/nope                    | 404    |
      | /id/nope                      | 404    |

  @master-only
  Scenario Outline: Master only: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                         | status |
      | /llms.txt                    | 200    |
      | /profile/gift-codes          | 200    |
      | /confirm-email?token=invalid | 200    |

  @master-only
  Scenario Outline: Master only: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path           | destination | status |
      | /confirm-email | /login      | 302    |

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
