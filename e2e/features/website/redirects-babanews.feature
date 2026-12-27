@redirects @app:babanews
Feature: babanews redirects
  babanews has no production site and no reachable API, so unlike
  redirects-tsri.feature this is not a recording: the rows are what the Next
  app's code answered (apps/babanews before the TanStack migration), for a
  stack with any content. babanews' own next.config.js added no redirects;
  the /profile/subscription 308 is the shared next.config.js, the
  trailing-slash 308s Next's own, the 302s handleJwtLogin refusing an invalid
  ?jwt on /login and /profile. babanews never had the /profile/subscription/*
  pages, so those paths 404. /404 is pages/404.tsx (404, not the CMS page
  with that slug), and Next matched case-sensitively: /LOGIN and /Profile are
  CMS slugs the CMS does not have.

  The "TanStack runtime" outlines are what the port answers differently on
  purpose: Next served the feeds, the sitemap and llms.txt under /api/*
  itself (200) and 404ed the .xml/.json aliases; the TanStack build serves
  the aliases and redirects the legacy /api/* paths to them (301). The
  sitemap is in single mode, so every chunk 404s, as /api/sitemap/<chunk> did.

  Scenario Outline: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path                          | destination                                                                                                                                                                | status |
      | /profile/subscription         | /profile                                                                                                                                                                   | 308    |
      | /profile/subscription?foo=bar | /profile?foo=bar                                                                                                                                                           | 308    |
      | /PROFILE/Subscription         | /profile                                                                                                                                                                   | 308    |
      | /a//hallo-welt                | /a/hallo-welt                                                                                                                                                              | 308    |
      | /mitmachen/                   | /mitmachen                                                                                                                                                                 | 308    |
      | /a/                           | /a                                                                                                                                                                         | 308    |
      | /a/tag/kultur/                | /a/tag/kultur                                                                                                                                                              | 308    |
      | /author/                      | /author                                                                                                                                                                    | 308    |
      | /author/?page=2               | /author?page=2                                                                                                                                                             | 308    |
      | /event/                       | /event                                                                                                                                                                     | 308    |
      | /login?jwt=invalid            | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |
      | /profile?jwt=invalid          | /login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden. | 302    |

  Scenario Outline: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                              | status |
      | /                                 | 200    |
      | /?jwt=invalid                     | 200    |
      | /a                                | 200    |
      | /author                           | 200    |
      | /event                            | 200    |
      | /event?upcomingOnly=false         | 200    |
      | /search?q=Basel                   | 200    |
      | /search?q=2026                    | 200    |
      | /login                            | 200    |
      | /signup                           | 200    |
      | /profile                          | 200    |
      | /llms.txt                         | 200    |
      | /api/health                       | 200    |
      | /profile/subscription/abc         | 404    |
      | /profile/subscription/deactivated | 404    |
      | /this-page-does-not-exist         | 404    |
      | /deep/unknown/path                | 404    |
      | /a/nope-not-a-slug                | 404    |
      | /a/id/nope                        | 404    |
      | /a/tag/nope                       | 404    |
      | /id/nope                          | 404    |
      | /author/nope                      | 404    |
      | /event/nope                       | 404    |
      | /404                              | 404    |
      | /LOGIN                            | 404    |
      | /Profile                          | 404    |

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
      | /sitemap/pages | 404    |
      | /rss.xml       | 200    |
      | /atom.xml      | 200    |
      | /feed.json     | 200    |
