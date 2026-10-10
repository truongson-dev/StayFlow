package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.ChangeStaffStatusCommand
import com.diid.stayflow.staff.application.port.inbound.ChangeStaffStatusUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffAudit
import com.diid.stayflow.staff.application.port.outbound.StaffAuditEvent
import com.diid.stayflow.staff.application.port.outbound.StaffMail
import com.diid.stayflow.staff.application.port.outbound.StaffMailContact
import com.diid.stayflow.staff.application.port.outbound.StaffSessions
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.domain.exception.missing
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import java.time.Clock

class ChangeStaffStatusService(
    private val work: StaffUnitOfWork,
    private val access: StaffAccess,
    private val profiles: StaffProfileRepository,
    private val sessions: StaffSessions,
    private val clock: Clock,
    private val audit: StaffAudit,
    private val capacity: com.diid.stayflow.staff.application.port.outbound.StaffCapacity,
    private val mail: StaffMail,
) : ChangeStaffStatusUseCase {
    override fun execute(input: ChangeStaffStatusCommand) =
        work.execute {
            if (input.active) capacity.lock()
            val actor = access.actor()
            access.require(actor, input.accommodationId, "staff.account.update")
            access.lock(actor, input.staffId, input.accommodationId)
            val target = profiles.find(input.accommodationId, input.staffId, true) ?: missing()
            access.require(actor, input.accommodationId, "staff.account.update", true)
            val now = clock.instant()
            val updated = profiles.save(target.changeStatus(input.active, now))
            if (!target.active && updated.active) capacity.verify(input.accommodationId)
            if (!input.active) sessions.revoke(target.id, target.accommodationId, now)
            // The member told is the one affected; someone who switched off their own account already knows.
            if (target.active && !updated.active && !(actor.type == "STAFF" && actor.id == target.id)) {
                mail.accountDeactivated(StaffMailContact(target.name, target.email), access.hotelName(target.accommodationId))
            }
            if (target.active != updated.active) {
                audit.record(
                    StaffAuditEvent(
                        target.accommodationId,
                        if (updated.active) "staff.account.activate" else "staff.account.deactivate",
                        actor.type,
                        actor.id,
                        "staff",
                        target.id,
                        now,
                        changes = mapOf("active" to mapOf("before" to target.active, "after" to updated.active)),
                    ),
                )
            }
            updated.profileResult()
        }
}
