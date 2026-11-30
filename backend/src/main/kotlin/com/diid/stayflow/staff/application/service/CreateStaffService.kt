package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.CreateStaffCommand
import com.diid.stayflow.staff.application.port.inbound.CreateStaffUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffActionVerification
import com.diid.stayflow.staff.application.port.outbound.StaffAudit
import com.diid.stayflow.staff.application.port.outbound.StaffAuditEvent
import com.diid.stayflow.staff.application.port.outbound.StaffAuthorization
import com.diid.stayflow.staff.application.port.outbound.StaffCredentials
import com.diid.stayflow.staff.application.port.outbound.StaffMail
import com.diid.stayflow.staff.application.port.outbound.StaffMailContact
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind
import com.diid.stayflow.staff.domain.exception.conflict
import com.diid.stayflow.staff.domain.model.StaffProfile
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import java.time.Clock
import java.util.UUID

class CreateStaffService(
    private val work: StaffUnitOfWork,
    private val access: StaffAccess,
    private val authorization: StaffAuthorization,
    private val credentials: StaffCredentials,
    private val verification: StaffActionVerification,
    private val profiles: StaffProfileRepository,
    private val material: StaffCreateMaterial,
    private val clock: Clock,
    private val audit: StaffAudit,
    private val capacity: com.diid.stayflow.staff.application.port.outbound.StaffCapacity,
    private val mail: StaffMail,
) : CreateStaffUseCase {
    override fun execute(input: CreateStaffCommand): com.diid.stayflow.staff.application.result.StaffProfileResult {
        material.validate(input)
        val outcome =
            work.execute transaction@{
                capacity.lock()
                val actor = access.actor()
                access.lock(actor, emails = listOf(input.email))
                access.require(actor, input.accommodationId, "staff.account.create")
                val initial = authorization.preview(input.accommodationId, input.roleCode)
                if ("manager" in initial.roleCodes) {
                    if (input.challengeId.isNullOrBlank() || input.code.isNullOrBlank()) return@transaction null
                    if (!verification.consume(actor, material.bind(input, initial), input.challengeId, input.code)) return@transaction null
                }
                access.require(actor, input.accommodationId, "staff.account.create", true)
                val email = StaffProfile.normalizeEmail(input.email)
                if (profiles.findByEmail(email) != null) conflict("A staff account already uses this email", "STAFF_EMAIL_EXISTS")
                val now = clock.instant()
                val staff =
                    profiles
                        .save(
                            StaffProfile
                                .register(
                                    UUID.randomUUID().toString(),
                                    input.accommodationId,
                                    email,
                                    input.name.trim(),
                                    input.phone?.trim()?.takeIf {
                                        it.isNotEmpty()
                                    },
                                    now,
                                ),
                        )
                capacity.verify(input.accommodationId)
                val usesExistingLogin = credentials.create(staff.id, staff.accommodationId, input.password, now)
                authorization.initialize(staff.accommodationId, staff.id, input.roleCode, initial.snapshot)
                audit.record(
                    StaffAuditEvent(
                        staff.accommodationId,
                        "staff.account.create",
                        actor.type,
                        actor.id,
                        "staff",
                        staff.id,
                        now,
                        details = mapOf("name" to staff.name, "roleCode" to input.roleCode, "active" to staff.active),
                    ),
                )
                mail.accountCreated(StaffMailContact(staff.name, staff.email), access.hotelName(staff.accommodationId), usesExistingLogin)
                staff.profileResult().copy(usesExistingLogin = usesExistingLogin)
            }
        return outcome
            ?: throw StaffFailure("ACTION_VERIFICATION_FAILED", StaffFailureKind.VERIFICATION_FAILED, "Action verification failed")
    }
}
