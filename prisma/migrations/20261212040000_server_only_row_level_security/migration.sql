-- PageScope authorizes access in its server, not through Supabase Auth.
-- Deny Data API roles by default; the server database owner can still access
-- these tables. Do not add permissive anon/authenticated policies.

ALTER TABLE "public"."user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."website" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."website_import" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."website_historical_metric" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."website_event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."event_data" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."session_data" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."team" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."team_user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."website_member" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."report" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."segment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."revenue" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."link" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."pixel" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."board" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."share" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."session_replay" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."session_replay_saved" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."website_attribution_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."website_domain" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."visitor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."customer_identity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."visitor_identity_link" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."payment_provider_connection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."provider_webhook_cleanup_job" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."subscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."provider_event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."payment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."payment_dispute" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."payment_detection_event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."refund" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."payment_match" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."payment_attribution" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."attribution_job" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."api_key" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."audit_event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."oss_installation_identity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."_prisma_migrations" ENABLE ROW LEVEL SECURITY;
