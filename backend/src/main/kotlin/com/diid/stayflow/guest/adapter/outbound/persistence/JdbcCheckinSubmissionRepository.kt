package com.diid.stayflow.guest.adapter.outbound.persistence

import com.diid.stayflow.guest.domain.model.CheckinSubmission
import com.diid.stayflow.guest.domain.model.SealedPersonalData
import com.diid.stayflow.guest.domain.port.outbound.CheckinSubmissionRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcCheckinSubmissionRepository(
    private val jdbc: JdbcTemplate,
) : CheckinSubmissionRepository {
    override fun find(
        accommodationId: String,
        requestHash: String,
    ): CheckinSubmission? =
        jdbc
            .query(
                "SELECT * FROM guest_checkin_submissions WHERE accommodation_id=? AND request_hash=?",
                { row, _ ->
                    CheckinSubmission(
                        row.getString("accommodation_id"),
                        row.getString("request_hash"),
                        row.getString("fingerprint"),
                        row.getString("group_id"),
                        row.getString("secret_key_id")?.let {
                            SealedPersonalData(it, row.getString("secret_nonce"), row.getString("secret_ciphertext"))
                        },
                        row.getTimestamp("expires_at").toInstant(),
                    )
                },
                accommodationId,
                requestHash,
            ).firstOrNull()

    override fun insert(submission: CheckinSubmission) {
        val sealed = requireNotNull(submission.sealedToken)
        jdbc.update(
            """INSERT INTO guest_checkin_submissions(accommodation_id,request_hash,fingerprint,group_id,secret_key_id,secret_nonce,secret_ciphertext,expires_at)
            VALUES(?,?,?,?,?,?,?,?)""",
            submission.accommodationId,
            submission.requestHash,
            submission.fingerprint,
            submission.groupId,
            sealed.keyId,
            sealed.nonce,
            sealed.ciphertext,
            Timestamp.from(submission.expiresAt),
        )
    }

    override fun clearClosedSecrets(
        now: Instant,
        limit: Int,
    ): Int =
        jdbc.update(
            """UPDATE guest_checkin_submissions SET secret_key_id=NULL,secret_nonce=NULL,secret_ciphertext=NULL
        WHERE (accommodation_id,request_hash) IN (
            SELECT s.accommodation_id,s.request_hash FROM guest_checkin_submissions s
            JOIN guest_checkin_groups g ON g.id=s.group_id AND g.accommodation_id=s.accommodation_id
            WHERE s.secret_ciphertext IS NOT NULL AND (g.status<>'SUBMITTED' OR s.expires_at<=?)
            LIMIT ? FOR UPDATE OF s SKIP LOCKED
        )""",
            Timestamp.from(now),
            limit,
        )
}
