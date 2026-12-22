-- Persist the validated post-login destination with the one-time OAuth state.
-- Apply only to the dedicated customer-auth STAGING D1 database.
ALTER TABLE customer_oauth_states ADD COLUMN return_to TEXT NOT NULL DEFAULT '/';
