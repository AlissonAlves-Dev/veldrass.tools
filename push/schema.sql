CREATE TABLE IF NOT EXISTS subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  bosses TEXT NOT NULL,
  leads TEXT NOT NULL,
  fired TEXT NOT NULL
);
