package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyAuditEvent
import com.diid.stayflow.property.application.port.outbound.PropertyStaffActivity
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.staff.application.command.AppendStaffActivityCommand
import com.diid.stayflow.staff.application.port.inbound.AppendStaffActivityUseCase
import com.diid.stayflow.staff.application.result.StaffContextException
import java.time.Instant

/** Activity writes join the business transaction; Owner actions never become Staff activity. */
class StaffActivityAdapter(
    private val appendActivity: AppendStaffActivityUseCase,
    private val audit: PropertyAudit,
) : PropertyStaffActivity {
    override fun append(
        actor: PropertyActor,
        accommodationId: String,
        action: String,
        targetType: String,
        targetId: String,
        occurredAt: Instant,
        details: Map<String, String>,
    ) {
        if (actor.kind == PropertyActorKind.OWNER || actor.kind == PropertyActorKind.STAFF) {
            val auditAction =
                when {
                    details["operation"] == "select_pms" -> "property.pms.select"
                    details["source"] == "PMS" -> "property.pms.sync." + targetType.lowercase()
                    else -> action
                }
            audit.record(
                PropertyAuditEvent(
                    accommodationId,
                    auditAction,
                    actor.kind.name,
                    actor.id,
                    targetType.lowercase(),
                    targetId,
                    occurredAt,
                    changes =
                        details.keys
                            .filter {
                                it.startsWith(
                                    "after.",
                                ) && details[it] != details["before.${it.removePrefix("after.")}"]
                            }.associate { key ->
                                val field = key.removePrefix("after.")
                                field to mapOf("before" to details["before.$field"], "after" to details[key])
                            },
                    details =
                        details.filterKeys { !it.startsWith("before.") && !it.startsWith("after.") } +
                            listOfNotNull(details["after.name"]?.let { "name" to it }).toMap(),
                ),
            )
        }
        if (actor.kind != PropertyActorKind.STAFF) return
        try {
            appendActivity.execute(AppendStaffActivityCommand(accommodationId, actor.id, action, targetType, targetId, occurredAt, details))
        } catch (failure: StaffContextException) {
            throw PropertyFailure("STAFF_ACTIVITY_UNAVAILABLE", PropertyFailureKind.UNAVAILABLE, "Could not record staff activity")
        }
    }
}
