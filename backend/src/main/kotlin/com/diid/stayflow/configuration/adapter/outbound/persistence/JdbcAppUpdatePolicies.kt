package com.diid.stayflow.configuration.adapter.outbound.persistence

import com.diid.stayflow.configuration.domain.exception.conflict
import com.diid.stayflow.configuration.domain.model.AppUpdatePolicy
import com.diid.stayflow.configuration.domain.model.ClientPlatform
import com.diid.stayflow.configuration.domain.port.outbound.AppUpdatePolicies
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp

class JdbcAppUpdatePolicies(
    private val jdbc: JdbcTemplate,
) : AppUpdatePolicies {
    override fun find(platform: ClientPlatform): AppUpdatePolicy? =
        jdbc
            .query(
                "select * from app_update_policies where platform=?",
                { row, _ ->
                    AppUpdatePolicy(
                        platform,
                        row.getString("version"),
                        row.getString("build"),
                        row.getString("notes"),
                        row.getBoolean("published"),
                        row.getLong("revision"),
                        row.getTimestamp("updated_at").toInstant(),
                        row.getString("action_url"),
                    )
                },
                platform.name,
            ).singleOrNull()

    override fun save(
        policy: AppUpdatePolicy,
        expectedRevision: Long,
        actorId: String,
    ) {
        // Serializes first create as well as edits; stale editors cannot undo a withdrawal.
        jdbc.queryForList("select pg_advisory_xact_lock(hashtextextended(?,0))", "app-update:" + policy.platform.name)
        if ((find(policy.platform)?.revision ?: 0) !=
            expectedRevision
        ) {
            conflict("Policy changed; reload before saving", "APP_UPDATE_POLICY_CHANGED")
        }
        jdbc.update(
            """insert into app_update_policies(platform,version,build,notes,published,revision,updated_at,action_url)
            values (?,?,?,?,?,?,?,?) on conflict(platform) do update set version=excluded.version,build=excluded.build,
            notes=excluded.notes,published=excluded.published,revision=excluded.revision,updated_at=excluded.updated_at,
            action_url=excluded.action_url""",
            policy.platform.name,
            policy.version,
            policy.build,
            policy.notes,
            policy.published,
            policy.revision,
            Timestamp.from(policy.updatedAt),
            policy.actionUrl,
        )
        jdbc.update(
            """insert into app_update_policy_history(platform,revision,version,build,notes,published,actor_id,created_at,action_url)
            values (?,?,?,?,?,?,?,?,?)""",
            policy.platform.name,
            policy.revision,
            policy.version,
            policy.build,
            policy.notes,
            policy.published,
            actorId,
            Timestamp.from(policy.updatedAt),
            policy.actionUrl,
        )
    }
}
