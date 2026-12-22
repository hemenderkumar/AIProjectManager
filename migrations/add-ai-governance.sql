-- AI governance: per-organization AI switch.
-- ON = everything runs; AUTO_PAUSED = no automatic/background AI; ALL_PAUSED = no AI at all.
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS ai_mode text NOT NULL DEFAULT 'ON';
