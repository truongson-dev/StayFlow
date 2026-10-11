package com.diid.stayflow.finance.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

@Entity
@Table(name = "debt_settlements")
open class DebtSettlementJpaEntity(
    @field:Id @field:Column(columnDefinition = "text") open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text") open var accommodationId: String = "",
    @field:Column(name = "debt_id", columnDefinition = "text") open var debtId: String = "",
    @field:Column(name = "amount") open var amount: Long = 0,
    @field:Column(columnDefinition = "text") open var method: String = "",
    @field:Column(name = "cash_entry_id", columnDefinition = "text") open var cashEntryId: String = "",
    @field:Column(columnDefinition = "text") open var reference: String? = null,
    @field:Column(columnDefinition = "text") open var note: String? = null,
    @field:Column(name = "idempotency_key", columnDefinition = "text") open var idempotencyKey: String = "",
    @field:Column(name = "request_fingerprint", columnDefinition = "text") open var requestFingerprint: String = "",
    @field:Column(name = "created_by_actor_type", columnDefinition = "text") open var createdByActorType: String = "",
    @field:Column(name = "created_by_actor_id", columnDefinition = "text") open var createdByActorId: String = "",
    @field:Column(name = "created_at") open var createdAt: Instant = Instant.EPOCH,
)
