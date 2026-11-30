package com.diid.stayflow.communication.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "communication_messages")
class CommunicationMessageJpaEntity(
    @Id var id: String = "",
    @Column(name = "accommodation_id") var accommodationId: String = "",
    @Column(name = "channel_id") var channelId: String = "",
    @Column(name = "sender_staff_id") var senderStaffId: String? = null,
    @Column(name = "sender_reservation_id") var senderReservationId: String? = null,
    var body: String? = null,
    @Column(name = "client_message_id") var clientMessageId: String = "",
    @Column(name = "created_at") var createdAt: Instant = Instant.EPOCH,
    @Column(name = "updated_at") var updatedAt: Instant = Instant.EPOCH,
    @Column(name = "original_payload_hash") var originalPayloadHash: String = "",
    @Column(name = "sender_owner_id") var senderOwnerId: String? = null,
)

@Entity
@Table(name = "communication_message_attachments")
class CommunicationMessageAttachmentJpaEntity(
    @Id var id: String = "",
    @Column(name = "message_id") var messageId: String = "",
    @Column(name = "media_type") var mediaType: String = "",
    @Column(name = "original_filename") var originalFilename: String? = null,
    @Column(name = "size_bytes") var sizeBytes: Long = 0,
    @Column(name = "storage_key") var storageKey: String = "",
    @Column(name = "created_at") var createdAt: Instant = Instant.EPOCH,
)
