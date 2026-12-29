-- OPTIONAL Supabase Realtime migration. Run again for v0.7.0 in the Supabase SQL editor as owner.
-- BI Sales uses its own sessions, not Supabase Auth. Each active browser session gets
-- an unpredictable, short-lived capability topic. Only an empty refresh signal is
-- transmitted; all CRM reads still go through cookie-authenticated, scoped APIs.
BEGIN;
CREATE TABLE IF NOT EXISTS bi_sales.realtime_channels (
 session_hash text PRIMARY KEY REFERENCES bi_sales.sessions(token) ON DELETE CASCADE,
 topic text NOT NULL UNIQUE,
 expires bigint NOT NULL
);
REVOKE ALL ON bi_sales.realtime_channels FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.bi_sales_realtime_topic_allowed(candidate text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM bi_sales.realtime_channels c
 JOIN bi_sales.sessions s ON s.token=c.session_hash JOIN bi_sales.users u ON u.id=s.user_id
 WHERE c.topic=candidate AND c.expires>extract(epoch from now())*1000
 AND s.expires>extract(epoch from now())*1000 AND u.active=1)
$$;
REVOKE ALL ON FUNCTION public.bi_sales_realtime_topic_allowed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bi_sales_realtime_topic_allowed(text) TO anon;
DROP POLICY IF EXISTS bi_sales_receive_refresh ON realtime.messages;
CREATE POLICY bi_sales_receive_refresh ON realtime.messages FOR SELECT TO anon
 USING (extension='broadcast' AND public.bi_sales_realtime_topic_allowed(realtime.topic()));
-- Only generic invalidation, not lead details or actor identities, crosses the socket.
CREATE OR REPLACE FUNCTION bi_sales.broadcast_refresh() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 DECLARE dest record; target_team integer; owner_id integer; agent_id integer; previous_owner integer; previous_team integer; actor_team integer; reviewer_id integer;
 BEGIN
 IF NEW.action NOT IN ('LEAD_CREATED','LEAD_UPDATED','CUSTOMER_ENTRY_SAVED','TARGET_REVIEWED','TARGET_ESCALATED','BULK_ASSIGNED','CALL_STARTED','CALL_DISPOSITION','CALL_AUDITED','AUDIT_ASSIGNED','DAILY_TARGET_UPDATED','COACHING_ASSIGNED','SALE_VALUE_APPROVED','CLIENT_PAYMENT_RECORDED','PROJECT_HANDOVER_UPDATED','COMMISSION_PAID','LOGIN_SUCCESS','LOGOUT_SUCCESS','AVAILABILITY_CHANGED','DAILY_SUBMITTED','INCENTIVE_APPROVED','WORKDAY_EXCEPTION_UPDATED','PROVIDER_RECORDING_IMPORTED','INCOMPLETE_CALL_ALERT') THEN RETURN NEW; END IF;
 IF NEW.lead_id IS NOT NULL THEN SELECT l.team_id,l.owner_id INTO target_team,owner_id FROM bi_sales.leads l WHERE l.id=NEW.lead_id; END IF;
 IF NEW.call_id IS NOT NULL THEN SELECT c.team_id,c.agent_id INTO target_team,agent_id FROM bi_sales.calls c WHERE c.id=NEW.call_id; END IF;
 IF NEW.action IN ('DAILY_TARGET_UPDATED','INCENTIVE_APPROVED','WORKDAY_EXCEPTION_UPDATED') THEN SELECT u.team_id,u.id INTO target_team,agent_id FROM bi_sales.users u WHERE u.id=(NEW.detail::jsonb->>'agent_id')::integer; END IF;
 IF NEW.action IN ('LEAD_UPDATED','BULK_ASSIGNED') THEN
   previous_owner=CASE WHEN NEW.action='BULK_ASSIGNED' THEN (NEW.detail::jsonb->>'from')::integer ELSE (NEW.detail::jsonb->>'previous_owner')::integer END;
   previous_team=(NEW.detail::jsonb->>'previous_team')::integer;
 END IF;
 IF NEW.action='AUDIT_ASSIGNED' THEN reviewer_id=(NEW.detail::jsonb->>'auditor_id')::integer; END IF;
 IF NEW.action IN ('TARGET_REVIEWED','TARGET_ESCALATED') THEN SELECT u.team_id,u.id INTO target_team,agent_id FROM bi_sales.users u WHERE u.id=(NEW.detail::jsonb->>'agent_id')::integer; END IF;
 IF NEW.action IN ('LOGIN_SUCCESS','LOGOUT_SUCCESS','AVAILABILITY_CHANGED','DAILY_SUBMITTED') THEN SELECT u.team_id INTO actor_team FROM bi_sales.users u WHERE u.id=NEW.actor_id; END IF;
 FOR dest IN SELECT ch.topic FROM bi_sales.realtime_channels ch JOIN bi_sales.sessions s ON s.token=ch.session_hash JOIN bi_sales.users u ON u.id=s.user_id WHERE u.active=1 AND ch.expires>extract(epoch from now())*1000 AND s.expires>extract(epoch from now())*1000 AND (u.role='ADMIN' OR u.id=NEW.actor_id OR u.id=owner_id OR u.id=agent_id OR u.id=previous_owner OR u.id=reviewer_id OR (u.role IN ('MANAGER','TL','AUDITOR') AND (u.team_id=target_team OR u.team_id=previous_team OR u.team_id=actor_team))) LOOP
   PERFORM realtime.send('{}'::jsonb,'refresh',dest.topic,true);
 END LOOP;
 RETURN NEW;
 EXCEPTION WHEN OTHERS THEN
 -- Availability takes precedence; polling covers dropped refreshes.
 RAISE WARNING 'BI Sales realtime refresh unavailable'; RETURN NEW;
 END $$;
REVOKE ALL ON FUNCTION bi_sales.broadcast_refresh() FROM PUBLIC;
DROP TRIGGER IF EXISTS bi_sales_refresh ON bi_sales.events;
CREATE TRIGGER bi_sales_refresh AFTER INSERT ON bi_sales.events FOR EACH ROW EXECUTE FUNCTION bi_sales.broadcast_refresh();
-- Direct recipient-only invalidation for notification creation and read state.
CREATE OR REPLACE FUNCTION bi_sales.broadcast_notification_refresh() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 DECLARE dest record;
 BEGIN
 FOR dest IN SELECT ch.topic FROM bi_sales.realtime_channels ch JOIN bi_sales.sessions s ON s.token=ch.session_hash JOIN bi_sales.users u ON u.id=s.user_id WHERE u.id=NEW.user_id AND u.active=1 AND ch.expires>extract(epoch from now())*1000 AND s.expires>extract(epoch from now())*1000 LOOP
   PERFORM realtime.send('{}'::jsonb,'refresh',dest.topic,true);
 END LOOP;
 RETURN NEW;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'BI Sales notification refresh unavailable'; RETURN NEW;
 END $$;
REVOKE ALL ON FUNCTION bi_sales.broadcast_notification_refresh() FROM PUBLIC;
DROP TRIGGER IF EXISTS bi_sales_notification_refresh ON bi_sales.notifications;
CREATE TRIGGER bi_sales_notification_refresh AFTER INSERT OR UPDATE OF seen ON bi_sales.notifications FOR EACH ROW EXECUTE FUNCTION bi_sales.broadcast_notification_refresh();
COMMIT;
