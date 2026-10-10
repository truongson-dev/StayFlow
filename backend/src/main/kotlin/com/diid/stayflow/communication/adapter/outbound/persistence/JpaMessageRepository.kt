package com.diid.stayflow.communication.adapter.outbound.persistence

import com.diid.stayflow.communication.adapter.outbound.persistence.entity.CommunicationMessageAttachmentJpaEntity
import com.diid.stayflow.communication.adapter.outbound.persistence.entity.CommunicationMessageJpaEntity
import com.diid.stayflow.communication.adapter.outbound.persistence.mapper.CommunicationPersistenceMapper
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.Message
import com.diid.stayflow.communication.domain.port.outbound.MessageRepository
import jakarta.persistence.EntityManager

class JpaMessageRepository(
    private val entities: EntityManager,
    private val mapper: CommunicationPersistenceMapper,
) : MessageRepository {
    private fun domain(row: CommunicationMessageJpaEntity): Message =
        mapper.toDomain(
            row,
            entities
                .createQuery(
                    "select a from CommunicationMessageAttachmentJpaEntity a where a.messageId = :id order by a.createdAt, a.id",
                    CommunicationMessageAttachmentJpaEntity::class.java,
                ).setParameter("id", row.id)
                .resultList,
        )

    override fun find(id: String) = entities.find(CommunicationMessageJpaEntity::class.java, id)?.let(::domain)

    override fun findClientMessage(
        channelId: String,
        clientMessageId: String,
    ) = entities
        .createQuery(
            "select m from CommunicationMessageJpaEntity m where m.channelId = :channel and m.clientMessageId = :client",
            CommunicationMessageJpaEntity::class.java,
        ).setParameter("channel", channelId)
        .setParameter("client", clientMessageId)
        .resultList
        .firstOrNull()
        ?.let(::domain)

    override fun list(
        channelId: String,
        afterId: String?,
        limit: Int,
    ): List<Message> {
        val cursor =
            afterId?.let {
                entities.find(CommunicationMessageJpaEntity::class.java, it)?.takeIf { m -> m.channelId == channelId }
                    ?: throw CommunicationFailure(
                        "COMMUNICATION_INVALID_INPUT",
                        CommunicationFailureKind.INVALID_INPUT,
                        "Invalid message cursor",
                    )
            }
        val condition = if (cursor == null) "" else " and (m.createdAt > :created or (m.createdAt = :created and m.id > :id))"
        val query =
            entities
                .createQuery(
                    "select m from CommunicationMessageJpaEntity m where m.channelId = :channel$condition order by m.createdAt, m.id",
                    CommunicationMessageJpaEntity::class.java,
                ).setParameter("channel", channelId)
                .setMaxResults(limit)
        if (cursor != null) query.setParameter("created", cursor.createdAt).setParameter("id", cursor.id)
        val rows = query.resultList
        if (rows.isEmpty()) return emptyList()
        val attachments =
            entities
                .createQuery(
                    "select a from CommunicationMessageAttachmentJpaEntity a where a.messageId in :ids order by a.createdAt, a.id",
                    CommunicationMessageAttachmentJpaEntity::class.java,
                ).setParameter("ids", rows.map { it.id })
                .resultList
                .groupBy { it.messageId }
        return rows.map { mapper.toDomain(it, attachments[it.id].orEmpty()) }
    }

    override fun latest(channelIds: Collection<String>): Map<String, Message> {
        if (channelIds.isEmpty()) return emptyMap()
        val rows =
            entities
                .createQuery(
                    "select m from CommunicationMessageJpaEntity m where m.channelId in :channels and not exists (" +
                        "select n.id from CommunicationMessageJpaEntity n where n.channelId = m.channelId and " +
                        "(n.createdAt > m.createdAt or (n.createdAt = m.createdAt and n.id > m.id)))",
                    CommunicationMessageJpaEntity::class.java,
                ).setParameter("channels", channelIds.distinct())
                .resultList
        if (rows.isEmpty()) return emptyMap()
        val attachments =
            entities
                .createQuery(
                    "select a from CommunicationMessageAttachmentJpaEntity a where a.messageId in :ids order by a.createdAt, a.id",
                    CommunicationMessageAttachmentJpaEntity::class.java,
                ).setParameter("ids", rows.map { it.id })
                .resultList
                .groupBy { it.messageId }
        return rows.associate { it.channelId to mapper.toDomain(it, attachments[it.id].orEmpty()) }
    }

    override fun save(message: Message): Message {
        entities.merge(mapper.toEntity(message))
        message.attachments.forEach { entities.merge(mapper.toEntity(message.id, it)) }
        entities.flush()
        return message
    }
}
