package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.AgencyCredentialJpaEntity
import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.LoginIdentityJpaEntity
import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.StaffCredentialJpaEntity
import com.diid.stayflow.authentication.domain.exception.LoginEmailTakenException
import com.diid.stayflow.authentication.domain.model.LoginIdentity
import com.diid.stayflow.authentication.domain.model.LoginIdentityLock
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType
import jakarta.persistence.Tuple
import org.hibernate.exception.ConstraintViolationException
import java.time.Instant

class JpaLoginIdentityRepository(
    private val em: EntityManager,
) : LoginIdentityRepository {
    override fun lockAccounts(
        subjects: List<Subject>,
        emails: List<String>,
    ): LoginIdentityLock {
        val before = subjects.associateWith { findBySubject(it) }
        lockEmails(emails + before.values.mapNotNull { it?.email })
        return if (before.any { (subject, identity) -> identityId(subject) != identity?.id }) {
            LoginIdentityLock.STATE_CHANGED
        } else {
            LoginIdentityLock.LOCKED
        }
    }

    private fun lockEmails(emails: List<String>) {
        em
            .createNativeQuery("select 1 from (select lock_login_identity_emails(cast(:emails as text[]))) l")
            .setParameter("emails", emails.distinct().toTypedArray())
            .singleResult
    }

    override fun findByEmail(
        email: String,
        lock: Boolean,
    ): LoginIdentity? {
        if (lock) lockEmails(listOf(email))
        return em
            .createQuery("select i.id from LoginIdentityJpaEntity i where i.email = :email", String::class.java)
            .setParameter("email", email)
            .resultList
            .singleOrNull()
            ?.let { load(it, lock) }
    }

    override fun findBySubject(
        subject: Subject,
        lock: Boolean,
    ): LoginIdentity? {
        if (lock && lockAccounts(listOf(subject)) == LoginIdentityLock.STATE_CHANGED) return null
        return identityId(subject)?.let { load(it, lock) }
    }

    override fun subjects(identityId: String): List<Subject> {
        val owners =
            em
                .createQuery("select o.id from OwnerAccountJpaEntity o where o.loginIdentityId = :id", String::class.java)
                .setParameter("id", identityId)
                .resultList
                .map { Subject(SubjectType.OWNER, it, null) }
        val staff =
            em
                .createQuery(
                    "select c.staffId as id, c.accommodationId as scope from StaffCredentialJpaEntity c " +
                        "where c.loginIdentityId = :id order by c.staffId",
                    Tuple::class.java,
                ).setParameter("id", identityId)
                .resultList
                .map { Subject(SubjectType.STAFF, it.get("id", String::class.java), it.get("scope", String::class.java)) }
        val agencies =
            em
                .createQuery(
                    "select c.agencyAccountId from AgencyCredentialJpaEntity c where c.loginIdentityId = :id",
                    String::class.java,
                ).setParameter("id", identityId)
                .resultList
                .map { Subject(SubjectType.AGENCY, it, null) }
        return owners + staff + agencies
    }

    override fun lockEmail(email: String) {
        lockEmails(listOf(email))
    }

    override fun create(
        identity: LoginIdentity,
        now: Instant,
    ) {
        try {
            em.persist(LoginIdentityJpaEntity(identity.id, identity.email, identity.passwordHash, now, now))
            em.flush()
        } catch (failure: ConstraintViolationException) {
            if (failure.constraintName == EMAIL_CONSTRAINT) throw LoginEmailTakenException()
            throw failure
        }
    }

    override fun link(
        identityId: String,
        subject: Subject,
        now: Instant,
    ) {
        when (subject.type) {
            SubjectType.STAFF -> {
                em.persist(StaffCredentialJpaEntity(subject.id, requireNotNull(subject.accommodationId), identityId, now, now))
            }

            SubjectType.AGENCY -> {
                em.persist(AgencyCredentialJpaEntity(subject.id, identityId, now, now))
            }

            else -> {
                throw IllegalArgumentException("${subject.type} accounts are not linked after creation")
            }
        }
        em.flush()
    }

    override fun move(
        subject: Subject,
        identityId: String,
        now: Instant,
    ) {
        when (subject.type) {
            SubjectType.STAFF -> {
                requireNotNull(em.find(StaffCredentialJpaEntity::class.java, subject.id)).also {
                    it.loginIdentityId = identityId
                    it.updatedAt = now
                }
            }

            SubjectType.AGENCY -> {
                requireNotNull(em.find(AgencyCredentialJpaEntity::class.java, subject.id)).also {
                    it.loginIdentityId = identityId
                    it.updatedAt = now
                }
            }

            else -> {
                throw IllegalArgumentException("${subject.type} accounts keep their login identity")
            }
        }
        em.flush()
    }

    override fun delete(identityId: String) {
        em.remove(requireNotNull(em.find(LoginIdentityJpaEntity::class.java, identityId)))
        em.flush()
    }

    override fun updatePassword(
        identityId: String,
        hash: String,
        now: Instant,
    ) {
        val row = em.find(LoginIdentityJpaEntity::class.java, identityId, LockModeType.PESSIMISTIC_WRITE)
        row.passwordHash = hash
        row.updatedAt = now
        em.flush()
    }

    private fun identityId(subject: Subject): String? =
        when (subject.type) {
            SubjectType.OWNER -> {
                em
                    .createQuery("select o.loginIdentityId from OwnerAccountJpaEntity o where o.id = :id", String::class.java)
                    .setParameter("id", subject.id)
                    .resultList
                    .singleOrNull()
            }

            SubjectType.STAFF -> {
                em
                    .createQuery(
                        "select c.loginIdentityId from StaffCredentialJpaEntity c where c.staffId = :id and c.accommodationId = :scope",
                        String::class.java,
                    ).setParameter("id", subject.id)
                    .setParameter("scope", subject.accommodationId)
                    .resultList
                    .singleOrNull()
            }

            SubjectType.AGENCY -> {
                em
                    .createQuery(
                        "select c.loginIdentityId from AgencyCredentialJpaEntity c where c.agencyAccountId = :id",
                        String::class.java,
                    ).setParameter("id", subject.id)
                    .resultList
                    .singleOrNull()
            }

            SubjectType.ADMIN, SubjectType.GUEST -> {
                null
            }
        }

    private fun load(
        id: String,
        lock: Boolean,
    ): LoginIdentity? =
        em
            .find(LoginIdentityJpaEntity::class.java, id, if (lock) LockModeType.PESSIMISTIC_WRITE else LockModeType.NONE)
            ?.also { if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.let { LoginIdentity(it.id, it.email, it.passwordHash) }

    private companion object {
        const val EMAIL_CONSTRAINT = "auth_login_identities_email_key"
    }
}
