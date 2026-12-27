@redirects @app:neuewege
Feature: neuewege redirects
  What abos.neuewege.ch (the We.Publish site of Neue Wege; neuewege.ch is
  another, older site) answered on 2026-12-11, recorded before the TanStack
  migration so the port can be proven against it. Production already runs
  the TanStack build of nw-rebased-deploy: the "TanStack runtime" outlines
  are what that runtime does differently from master's Next build, which
  serves the /api/* feeds itself (200), 404s the .xml/.json aliases and
  redirects trailing slashes with 308. That build also keeps the renewal
  mail's /p/:path* links working (next.config.js#redirects() on that
  branch, not on master). Cloudflare in front of production also redirects
  "/" to /mitmachen (302); the app itself has no home page.

  Tagged master-only: what the deploy branch's older runtime answers
  differently from master (Next and the shared TanStack routes), checked
  again on 2026-12-14. /profile/gift-codes (#3481) and /confirm-email
  postdate the deploy branch (production 404s both); an invalid ?jwt= is a
  302 to /login?error=… on master (handleJwtLogin) and a 200 on production;
  /404 is Next's pages/404.tsx (404) where production serves the CMS page
  (200); /PROFILE is a 404 on Next and the port (case-sensitive routes)
  where production renders the profile page in the public window.
  Run against production with --grep-invert @master-only.

  Scenario Outline: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path                  | destination | status |
      | /profile/subscription | /profile    | 308    |

  Scenario Outline: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                                       | status |
      | /profile/subscription/abc                  | 200    |
      | /profile/subscription/deactivated          | 200    |
      | /signup                                    | 200    |
      | /mitmachen                                 | 200    |
      | /success                                   | 200    |
      | /a/erster-artikel                          | 200    |
      | /a/id/21dc2ee7-97e2-4a8e-a8fd-94fc8d3850ee | 200    |
      | /id/cmrdkhr0d00020145i7bu9bd1              | 200    |
      | /llms.txt                                  | 200    |
      | /api/health                                | 200    |
      | /index                                     | 404    |
      | /this-page-does-not-exist                  | 404    |
      | /a/nope-not-a-slug                         | 404    |
      | /a/id/nope                                 | 404    |
      | /a/tag/nope                                | 404    |
      | /id/nope                                   | 404    |
      | /author/nope                               | 404    |
      | /event/nope                                | 404    |

  @master-only
  Scenario Outline: Master only: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                | status |
      | /profile/gift-codes | 200    |
      | /404                | 404    |
      | /PROFILE            | 404    |

  @master-only
  Scenario Outline: Master only: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path                   | destination | status |
      | /confirm-email         | /login      | 302    |
      | /login?jwt=invalid     | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile?jwt=invalid   | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /mitmachen?jwt=invalid | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |

  Scenario Outline: TanStack runtime: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path           | destination  | status |
      | /a/            | /a           | 307    |
      | /mitmachen/    | /mitmachen   | 307    |
      | /api/sitemap   | /sitemap.xml | 301    |
      | /api/rss-feed  | /rss.xml     | 301    |
      | /api/atom-feed | /atom.xml    | 301    |
      | /api/json-feed | /feed.json   | 301    |

  Scenario Outline: Production only: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path               | destination      | status |
      | /p/profile?jwt=abc | /profile?jwt=abc | 307    |
      | /p/mitmachen       | /mitmachen       | 307    |

  Scenario Outline: TanStack runtime: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path         | status |
      | /sitemap.xml | 200    |
      | /rss.xml     | 200    |
      | /atom.xml    | 200    |
      | /feed.json   | 200    |
      | /api/llms    | 404    |
