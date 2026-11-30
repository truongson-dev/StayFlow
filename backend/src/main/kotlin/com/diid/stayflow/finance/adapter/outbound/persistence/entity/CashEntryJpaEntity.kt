package com.diid.stayflow.finance.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant
import java.time.LocalDate

@Entity
@Table(name = "cash_entries")
open class CashEntryJpaEntity(
    @field:Id @field:Column(columnDefinition = "text") open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text") open var accommodationId: String = "",
    @field:Column(name = "cash_shift_id", columnDefinition = "text") open var cashShiftId: String? = null,
    @field:Column(name = "business_date") open var businessDate: LocalDate = LocalDate.EPOCH,
    @field:Column(columnDefinition = "text") open var direction: String = "",
    @field:Column(name = "group_code", columnDefinition = "text") open var groupCode: String = "",
    @field:Column(name = "amount") open var amount: Long = 0,
    @field:Column(columnDefinition = "text") open var method: String = "",
    @field:Column(name = "ref_type", columnDefinition = "text") open var refType: String? = null,
    @field:Column(name = "ref_id", columnDefinition = "text") open var refId: String? = null,
    @field:Column(columnDefinition = "text") open var note: String? = null,
    @field:Column(columnDefinition = "text") open var status: String = "",
    @field:Column(name = "void_reason", columnDefinition = "text") open var voidReason: String? = null,
    @field:Column(name = "voided_at") open var voidedAt: Instant? = null,
    @field:Column(name = "voided_by_actor_type", columnDefinition = "text") open var voidedByActorType: String? = null,
    @field:Column(name = "voided_by_actor_id", columnDefinition = "text") open var voidedByActorId: String? = null,
    @field:Column(name = "void_of_id", columnDefinition = "text") open var voidOfId: String? = null,
    @field:Column(name = "idempotency_key", columnDefinition = "text") open var idempotencyKey: String? = null,
    @field:Column(name = "request_fingerprint", columnDefinition = "text") open var requestFingerprint: String? = null,
    @field:Column(name = "created_by_actor_type", columnDefinition = "text") open var createdByActorType: String? = null,
    @field:Column(name = "created_by_actor_id", columnDefinition = "text") open var createdByActorId: String? = null,
    @field:Column(name = "created_at") open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at") open var updatedAt: Instant = Instant.EPOCH,
)
