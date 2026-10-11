package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.ReservationCheckoutIntent
import com.diid.stayflow.booking.domain.model.StayPrice
import com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.LocalDate

class JdbcReservationCheckoutIntents(
    private val jdbc: JdbcTemplate,
) : ReservationCheckoutIntents {
    override fun find(
        accommodationId: String,
        reservationId: String,
    ): ReservationCheckoutIntent? = findAll(accommodationId, listOf(reservationId)).singleOrNull()

    override fun findAll(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): List<ReservationCheckoutIntent> {
        if (reservationIds.isEmpty()) return emptyList()
        return jdbc.query(
            "SELECT * FROM reservation_checkout_intents WHERE accommodation_id = ? AND reservation_id IN (${reservationIds.joinToString {
                "?"
            }})",
            { r, _ ->
                // A money-free stay's attempt has no price to restore (StayKind.priced false).
                val price = r.getString("original_price")?.let(JSON::readTree)
                ReservationCheckoutIntent(
                    accommodationId,
                    r.getString("reservation_id"),
                    r.getTimestamp("requested_at").toInstant(),
                    CheckoutTrigger.valueOf(r.getString("trigger_source")),
                    r.getBoolean("inspection_required"),
                    price?.let { saved ->
                        StayPrice(
                            RatePlan.valueOf(saved["ratePlan"].asText()),
                            saved["baseAmount"].asLong(),
                            saved["total"].asLong(),
                            saved["dates"].map { date ->
                                PricedDate(
                                    LocalDate.parse(date["date"].asText()),
                                    date["amount"].asLong(),
                                    date["roomId"]?.takeUnless { it.isNull }?.asText(),
                                    date["roomTypeId"]?.takeUnless { it.isNull }?.asText(),
                                )
                            },
                        )
                    },
                    r.getString("inspection_task_id"),
                    r.getTimestamp("inspection_completed_at")?.toInstant(),
                    r.getTimestamp("charges_recorded_at")?.toInstant(),
                    r.getTimestamp("key_returned_at")?.toInstant(),
                    r.getTimestamp("finalized_at")?.toInstant(),
                    r.getTimestamp("cancelled_at")?.toInstant(),
                    r.getTimestamp("inspection_skipped_at")?.toInstant(),
                    r.getString("review_note"),
                    r.getTimestamp("reviewed_at")?.toInstant(),
                    r.getLong("review_version"),
                )
            },
            accommodationId,
            *reservationIds.toTypedArray(),
        )
    }

    override fun save(intent: ReservationCheckoutIntent) {
        val price =
            intent.originalPrice?.let { original ->
                JSON.writeValueAsString(
                    mapOf(
                        "ratePlan" to original.ratePlan.name,
                        "baseAmount" to original.baseAmount,
                        "total" to original.total,
                        "dates" to
                            original.dates.map {
                                mapOf(
                                    "date" to it.date.toString(),
                                    "amount" to it.amount,
                                    "roomId" to it.roomId,
                                    "roomTypeId" to it.roomTypeId,
                                )
                            },
                    ),
                )
            }
        jdbc.update(
            "INSERT INTO reservation_checkout_intents (accommodation_id, reservation_id, requested_at, trigger_source, " +
                "inspection_required, original_price, inspection_task_id, inspection_completed_at, charges_recorded_at, " +
                "key_returned_at, finalized_at, cancelled_at, inspection_skipped_at, review_note, reviewed_at, review_version) " +
                "VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
                "ON CONFLICT (accommodation_id, reservation_id) DO UPDATE SET requested_at = EXCLUDED.requested_at, " +
                "trigger_source = EXCLUDED.trigger_source, inspection_required = EXCLUDED.inspection_required, " +
                "original_price = EXCLUDED.original_price, inspection_task_id = EXCLUDED.inspection_task_id, " +
                "inspection_completed_at = EXCLUDED.inspection_completed_at, charges_recorded_at = EXCLUDED.charges_recorded_at, " +
                "key_returned_at = EXCLUDED.key_returned_at, finalized_at = EXCLUDED.finalized_at, cancelled_at = EXCLUDED.cancelled_at, " +
                "inspection_skipped_at = EXCLUDED.inspection_skipped_at, review_note = EXCLUDED.review_note, reviewed_at = EXCLUDED.reviewed_at, review_version = EXCLUDED.review_version",
            intent.accommodationId,
            intent.reservationId,
            Timestamp.from(intent.requestedAt),
            intent.trigger.name,
            intent.inspectionRequired,
            price,
            intent.inspectionTaskId,
            intent.inspectionCompletedAt?.let(Timestamp::from),
            intent.chargesRecordedAt?.let(Timestamp::from),
            intent.keyReturnedAt?.let(Timestamp::from),
            intent.finalizedAt?.let(Timestamp::from),
            intent.cancelledAt?.let(Timestamp::from),
            intent.inspectionSkippedAt?.let(Timestamp::from),
            intent.reviewNote,
            intent.reviewedAt?.let(Timestamp::from),
            intent.reviewVersion,
        )
    }

    private companion object {
        val JSON = ObjectMapper()
    }
}
