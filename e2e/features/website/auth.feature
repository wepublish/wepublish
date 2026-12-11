@auth @mutating
Feature: Signing in
  Readers sign in without a password, through a link sent to their inbox,
  or with their password.

  @mail
  Scenario: A reader signs in with a magic link
    Given a reader "Mia"
    When "Mia" requests a login link on the login page
    And "Mia" follows the login link from the email
    Then "Mia" is signed in and sees their profile

  # hauptstadt's session lives in an HttpOnly cookie written by its own /api/cookie route.
  @app:hauptstadt
  Scenario: A reader signs in with a password
    Given a reader "Mia"
    When "Mia" signs in with their password on the login page
    Then "Mia" is signed in and sees their profile
    And the session is kept in an HttpOnly cookie
    And "Mia" is still signed in after reloading the page
