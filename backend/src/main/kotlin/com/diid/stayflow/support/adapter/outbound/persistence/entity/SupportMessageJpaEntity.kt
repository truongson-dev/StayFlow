package com.diid.stayflow.support.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "support_ticket_messages")
open class SupportMessageJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "ticket_id", columnDefinition = "text")
    open var ticketId: String = "",
    @field:Column(name = "sender_type", columnDefinition = "text")
    open var senderType: String = "",
    @field:Column(name = "sender_id", columnDefinition = "text")
    open var senderId: String = "",
    @field:Column(name = "content", columnDefinition = "text")
    open var content: String = "",
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "audience", columnDefinition = "text")
    open var audience: String = "PUBLIC",
    @field:Column(name = "agency_organization_id", columnDefinition = "text")
    open var agencyOrganizationId: String? = null,
)
