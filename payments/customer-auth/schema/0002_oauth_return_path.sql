-- Persist the validated post-login destination with the one-time OAuth state.
-- Apply only to dedicated customer-auth staging or Preview D1 databases.
ALTER TABLE customer_oauth_states ADD COLUMN return_to TEXT NOT NULL DEFAULT '/';
