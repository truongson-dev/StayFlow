package com.diid.stayflow.subscription

import org.springframework.jdbc.core.JdbcTemplate

/**
 * Explicit subscription prerequisite for operational integration fixtures, not an authorization bypass.
 * Covers only properties already inserted by the calling fixture, using real plan/assignment rows.
 * Subscription policy tests create and change assignments through the Admin API instead.
 */
object SubscribedPropertyFixture {
    fun assignExisting(jdbc: JdbcTemplate) {
        jdbc.update(
            "insert into admins(id,name,email,password_hash,role,created_at,updated_at) " +
                "select 'subscription-fixture-admin','Fixture Admin','subscription-fixture@example.test'," +
                "'unused','test-only',now(),now() " +
                "where not exists(select 1 from admins) " +
                "on conflict (id) do nothing",
        )
        // Every combo carries the foundation, so the catalog always holds it; a fixture truncating admins removes it.
        jdbc.update("insert into subscription_plans(code) values ('BASE') on conflict do nothing")
        jdbc.update(
            "insert into subscription_plan_versions(id,plan_code,name,kind,property_limit,room_limit,staff_limit,available) " +
                "select 'base-v1','BASE','Foundation','BASE',1,20,5,false " +
                "where not exists(select 1 from subscription_plan_versions where kind='BASE' and is_current)",
        )
        jdbc.update("insert into subscription_plans(code) values ('OPERATIONAL_FIXTURE') on conflict do nothing")
        jdbc.update(
            "insert into subscription_plan_versions(id,plan_code,name,property_limit,room_limit,staff_limit) " +
                "values ('operational-fixture-v1','OPERATIONAL_FIXTURE','Operational fixture',100000,100000,100000) on conflict do nothing",
        )
        jdbc.update(
            "insert into subscription_plan_prices(plan_version_id,months,amount) " +
                "values ('operational-fixture-v1',1,1000) on conflict do nothing",
        )
        jdbc.update(
            "insert into subscription_plan_entitlements(plan_version_id,permission_code) " +
                "select 'operational-fixture-v1',code from authorization_permissions where is_active=true on conflict do nothing",
        )
        jdbc.update(
            "insert into owner_subscriptions(id,owner_id,plan_code,revision,updated_by,updated_at,starts_at,expires_at) " +
                "select 'fixture-subscription:' || owner_id,owner_id,'OPERATIONAL_FIXTURE','fixture-v1'," +
                "(select id from admins order by id limit 1),now(),now(),timestamptz '2099-12-31 00:00:00+00' " +
                "from accommodations group by owner_id on conflict do nothing",
        )
        jdbc.update(
            "insert into subscription_properties(accommodation_id,subscription_id) " +
                "select id,'fixture-subscription:' || owner_id from accommodations on conflict do nothing",
        )
    }
}
