# Patch 0028: any password, any username, login and register findable on Google  [applies on top of 0027]

- Passwords: any characters (letters, digits, spaces, symbols, emoji, any language), 6 to 256 characters. The "too easy to guess" list and the "cannot be your email or username" rule are gone. Stored as before (PBKDF2) but in a normalised form, so the same password typed on two phones matches; old accounts still log in (login tries the normalised form, then exactly as typed).
- Usernames: any characters, 2 to 30. Repeats are allowed: if the name is taken or reserved the person gets it with a few digits (mukasa-4821) instead of an error. Only control/invisible characters and / \ ? # % < > are blocked, because they break profile links or fake names. Changing a username in settings works the same way.
- Sign-up, login and reset forms: Show/Hide on the password, no auto-capitalise or autocorrect on email and password, a hint under the username box.
- Google: /login no longer has noindex and both /login and /register have real titles and descriptions; both are in sitemap.xml, linked in the footer, and sitemap lastmod is updated. After deploy, submit https://viral-boost.shop/sitemap.xml in Google Search Console (Sitemaps) and use URL Inspection > Request indexing for /login and /register.
- Tests: 4 new (accounts.test.ts).
