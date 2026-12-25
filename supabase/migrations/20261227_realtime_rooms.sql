-- Apply after 20261226_room_chat.sql. Safe to run more than once.
-- Push room updates over Supabase Realtime (private Broadcast channels) instead of frequent polling.
--
-- Notices carry no message text — only "this message changed" (id + updated_at) or "members changed".
-- Clients then fetch the change through the API, so all permission checks and the hiding of removed
-- messages stay in one place, and Realtime (which keeps broadcast notices for a few days) never
-- stores chat content.

-- Who may listen to a room: its host and confirmed guests of a published gathering.
CREATE OR REPLACE FUNCTION public.mehfil_is_room_member(p_event_id TEXT, p_user_id TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.events e
    WHERE e.id = p_event_id AND e.status = 'published'
      AND (e.host_id = p_user_id OR EXISTS (
        SELECT 1 FROM public.requests r
        WHERE r.event_id = e.id AND r.user_id = p_user_id AND r.status = 'approved'))
  );
$$;
REVOKE ALL ON FUNCTION public.mehfil_is_room_member(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mehfil_is_room_member(TEXT, TEXT) TO authenticated, service_role;

-- Realtime Authorization: only room members can subscribe to the private channel "room:<event id>".
-- No INSERT policy, so clients cannot send on these channels; only the database triggers below do.
DROP POLICY IF EXISTS "Room members can receive room updates" ON realtime.messages;
CREATE POLICY "Room members can receive room updates" ON realtime.messages
  FOR SELECT TO authenticated
  USING (
    realtime.messages.extension = 'broadcast'
    AND realtime.topic() LIKE 'room:%'
    AND public.mehfil_is_room_member(substring(realtime.topic() FROM 6), (SELECT auth.uid())::text)
  );

-- Send a notice without ever failing the write that caused it (e.g. if Realtime is unavailable).
CREATE OR REPLACE FUNCTION public.mehfil_room_notice(p_event_id TEXT, p_event TEXT, p_payload JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM realtime.send(p_payload, p_event, 'room:' || p_event_id, true);
EXCEPTION WHEN OTHERS THEN
  NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.mehfil_room_notice(TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

-- A message was sent, removed, pinned or unpinned.
CREATE OR REPLACE FUNCTION public.mehfil_notify_message() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.mehfil_room_notice(NEW.event_id, 'message', jsonb_build_object('id', NEW.id, 'updatedAt', NEW.updated_at));
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS messages_room_notice ON public.messages;
CREATE TRIGGER messages_room_notice AFTER INSERT OR UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.mehfil_notify_message();

-- Someone joined or left the room (a request became, or stopped being, approved).
CREATE OR REPLACE FUNCTION public.mehfil_notify_members() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'approved'
     OR TG_OP = 'UPDATE' AND (OLD.status = 'approved') IS DISTINCT FROM (NEW.status = 'approved')
     OR TG_OP = 'UPDATE' AND OLD.checked_in IS DISTINCT FROM NEW.checked_in THEN
    PERFORM public.mehfil_room_notice(NEW.event_id, 'members', '{}'::jsonb);
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS requests_room_notice ON public.requests;
CREATE TRIGGER requests_room_notice AFTER INSERT OR UPDATE ON public.requests
  FOR EACH ROW EXECUTE FUNCTION public.mehfil_notify_members();

-- The gathering was cancelled: the room closes.
CREATE OR REPLACE FUNCTION public.mehfil_notify_event_closed() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.status = 'published' AND NEW.status <> 'published' THEN
    PERFORM public.mehfil_room_notice(NEW.id, 'closed', '{}'::jsonb);
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS events_room_notice ON public.events;
CREATE TRIGGER events_room_notice AFTER UPDATE OF status ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.mehfil_notify_event_closed();

-- Speeds up the per-person sending limit check.
CREATE INDEX IF NOT EXISTS idx_messages_event_user_created ON public.messages(event_id, user_id, created_at);
