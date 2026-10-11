package com.diid.stayflow.einvoice.adapter.outbound.persistence

import com.diid.stayflow.einvoice.domain.model.ProviderAttempt
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderAttemptRepository
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp

/** Append-only MISA call log; request and response are the summaries the application built. */
class JdbcProviderAttemptRepository(
    private val jdbc: JdbcTemplate,
) : ProviderAttemptRepository {
    override fun insert(attempt: ProviderAttempt) {
        jdbc.update(
            """
            INSERT INTO einvoice_provider_attempts
                (id, accommodation_id, einvoice_id, action, mode, status, request, response, error_code, error_message, created_at)
            VALUES (?, ?, ?, ?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?, ?, ?)
            """.trimIndent(),
            attempt.id,
            attempt.accommodationId,
            attempt.einvoiceId,
            attempt.action.name,
            attempt.mode.name,
            attempt.status.name,
            JSON.writeValueAsString(attempt.request),
            JSON.writeValueAsString(attempt.response),
            attempt.errorCode,
            attempt.errorMessage,
            Timestamp.from(attempt.createdAt),
        )
    }

    override fun exists(
        accommodationId: String,
        einvoiceId: String,
    ): Boolean =
        jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM einvoice_provider_attempts WHERE accommodation_id = ? AND einvoice_id = ?)",
            Boolean::class.java,
            accommodationId,
            einvoiceId,
        ) == true

    private companion object {
        val JSON = ObjectMapper()
    }
}
