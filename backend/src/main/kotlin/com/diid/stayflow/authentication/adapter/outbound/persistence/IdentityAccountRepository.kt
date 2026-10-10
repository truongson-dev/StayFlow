package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountProfiles
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import java.time.Instant

/**
 * Assembles an Account from the credential on its login identity and the profile kept by the owning context.
 * With lock=true email advisory keys and identity rows are locked before organization/profile rows, the same order every credential flow uses.
 * Admin accounts are not linked to an identity and keep their own credential.
 */
class IdentityAccountRepository(
    private val identities: LoginIdentityRepository,
    private val owners: AccountProfiles,
    private val staff: AccountProfiles,
    private val agencies: AccountProfiles,
    private val admins: AccountRepository,
) : AccountRepository {
    override fun findAdminByEmail(email: String) = admins.findAdminByEmail(email)

    override fun find(
        subject: Subject,
        lock: Boolean,
    ): Account? {
        if (subject.type == SubjectType.ADMIN) return admins.find(subject, lock)
        val identity = identities.findBySubject(subject, lock) ?: return null
        val profile = profiles(subject.type).find(subject, lock) ?: return null
        return Account(subject, profile.email, identity.passwordHash, profile.active, name = profile.name, phone = profile.phone)
    }

    override fun updatePassword(
        subject: Subject,
        hash: String,
        now: Instant,
    ) {
        if (subject.type == SubjectType.ADMIN) return admins.updatePassword(subject, hash, now)
        val identity = identities.findBySubject(subject, lock = true) ?: throw IdentityAuthenticationException()
        identities.updatePassword(identity.id, hash, now)
    }

    private fun profiles(type: SubjectType) =
        when (type) {
            SubjectType.OWNER -> owners
            SubjectType.STAFF -> staff
            SubjectType.AGENCY -> agencies
            SubjectType.ADMIN, SubjectType.GUEST -> throw IllegalArgumentException("$type is not a login identity account")
        }
}
