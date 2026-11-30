package com.diid.stayflow.property.adapter.outbound.persistence
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.AccommodationPersistenceMapper
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.AccommodationSnapshot
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

class JpaAccommodationRepository(
    private val rows: SpringDataAccommodationRepository,
    private val mapper: AccommodationPersistenceMapper,
    private val em: EntityManager,
) : AccommodationRepository {
    override fun lockOwnerAgencyAssignment(ownerId: String) {
        em
            .createNativeQuery("select pg_advisory_xact_lock(hashtextextended(:key,0))")
            .setParameter("key", "stayflow-property-owner-agency:$ownerId")
            .singleResult
    }

    override fun find(
        id: String,
        lock: Boolean,
    ): Accommodation? =
        (if (lock) rows.findLocked(id) else rows.findById(id).orElse(null))
            ?.also {
                if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE)
            }?.let(mapper::toDomain)

    override fun findSnapshot(id: String): Accommodation? =
        em
            .createQuery(
                "select new " +
                    "com.diid.stayflow.property.adapter.outbound.persistence.mapper.AccommodationSnapsh" +
                    "ot(a.id,a.ownerId,a.name,a.code,a.type,a.address,a.hotline,a.email,a.status," +
                    "a.deletedAt,a.createdAt,a.updatedAt,a.agencyId,a.timeZone,a.pmsProfileId,a.pmsCatalogSyncedAt,a.pmsCatalogCurrency) " +
                    "from AccommodationJpaEntity a where " +
                    "a.id = :id",
                AccommodationSnapshot::class.java,
            ).setParameter("id", id)
            .resultList
            .firstOrNull()
            ?.let(mapper::toDomain)

    override fun list(
        ownerId: String?,
        accommodationId: String?,
        offset: Int,
        limit: Int,
    ) = rows.listScoped(ownerId, accommodationId, PropertyOffsetPage(offset, limit)).map(mapper::toDomain)

    override fun listByAgency(
        agencyId: String,
        offset: Int,
        limit: Int,
    ): List<Accommodation> =
        em
            .createQuery(
                "select a from AccommodationJpaEntity a where a.agencyId = :agency and a.deletedAt is null order by a.code, a.id",
                com.diid.stayflow.property.adapter.outbound.persistence.entity.AccommodationJpaEntity::class.java,
            ).setParameter("agency", agencyId)
            .setFirstResult(offset)
            .setMaxResults(limit)
            .resultList
            .map(mapper::toDomain)

    override fun listByAgencyScope(
        agencyId: String,
        allowedIds: Set<String>?,
        offset: Int,
        limit: Int,
    ): List<Accommodation> {
        if (allowedIds == null) return listByAgency(agencyId, offset, limit)
        if (allowedIds.isEmpty()) return emptyList()
        return em
            .createQuery(
                "select a from AccommodationJpaEntity a where a.agencyId=:agency and a.id in :ids and a.deletedAt is null order by a.code,a.id",
                com.diid.stayflow.property.adapter.outbound.persistence.entity.AccommodationJpaEntity::class.java,
            ).setParameter("agency", agencyId)
            .setParameter("ids", allowedIds)
            .setFirstResult(offset)
            .setMaxResults(limit)
            .resultList
            .map(mapper::toDomain)
    }

    override fun listOwnedIds(
        ownerId: String?,
        agencyId: String?,
    ): Set<String> {
        require((ownerId == null) != (agencyId == null))
        return em
            .createQuery(
                "select a.id from AccommodationJpaEntity a where a.deletedAt is null and " +
                    (if (ownerId != null) "a.ownerId = :owner" else "a.agencyId = :owner"),
                String::class.java,
            ).setParameter("owner", ownerId ?: agencyId)
            .resultList
            .toSet()
    }

    override fun findManagedOwner(
        ownerId: String,
        agencyId: String,
        lock: Boolean,
        allowedIds: Set<String>?,
    ): Accommodation? {
        if (allowedIds?.isEmpty() == true) return null
        val query =
            em
                .createQuery(
                    "select a from AccommodationJpaEntity a where a.ownerId = :owner and a.agencyId = " +
                        ":agency and a.deletedAt is null" +
                        (if (allowedIds == null) "" else " and a.id in :allowed") + " order by a.id",
                    com.diid.stayflow.property.adapter.outbound.persistence.entity.AccommodationJpaEntity::class.java,
                ).setParameter("owner", ownerId)
                .setParameter("agency", agencyId)
                .setMaxResults(1)
        if (allowedIds != null) query.setParameter("allowed", allowedIds)
        if (lock) query.lockMode = LockModeType.PESSIMISTIC_WRITE
        return query.resultList
            .firstOrNull()
            ?.also { if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.let(mapper::toDomain)
    }

    override fun save(accommodation: Accommodation): Accommodation = mapper.toDomain(rows.saveAndFlush(mapper.toEntity(accommodation)))
}
