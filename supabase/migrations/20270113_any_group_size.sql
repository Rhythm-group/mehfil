-- Hosts choose the group size, with no upper limit (it stopped at 50 here, and 20 in the app).
-- Still at least two people: the host and one guest. Safe to run more than once.
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_capacity_check;
ALTER TABLE public.events ADD CONSTRAINT events_capacity_check CHECK (capacity >= 2);
