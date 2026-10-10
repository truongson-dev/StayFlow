package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.application.port.outbound.UserOnboarding
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcUserOnboarding(
    private val jdbc: JdbcTemplate,
) : UserOnboarding {
    override fun seen(
        subjectType: String,
        subjectId: String,
        platform: String,
    ): Boolean =
        jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM auth_user_onboarding WHERE subject_type = ? AND subject_id = ? AND platform = ?)",
            Boolean::class.java,
            subjectType,
            subjectId,
            platform,
        ) == true

    override fun finish(
        subjectType: String,
        subjectId: String,
        platform: String,
        outcome: String,
        at: Instant,
    ) {
        // First terminal decision wins; retries, double clicks and other devices cannot overwrite it.
        jdbc.update(
            """INSERT INTO auth_user_onboarding (subject_type, subject_id, platform, outcome, finished_at)
               VALUES (?, ?, ?, ?, ?) ON CONFLICT (subject_type, subject_id, platform) DO NOTHING""",
            subjectType,
            subjectId,
            platform,
            outcome,
            Timestamp.from(at),
        )
    }
}
