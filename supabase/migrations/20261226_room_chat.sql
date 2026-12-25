-- Apply after 20261225_host_identity_and_listings.sql. Safe to run more than once.
-- Room chat: hosts can pin one message and remove messages; authors can delete their own.
-- updated_at lets clients fetch only what changed since their last check.

ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
UPDATE public.messages SET updated_at = created_at WHERE updated_at IS NULL;
ALTER TABLE public.messages ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.messages ALTER COLUMN updated_at SET NOT NULL;

ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS deleted_by TEXT REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_messages_event_updated ON public.messages(event_id, updated_at);
-- At most one pinned message per room.
CREATE UNIQUE INDEX IF NOT EXISTS messages_one_pinned_per_event ON public.messages(event_id) WHERE pinned_at IS NOT NULL;

GRANT ALL ON public.messages TO service_role;
