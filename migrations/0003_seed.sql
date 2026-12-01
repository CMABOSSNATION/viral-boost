-- Example defaults. Everything here becomes editable from the admin dashboard.
INSERT OR IGNORE INTO platform_settings (key, value, updated_at) VALUES
 ('welcome_max_accounts_per_ip', '5',   datetime('now')),   -- high on purpose: mobile carriers share IPs
 ('username_change_days',        '30',  datetime('now')),
 ('supported_countries',         '[]',  datetime('now')),   -- [] = all countries
 ('session_days',                '30',  datetime('now')),
 ('coin_expiry_days',            '0',   datetime('now'));   -- 0 = coins never expire

INSERT OR IGNORE INTO reward_rules (key,label,coins,updated_at) VALUES
 ('welcome','Verified registration',100,datetime('now')),
 ('sponsored_discovery','Sponsored content discovery',5,datetime('now')),
 ('survey','Eligible survey',20,datetime('now')),
 ('market_research','Market research task',15,datetime('now')),
 ('referral','Successful referral',50,datetime('now')),
 ('sponsored_task','Business-sponsored task',10,datetime('now'));

INSERT OR IGNORE INTO coin_packages (id,name,coins,price_ugx,sort_order,created_at,updated_at) VALUES
 ('pkg_starter','Starter',500,5000,1,datetime('now'),datetime('now')),
 ('pkg_creator','Creator',1500,12000,2,datetime('now'),datetime('now')),
 ('pkg_growth','Growth',4000,25000,3,datetime('now'),datetime('now')),
 ('pkg_professional','Professional',10000,50000,4,datetime('now'),datetime('now')),
 ('pkg_enterprise','Enterprise',25000,100000,5,datetime('now'),datetime('now'));

-- Placeholder prices: set real ones in admin.
INSERT OR IGNORE INTO subscription_plans (id,name,tier,price_ugx,created_at,updated_at) VALUES
 ('plan_free','Free','free',0,datetime('now'),datetime('now')),
 ('plan_creator','Creator','creator',15000,datetime('now'),datetime('now')),
 ('plan_business','Business','business',50000,datetime('now'),datetime('now')),
 ('plan_agency','Agency','agency',150000,datetime('now'),datetime('now'));

INSERT OR IGNORE INTO campaign_categories (id,name,platform,sort_order) VALUES
 ('cat_tiktok','TikTok content discovery','tiktok',1),
 ('cat_youtube','YouTube video discovery','youtube',2),
 ('cat_facebook','Facebook content discovery','facebook',3),
 ('cat_instagram','Instagram content discovery','instagram',4),
 ('cat_website','Website promotion','web',5),
 ('cat_music','Music discovery',NULL,6),
 ('cat_product','Product advertising',NULL,7),
 ('cat_business','Business promotion',NULL,8),
 ('cat_brand','Brand awareness',NULL,9),
 ('cat_survey','Sponsored surveys',NULL,10);
