CREATE TABLE IF NOT EXISTS teams(id INTEGER PRIMARY KEY,name TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,username TEXT UNIQUE NOT NULL,name TEXT NOT NULL,pass TEXT NOT NULL,role TEXT NOT NULL,team_id INTEGER REFERENCES teams(id),phone TEXT NOT NULL DEFAULT '',active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS leads(id INTEGER PRIMARY KEY AUTOINCREMENT,business TEXT NOT NULL,contact TEXT NOT NULL DEFAULT '',phone TEXT UNIQUE NOT NULL,email TEXT NOT NULL DEFAULT '',city TEXT NOT NULL DEFAULT '',industry TEXT NOT NULL DEFAULT '',source TEXT NOT NULL DEFAULT '',website TEXT NOT NULL DEFAULT '',requirement TEXT NOT NULL DEFAULT '',budget TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'NEW',tags TEXT NOT NULL DEFAULT '[]',owner_id INTEGER REFERENCES users(id),team_id INTEGER REFERENCES teams(id),eligible INTEGER NOT NULL DEFAULT 0,dnc INTEGER NOT NULL DEFAULT 0,follow_up TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS calls(id INTEGER PRIMARY KEY AUTOINCREMENT,lead_id INTEGER NOT NULL REFERENCES leads(id),agent_id INTEGER NOT NULL REFERENCES users(id),team_id INTEGER REFERENCES teams(id),started_at TEXT NOT NULL,ended_at TEXT,duration INTEGER,mode TEXT NOT NULL,provider_sid TEXT UNIQUE,provider_status TEXT,record_consent INTEGER NOT NULL DEFAULT 0,phase TEXT NOT NULL DEFAULT 'OPEN',outcome TEXT,classification TEXT,customer_voice TEXT NOT NULL DEFAULT '',associate_voice TEXT NOT NULL DEFAULT '',remarks TEXT NOT NULL DEFAULT '',tags TEXT NOT NULL DEFAULT '[]',follow_up TEXT,recording BLOB,recording_type TEXT,recording_name TEXT,provider_recording INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_call ON calls(agent_id) WHERE phase='OPEN';
CREATE INDEX IF NOT EXISTS leads_team_owner ON leads(team_id,owner_id); CREATE INDEX IF NOT EXISTS leads_status ON leads(status,follow_up); CREATE INDEX IF NOT EXISTS calls_lead ON calls(lead_id); CREATE INDEX IF NOT EXISTS calls_team ON calls(team_id,agent_id);
CREATE TABLE IF NOT EXISTS audits(id INTEGER PRIMARY KEY,call_id INTEGER REFERENCES calls(id),auditor_id INTEGER REFERENCES users(id),scores TEXT NOT NULL,total INTEGER NOT NULL,remarks TEXT NOT NULL,quality_tags TEXT NOT NULL DEFAULT '[]',created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY,call_id INTEGER REFERENCES calls(id),user_id INTEGER REFERENCES users(id),body TEXT NOT NULL,at_second INTEGER,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),call_id INTEGER REFERENCES calls(id),message TEXT NOT NULL,seen INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,actor_id INTEGER REFERENCES users(id),lead_id INTEGER REFERENCES leads(id),call_id INTEGER REFERENCES calls(id),action TEXT NOT NULL,detail TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY,lead_id INTEGER UNIQUE NOT NULL REFERENCES leads(id),agent_id INTEGER NOT NULL REFERENCES users(id),team_id INTEGER REFERENCES teams(id),approved_by INTEGER NOT NULL REFERENCES users(id),amount_paise INTEGER NOT NULL,rate_bps INTEGER NOT NULL,reference TEXT NOT NULL,approved_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS targets(id INTEGER PRIMARY KEY,agent_id INTEGER NOT NULL REFERENCES users(id),month TEXT NOT NULL,call_target INTEGER NOT NULL,sale_target INTEGER NOT NULL,revenue_paise INTEGER NOT NULL,rate_bps INTEGER NOT NULL,UNIQUE(agent_id,month));
CREATE TABLE IF NOT EXISTS reminders(id INTEGER PRIMARY KEY,lead_id INTEGER NOT NULL REFERENCES leads(id),user_id INTEGER NOT NULL REFERENCES users(id),due_at TEXT NOT NULL,created_at TEXT NOT NULL,seen INTEGER NOT NULL DEFAULT 0,UNIQUE(lead_id,user_id,due_at));
CREATE TABLE IF NOT EXISTS transcripts(call_id INTEGER PRIMARY KEY REFERENCES calls(id),status TEXT NOT NULL,segments TEXT NOT NULL DEFAULT '[]',error TEXT NOT NULL DEFAULT '',requested_by INTEGER REFERENCES users(id),updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS provider_sync(call_id INTEGER PRIMARY KEY REFERENCES calls(id),attempts INTEGER NOT NULL DEFAULT 0,next_at TEXT NOT NULL,done INTEGER NOT NULL DEFAULT 0,error TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS calls_date ON calls(started_at,agent_id); CREATE INDEX IF NOT EXISTS audits_date ON audits(created_at,auditor_id); CREATE INDEX IF NOT EXISTS sales_date ON sales(approved_at,agent_id); CREATE INDEX IF NOT EXISTS lead_follow ON leads(follow_up,owner_id);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_lead ON calls(lead_id) WHERE phase='OPEN';
CREATE TABLE IF NOT EXISTS campaigns(id INTEGER PRIMARY KEY,name TEXT NOT NULL,team_id INTEGER NOT NULL REFERENCES teams(id),script TEXT NOT NULL,goal TEXT NOT NULL DEFAULT '',state TEXT NOT NULL DEFAULT 'ACTIVE',created_by INTEGER NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS campaigns_team ON campaigns(team_id,state);
CREATE TABLE IF NOT EXISTS campaign_leads(lead_id INTEGER PRIMARY KEY REFERENCES leads(id),campaign_id INTEGER NOT NULL REFERENCES campaigns(id),assigned_by INTEGER NOT NULL REFERENCES users(id),assigned_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS campaign_leads_campaign ON campaign_leads(campaign_id);
CREATE TABLE IF NOT EXISTS campaign_calls(call_id INTEGER PRIMARY KEY REFERENCES calls(id),campaign_id INTEGER NOT NULL REFERENCES campaigns(id),script TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS procurement(lead_id INTEGER PRIMARY KEY REFERENCES leads(id),source_ref TEXT NOT NULL,verification TEXT NOT NULL,decision_maker TEXT NOT NULL,contact_basis TEXT NOT NULL,services TEXT NOT NULL,notes TEXT NOT NULL,created_by INTEGER NOT NULL REFERENCES users(id),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS coaching(id INTEGER PRIMARY KEY,call_id INTEGER NOT NULL REFERENCES calls(id),reviewer_id INTEGER NOT NULL REFERENCES users(id),agent_id INTEGER NOT NULL REFERENCES users(id),severity TEXT NOT NULL,category TEXT NOT NULL,feedback TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'OPEN',created_at TEXT NOT NULL,ack_at TEXT,ack_note TEXT NOT NULL DEFAULT '',closed_at TEXT);
CREATE INDEX IF NOT EXISTS coaching_agent ON coaching(agent_id,status);
CREATE TABLE IF NOT EXISTS speaker_reviews(call_id INTEGER PRIMARY KEY REFERENCES calls(id),mapping TEXT NOT NULL,reviewer_id INTEGER NOT NULL REFERENCES users(id),reviewed_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS communications(id INTEGER PRIMARY KEY,lead_id INTEGER NOT NULL REFERENCES leads(id),actor_id INTEGER NOT NULL REFERENCES users(id),channel TEXT NOT NULL,message TEXT NOT NULL,recipient TEXT NOT NULL,status TEXT NOT NULL,reference TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,confirmed_at TEXT);
CREATE INDEX IF NOT EXISTS communications_lead ON communications(lead_id,id);
CREATE TABLE IF NOT EXISTS payouts(sale_id INTEGER PRIMARY KEY REFERENCES sales(id),amount_paise INTEGER NOT NULL,reference TEXT NOT NULL,recorded_by INTEGER NOT NULL REFERENCES users(id),recorded_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS auth_limits(key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, until_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS password_tokens(token_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),email TEXT NOT NULL,purpose TEXT NOT NULL,expires INTEGER NOT NULL,used_at TEXT);
CREATE INDEX IF NOT EXISTS password_tokens_user ON password_tokens(user_id);
CREATE TABLE IF NOT EXISTS email_outbox(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),recipient TEXT NOT NULL,kind TEXT NOT NULL,subject TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'QUEUED',created_at TEXT NOT NULL,updated_at TEXT NOT NULL,provider_id TEXT NOT NULL DEFAULT '',error TEXT NOT NULL DEFAULT '',context TEXT NOT NULL DEFAULT '{}');
CREATE INDEX IF NOT EXISTS email_outbox_status ON email_outbox(status,created_at);

-- v0.5.1: associate daily goals and server-side mobile recording uploads
CREATE TABLE IF NOT EXISTS daily_targets(agent_id INTEGER PRIMARY KEY REFERENCES users(id), target INTEGER NOT NULL CHECK(target BETWEEN 1 AND 500), updated_by INTEGER NOT NULL REFERENCES users(id), updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recording_drafts(call_id INTEGER PRIMARY KEY REFERENCES calls(id), upload_id TEXT NOT NULL, name TEXT NOT NULL, media_type TEXT NOT NULL, total INTEGER NOT NULL, data BLOB NOT NULL, received INTEGER NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS daily_call_stats ON calls(agent_id,ended_at);

CREATE TABLE IF NOT EXISTS activity_alerts(agent_id INTEGER NOT NULL REFERENCES users(id), day TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(agent_id,day));

-- v0.6: recorded client payments, project handover and audit assignments.
CREATE TABLE IF NOT EXISTS client_payments(id INTEGER PRIMARY KEY AUTOINCREMENT,sale_id INTEGER NOT NULL REFERENCES sales(id),amount_paise INTEGER NOT NULL CHECK(amount_paise>0),reference TEXT NOT NULL,recorded_by INTEGER NOT NULL REFERENCES users(id),received_at TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(sale_id,reference));
CREATE TABLE IF NOT EXISTS project_handovers(sale_id INTEGER PRIMARY KEY REFERENCES sales(id),status TEXT NOT NULL CHECK(status IN ('PENDING','READY','HANDED_OVER')),requirements TEXT NOT NULL,recipient TEXT NOT NULL,updated_by INTEGER NOT NULL REFERENCES users(id),updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_assignments(call_id INTEGER PRIMARY KEY REFERENCES calls(id),auditor_id INTEGER NOT NULL REFERENCES users(id),assigned_by INTEGER NOT NULL REFERENCES users(id),assigned_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS audit_assignment_reviewer ON audit_assignments(auditor_id,assigned_at);
CREATE INDEX IF NOT EXISTS client_payment_sale ON client_payments(sale_id);
CREATE INDEX IF NOT EXISTS notifications_user_seen ON notifications(user_id,seen,id);
CREATE INDEX IF NOT EXISTS calls_completed_team ON calls(team_id,ended_at);
CREATE INDEX IF NOT EXISTS events_actor_date ON events(actor_id,created_at);

-- Optional Web Push, server-side subscription metadata only.
CREATE TABLE IF NOT EXISTS push_subscriptions(endpoint TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),session_hash TEXT NOT NULL,subscription TEXT NOT NULL,last_notification_id INTEGER NOT NULL DEFAULT 0,last_result TEXT NOT NULL DEFAULT 'READY',updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions(user_id);

-- Administrator-defined tags and approved activity exceptions.
CREATE TABLE IF NOT EXISTS tag_catalog(name TEXT PRIMARY KEY,active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),updated_by INTEGER NOT NULL REFERENCES users(id),updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS workday_exceptions(agent_id INTEGER NOT NULL REFERENCES users(id),day TEXT NOT NULL,reason TEXT NOT NULL,updated_by INTEGER NOT NULL REFERENCES users(id),updated_at TEXT NOT NULL,PRIMARY KEY(agent_id,day));

-- Optional AI call insight review. Results are suggestions, never automatic classifications.
CREATE TABLE IF NOT EXISTS call_insights(call_id INTEGER PRIMARY KEY REFERENCES calls(id),status TEXT NOT NULL,content TEXT NOT NULL DEFAULT '{}',requested_by INTEGER NOT NULL REFERENCES users(id),updated_at TEXT NOT NULL);

-- v0.7 employee productivity, explicit availability and daily reporting.
CREATE TABLE IF NOT EXISTS work_sessions(session_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),started_at TEXT NOT NULL,last_seen_at TEXT NOT NULL,ended_at TEXT,end_reason TEXT);
CREATE INDEX IF NOT EXISTS work_sessions_user_recent ON work_sessions(user_id,last_seen_at);
CREATE TABLE IF NOT EXISTS employee_availability(agent_id INTEGER PRIMARY KEY REFERENCES users(id),status TEXT NOT NULL CHECK(status IN ('AVAILABLE','ON_BREAK','BUSY','OFF_DUTY')),updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS daily_workdays(agent_id INTEGER NOT NULL REFERENCES users(id),day TEXT NOT NULL,target INTEGER NOT NULL,submitted_at TEXT,notes TEXT NOT NULL DEFAULT '',submitted_attempts INTEGER,submitted_connected INTEGER,PRIMARY KEY(agent_id,day));
CREATE TABLE IF NOT EXISTS incentive_awards(agent_id INTEGER NOT NULL REFERENCES users(id),day TEXT NOT NULL,amount_paise INTEGER NOT NULL CHECK(amount_paise>0),reason TEXT NOT NULL,approved_by INTEGER NOT NULL REFERENCES users(id),approved_at TEXT NOT NULL,PRIMARY KEY(agent_id,day));
CREATE INDEX IF NOT EXISTS calls_agent_ended ON calls(agent_id,ended_at);
CREATE INDEX IF NOT EXISTS calls_agent_started ON calls(agent_id,started_at);
CREATE INDEX IF NOT EXISTS sales_agent_approved ON sales(agent_id,approved_at);

CREATE TABLE IF NOT EXISTS reporting_lines(employee_id INTEGER PRIMARY KEY REFERENCES users(id),manager_id INTEGER NOT NULL REFERENCES users(id),status TEXT NOT NULL CHECK(status IN ('PENDING','APPROVED','REJECTED')),reviewed_by INTEGER REFERENCES users(id),updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS team_messages(id INTEGER PRIMARY KEY,team_id INTEGER NOT NULL REFERENCES teams(id),actor_id INTEGER NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('MESSAGE','NOTICE')),body TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS team_messages_team ON team_messages(team_id,id);

-- Daily quality score corrections preserve original audits and require independent approval.
CREATE TABLE IF NOT EXISTS score_reviews(id INTEGER PRIMARY KEY,agent_id INTEGER NOT NULL REFERENCES users(id),day TEXT NOT NULL,requested_by INTEGER NOT NULL REFERENCES users(id),quality INTEGER NOT NULL CHECK(quality BETWEEN 0 AND 100),reason TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('PENDING','APPROVED','REJECTED')),decided_by INTEGER REFERENCES users(id),decision_note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,decided_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS score_reviews_pending ON score_reviews(agent_id,day) WHERE status='PENDING';

CREATE TABLE IF NOT EXISTS profile_preferences(user_id INTEGER PRIMARY KEY REFERENCES users(id),preferred_name TEXT NOT NULL DEFAULT '',updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS system_incidents(
 reference TEXT PRIMARY KEY,fingerprint TEXT UNIQUE NOT NULL,method TEXT NOT NULL,
 path TEXT NOT NULL,code TEXT NOT NULL,first_seen TEXT NOT NULL,last_seen TEXT NOT NULL,
 occurrences INTEGER NOT NULL,acknowledged_at TEXT,acknowledged_by INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS reporting_assignments(
 employee_id INTEGER PRIMARY KEY REFERENCES users(id),
 manager_id INTEGER REFERENCES users(id),tl_id INTEGER REFERENCES users(id),
 updated_by INTEGER REFERENCES users(id),updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notification_preferences(
 user_id INTEGER PRIMARY KEY REFERENCES users(id),sound_enabled INTEGER NOT NULL DEFAULT 0,
 updated_at TEXT NOT NULL
);

-- Preserve previously approved reporting lines when upgrading.
INSERT INTO reporting_assignments(employee_id,manager_id,tl_id,updated_by,updated_at)
 SELECT r.employee_id,CASE WHEN u.role='MANAGER' THEN u.id ELSE NULL END,
 CASE WHEN u.role='TL' THEN u.id ELSE NULL END,r.reviewed_by,r.updated_at
 FROM reporting_lines r JOIN users u ON u.id=r.manager_id
 WHERE r.status='APPROVED' AND u.role IN ('MANAGER','TL')
 ON CONFLICT(employee_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS team_work_items(
 id INTEGER PRIMARY KEY, team_id INTEGER NOT NULL REFERENCES teams(id),
 author_id INTEGER NOT NULL REFERENCES users(id), audience TEXT NOT NULL,
 recipient_id INTEGER REFERENCES users(id), body TEXT NOT NULL, tags TEXT NOT NULL,
 due_at TEXT, created_at TEXT NOT NULL, file_name TEXT, file_data TEXT, preview TEXT
);
CREATE TABLE IF NOT EXISTS team_work_replies(
 id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES team_work_items(id),
 user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS team_work_completions(
 item_id INTEGER NOT NULL REFERENCES team_work_items(id),user_id INTEGER NOT NULL REFERENCES users(id),
 completed_at TEXT NOT NULL,PRIMARY KEY(item_id,user_id)
);
