# Patch 0032: card diagnostics + country from IP  [applies on top of 0031]

- Admin > Cards now shows, for every card attempt, exactly what LivePay answered ("LivePay replied: HTTP 400 ..."). Use it to see why a card checkout fails. Migration 0026 adds the column.
- /api/geo returns the visitor's country from the IP address (Cloudflare). Unknown = treated as Uganda. Used by Add money: visitors outside Uganda see the card block first, with a note that the UGX list is for Uganda.
