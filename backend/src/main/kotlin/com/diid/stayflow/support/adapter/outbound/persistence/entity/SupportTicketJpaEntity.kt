package com.diid.stayflow.support.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "support_tickets")
open class SupportTicketJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "code", columnDefinition = "text")
    open var code: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text")
    open var accommodationId: String? = null,
    @field:Column(name = "sender_type", columnDefinition = "text")
    open var senderType: String = "",
    @field:Column(name = "sender_id", columnDefinition = "text")
    open var senderId: String = "",
    @field:Column(name = "category", columnDefinition = "text")
    open var category: String = "",
    @field:Column(name = "content", columnDefinition = "text")
    open var content: String = "",
    @field:Column(name = "status", columnDefinition = "text")
    open var status: String = "",
    @field:Column(name = "handling_party", columnDefinition = "text")
    open var handlingParty: String = "",
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at")
    open var updatedAt: Instant = Instant.EPOCH,
    @field:Column(name = "agency_id", columnDefinition = "text")
    open var agencyId: String? = null,
)
