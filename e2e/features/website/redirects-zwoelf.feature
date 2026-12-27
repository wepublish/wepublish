@redirects @app:zwoelf
Feature: zwoelf redirects
  What www.zwoelf.ch answered on 2026-12-11, recorded before the TanStack
  migration so the port can be proven against it. Production already runs
  the TanStack build of feat/zwoelf-deploy: the "TanStack runtime" outlines
  are what that runtime does differently from master's Next build, which
  serves the /api/* feeds itself (200), 404s the .xml/.json aliases and
  redirects trailing slashes with 308.

  Tagged master-only: /profile/gift-codes (#3481) postdates the deploy
  branch, production answers 404 there; and a token-less /confirm-email is a
  302 on master (Next's createConfirmEmailPage, the shared TanStack route) but
  a 307 on production (the deploy branch's route before that fix), and /404
  is Next's pages/404.tsx (404) where production serves the CMS page (200).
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
      | path                              | status |
      | /profile/subscription/abc         | 200    |
      | /profile/subscription/deactivated | 200    |
      | /login?jwt=invalid                | 200    |
      | /llms.txt                         | 200    |
      | /api/health                       | 200    |
      | /index                            | 404    |
      | /this-page-does-not-exist         | 404    |
      | /a/nope-not-a-slug                | 404    |
      | /a/id/nope                        | 404    |
      | /a/tag/nope                       | 404    |
      | /id/nope                          | 404    |
      | /author/nope                      | 404    |
      | /event/nope                       | 404    |
      | /signup                           | 404    |
      | /welcome                          | 200    |
      | /confirm-email?token=invalid      | 200    |
      | /code/abc                         | 200    |

  @master-only
  Scenario Outline: Master only: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                | status |
      | /profile/gift-codes | 200    |
      | /404                | 404    |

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
      | path           | destination  | status |
      | /a/            | /a           | 307    |
      | /api/sitemap   | /sitemap.xml | 301    |
      | /api/rss-feed  | /rss.xml     | 301    |
      | /api/atom-feed | /atom.xml    | 301    |
      | /api/json-feed | /feed.json   | 301    |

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
