@redirects @app:kunstbulletin
Feature: kunstbulletin redirects
  What kunstbulletin.wepublish.cloud answered on 2026-12-11, recorded before
  the TanStack migration so the port can be proven against it. Production
  runs master's Next build as of 89acd707f3; the site has no content yet (no
  page, article, navigation or member plan). The trailing-slash 308s are
  Next's own; the 302s are handleJwtLogin refusing an invalid ?jwt.

  Tagged master-only: /llms.txt (#3322), /confirm-email (#3130) and
  /profile/gift-codes (#3481) postdate the production deploy, which
  answers 404 there; run against production with --grep-invert @master-only.

  Tagged needs-master-api: master's content queries fail against the
  production API (GRAPHQL_VALIDATION_FAILED, it lags master's schema), so
  a server built from master answers these with 500 or 200 until the API is
  redeployed; run against such a server with --grep-invert @needs-master-api.

  Scenario Outline: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path                                          | destination                                                                                                                                                                | status |
      | /profile/subscription                         | /profile                                                                                                                                                                   | 308    |
      | /profile/subscription?foo=bar                 | /profile?foo=bar                                                                                                                                                           | 308    |
      | /a/                                           | /a                                                                                                                                                                         | 308    |
      | /mitmachen/                                   | /mitmachen                                                                                                                                                                 | 308    |
      | /profile/subscription/deactivated/            | /profile/subscription/deactivated                                                                                                                                          | 308    |
      | /a//                                          | /a/                                                                                                                                                                        | 308    |
      | /a///                                         | /a/                                                                                                                                                                        | 308    |
      | /a//b                                         | /a/b                                                                                                                                                                       | 308    |
      | /a//b/                                        | /a/b/                                                                                                                                                                      | 308    |
      | /a/?x=1                                       | /a?x=1                                                                                                                                                                     | 308    |
      | /favicon.ico/                                 | /favicon.ico                                                                                                                                                               | 308    |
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
      | /profile/subscription/abc         | 200    |
      | /profile/subscription/deactivated | 200    |
      | /signup?jwt=invalid               | 200    |
      | /login?intended=/profile          | 200    |
      | /mitmachen                        | 200    |
      | /a                                | 200    |
      | /author                           | 200    |
      | /event                            | 200    |
      | /search?q=Kunst                   | 200    |
      | /api/health                       | 200    |
      | /api/sitemap                      | 200    |
      | /api/rss-feed                     | 200    |
      | /api/atom-feed                    | 200    |
      | /api/json-feed                    | 200    |
      | /a/tag/nope                       | 404    |
      | /author/nope                      | 404    |
      | /event/nope                       | 404    |
      | /p/mitmachen                      | 404    |
      | /deep/unknown/path                | 404    |
      | /404                              | 404    |

  @needs-master-api
  Scenario Outline: Content: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                      | status |
      | /                         | 200    |
      | /?jwt=invalid             | 200    |
      | /this-page-does-not-exist | 404    |
      | /index                    | 404    |
      | /a/nope-not-a-slug        | 404    |
      | /a/id/nope                | 404    |
      | /id/nope                  | 404    |

  @master-only
  Scenario Outline: Master only: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                | status |
      | /llms.txt           | 200    |
      | /api/llms           | 200    |
      | /profile/gift-codes | 200    |

  @master-only
  Scenario Outline: Master only: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path           | destination | status |
      | /confirm-email | /login      | 302    |
