package com.diid.stayflow.analytic.adapter.outbound.persistence

import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseClientStepRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcProcessCaseClientStepRepository(
    private val jdbc: JdbcTemplate,
) : ProcessCaseClientStepRepository {
    override fun claim(
        processId: String,
        caseId: String,
        actorId: String,
        clientSeq: Long,
        appliedAt: Instant,
    ): Boolean =
        jdbc.update(
            """
            insert into process_case_client_steps(process_id, case_id, actor_id, client_seq, applied_at) values (?, ?, ?, ?, ?)
            on conflict (process_id, case_id, actor_id, client_seq) do nothing
            """.trimIndent(),
            processId,
            caseId,
            actorId,
            clientSeq,
            Timestamp.from(appliedAt),
        ) == 1
}
