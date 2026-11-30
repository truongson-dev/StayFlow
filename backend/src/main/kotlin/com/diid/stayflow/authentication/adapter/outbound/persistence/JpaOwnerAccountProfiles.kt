package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.adapter.outbound.persistence.mapper.AccountPersistenceMapper
import com.diid.stayflow.authentication.domain.model.AccountProfile
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountProfiles
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

/** Owner accounts are owned here; the password lives on the linked login identity, never on this row. */
class JpaOwnerAccountProfiles(
    private val owners: SpringDataOwnerAccountRepository,
    private val mapper: AccountPersistenceMapper,
    private val entityManager: EntityManager,
) : AccountProfiles {
    override fun find(
        subject: Subject,
        lock: Boolean,
    ): AccountProfile? {
        require(subject.type == SubjectType.OWNER && subject.accommodationId == null)
        return (if (lock) owners.findLocked(subject.id) else owners.findById(subject.id).orElse(null))
            ?.also { if (lock) entityManager.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.let(mapper::toProfile)
    }
}
