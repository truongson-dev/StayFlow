package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.UpdateStaffProfileCommand
import com.diid.stayflow.staff.application.port.inbound.UpdateStaffProfileUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffAudit
import com.diid.stayflow.staff.application.port.outbound.StaffAuditEvent
import com.diid.stayflow.staff.application.port.outbound.StaffCredentials
import com.diid.stayflow.staff.application.port.outbound.StaffSessions
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.domain.exception.conflict
import com.diid.stayflow.staff.domain.exception.missing
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import java.time.Clock

class UpdateStaffProfileService(
    private val work: StaffUnitOfWork,
    private val access: StaffAccess,
    private val profiles: StaffProfileRepository,
    private val sessions: StaffSessions,
    private val credentials: StaffCredentials,
    private val clock: Clock,
    private val audit: StaffAudit,
) : UpdateStaffProfileUseCase {
    override fun execute(input: UpdateStaffProfileCommand) =
        work.execute {
            val actor = access.actor()
            access.require(actor, input.accommodationId, "staff.account.update")
            access.lock(actor, input.staffId, input.accommodationId, listOf(input.email))
            val target = profiles.find(input.accommodationId, input.staffId, true) ?: missing()
            access.require(actor, input.accommodationId, "staff.account.update", true)
            val now = clock.instant()
            val updated = target.updateProfile(input.name, input.email, input.phone, now)
            if (profiles.findByEmail(updated.email)?.let { it.id != target.id } == true) {
                conflict("A staff account already uses this email", "STAFF_EMAIL_EXISTS")
            }
            if (updated.email != target.email) {
                credentials.changeEmail(target.id, target.accommodationId, updated.email)
                sessions.revoke(target.id, target.accommodationId, now)
            }
            val saved = profiles.save(updated)
            audit.record(
                StaffAuditEvent(
                    target.accommodationId,
                    "staff.account.update",
                    actor.type,
                    actor.id,
                    "staff",
                    target.id,
                    now,
                    changes = mapOf("name" to mapOf("before" to target.name, "after" to saved.name)),
                    details = mapOf("emailChanged" to (target.email != saved.email), "phoneChanged" to (target.phone != saved.phone)),
                ),
            )
            saved.profileResult()
        }
}
