-- 0.1.24 Client update notices are published by the release pipeline after a successful ship (lead decision 2026-11-03).
--
-- Why: no notice ever reached a device. Nobody published a policy by hand, Android only asked Google Play (nothing for a
-- sideloaded APK) and the unpacked extension only listened to Chrome Web Store updates.
-- What: every environment's backend now receives the build it actually shipped, per platform, from its own pipeline
-- (production: CD distribution after the store upload; staging: the deploy of each rc). The pipeline also names where
-- that build is installed from in that environment (Play listing, App Store or TestFlight, the staging download of the
-- extension zip). Administrators still edit notes or withdraw a notice from the Console; they never supply the URL.
-- Builds are compared as dotted numbers (Android versionCode, iOS CFBundleVersion, extension manifest version).
-- No policy row existed on production or staging, so the stricter build rule cannot reject stored data.

ALTER TABLE app_update_policies ADD COLUMN action_url varchar(500);
ALTER TABLE app_update_policy_history ADD COLUMN action_url varchar(500);
ALTER TABLE app_update_policies
    ADD CONSTRAINT app_update_policies_build_numeric CHECK (build ~ '^[0-9]{1,10}(\.[0-9]{1,10}){0,3}$');
