package com.diid.stayflow.einvoice.adapter.outbound.persistence

import com.diid.stayflow.einvoice.domain.exception.conflict
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.EinvoiceActorRef
import com.diid.stayflow.einvoice.domain.model.EinvoiceBuyer
import com.diid.stayflow.einvoice.domain.model.EinvoiceIssueMode
import com.diid.stayflow.einvoice.domain.model.EinvoiceLine
import com.diid.stayflow.einvoice.domain.model.EinvoiceProvider
import com.diid.stayflow.einvoice.domain.model.EinvoiceProviderState
import com.diid.stayflow.einvoice.domain.model.EinvoiceSeller
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatusSource
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRef
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import org.postgresql.util.PSQLException
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant

class JdbcEinvoiceRepository(
    private val jdbc: JdbcTemplate,
) : EinvoiceRepository {
    override fun find(
        accommodationId: String,
        id: String,
        lock: Boolean,
    ): Einvoice? =
        withLines(
            jdbc.query("$SELECT WHERE accommodation_id = ? AND id = ?${if (lock) " FOR UPDATE" else ""}", HEADER, accommodationId, id),
        ).singleOrNull()

    override fun findActiveByBooking(
        accommodationId: String,
        bookingId: String,
    ): List<Einvoice> =
        withLines(
            jdbc.query(
                "$SELECT WHERE accommodation_id = ? AND booking_id = ? AND status <> 'CANCELLED'",
                HEADER,
                accommodationId,
                bookingId,
            ),
        )

    override fun findFinancial(
        accommodationId: String,
        folioId: String,
    ): List<Einvoice> =
        withLines(jdbc.query("$SELECT WHERE accommodation_id=? AND folio_id=? AND status<>'CANCELLED'", HEADER, accommodationId, folioId))

    override fun findLatestByFolio(
        accommodationId: String,
        folioId: String,
    ): Einvoice? =
        withLines(
            jdbc.query(
                "$SELECT WHERE accommodation_id=? AND folio_id=? ORDER BY created_at DESC,id DESC LIMIT 1",
                HEADER,
                accommodationId,
                folioId,
            ),
        ).singleOrNull()

    override fun insert(invoice: Einvoice) {
        val p = invoice.providerState
        writeIdentity(
            """
            INSERT INTO einvoices
                (id, accommodation_id, code, booking_id, issue_mode, provider, status,
                 buyer_name, buyer_legal_name, buyer_tax_code, buyer_address, buyer_email, buyer_phone,
                 seller_name, seller_tax_code, seller_address, seller_phone, seller_email, seller_bank_account, seller_bank_name,
                 serial, template, payment_method, base_amount, vat_percent, vat_amount, total,
                 invoice_no, lookup_code, lookup_url, issued_at, exported_at,
                 provider_ref_id, provider_external_id, provider_transaction_id, provider_outcome_unknown, preview_url,
                 preview_expires_at, reconcile_attempts, next_reconcile_at, reconcile_lease_until,
                 status_source, cancel_reason, note, version, created_by_actor_type, created_by_actor_id, created_at, updated_at, folio_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """.trimIndent(),
            invoice.id,
            invoice.accommodationId,
            invoice.code,
            invoice.bookingId,
            invoice.issueMode.name,
            invoice.provider?.name,
            invoice.status.name,
            invoice.buyer.name,
            invoice.buyer.legalName,
            invoice.buyer.taxCode,
            invoice.buyer.address,
            invoice.buyer.email,
            invoice.buyer.phone,
            invoice.seller.name,
            invoice.seller.taxCode,
            invoice.seller.address,
            invoice.seller.phone,
            invoice.seller.email,
            invoice.seller.bankAccount,
            invoice.seller.bankName,
            invoice.serial,
            invoice.template,
            invoice.paymentMethod,
            invoice.baseAmount,
            invoice.vatPercent,
            invoice.vatAmount,
            invoice.total,
            invoice.invoiceNo,
            invoice.lookupCode,
            invoice.lookupUrl,
            invoice.issuedAt.timestamp(),
            invoice.exportedAt.timestamp(),
            p.refId,
            p.externalId,
            p.transactionId,
            p.outcomeUnknown,
            p.previewUrl,
            p.previewExpiresAt.timestamp(),
            p.reconcileAttempts,
            p.nextReconcileAt.timestamp(),
            p.reconcileLeaseUntil.timestamp(),
            invoice.statusSource?.name,
            invoice.cancelReason,
            invoice.note,
            invoice.version,
            invoice.createdBy?.type,
            invoice.createdBy?.id,
            Timestamp.from(invoice.createdAt),
            Timestamp.from(invoice.updatedAt),
            invoice.folioId,
        )
        insertLines(invoice)
    }

    override fun update(invoice: Einvoice): Einvoice {
        val p = invoice.providerState
        writeIdentity(
            """
            UPDATE einvoices SET status = ?, buyer_name = ?, buyer_legal_name = ?, buyer_tax_code = ?, buyer_address = ?,
                buyer_email = ?, buyer_phone = ?, serial = ?, payment_method = ?, invoice_no = ?, lookup_code = ?, lookup_url = ?,
                issued_at = ?, exported_at = ?, provider_ref_id = ?, provider_external_id = ?, provider_transaction_id = ?,
                provider_outcome_unknown = ?, preview_url = ?, preview_expires_at = ?, reconcile_attempts = ?,
                next_reconcile_at = ?, reconcile_lease_until = ?, status_source = ?, cancel_reason = ?, note = ?,
                version = version + 1, updated_at = ?
            WHERE accommodation_id = ? AND id = ?
            """.trimIndent(),
            invoice.status.name,
            invoice.buyer.name,
            invoice.buyer.legalName,
            invoice.buyer.taxCode,
            invoice.buyer.address,
            invoice.buyer.email,
            invoice.buyer.phone,
            invoice.serial,
            invoice.paymentMethod,
            invoice.invoiceNo,
            invoice.lookupCode,
            invoice.lookupUrl,
            invoice.issuedAt.timestamp(),
            invoice.exportedAt.timestamp(),
            p.refId,
            p.externalId,
            p.transactionId,
            p.outcomeUnknown,
            p.previewUrl,
            p.previewExpiresAt.timestamp(),
            p.reconcileAttempts,
            p.nextReconcileAt.timestamp(),
            p.reconcileLeaseUntil.timestamp(),
            invoice.statusSource?.name,
            invoice.cancelReason,
            invoice.note,
            Timestamp.from(invoice.updatedAt),
            invoice.accommodationId,
            invoice.id,
        )
        return invoice.copy(version = invoice.version + 1)
    }

    /** The database arbitrates competing manual/provider writes, including retained cancelled invoices. */
    private fun writeIdentity(
        sql: String,
        vararg args: Any?,
    ): Int =
        try {
            jdbc.update(sql, *args)
        } catch (failure: DuplicateKeyException) {
            val identityViolation =
                generateSequence<Throwable>(failure) { it.cause }
                    .filterIsInstance<PSQLException>()
                    .any { it.serverErrorMessage?.constraint == "einvoices_issued_identity" }
            if (!identityViolation) throw failure
            conflict(
                "This invoice number is already recorded for the seller, template and series",
                "EINVOICE_DUPLICATE_NUMBER",
                mapOf("field" to "invoiceNo"),
            )
        }

    override fun replaceLines(invoice: Einvoice): Einvoice {
        jdbc.update(
            """
            UPDATE einvoices SET base_amount = ?, vat_amount = ?, total = ?, version = version + 1, updated_at = ?
            WHERE accommodation_id = ? AND id = ?
            """.trimIndent(),
            invoice.baseAmount,
            invoice.vatAmount,
            invoice.total,
            Timestamp.from(invoice.updatedAt),
            invoice.accommodationId,
            invoice.id,
        )
        jdbc.update("DELETE FROM einvoice_lines WHERE accommodation_id = ? AND einvoice_id = ?", invoice.accommodationId, invoice.id)
        insertLines(invoice)
        return invoice.copy(version = invoice.version + 1)
    }

    private fun insertLines(invoice: Einvoice) {
        jdbc.batchUpdate(
            """
            INSERT INTO einvoice_lines
                (id, accommodation_id, einvoice_id, line_no, description, unit, quantity, unit_price, amount, vat_percent,
                 vat_amount, total, ref_type, ref_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """.trimIndent(),
            invoice.lines.map { line ->
                arrayOf<Any?>(
                    line.id,
                    invoice.accommodationId,
                    invoice.id,
                    line.lineNo,
                    line.description,
                    line.unit,
                    line.quantity,
                    line.unitPrice,
                    line.amount,
                    line.vatPercent,
                    line.vatAmount,
                    line.total,
                    line.refType,
                    line.refId,
                )
            },
        )
    }

    override fun delete(
        accommodationId: String,
        id: String,
    ) {
        jdbc.update("DELETE FROM einvoices WHERE accommodation_id = ? AND id = ?", accommodationId, id)
    }

    override fun list(
        accommodationId: String,
        status: EinvoiceStatus?,
        page: Int,
        size: Int,
    ): List<Einvoice> =
        withLines(
            jdbc.query(
                "$SELECT WHERE accommodation_id = ? AND (?::text IS NULL OR status = ?) ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
                HEADER,
                accommodationId,
                status?.name,
                status?.name,
                size + 1,
                page.toLong() * size,
            ),
        )

    override fun countByStatus(accommodationId: String): Map<EinvoiceStatus, Long> {
        val counts = mutableMapOf<EinvoiceStatus, Long>()
        jdbc.query(
            "SELECT status, COUNT(*) AS n FROM einvoices WHERE accommodation_id = ? GROUP BY status",
            { r -> counts[EinvoiceStatus.valueOf(r.getString("status"))] = r.getLong("n") },
            accommodationId,
        )
        return counts
    }

    override fun lastCodeSequence(
        accommodationId: String,
        prefix: String,
    ): Int? =
        jdbc.queryForObject(
            "SELECT MAX(CAST(SUBSTRING(code FROM ?) AS integer)) FROM einvoices " +
                "WHERE accommodation_id = ? AND starts_with(code, ?) AND SUBSTRING(code FROM ?) ~ '^[0-9]{1,9}$'",
            Int::class.javaObjectType,
            prefix.length + 1,
            accommodationId,
            prefix,
            prefix.length + 1,
        )

    override fun claimIssuing(
        accommodationId: String,
        id: String,
        staleAt: Instant,
        now: Instant,
    ): Boolean =
        jdbc.update(
            "UPDATE einvoices SET status = 'ISSUING', next_reconcile_at = ?, version = version + 1, updated_at = ? " +
                "WHERE accommodation_id = ? AND id = ? AND status = 'REVIEWED' AND provider_transaction_id IS NULL " +
                "AND provider_outcome_unknown = false",
            Timestamp.from(staleAt),
            Timestamp.from(now),
            accommodationId,
            id,
        ) == 1

    override fun staleIssuing(
        now: Instant,
        limit: Int,
    ): List<EinvoiceRef> =
        jdbc.query(
            "SELECT accommodation_id, id, serial FROM einvoices WHERE status = 'ISSUING' AND provider_transaction_id IS NULL " +
                "AND next_reconcile_at <= ? ORDER BY next_reconcile_at, id LIMIT ?",
            REF,
            Timestamp.from(now),
            limit,
        )

    override fun dueProcessing(
        now: Instant,
        limit: Int,
    ): List<EinvoiceRef> =
        if (limit <= 0) {
            emptyList()
        } else {
            jdbc.query(
                "SELECT accommodation_id, id, serial FROM einvoices WHERE status = 'PROCESSING' AND provider = 'MISA' " +
                    "AND issue_mode = 'PROVIDER_API' AND provider_transaction_id IS NOT NULL " +
                    "AND (next_reconcile_at IS NULL OR next_reconcile_at <= ?) " +
                    "AND (reconcile_lease_until IS NULL OR reconcile_lease_until < ?) " +
                    "ORDER BY next_reconcile_at NULLS FIRST, id LIMIT ?",
                REF,
                Timestamp.from(now),
                Timestamp.from(now),
                limit,
            )
        }

    override fun leaseReconcile(
        accommodationId: String,
        id: String,
        now: Instant,
        leaseUntil: Instant,
    ): Boolean =
        jdbc.update(
            "UPDATE einvoices SET reconcile_lease_until = ?, reconcile_attempts = reconcile_attempts + 1 " +
                "WHERE accommodation_id = ? AND id = ? AND status = 'PROCESSING' " +
                "AND (next_reconcile_at IS NULL OR next_reconcile_at <= ?) " +
                "AND (reconcile_lease_until IS NULL OR reconcile_lease_until < ?)",
            Timestamp.from(leaseUntil),
            accommodationId,
            id,
            Timestamp.from(now),
            Timestamp.from(now),
        ) == 1

    override fun releaseLease(
        accommodationId: String,
        id: String,
        leaseUntil: Instant,
    ) {
        jdbc.update(
            "UPDATE einvoices SET reconcile_lease_until = NULL WHERE accommodation_id = ? AND id = ? AND reconcile_lease_until = ?",
            accommodationId,
            id,
            Timestamp.from(leaseUntil),
        )
    }

    private fun withLines(headers: List<Einvoice>): List<Einvoice> {
        if (headers.isEmpty()) return headers
        val lines =
            jdbc
                .query(
                    "$SELECT_LINE WHERE accommodation_id = ? AND einvoice_id = ANY (?) ORDER BY einvoice_id, line_no",
                    { r, _ -> r.getString("einvoice_id") to line(r) },
                    headers.first().accommodationId,
                    headers.map { it.id }.toTypedArray(),
                ).groupBy({ it.first }, { it.second })
        return headers.map { it.copy(lines = lines[it.id].orEmpty()) }
    }

    private fun Instant?.timestamp() = this?.let(Timestamp::from)

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, code, booking_id, issue_mode, provider, status, buyer_name, buyer_legal_name, " +
                "buyer_tax_code, buyer_address, buyer_email, buyer_phone, seller_name, seller_tax_code, seller_address, seller_phone, " +
                "seller_email, seller_bank_account, seller_bank_name, serial, template, payment_method, base_amount, vat_percent, " +
                "vat_amount, total, invoice_no, lookup_code, lookup_url, issued_at, exported_at, provider_ref_id, provider_external_id, " +
                "provider_transaction_id, provider_outcome_unknown, preview_url, preview_expires_at, reconcile_attempts, " +
                "next_reconcile_at, reconcile_lease_until, status_source, cancel_reason, note, version, created_by_actor_type, " +
                "created_by_actor_id, created_at, updated_at, folio_id FROM einvoices"
        const val SELECT_LINE =
            "SELECT id, einvoice_id, line_no, description, unit, quantity, unit_price, amount, vat_percent, vat_amount, total, " +
                "ref_type, ref_id FROM einvoice_lines"

        val REF = RowMapper { r, _ -> EinvoiceRef(r.getString("accommodation_id"), r.getString("id"), r.getString("serial")) }

        fun line(r: ResultSet) =
            EinvoiceLine(
                r.getString("id"),
                r.getInt("line_no"),
                r.getString("description"),
                r.getString("unit"),
                r.getInt("quantity"),
                r.getLong("unit_price"),
                r.getLong("amount"),
                r.getInt("vat_percent").takeUnless { r.wasNull() },
                r.getLong("vat_amount"),
                r.getLong("total"),
                r.getString("ref_type"),
                r.getString("ref_id"),
            )

        fun ResultSet.instant(column: String) = getTimestamp(column)?.toInstant()

        val HEADER =
            RowMapper { r, _ ->
                Einvoice(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("code"),
                    r.getString("booking_id"),
                    EinvoiceIssueMode.valueOf(r.getString("issue_mode")),
                    r.getString("provider")?.let(EinvoiceProvider::valueOf),
                    EinvoiceStatus.valueOf(r.getString("status")),
                    EinvoiceBuyer(
                        r.getString("buyer_name"),
                        r.getString("buyer_legal_name"),
                        r.getString("buyer_tax_code"),
                        r.getString("buyer_address"),
                        r.getString("buyer_email"),
                        r.getString("buyer_phone"),
                    ),
                    EinvoiceSeller(
                        r.getString("seller_name"),
                        r.getString("seller_tax_code"),
                        r.getString("seller_address"),
                        r.getString("seller_phone"),
                        r.getString("seller_email"),
                        r.getString("seller_bank_account"),
                        r.getString("seller_bank_name"),
                    ),
                    r.getString("serial"),
                    r.getString("template"),
                    r.getString("payment_method"),
                    r.getLong("base_amount"),
                    r.getInt("vat_percent"),
                    r.getLong("vat_amount"),
                    r.getLong("total"),
                    r.getString("invoice_no"),
                    r.getString("lookup_code"),
                    r.getString("lookup_url"),
                    r.instant("issued_at"),
                    r.instant("exported_at"),
                    EinvoiceProviderState(
                        r.getString("provider_ref_id") ?: r.getString("id"),
                        r.getString("provider_external_id"),
                        r.getString("provider_transaction_id"),
                        r.getBoolean("provider_outcome_unknown"),
                        r.getString("preview_url"),
                        r.instant("preview_expires_at"),
                        r.getInt("reconcile_attempts"),
                        r.instant("next_reconcile_at"),
                        r.instant("reconcile_lease_until"),
                    ),
                    r.getString("status_source")?.let(EinvoiceStatusSource::valueOf),
                    r.getString("cancel_reason"),
                    r.getString("note"),
                    r.getLong("version"),
                    r.getString("created_by_actor_type")?.let { type -> EinvoiceActorRef(type, r.getString("created_by_actor_id")) },
                    r.getTimestamp("created_at").toInstant(),
                    r.getTimestamp("updated_at").toInstant(),
                    emptyList(),
                    r.getString("folio_id"),
                )
            }
    }
}
