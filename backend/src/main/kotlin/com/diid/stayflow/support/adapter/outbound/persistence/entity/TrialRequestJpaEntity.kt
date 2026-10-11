package com.diid.stayflow.support.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "support_trial_requests")
open class TrialRequestJpaEntity(
    @field:Id
    @field:Column(name = "id", columnDefinition = "text")
    open var id: String = "",
    @field:Column(name = "code", columnDefinition = "text")
    open var code: String = "",
    @field:Column(name = "full_name", columnDefinition = "text")
    open var fullName: String = "",
    @field:Column(name = "phone", columnDefinition = "text")
    open var phone: String = "",
    @field:Column(name = "phone_key", columnDefinition = "text")
    open var phoneKey: String = "",
    @field:Column(name = "email", columnDefinition = "text")
    open var email: String = "",
    @field:Column(name = "need", columnDefinition = "text")
    open var need: String = "",
    @field:Column(name = "note", columnDefinition = "text")
    open var note: String? = null,
    @field:Column(name = "language", columnDefinition = "text")
    open var language: String = "",
    @field:Column(name = "status", columnDefinition = "text")
    open var status: String = "",
    @field:Column(name = "claimed_by_agency_id", columnDefinition = "text")
    open var claimedByAgencyId: String? = null,
    @field:Column(name = "claimed_at")
    open var claimedAt: Instant? = null,
    @field:Column(name = "cancel_reason", columnDefinition = "text")
    open var cancelReason: String? = null,
    @field:Column(name = "cancel_note", columnDefinition = "text")
    open var cancelNote: String? = null,
    @field:Column(name = "created_at")
    open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at")
    open var updatedAt: Instant = Instant.EPOCH,
)
