@editor
Feature: Editor smoke
  The editor is reachable and lets staff sign in. Paths are relative (no
  leading slash): the editor lives under /editor of the website and at the
  root of the editor host.

  @smoke
  Scenario: The editor shows its sign-in form
    Given I open "login"
    Then the editor asks for an email and a password
