package com.diid.stayflow.billing.adapter.outbound.persistence

import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.FolioStatus
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.model.PostedChargeSum
import com.diid.stayflow.billing.domain.model.RoomChargeSum
import com.diid.stayflow.billing.domain.model.ServiceRevenueEntry
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class JdbcFolioRepository(
    private val jdbc: JdbcTemplate,
) : FolioRepository {
    override fun forCheckout(
        accommodationId: String,
        reservationIds: Set<String>,
        bookingIds: Set<String>,
    ): List<Folio> {
        if (reservationIds.isEmpty() && bookingIds.isEmpty()) return emptyList()
        val clauses = mutableListOf<String>()
        val args = mutableListOf<Any>(accommodationId)
        if (reservationIds.isNotEmpty()) {
            val marks = reservationIds.joinToString { "?" }
            clauses += "id IN (SELECT folio_id FROM folio_reservations " +
                "WHERE accommodation_id = ? AND reservation_id IN ($marks))"
            args += accommodationId
            args.addAll(reservationIds)
        }
        if (bookingIds.isNotEmpty()) {
            clauses += "(merged_into_folio_id IS NULL AND booking_id IN (${bookingIds.joinToString { "?" }}))"
            args.addAll(bookingIds)
        }
        return jdbc.query("$SELECT_FOLIO WHERE accommodation_id = ? AND (${clauses.joinToString(" OR ")})", FOLIO, *args.toTypedArray())
    }

    override fun chargesForFolios(
        accommodationId: String,
        folioIds: Set<String>,
    ): List<FolioCharge> {
        if (folioIds.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT_CHARGE WHERE accommodation_id = ? AND folio_id IN (${folioIds.joinToString { "?" }})",
            CHARGE,
            accommodationId,
            *folioIds.toTypedArray(),
        )
    }

    override fun forBooking(
        accommodationId: String,
        bookingId: String,
        lock: Boolean,
    ): List<Folio> =
        jdbc
            .query(
                "$SELECT_FOLIO WHERE accommodation_id = ? AND booking_id = ? AND merged_into_folio_id IS NULL " +
                    "ORDER BY id${if (lock) " FOR UPDATE" else ""}",
                FOLIO,
                accommodationId,
                bookingId,
            ).sortedWith(compareBy<Folio> { it.createdAt }.thenBy { it.id })

    override fun findById(
        accommodationId: String,
        folioId: String,
    ): Folio? = jdbc.query("$SELECT_FOLIO WHERE accommodation_id = ? AND id = ?", FOLIO, accommodationId, folioId).singleOrNull()

    override fun lockById(
        accommodationId: String,
        folioId: String,
    ): Folio? = jdbc.query("$SELECT_FOLIO WHERE accommodation_id = ? AND id = ? FOR UPDATE", FOLIO, accommodationId, folioId).singleOrNull()

    override fun open(accommodationId: String): List<Folio> =
        jdbc.query("$SELECT_FOLIO WHERE accommodation_id = ? AND status = 'OPEN' ORDER BY created_at, id", FOLIO, accommodationId)

    override fun insert(folio: Folio) {
        jdbc.update(
            """
            INSERT INTO folios (id, accommodation_id, booking_id, status, closed_at, created_at, updated_at, primary_reservation_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """.trimIndent(),
            folio.id,
            folio.accommodationId,
            folio.bookingId,
            folio.status.name,
            folio.closedAt?.let(Timestamp::from),
            Timestamp.from(folio.createdAt),
            Timestamp.from(folio.updatedAt),
            folio.primaryReservationId,
        )
    }

    override fun update(folio: Folio) {
        jdbc.update(
            "UPDATE folios SET status = ?, closed_at = ?, updated_at = ? WHERE accommodation_id = ? AND id = ?",
            folio.status.name,
            folio.closedAt?.let(Timestamp::from),
            Timestamp.from(folio.updatedAt),
            folio.accommodationId,
            folio.id,
        )
    }

    override fun retire(
        folio: Folio,
        keeper: Folio,
        now: Instant,
    ) {
        jdbc.update(
            "UPDATE folios SET status = 'CLOSED', closed_at = ?, updated_at = ?, merged_into_folio_id = ? WHERE accommodation_id = ? AND id = ?",
            Timestamp.from(now),
            Timestamp.from(now),
            keeper.id,
            folio.accommodationId,
            folio.id,
        )
    }

    override fun charges(
        accommodationId: String,
        folioId: String,
    ): List<FolioCharge> =
        jdbc.query(
            "$SELECT_CHARGE WHERE accommodation_id = ? AND folio_id = ? ORDER BY created_at, $TYPE_ORDER, ref_id NULLS LAST, id",
            CHARGE,
            accommodationId,
            folioId,
        )

    override fun findCharge(
        accommodationId: String,
        folioId: String,
        type: ChargeType,
        ref: ChargeRef,
    ): FolioCharge? =
        jdbc
            .query(
                "$SELECT_CHARGE WHERE accommodation_id = ? AND folio_id = ? AND type = ? AND ref_type = ? AND ref_id = ?",
                CHARGE,
                accommodationId,
                folioId,
                type.name,
                ref.type,
                ref.id,
            ).singleOrNull()

    override fun insertCharge(charge: FolioCharge) {
        jdbc.update(
            """
            INSERT INTO folio_charges
                (id, accommodation_id, folio_id, type, description, quantity, unit_amount, amount, vat_percent, vat_amount, ref_type,
                 ref_id, created_by_actor_type, created_by_actor_id, created_at, updated_at, origin_reservation_id, money_kind)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """.trimIndent(),
            charge.id,
            charge.accommodationId,
            charge.folioId,
            charge.type.name,
            charge.description,
            charge.quantity,
            charge.unitAmount,
            charge.amount,
            charge.vatPercent,
            charge.vatAmount,
            charge.ref?.type,
            charge.ref?.id,
            charge.createdBy?.type,
            charge.createdBy?.id,
            Timestamp.from(charge.createdAt),
            Timestamp.from(charge.updatedAt),
            charge.originReservationId,
            charge.moneyKind.name,
        )
    }

    override fun moveCharges(
        accommodationId: String,
        chargeIds: Set<String>,
        folioId: String,
    ) {
        if (chargeIds.isEmpty()) return
        jdbc.update(
            "UPDATE folio_charges SET folio_id = ? WHERE accommodation_id = ? AND id = ANY (?)",
            folioId,
            accommodationId,
            chargeIds.toTypedArray(),
        )
    }

    override fun updateCharge(charge: FolioCharge) {
        jdbc.update(
            "UPDATE folio_charges SET description = ?, quantity = ?, unit_amount = ?, amount = ?, " +
                "vat_percent = ?, vat_amount = ?, updated_at = ? " +
                "WHERE accommodation_id = ? AND id = ?",
            charge.description,
            charge.quantity,
            charge.unitAmount,
            charge.amount,
            charge.vatPercent,
            charge.vatAmount,
            Timestamp.from(charge.updatedAt),
            charge.accommodationId,
            charge.id,
        )
    }

    override fun deleteCharges(
        accommodationId: String,
        folioId: String,
        types: Set<ChargeType>,
    ) {
        if (types.isEmpty()) return
        jdbc.update(
            "DELETE FROM folio_charges WHERE accommodation_id = ? AND folio_id = ? AND type = ANY (?)",
            accommodationId,
            folioId,
            types.map { it.name }.toTypedArray(),
        )
    }

    override fun deleteChargesById(
        accommodationId: String,
        folioId: String,
        chargeIds: Set<String>,
    ) {
        if (chargeIds.isEmpty()) return
        jdbc.update(
            "DELETE FROM folio_charges WHERE accommodation_id = ? AND folio_id = ? AND id = ANY (?)",
            accommodationId,
            folioId,
            chargeIds.toTypedArray(),
        )
    }

    override fun deleteChargesByRef(
        accommodationId: String,
        folioId: String,
        type: ChargeType,
        refTypes: Set<String>,
    ) {
        if (refTypes.isEmpty()) return
        jdbc.update(
            "DELETE FROM folio_charges WHERE accommodation_id = ? AND folio_id = ? AND type = ? AND ref_type = ANY (?)",
            accommodationId,
            folioId,
            type.name,
            refTypes.toTypedArray(),
        )
    }

    override fun detachChargesByRef(
        accommodationId: String,
        folioId: String,
        type: ChargeType,
        refType: String,
    ) {
        jdbc.update(
            "UPDATE folio_charges SET ref_type = NULL, ref_id = NULL WHERE " +
                "accommodation_id = ? AND folio_id = ? AND type = ? AND ref_type = ?",
            accommodationId,
            folioId,
            type.name,
            refType,
        )
    }

    override fun appendServiceRevenue(entry: ServiceRevenueEntry) {
        jdbc.update(
            "INSERT INTO billing_service_revenue_entries(id,accommodation_id," +
                "folio_id,charge_id,amount,vat_amount,posted_at,origin_reservation_id) " +
                "VALUES (?,?,?,?,?,?,?,?)",
            entry.id,
            entry.accommodationId,
            entry.folioId,
            entry.chargeId,
            entry.amount,
            entry.vatAmount,
            Timestamp.from(entry.postedAt),
            entry.originReservationId,
        )
    }

    override fun detachChargesById(
        accommodationId: String,
        folioId: String,
        chargeIds: Set<String>,
    ) {
        if (chargeIds.isEmpty()) return
        jdbc.update(
            "update folio_charges set ref_type=null,ref_id=null where accommodation_id=? and folio_id=? and id=ANY (?)",
            accommodationId,
            folioId,
            chargeIds.toTypedArray(),
        )
    }

    override fun postedCharges(
        accommodationId: String,
        from: Instant,
        until: Instant,
        zone: ZoneId,
    ): List<PostedChargeSum> =
        jdbc.query(
            "SELECT f.booking_id, COALESCE(c.origin_reservation_id, CASE WHEN f.booking_id IS NULL THEN " +
                "f.primary_reservation_id END) AS reservation_id, (c.posted_at AT TIME ZONE ?)::date AS posted_on, " +
                "c.type, c.fee_waiver, SUM(c.amount) AS amount, SUM(c.vat_amount) AS vat FROM (" +
                "SELECT accommodation_id, folio_id, created_at AS posted_at, type, amount, vat_amount, origin_reservation_id, " +
                "COALESCE(type = 'ADJUSTMENT' AND ref_type = 'FEE_WAIVER', false) AS fee_waiver FROM folio_charges " +
                "WHERE type NOT IN ('ROOM','DISCOUNT','SERVICE') " +
                "UNION ALL SELECT accommodation_id, folio_id, posted_at, 'SERVICE', amount, vat_amount, origin_reservation_id, false " +
                "FROM billing_service_revenue_entries) c " +
                "JOIN folios f ON f.id = c.folio_id AND f.accommodation_id = c.accommodation_id " +
                "WHERE c.accommodation_id = ? AND c.posted_at >= ? AND c.posted_at < ? " +
                "GROUP BY f.booking_id, reservation_id, posted_on, c.type, c.fee_waiver " +
                "ORDER BY posted_on, f.booking_id, reservation_id, c.type, c.fee_waiver",
            { row, _ ->
                PostedChargeSum(
                    row.getString("booking_id"),
                    row.getObject("posted_on", LocalDate::class.java),
                    ChargeType.valueOf(row.getString("type")),
                    row.getBigDecimal("amount").longValueExact(),
                    row.getBigDecimal("vat").longValueExact(),
                    row.getBoolean("fee_waiver"),
                    row.getString("reservation_id"),
                )
            },
            zone.id,
            accommodationId,
            Timestamp.from(from),
            Timestamp.from(until),
        )

    override fun roomCharges(
        accommodationId: String,
        bookingIds: Set<String>,
    ): List<RoomChargeSum> = roomCharges(accommodationId, bookingIds, emptySet())

    override fun roomCharges(
        accommodationId: String,
        bookingIds: Set<String>,
        reservationIds: Set<String>,
    ): List<RoomChargeSum> {
        if (bookingIds.isEmpty() && reservationIds.isEmpty()) return emptyList()
        return jdbc.query(
            "WITH source AS (SELECT f.booking_id, COALESCE(c.origin_reservation_id, " +
                "CASE WHEN f.booking_id IS NULL THEN f.primary_reservation_id END) AS reservation_id, c.type, " +
                "c.amount, c.vat_amount FROM folios f LEFT JOIN folio_charges c ON c.folio_id = f.id " +
                "AND c.accommodation_id = f.accommodation_id AND c.type IN ('ROOM', 'DISCOUNT') " +
                "WHERE f.accommodation_id = ?) " +
                "SELECT booking_id, reservation_id, COALESCE(SUM(amount) FILTER (WHERE type = 'ROOM'), 0) AS room, " +
                "COALESCE(SUM(vat_amount) FILTER (WHERE type = 'ROOM'), 0) AS room_vat, " +
                "COALESCE(SUM(amount) FILTER (WHERE type = 'DISCOUNT'), 0) AS discount, " +
                "COALESCE(SUM(vat_amount) FILTER (WHERE type = 'DISCOUNT'), 0) AS discount_vat " +
                "FROM source WHERE booking_id = ANY (?) OR reservation_id = ANY (?) " +
                "GROUP BY booking_id, reservation_id ORDER BY booking_id, reservation_id",
            { row, _ ->
                RoomChargeSum(
                    row.getString("booking_id"),
                    row.getBigDecimal("room").longValueExact(),
                    row.getBigDecimal("room_vat").longValueExact(),
                    row.getBigDecimal("discount").longValueExact(),
                    row.getBigDecimal("discount_vat").longValueExact(),
                    row.getString("reservation_id"),
                )
            },
            accommodationId,
            bookingIds.toTypedArray(),
            reservationIds.toTypedArray(),
        )
    }

    private companion object {
        /** Lines written in one call share `created_at`; they then follow the charge type order, e.g. rooms before the discount. */
        val TYPE_ORDER = "array_position(ARRAY[${ChargeType.entries.joinToString(",") { "'${it.name}'" }}]::text[], type)"

        const val SELECT_FOLIO =
            "SELECT id, accommodation_id, booking_id, status, closed_at, created_at, updated_at, primary_reservation_id " +
                "FROM folios"
        const val SELECT_CHARGE =
            "SELECT id, accommodation_id, folio_id, type, description, quantity, unit_amount, amount, vat_percent, vat_amount, " +
                "ref_type, ref_id, created_by_actor_type, created_by_actor_id, " +
                "created_at, updated_at, origin_reservation_id, money_kind FROM folio_charges"

        val FOLIO =
            RowMapper { r, _ ->
                Folio(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("booking_id"),
                    FolioStatus.valueOf(r.getString("status")),
                    r.getTimestamp("closed_at")?.toInstant(),
                    r.getTimestamp("created_at").toInstant(),
                    r.getTimestamp("updated_at").toInstant(),
                    r.getString("primary_reservation_id"),
                )
            }

        val CHARGE =
            RowMapper { r, _ ->
                FolioCharge(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("folio_id"),
                    ChargeType.valueOf(r.getString("type")),
                    r.getString("description"),
                    r.getInt("quantity"),
                    r.getLong("unit_amount"),
                    r.getLong("amount"),
                    r.getInt("vat_percent").takeUnless { r.wasNull() },
                    r.getLong("vat_amount"),
                    r.getString("ref_type")?.let { ChargeRef(it, r.getString("ref_id")) },
                    r.getString("created_by_actor_type")?.let { BillingActorRef(it, r.getString("created_by_actor_id")) },
                    r.getTimestamp("created_at").toInstant(),
                    r.getTimestamp("updated_at").toInstant(),
                    r.getString("origin_reservation_id"),
                    MoneyKind.valueOf(r.getString("money_kind")),
                )
            }
    }
}
