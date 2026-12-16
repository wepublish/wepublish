@redirects @app:wepublish-site
Feature: wepublish-site redirects
  What wepublish.ch answered on 2026-12-12, recorded before the TanStack
  migration so the port can be proven against it. Production runs master's
  Next build with i18n locales default, de and fr: a page lives below /de or
  /fr, an address without one has the locale "default".

  The 307s to /de are apps/wepublish-site/proxy.ts: it sends a page view
  (sec-fetch-dest: document or an Accept with text/html) on an address
  without de or fr to /de, without the query, and leaves api, files and
  every other request alone. Those other requests get the default locale,
  whose content does not exist: its pages 404, the overviews answer 200.
  The 308s are next.config.js (/home, /das-projekt and the shared
  /profile/subscription), which Next applied below every locale prefix and
  ahead of the proxy, and Next's own trailing-slash canonicalisation.

  The "TanStack runtime" outlines are what the port answers differently on
  purpose: Next served the feeds, the sitemap and llms.txt under /api/*
  itself and 404ed the .xml/.json aliases; the TanStack build serves the
  aliases and redirects the legacy /api/* paths to them (301). An address
  that spells out the default locale (/default/...) is sent to the one
  without it: the router builds every default-locale link without the prefix.

  Scenario Outline: <path> sends a page view to <destination>
    When I request "<path>" as a page view without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path                                            | destination                                         | status |
      | /                                               | /de                                                 | 307    |
      | /start?x=1                                      | /de/start                                           | 307    |
      | /a/online-in-0-6-sekunden-statt-in-zwei-minuten | /de/a/online-in-0-6-sekunden-statt-in-zwei-minuten  | 307    |
      | /author                                         | /de/author                                          | 307    |
      | /xx/start                                       | /de/xx/start                                        | 307    |
      | /default                                        | /de                                                 | 307    |
      | /default/start                                  | /de/start                                           | 307    |
      | /home                                           | /                                                   | 308    |
      | /404                                            | /de/404                                             | 307    |

  Scenario Outline: <path> redirects
    When I request "<path>" without following redirects
    Then I am redirected to "<destination>" with status <status>

    Examples:
      | path                             | destination                   | status |
      | /home                            | /                             | 308    |
      | /home?x=1                        | /?x=1                         | 308    |
      | /de/home                         | /de                           | 308    |
      | /fr/home                         | /fr                           | 308    |
      | /default/home                    | /                             | 308    |
      | /Home                            | /                             | 308    |
      | /DE/HOME                         | /DE                           | 308    |
      | /das-projekt                     | /                             | 308    |
      | /de/das-projekt                  | /de                           | 308    |
      | /fr/das-projekt                  | /fr                           | 308    |
      | /profile/subscription            | /profile                      | 308    |
      | /de/profile/subscription         | /de/profile                   | 308    |
      | /fr/profile/subscription?foo=bar | /fr/profile?foo=bar           | 308    |
      | /de/                             | /de                           | 308    |
      | /fr/a/                           | /fr/a                         | 308    |
      | /de/home/                        | /de/home                      | 308    |
      | /apple-touch-icon.png/           | /apple-touch-icon.png         | 308    |
      | /favicon-96x96.png/              | /favicon-96x96.png            | 308    |
      | /favicon.ico/                    | /favicon.ico                  | 308    |
      | /favicon.svg/                    | /favicon.svg                  | 308    |
      | /robots.txt/                     | /robots.txt                   | 308    |
      | /site.webmanifest/               | /site.webmanifest             | 308    |
      | /web-app-manifest-192x192.png/   | /web-app-manifest-192x192.png | 308    |
      | /web-app-manifest-512x512.png/   | /web-app-manifest-512x512.png | 308    |
      | /wepublish-logo-alt.svg/         | /wepublish-logo-alt.svg       | 308    |
      | /wepublish-logo.svg/             | /wepublish-logo.svg           | 308    |

  Scenario Outline: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path                                                  | status |
      | /                                                     | 200    |
      | /de                                                   | 200    |
      | /fr                                                   | 200    |
      | /de/start                                             | 200    |
      | /fr/start                                             | 200    |
      | /DE/start                                             | 200    |
      | /fr/de-nous                                           | 200    |
      | /de/a                                                 | 200    |
      | /fr/a                                                 | 200    |
      | /de/a?page=2                                          | 200    |
      | /de/a/online-in-0-6-sekunden-statt-in-zwei-minuten    | 200    |
      | /fr/a/en-ligne-en-0-6-seconde-au-lieu-de-deux-minutes | 200    |
      | /de/a/id/01a2079a-574b-7450-b3b6-3c7e1862187b         | 200    |
      | /de/a/tag/news                                        | 200    |
      | /de/author                                            | 200    |
      | /de/author/karl-merkli                                | 200    |
      | /de/event                                             | 200    |
      | /de/id/cmrow16ni002c01p254s8wohv                      | 200    |
      | /author                                               | 200    |
      | /llms.txt                                             | 200    |
      | /de/llms.txt                                          | 200    |
      | /fr/llms.txt                                          | 200    |
      | /api/health                                           | 200    |
      | /start                                                | 404    |
      | /a/online-in-0-6-sekunden-statt-in-zwei-minuten       | 404    |
      | /xx/start                                             | 404    |
      | /de/nope                                              | 404    |
      | /fr/a/nope                                            | 404    |
      | /de/a/id/nope                                         | 404    |
      | /de/a/tag/nope                                        | 404    |
      | /de/author/nope                                       | 404    |
      | /de/event/nope                                        | 404    |
      | /de/id/nope                                           | 404    |
      | /de/x/y/z                                             | 404    |
      | /de/profile                                           | 404    |
      | /de/login                                             | 404    |
      | /de/api/health                                        | 404    |
      | /de/sitemap.xml                                       | 404    |
      | /apiary                                               | 404    |
      | /404                                                  | 404    |
      | /de/404                                               | 404    |
      | /fr/404                                               | 404    |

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
      | /default           | /              | 307    |
      | /default/start     | /start         | 307    |

  Scenario Outline: TanStack runtime: <path> answers <status>
    When I request "<path>"
    Then the response status is <status>

    Examples:
      | path           | status |
      | /sitemap.xml   | 200    |
      | /rss.xml       | 200    |
      | /atom.xml      | 200    |
      | /feed.json     | 200    |
      | /sitemap/pages | 404    |
