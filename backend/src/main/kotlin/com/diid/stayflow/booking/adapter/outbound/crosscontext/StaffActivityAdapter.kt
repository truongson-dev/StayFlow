package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.ReservationStaffActivity
import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.exception.ReservationFailureKind
import com.diid.stayflow.booking.domain.model.ReservationActor
import com.diid.stayflow.booking.domain.model.ReservationActorKind
import com.diid.stayflow.staff.application.command.AppendStaffActivityCommand
import com.diid.stayflow.staff.application.port.inbound.AppendStaffActivityUseCase
import com.diid.stayflow.staff.application.result.StaffContextException
import java.time.Instant

/** Activity writes join the business transaction; Owner actions never become Staff activity. */
class StaffActivityAdapter(
    private val appendActivity: AppendStaffActivityUseCase,
    private val audit: com.diid.stayflow.booking.application.port.outbound.BookingAudit,
) : ReservationStaffActivity {
    override fun append(
        actor: ReservationActor,
        accommodationId: String,
        action: String,
        targetType: String,
        targetId: String,
        occurredAt: Instant,
        details: Map<String, String>,
    ) {
        val code =
            when {
                action == "reservation.qr.generate" -> "stay.qr_generated"
                details["operation"] == "create" -> "stay.created"
                details["operation"] == "close" -> "stay.closed"
                else -> "stay.expiry_updated"
            }
        audit.record(
            com.diid.stayflow.booking.application.port.outbound.BookingAuditEvent(
                accommodationId,
                code,
                actor.kind.name,
                actor.id,
                "reservation",
                targetId,
                occurredAt,
                changes =
                    details["previousExpiresAt"]
                        ?.let { before ->
                            mapOf("expiresAt" to mapOf("before" to before, "after" to details["expiresAt"]))
                        }.orEmpty(),
                details = details,
                links = listOfNotNull(details["roomId"]?.let { "room" to it }),
            ),
        )
        if (actor.kind != ReservationActorKind.STAFF) return
        try {
            appendActivity.execute(AppendStaffActivityCommand(accommodationId, actor.id, action, targetType, targetId, occurredAt, details))
        } catch (failure: StaffContextException) {
            throw ReservationFailure("STAFF_ACTIVITY_UNAVAILABLE", ReservationFailureKind.UNAVAILABLE, "Could not record staff activity")
        }
    }
}
