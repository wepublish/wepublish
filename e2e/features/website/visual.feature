Feature: Visual regression
  Every page recorded in e2e/visual/urls/<app>.json renders as it did when
  the screenshot baseline was taken (e2e/README.md, "Visual regression").

  @visual
  Scenario Outline: Pages look the same at <width>px
    Given a viewport <width>px wide
    Then every recorded page matches its screenshot

    Examples:
      | width |
      | 375   |
      | 600   |
      | 900   |
      | 1200  |
      | 1536  |
      | 1920  |
