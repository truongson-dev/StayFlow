package com.diid.stayflow.finance.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant
import java.time.LocalDate

@Entity
@Table(name = "debts")
open class DebtJpaEntity(
    @field:Id @field:Column(columnDefinition = "text") open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text") open var accommodationId: String = "",
    @field:Column(columnDefinition = "text") open var code: String = "",
    @field:Column(columnDefinition = "text") open var kind: String = "",
    @field:Column(name = "supplier_id", columnDefinition = "text") open var supplierId: String? = null,
    @field:Column(name = "booking_id", columnDefinition = "text") open var bookingId: String? = null,
    @field:Column(name = "source_type", columnDefinition = "text") open var sourceType: String? = null,
    @field:Column(name = "source_id", columnDefinition = "text") open var sourceId: String? = null,
    @field:Column(name = "party_name", columnDefinition = "text") open var partyName: String = "",
    @field:Column(name = "contact_name", columnDefinition = "text") open var contactName: String? = null,
    @field:Column(name = "contact_phone", columnDefinition = "text") open var contactPhone: String? = null,
    @field:Column(name = "contact_email", columnDefinition = "text") open var contactEmail: String? = null,
    @field:Column(name = "total") open var total: Long = 0,
    @field:Column(name = "settled") open var settled: Long = 0,
    @field:Column(name = "due_date") open var dueDate: LocalDate? = null,
    @field:Column(columnDefinition = "text") open var status: String = "",
    @field:Column(columnDefinition = "text") open var note: String? = null,
    @field:Column(name = "version") open var version: Long = 0,
    @field:Column(name = "created_by_actor_type", columnDefinition = "text") open var createdByActorType: String? = null,
    @field:Column(name = "created_by_actor_id", columnDefinition = "text") open var createdByActorId: String? = null,
    @field:Column(name = "created_at") open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at") open var updatedAt: Instant = Instant.EPOCH,
    @field:Column(name = "personal_contact") open var personalContact: Boolean = false,
)
