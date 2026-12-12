@mutating @webhooks
Feature: Webhooks send on behalf of the person who set them up
  A webhook tells another system what happens here. It may only pass on what
  the person who set it up may read right now: when they lose that right, the
  webhook is paused and what it would have sent is not sent. Every message
  and every attempt to deliver it is in the delivery log.

  Scenario: An editor's webhook is paused once the editor may no longer read what it sends
    Given the target sends webhooks
    And an editor "Kim" who may manage webhooks and read articles and pages
    And "Kim" set up a webhook "Newsletter" for published articles and pages
    When "Kim" sends a test event "article.published" to the webhook "Newsletter"
    Then the delivery log shows an attempt to deliver "article.published" to the webhook "Newsletter"
    And the webhook "Newsletter" is active
    When "Kim" may no longer read pages
    And "Kim" sends a test event "page.published" to the webhook "Newsletter"
    Then the webhook "Newsletter" is paused because its creator may no longer read "CAN_GET_PAGE"
    And the delivery log shows that "page.published" was refused for the webhook "Newsletter" without reaching it
