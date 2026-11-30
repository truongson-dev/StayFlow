package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.CheckinGroupTokenCommand
import com.diid.stayflow.guest.application.command.CreateCheckinGroupCommand
import com.diid.stayflow.guest.application.port.inbound.CreateCheckinGroupUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadOwnCheckinGroupUseCase
import com.diid.stayflow.guest.application.port.outbound.CheckinGroupSecrets
import com.diid.stayflow.guest.application.port.outbound.CheckinSubmissionProtection
import com.diid.stayflow.guest.application.port.outbound.GuestRetentionPolicies
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.application.result.CheckinGroupResult
import com.diid.stayflow.guest.application.result.CreatedCheckinGroupResult
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind
import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.model.CheckinGroup
import com.diid.stayflow.guest.domain.model.CheckinGroupStatus
import com.diid.stayflow.guest.domain.model.CheckinSubmission
import com.diid.stayflow.guest.domain.model.IdentityRole
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.CheckinSubmissionRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import com.diid.stayflow.guest.domain.service.CheckinGroupRules
import com.diid.stayflow.guest.domain.service.IdentityMerge
import com.diid.stayflow.guest.domain.service.PersonRules
import java.time.Clock
import java.util.Locale
import java.util.UUID

class CreateCheckinGroupService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val groups: CheckinGroupRepository,
    private val identities: GuestIdentityRepository,
    private val policies: GuestRetentionPolicies,
    private val secrets: CheckinGroupSecrets,
    private val people: GuestPeople,
    private val rules: CheckinGroupRules,
    private val personRules: PersonRules,
    private val merge: IdentityMerge,
    private val clock: Clock,
    private val audit: GuestAuditTrail,
    private val boundary: GuestBoundary,
    private val roomTypes: com.diid.stayflow.guest.application.port.outbound.GuestRoomTypes,
    private val submissions: CheckinSubmissionRepository? = null,
    private val submissionProtection: CheckinSubmissionProtection? = null,
    private val protection: PersonalDataProtection? = null,
) : CreateCheckinGroupUseCase {
    override fun execute(command: CreateCheckinGroupCommand): CreatedCheckinGroupResult =
        boundary.execute {
            work.execute {
                val accommodation = access.public(command.accommodationId)
                val now = clock.instant()
                val requestKey =
                    command.idempotencyKey?.also {
                        if (!Regex("^[a-f0-9]{64}$").matches(it)) invalidGuestInput("Idempotency-Key", "Invalid submission key")
                    }
                val requestHash = requestKey?.let(secrets::hash)
                val fingerprint =
                    requestHash?.let {
                        requireNotNull(protection).contactHash(accommodation.id, "checkin-submission", canonical(command))
                    }
                groups.lockCodes(accommodation.id)
                if (requestHash != null) {
                    requireNotNull(submissions).find(accommodation.id, requestHash)?.let { stored ->
                        if (stored.fingerprint !=
                            fingerprint
                        ) {
                            guestConflict("GUEST_IDEMPOTENCY_CONFLICT", "Submission key already belongs to another request")
                        }
                        val group = groups.find(accommodation.id, stored.groupId, lock = true) ?: guestNotFound()
                        rules.requireOpen(group, now)
                        val sealed = stored.sealedToken ?: guestConflict("GUEST_CHECKIN_GROUP_CLOSED", "Submission is closed")
                        val token = requireNotNull(submissionProtection).openSubmissionToken(accommodation.id, requestHash, sealed)
                        return@execute CreatedCheckinGroupResult(group.id, group.code, token)
                    }
                }
                val today = clock.today(accommodation)
                val purpose = rules.purpose(command.purpose)
                val purposeDetail = personRules.stayPurposeDetail(purpose.wire, command.purposeDetail, "purposeDetail")
                val preferredId = command.preferredRoomTypeId?.trim()
                if (preferredId != null &&
                    command.roomPreference != null
                ) {
                    invalidGuestInput("preferredRoomTypeId", "Choose one preference format")
                }
                val preferred =
                    preferredId?.let { id ->
                        roomTypes.list(accommodation.id).firstOrNull { it.id == id }
                            ?: invalidGuestInput("preferredRoomTypeId", "Room type is not available at this hotel")
                    }
                val room = command.roomPreference?.let(rules::roomPreference)
                val ota = rules.otaSource(command.otaSource)
                val retention = policies.retention(accommodation.id)
                val expiresAt =
                    rules.expiry(
                        command.checkInDate,
                        command.checkOutDate,
                        today,
                        accommodation.zone,
                        now,
                        retention.unusedDeclarationDays,
                    )
                if (command.members.size > 50) invalidGuestInput("members", "At most 50 members are allowed")
                val representative =
                    personRules.validate(
                        command.representative.draft().copy(stayPurpose = purpose.wire, stayPurposeDetail = purposeDetail),
                        IdentityRole.REPRESENTATIVE,
                        today,
                        "representative",
                    )
                val declared =
                    merge
                        .merge(
                            listOf(representative) +
                                command.members.mapIndexed { index, member ->
                                    personRules.validate(
                                        member.draft().copy(stayPurpose = purpose.wire, stayPurposeDetail = purposeDetail),
                                        IdentityRole.MEMBER,
                                        today,
                                        "members[$index]",
                                    )
                                },
                        ).people
                val code =
                    generateSequence { secrets.newCode() }.take(CODE_ATTEMPTS).firstOrNull { !groups.codeExists(accommodation.id, it) }
                        ?: throw GuestFailure("GUEST_UNAVAILABLE", GuestFailureKind.UNAVAILABLE, "No free check-in group code")
                val token = secrets.newToken()
                val group =
                    CheckinGroup(
                        UUID.randomUUID().toString(),
                        accommodation.id,
                        code,
                        command.checkInDate,
                        command.checkOutDate,
                        purpose,
                        room,
                        ota,
                        CheckinGroupStatus.SUBMITTED,
                        secrets.hash(token),
                        expiresAt,
                        now,
                        now,
                        preferred?.id,
                        preferred?.name,
                        paymentMode = rules.paymentMode(command.paymentMode, declared.size, accommodation.native),
                    )
                groups.insert(group)
                declared.forEachIndexed { index, person ->
                    identities.insert(
                        people.create(
                            accommodation.id,
                            person,
                            now.plusNanos(index * 1_000L),
                            checkinGroupId = group.id,
                            purgeAfter = expiresAt,
                        ),
                    )
                }
                if (requestHash != null) {
                    requireNotNull(submissions).insert(
                        CheckinSubmission(
                            accommodation.id,
                            requestHash,
                            requireNotNull(fingerprint),
                            group.id,
                            requireNotNull(submissionProtection).sealSubmissionToken(accommodation.id, requestHash, token),
                            expiresAt,
                        ),
                    )
                }
                audit.record(
                    accommodation.id,
                    "declaration_created",
                    "checkin_group",
                    group.id,
                    now,
                    details = mapOf("peopleCount" to declared.size),
                    actorType = "GUEST",
                    actorId = group.id,
                )
                CreatedCheckinGroupResult(group.id, group.code, token)
            }
        }

    private fun canonical(command: CreateCheckinGroupCommand): String {
        val fields =
            mutableListOf<Any?>(
                command.checkInDate,
                command.checkOutDate,
                command.purpose,
                command.roomPreference,
                command.preferredRoomTypeId,
                command.otaSource,
                command.paymentMode,
            )
        for (person in listOf(command.representative) + command.members) {
            fields.addAll(
                listOf(
                    person.fullName,
                    person.dateOfBirth,
                    person.documentType,
                    person.documentNumber,
                    person.phone,
                    person.email,
                    person.address,
                    person.relation,
                    person.gender,
                    person.nationality,
                ),
            )
        }
        val original = fields.joinToString("") { value -> value?.toString()?.let { "${it.length}:$it;" } ?: "null;" }
        // Keep fingerprints of earlier submissions with no detailed reason exactly stable.
        return original + command.purposeDetail?.let { "purpose-detail|${it.length}:$it;" }.orEmpty()
    }

    companion object {
        private const val CODE_ATTEMPTS = 10
    }
}
