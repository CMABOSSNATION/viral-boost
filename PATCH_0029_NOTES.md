# Patch 0029: Google indexing fixes  [applies on top of 0028]

Audit result: sitemap.xml already lists every public page plus songs, items, artists, castings, gigs, services and providers; /video has its own video-sitemap.xml. Fixed what was stopping pages from being found:
1. site.config.json "url" was the placeholder https://viralboost.example. If the GitHub variable SITE_URL was empty, canonical links, the sitemap and robots.txt would all point at that fake domain. Now https://viral-boost.shop.
2. robots.txt blocked by prefix: "Disallow: /market" also blocked /marketplace and "/social" blocked /social-media-marketing-uganda. Disallow rules are now exact (path, path/ and path?). Tested against all 44 indexable pages: none blocked; app pages (dashboard, wallet, admin, /market, /video/search ...) still blocked.
3. /verify landing page is searchable now (a page for one document's code stays noindex). /contact has a proper title.
Still noindex on purpose: /video/search, /video/download, /receipts/verify, and any /verify/CODE page.
