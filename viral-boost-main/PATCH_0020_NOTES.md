# Patch 0020: Artist pages, weekly chart, casting and gigs board

New pages (all public to read, no account): /artist/NAME-ID, /charts, /casting, /casting/ID.
Signed-in: /post-casting, /my-casting. Admin: new "Casting" tab.

- Artist pages: only approved artists. Songs, plays, gift button (no account needed), share button, link from each song page.
- Weekly chart: top songs and artists of the last 7 days from real listens.
- Casting: approved artists go live at once, others wait for admin approval. No phone numbers or links in posts. Scam/adult/pay-to-apply text is refused. 3 reports hide a post. Applicants give a phone number only the poster sees. 3 open posts per person.
- Sitemap now lists artist pages and live casting posts. Artist/casting pages get proper titles and descriptions when shared.
- New migration 0016 (casting tables).

ONE manual step for best search/share previews (wrangler.toml is not in this patch so your IDs are safe):
  cd ~/viral-boost
  sed -i 's#"/sitemap.xml"#"/sitemap.xml", "/artist/*", "/casting/*"#' apps/api/wrangler.toml
  grep -n run_worker_first -A4 apps/api/wrangler.toml
(the second command just shows the result; "/artist/*" and "/casting/*" should be in the list)
Without it everything still works, only the titles in link previews are generic.
