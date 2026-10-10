package com.diid.stayflow.communication.adapter.outbound.persistence

import com.diid.stayflow.communication.domain.model.AgencyMessage
import com.diid.stayflow.communication.domain.model.MessageAttachment
import com.diid.stayflow.communication.domain.port.outbound.AgencyConversationRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.ResultSet
import java.sql.Timestamp

class JdbcAgencyConversationRepository(
    private val jdbc: JdbcTemplate,
) : AgencyConversationRepository {
    override fun message(
        organizationId: String,
        id: String,
    ): AgencyMessage? =
        query(
            "SELECT * FROM communication_agency_messages WHERE organization_id=? AND id=?",
            organizationId,
            id,
        ).singleOrNull()

    override fun replay(
        organizationId: String,
        membershipId: String,
        clientMessageId: String,
    ): AgencyMessage? =
        query(
            "SELECT * FROM communication_agency_messages WHERE organization_id=? AND sender_membership_id=? AND client_message_id=?",
            organizationId,
            membershipId,
            clientMessageId,
        ).singleOrNull()

    override fun messages(
        organizationId: String,
        beforeId: String?,
        limit: Int,
    ): List<AgencyMessage> =
        if (beforeId == null) {
            query(
                "SELECT * FROM communication_agency_messages WHERE organization_id=? ORDER BY sequence DESC LIMIT ?",
                organizationId,
                limit,
            )
        } else {
            query(
                """SELECT * FROM communication_agency_messages WHERE organization_id=? AND sequence <
                (SELECT sequence FROM communication_agency_messages WHERE organization_id=? AND id=?) ORDER BY sequence DESC LIMIT ?""",
                organizationId,
                organizationId,
                beforeId,
                limit,
            )
        }

    override fun save(
        message: AgencyMessage,
        creating: Boolean,
    ) {
        if (!creating) {
            jdbc.update(
                "UPDATE communication_agency_messages SET body=?,updated_at=? WHERE organization_id=? AND id=?",
                message.body,
                Timestamp.from(message.updatedAt),
                message.organizationId,
                message.id,
            )
            return
        }
        jdbc.update(
            """INSERT INTO communication_agency_messages
            (id,organization_id,sender_membership_id,sender_name,body,client_message_id,original_payload_hash,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?)""",
            message.id,
            message.organizationId,
            message.senderMembershipId,
            message.senderName,
            message.body,
            message.clientMessageId,
            message.originalPayloadHash,
            Timestamp.from(message.createdAt),
            Timestamp.from(message.updatedAt),
        )
        message.attachments.forEach { attachment ->
            jdbc.update(
                """INSERT INTO communication_agency_attachments
                (id,message_id,media_type,original_filename,size_bytes,storage_key,created_at) VALUES (?,?,?,?,?,?,?)""",
                attachment.id,
                message.id,
                attachment.mediaType,
                attachment.originalFilename,
                attachment.sizeBytes,
                attachment.storageKey,
                Timestamp.from(attachment.createdAt),
            )
        }
        message.mentionedMembershipIds.forEach { member ->
            jdbc.update(
                "INSERT INTO communication_agency_mentions(organization_id,message_id,membership_id) VALUES (?,?,?)",
                message.organizationId,
                message.id,
                member,
            )
        }
    }

    override fun unread(
        organizationId: String,
        membershipId: String,
    ): Long =
        jdbc.queryForObject(
            """SELECT count(*) FROM communication_agency_messages m WHERE m.organization_id=? AND m.sender_membership_id<>?
            AND m.sequence>COALESCE((SELECT last_sequence FROM communication_agency_reads WHERE organization_id=? AND membership_id=?),0)""",
            Long::class.java,
            organizationId,
            membershipId,
            organizationId,
            membershipId,
        ) ?: 0

    override fun markRead(
        organizationId: String,
        membershipId: String,
        messageId: String,
    ) {
        jdbc.update(
            """INSERT INTO communication_agency_reads(organization_id,membership_id,last_sequence,updated_at)
            SELECT organization_id,?,sequence,CURRENT_TIMESTAMP FROM communication_agency_messages WHERE organization_id=? AND id=?
            ON CONFLICT(membership_id) DO UPDATE SET last_sequence=GREATEST(communication_agency_reads.last_sequence,EXCLUDED.last_sequence),
            updated_at=CURRENT_TIMESTAMP""",
            membershipId,
            organizationId,
            messageId,
        )
    }

    private fun query(
        sql: String,
        vararg args: Any,
    ): List<AgencyMessage> {
        val rows = jdbc.query(sql, { rs, _ -> record(rs) }, *args)
        if (rows.isEmpty()) return emptyList()
        // Batch child rows for the page instead of issuing one query per message.
        val ids = rows.map { it.id }.toTypedArray()
        val placeholders = ids.joinToString(",") { "?" }
        val attachments =
            jdbc
                .query(
                    "SELECT * FROM communication_agency_attachments WHERE message_id IN ($placeholders) ORDER BY created_at,id",
                    { rs, _ ->
                        rs.getString("message_id") to
                            MessageAttachment(
                                rs.getString("id"),
                                rs.getString("media_type"),
                                rs.getString("original_filename"),
                                rs.getLong("size_bytes"),
                                rs.getString("storage_key"),
                                rs.getTimestamp("created_at").toInstant(),
                            )
                    },
                    *ids,
                ).groupBy({ it.first }, { it.second })
        val mentions =
            jdbc
                .query(
                    "SELECT message_id,membership_id FROM communication_agency_mentions WHERE message_id IN ($placeholders)",
                    { rs, _ -> rs.getString("message_id") to rs.getString("membership_id") },
                    *ids,
                ).groupBy({ it.first }, { it.second })
        return rows.map { r ->
            AgencyMessage(
                r.id,
                r.organizationId,
                r.senderMembershipId,
                r.senderName,
                r.body,
                r.clientMessageId,
                r.hash,
                r.createdAt,
                r.updatedAt,
                attachments[r.id].orEmpty(),
                mentions[r.id].orEmpty().toSet(),
            )
        }
    }

    // A persistence record can be textless until its attachments have been loaded; it is not a domain aggregate.
    private data class Record(
        val id: String,
        val organizationId: String,
        val senderMembershipId: String,
        val senderName: String,
        val body: String?,
        val clientMessageId: String,
        val hash: String,
        val createdAt: java.time.Instant,
        val updatedAt: java.time.Instant,
    )

    private fun record(rs: ResultSet) =
        Record(
            rs.getString("id"),
            rs.getString("organization_id"),
            rs.getString("sender_membership_id"),
            rs.getString("sender_name"),
            rs.getString("body"),
            rs.getString("client_message_id"),
            rs.getString("original_payload_hash"),
            rs.getTimestamp("created_at").toInstant(),
            rs.getTimestamp("updated_at").toInstant(),
        )
}
