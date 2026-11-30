package com.diid.stayflow.pricing.adapter.outbound.persistence

import com.diid.stayflow.pricing.domain.exception.conflict
import com.diid.stayflow.pricing.domain.model.Voucher
import com.diid.stayflow.pricing.domain.model.VoucherRedemption
import com.diid.stayflow.pricing.domain.model.VoucherTerms
import com.diid.stayflow.pricing.domain.model.VoucherType
import com.diid.stayflow.pricing.domain.port.outbound.VoucherRepository
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp

class JdbcVoucherRepository(
    private val jdbc: JdbcTemplate,
) : VoucherRepository {
    override fun page(
        accommodationId: String,
        codeContains: String?,
        active: Boolean?,
        offset: Int,
        limit: Int,
    ): List<Voucher> {
        val args = mutableListOf<Any>(accommodationId)
        val where = StringBuilder("WHERE accommodation_id = ?")
        codeContains?.let {
            where.append(" AND code LIKE ? ESCAPE '\\'")
            args.add("%" + it.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%")
        }
        active?.let {
            where.append(" AND is_active = ?")
            args.add(it)
        }
        args.add(limit)
        args.add(offset)
        return jdbc.query("$SELECT $where ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?", ROW, *args.toTypedArray())
    }

    override fun find(
        accommodationId: String,
        id: String,
        lock: Boolean,
    ): Voucher? = jdbc.query("$SELECT WHERE accommodation_id = ? AND id = ?${lock(lock)}", ROW, accommodationId, id).singleOrNull()

    override fun findByCode(
        accommodationId: String,
        code: String,
        lock: Boolean,
    ): Voucher? = jdbc.query("$SELECT WHERE accommodation_id = ? AND code = ?${lock(lock)}", ROW, accommodationId, code).singleOrNull()

    override fun nextSequence(
        accommodationId: String,
        prefix: String,
    ): Int {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))", { _ -> }, "pricing.voucher.code.$accommodationId", prefix)
        // The prefix is generated from [A-Z0-9-] only, so it is literal inside the regular expression.
        return jdbc.queryForObject(
            "SELECT COALESCE(MAX(substring(code FROM ?)::integer), 0) + 1 FROM vouchers WHERE accommodation_id = ? AND code ~ ?",
            Int::class.java,
            "^$prefix([0-9]{1,9})$",
            accommodationId,
            "^$prefix[0-9]{1,9}$",
        )!!
    }

    override fun save(voucher: Voucher) {
        try {
            jdbc.update(
                """
                INSERT INTO vouchers
                    (id, accommodation_id, code, type, value, max_discount, min_spend, valid_from, valid_to, quota, used_count,
                     is_active, version, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO UPDATE SET
                    type = EXCLUDED.type,
                    value = EXCLUDED.value,
                    max_discount = EXCLUDED.max_discount,
                    min_spend = EXCLUDED.min_spend,
                    valid_from = EXCLUDED.valid_from,
                    valid_to = EXCLUDED.valid_to,
                    quota = EXCLUDED.quota,
                    used_count = EXCLUDED.used_count,
                    is_active = EXCLUDED.is_active,
                    version = EXCLUDED.version,
                    updated_at = EXCLUDED.updated_at
                WHERE vouchers.accommodation_id = EXCLUDED.accommodation_id
                """.trimIndent(),
                voucher.id,
                voucher.accommodationId,
                voucher.code,
                voucher.terms.type.name,
                voucher.terms.value,
                voucher.terms.maxDiscount,
                voucher.terms.minSpend,
                voucher.terms.validFrom?.let(Timestamp::from),
                voucher.terms.validTo?.let(Timestamp::from),
                voucher.terms.quota,
                voucher.usedCount,
                voucher.terms.isActive,
                voucher.version,
                Timestamp.from(voucher.createdAt),
                Timestamp.from(voucher.updatedAt),
            )
        } catch (_: DuplicateKeyException) {
            conflict("PRICING_VOUCHER_CODE_TAKEN", "Voucher code is already used", mapOf("code" to voucher.code))
        }
    }

    override fun redemptions(
        accommodationId: String,
        bookingId: String,
    ): List<VoucherRedemption> =
        jdbc.query(
            "SELECT id, accommodation_id, voucher_id, booking_id, discount_amount, redeemed_at, given_up_subtotal " +
                "FROM voucher_redemptions " +
                "WHERE accommodation_id = ? AND booking_id = ? ORDER BY voucher_id",
            { r, _ ->
                VoucherRedemption(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("voucher_id"),
                    r.getString("booking_id"),
                    r.getLong("discount_amount"),
                    r.getTimestamp("redeemed_at").toInstant(),
                    r.getLong("given_up_subtotal"),
                )
            },
            accommodationId,
            bookingId,
        )

    override fun save(redemption: VoucherRedemption) {
        jdbc.update(
            """
            INSERT INTO voucher_redemptions (id, accommodation_id, voucher_id, booking_id, discount_amount, redeemed_at, given_up_subtotal)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET discount_amount = EXCLUDED.discount_amount, given_up_subtotal = EXCLUDED.given_up_subtotal
            WHERE voucher_redemptions.accommodation_id = EXCLUDED.accommodation_id
            """.trimIndent(),
            redemption.id,
            redemption.accommodationId,
            redemption.voucherId,
            redemption.bookingId,
            redemption.discountAmount,
            Timestamp.from(redemption.redeemedAt),
            redemption.givenUpSubtotal,
        )
    }

    override fun delete(redemption: VoucherRedemption) {
        jdbc.update("DELETE FROM voucher_redemptions WHERE accommodation_id = ? AND id = ?", redemption.accommodationId, redemption.id)
    }

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, code, type, value, max_discount, min_spend, valid_from, valid_to, quota, used_count, " +
                "is_active, version, created_at, updated_at FROM vouchers"

        fun lock(lock: Boolean) = if (lock) " FOR UPDATE" else ""

        val ROW =
            RowMapper { r, _ ->
                Voucher.rehydrate(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("code"),
                    VoucherTerms(
                        VoucherType.valueOf(r.getString("type")),
                        r.getLong("value"),
                        r.getLong("max_discount"),
                        r.getLong("min_spend"),
                        r.getTimestamp("valid_from")?.toInstant(),
                        r.getTimestamp("valid_to")?.toInstant(),
                        r.getInt("quota"),
                        r.getBoolean("is_active"),
                    ),
                    r.getInt("used_count"),
                    r.getLong("version"),
                    r.getTimestamp("created_at").toInstant(),
                    r.getTimestamp("updated_at").toInstant(),
                )
            }
    }
}
