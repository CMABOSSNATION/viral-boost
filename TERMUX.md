# Testing VIRAL BOOST on your phone (Termux)

No Cloudflare account, no domain, no real money. Everything runs on your phone: the real app code, a real SQLite database file,
a **fake LivePay** and an **inbox** that shows the emails the app would send.

## 1. One-time setup (copy each line into Termux)
```
termux-setup-storage
pkg update -y && pkg install -y nodejs-lts unzip
termux-wake-lock
cd ~ && unzip -o ~/storage/downloads/socialboost-phase5-termux.zip
cd socialboost && bash scripts/termux-dev.sh
```
(If you saved the zip somewhere other than Downloads, change that path.)
The first run installs packages (a few minutes) and asks for **your email**: that account becomes the admin.
When you see **READY**, open Chrome and go to **http://localhost:5173**. Keep Termux running in the background (that is what `termux-wake-lock` is for).

Stop: Ctrl+C in Termux. Start again later: `cd ~/socialboost && bash scripts/termux-dev.sh`.

## 2. The dev tools page: http://localhost:5173/dev
| Tool | What it does |
|---|---|
| Inbox | Shows the verification and password-reset emails the app "sent". Tap the link. |
| Fake LivePay | Lists payment requests. **Approve** = customer paid. Also: reject, wrong amount, forged webhook, replayed webhook. |
| Give test coins | Adds coins to any email through the real ledger. |
| Simulated network | All your test accounts come from one phone, so anti-duplicate rules would trigger. Pick a different "network" before registering each account. |
| Make admin / Run background jobs / Reset rate limits / Database counts | Shortcuts. |

## 3. Test script (about 30 minutes)
Use **Simulated network 1** for account A, **2** for B, **3** for C.

1. **Register A** with the admin email you gave. Open `/dev` > Inbox, tap the verify link. Expect a welcome reward of **100 SC**, and an **Admin** button on the dashboard.
2. **Buy coins**: Shop > Starter > MTN, number `0771234567` > Pay. Open `/dev` > Fake LivePay > **Approve**. Within ~30 s the wallet shows **+500 SC**. Try again with **Customer rejects**, **Approve (wrong amount)** and **Send FORGED webhook**: coins must NOT be added.
3. **Admin console** (Admin on the dashboard): edit a coin package price, a reward amount, and a setting. Check the Audit log.
4. **Create a campaign** (Campaigns > New): reward 5, budget 100. Save, then **Fund & submit**. Admin > Campaigns > **Approve**.
5. **Register B** (network 2) and verify. **Discover** > open the campaign > Start > Open > wait the countdown > **Claim**. Expect **+5 SC**. Try claiming early and claiming twice.
6. Back on A: Campaigns > **Stats** shows 1 completion. Budget spent is 6 (5 reward + platform fee).
7. **Referral**: copy B's referral link, register **C** (network 3) with it, verify, complete a task. B receives **50 SC**.
8. **Survey**: Admin > Surveys > create one with an attention check > Publish. As B, take it and pass it (reward). As C, fail the attention check (no reward).
9. **Plans**: subscribe to Creator with the fake LivePay. Check Plans shows it active and Analytics unlocks trends.
10. **Contact form** (public site) > send. Admin > **Inbox** shows it.
11. **Safety**: Admin > Users > suspend C. C can no longer log in. Restore.
12. **Real links (new)**: Campaigns > New. Paste a real public TikTok video link, choose **Like**, reward 5, budget 100, save, **Fund & submit**, then approve it in Admin. As B open Discover: the real TikTok player should show inside the sheet (needs internet). Start > **Open on TikTok** > come back > tick the box > **Submit**. Expect "Submitted for review" and **no coins yet**.
    On A: Campaigns > **Review claims** > **Approve**: B gets +5 SC. Repeat with a **Comment** campaign (B pastes the comment) and **Reject** one: B sees the reason under Discover > My submissions and can Dispute.
    Also try a `vm.tiktok.com/...` share link, a YouTube link and a plain website link (website only allows Watch / visit).
13. **Public site**: click every page, toggle dark mode, open /faq and /pricing on a narrow screen.

## 3b. Automatic tests (1 minute)
```
cd ~/socialboost && npm install --ignore-scripts --legacy-peer-deps && npm test
```
All tests should pass (they run the real claim, approve, reject and link code against a temporary database).

## 4. If something breaks
Run these and send me the output:
```
cd ~/socialboost
tail -n 40 .logs/api.log
tail -n 40 .logs/web.log
node -v
```
| Symptom | Fix |
|---|---|
| "Node is too old" / "no built-in SQLite" | `pkg upgrade -y nodejs-lts` |
| `npm install` fails | `rm -rf node_modules && npm install --ignore-scripts --legacy-peer-deps` |
| Page says "Forbidden origin" (403) | Use `http://localhost:5173` exactly (not another address) |
| Blank page | Read `.logs/web.log` |
| Port already in use | `pkill -f tsx; pkill -f vite` then start again |
| Start over with a clean database | `rm -rf apps/api/.dev-data` |
| Update to a newer zip | Unzip over the folder (your `.dev.vars` and database are kept) |

## 5. What this does and does not prove
Proves: the app runs, screens work, payments/coins/campaign/survey flows behave, the fake LivePay exercises our payment handling.
Does not prove: real LivePay behaviour (webhook format and IP rules are still unconfirmed), real MTN/Airtel, social platform logins, email delivery, Cloudflare hosting.
