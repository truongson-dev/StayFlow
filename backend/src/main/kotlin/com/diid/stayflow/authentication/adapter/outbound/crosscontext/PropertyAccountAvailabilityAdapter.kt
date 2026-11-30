package com.diid.stayflow.authentication.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.outbound.IdentityPermissions
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import java.time.Instant

/** Decorates identity storage with an Authentication-owned availability value, without exposing Property types. */
class PropertyAccountAvailabilityAdapter(
    private val accounts: AccountRepository,
    private val properties: ReadAccommodationContextUseCase,
    private val permissions: IdentityPermissions,
) : AccountRepository {
    override fun findAdminByEmail(email: String) = accounts.findAdminByEmail(email)

    override fun find(
        subject: Subject,
        lock: Boolean,
    ) = accounts.find(subject, lock)?.withAvailability()

    override fun updatePassword(
        subject: Subject,
        hash: String,
        now: Instant,
    ) = accounts.updatePassword(subject, hash, now)

    private fun Account.withAvailability(): Account {
        if (subject.type in setOf(SubjectType.OWNER, SubjectType.AGENCY, SubjectType.ADMIN)) return this
        val property = subject.accommodationId?.let { properties.execute(it) }
        val manager =
            subject.type == SubjectType.STAFF && active && property != null &&
                "manager" in permissions.read(subject.id, property.id).roleCodes
        return copy(accommodationAvailable = property != null && property.deletedAt == null && (property.status == "active" || manager))
    }
}
