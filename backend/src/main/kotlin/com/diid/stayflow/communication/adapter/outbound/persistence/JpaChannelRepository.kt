package com.diid.stayflow.communication.adapter.outbound.persistence

import com.diid.stayflow.communication.adapter.outbound.persistence.entity.CommunicationChannelJpaEntity
import com.diid.stayflow.communication.adapter.outbound.persistence.mapper.CommunicationPersistenceMapper
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

class JpaChannelRepository(
    private val entities: EntityManager,
    private val mapper: CommunicationPersistenceMapper,
) : ChannelRepository {
    override fun find(
        id: String,
        lock: Boolean,
    ): Channel? =
        entities
            .find(CommunicationChannelJpaEntity::class.java, id, if (lock) LockModeType.PESSIMISTIC_WRITE else LockModeType.NONE)
            ?.also { if (lock) entities.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.let(mapper::toDomain)

    override fun findScoped(
        accommodationId: String,
        id: String,
        lock: Boolean,
    ): Channel? {
        val query =
            entities
                .createQuery(
                    "select c from CommunicationChannelJpaEntity c where c.id = :id and c.accommodationId = :scope",
                    CommunicationChannelJpaEntity::class.java,
                ).setParameter("id", id)
                .setParameter("scope", accommodationId)
        if (lock) query.lockMode = LockModeType.PESSIMISTIC_WRITE
        return query.resultList
            .firstOrNull()
            ?.also {
                if (lock) {
                    entities.refresh(
                        it,
                        LockModeType.PESSIMISTIC_WRITE,
                    )
                }
            }?.let(mapper::toDomain)
    }

    override fun findTask(taskId: String): Channel? =
        entities
            .createQuery(
                "select c from CommunicationChannelJpaEntity c where c.taskId = :task",
                CommunicationChannelJpaEntity::class.java,
            ).setParameter("task", taskId)
            .resultList
            .firstOrNull()
            ?.let(mapper::toDomain)

    override fun list(
        accommodationId: String,
        afterId: String?,
        limit: Int,
    ): List<Channel> {
        val cursor =
            afterId?.let {
                findScoped(accommodationId, it)
                    ?: throw CommunicationFailure(
                        "COMMUNICATION_INVALID_INPUT",
                        CommunicationFailureKind.INVALID_INPUT,
                        "Invalid channel cursor",
                    )
            }
        val condition = if (cursor == null) "" else " and (c.sortOrder > :sort or (c.sortOrder = :sort and c.id > :id))"
        val query =
            entities
                .createQuery(
                    "select c from CommunicationChannelJpaEntity c where c.accommodationId = :scope$condition order by c.sortOrder, c.id",
                    CommunicationChannelJpaEntity::class.java,
                ).setParameter("scope", accommodationId)
                .setMaxResults(limit)
        if (cursor != null) query.setParameter("sort", cursor.sortOrder).setParameter("id", cursor.id)
        return query.resultList.map(mapper::toDomain)
    }

    override fun save(channel: Channel): Channel {
        entities.merge(mapper.toEntity(channel))
        entities.flush()
        return channel
    }
}
