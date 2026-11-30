package com.diid.stayflow.analytic.adapter.outbound.persistence

import com.diid.stayflow.analytic.domain.model.ProcessCaseSubject
import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseSubjectRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcProcessCaseSubjectRepository(
    private val jdbc: JdbcTemplate,
) : ProcessCaseSubjectRepository {
    override fun findOpen(
        accommodationId: String,
        processId: String,
        subjectId: String,
    ): ProcessCaseSubject? =
        jdbc
            .query(
                """
                select process_id, subject_id, case_id, process_version, accommodation_id, opened_at
                from process_case_subjects
                where accommodation_id=? and process_id=? and subject_id=? and closed_at is null
                """.trimIndent(),
                { row, _ ->
                    ProcessCaseSubject(
                        row.getString("process_id"),
                        row.getString("subject_id"),
                        row.getString("case_id"),
                        row.getInt("process_version"),
                        row.getString("accommodation_id"),
                        row.getTimestamp("opened_at").toInstant(),
                    )
                },
                accommodationId,
                processId,
                subjectId,
            ).firstOrNull()

    override fun lockOpening(
        processId: String,
        subjectId: String,
    ) {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", { _, _ -> Unit }, "process-case-subject:$processId:$subjectId")
    }

    override fun open(subject: ProcessCaseSubject) {
        jdbc.update(
            """
            insert into process_case_subjects(process_id, subject_id, case_id, process_version, accommodation_id, opened_at)
            values (?, ?, ?, ?, ?, ?)
            """.trimIndent(),
            subject.processId,
            subject.subjectId,
            subject.caseId,
            subject.processVersion,
            subject.accommodationId,
            Timestamp.from(subject.openedAt),
        )
    }

    override fun close(
        processId: String,
        caseId: String,
        at: Instant,
    ) {
        jdbc.update(
            "update process_case_subjects set closed_at=? where process_id=? and case_id=? and closed_at is null",
            Timestamp.from(at),
            processId,
            caseId,
        )
    }
}
