package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.AdminAccountJpaEntity
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType
import java.time.Instant

/** Admin accounts keep their own credential and are never linked to a login identity. */
class JpaAdminAccountRepository(
    private val em: EntityManager,
) : AccountRepository {
    override fun findAdminByEmail(email: String): Account? =
        em
            .createQuery(
                "select a from AdminAccountJpaEntity a where lower(trim(a.email)) = :email",
                AdminAccountJpaEntity::class.java,
            ).setParameter("email", email)
            .setMaxResults(2)
            .resultList
            .singleOrNull()
            ?.account()

    override fun find(
        subject: Subject,
        lock: Boolean,
    ): Account? {
        require(subject.type == SubjectType.ADMIN)
        return em
            .find(AdminAccountJpaEntity::class.java, subject.id, if (lock) LockModeType.PESSIMISTIC_WRITE else LockModeType.NONE)
            ?.also { if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.account()
    }

    override fun updatePassword(
        subject: Subject,
        hash: String,
        now: Instant,
    ) {
        require(subject.type == SubjectType.ADMIN)
        val row = em.find(AdminAccountJpaEntity::class.java, subject.id, LockModeType.PESSIMISTIC_WRITE)
        row.passwordHash = hash
        row.updatedAt = now
        em.flush()
    }

    private fun AdminAccountJpaEntity.account() = Account(Subject(SubjectType.ADMIN, id, null), email, passwordHash, active, name = name)
}
