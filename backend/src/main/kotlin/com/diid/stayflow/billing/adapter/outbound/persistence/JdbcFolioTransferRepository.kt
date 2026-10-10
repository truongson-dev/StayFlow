package com.diid.stayflow.billing.adapter.outbound.persistence

import com.diid.stayflow.billing.domain.model.FolioTransfer
import com.diid.stayflow.billing.domain.port.outbound.FolioTransferRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp

class JdbcFolioTransferRepository(
    private val jdbc: JdbcTemplate,
) : FolioTransferRepository {
    override fun forFolios(
        accommodationId: String,
        folioIds: Set<String>,
    ): List<FolioTransfer> {
        if (folioIds.isEmpty()) return emptyList()
        return jdbc.query(
            "SELECT id, accommodation_id, booking_id, payment_id, from_folio_id, to_folio_id, amount, created_at FROM folio_transfers " +
                "WHERE accommodation_id = ? AND (from_folio_id = ANY (?) OR to_folio_id = ANY (?)) ORDER BY created_at, id",
            TRANSFER,
            accommodationId,
            folioIds.toTypedArray(),
            folioIds.toTypedArray(),
        )
    }

    override fun insert(transfer: FolioTransfer) {
        jdbc.update(
            "INSERT INTO folio_transfers (id, accommodation_id, booking_id, payment_id, from_folio_id, to_folio_id, amount, created_at) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            transfer.id,
            transfer.accommodationId,
            transfer.bookingId,
            transfer.paymentId,
            transfer.fromFolioId,
            transfer.toFolioId,
            transfer.amount,
            Timestamp.from(transfer.createdAt),
        )
    }

    private companion object {
        val TRANSFER =
            RowMapper { r, _ ->
                FolioTransfer(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("booking_id"),
                    r.getString("payment_id"),
                    r.getString("from_folio_id"),
                    r.getString("to_folio_id"),
                    r.getLong("amount"),
                    r.getTimestamp("created_at").toInstant(),
                )
            }
    }
}
