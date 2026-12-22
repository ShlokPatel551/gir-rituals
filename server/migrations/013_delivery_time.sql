-- Delivery window the customer chose (a key of DELIVERY_TIMES). NULL on older subscriptions.
ALTER TABLE subscriptions ADD COLUMN delivery_time TEXT;
