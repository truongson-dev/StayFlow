package com.diid.stayflow.finance.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.hibernate.annotations.JdbcTypeCode
import org.hibernate.type.SqlTypes
import java.time.Instant
import java.time.LocalDate

@Entity
@Table(name = "cash_shifts")
open class CashShiftJpaEntity(
    @field:Id @field:Column(columnDefinition = "text") open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text") open var accommodationId: String = "",
    @field:Column(name = "business_date") open var businessDate: LocalDate = LocalDate.EPOCH,
    @field:Column(name = "sequence") open var sequence: Int = 1,
    @field:Column(name = "mode_at_open", columnDefinition = "text") open var modeAtOpen: String = "",
    @field:Column(columnDefinition = "text") open var status: String = "",
    @field:Column(name = "opening_cash") open var openingCash: Long = 0,
    @field:Column(name = "expected_cash") open var expectedCash: Long? = null,
    @field:Column(name = "counted_cash") open var countedCash: Long? = null,
    @field:Column(name = "variance") open var variance: Long? = null,
    @field:JdbcTypeCode(SqlTypes.JSON)
    @field:Column(name = "counted_denominations", columnDefinition = "jsonb")
    open var countedDenominations: String? = null,
    @field:Column(name = "close_method", columnDefinition = "text") open var closeMethod: String? = null,
    @field:Column(name = "open_note", columnDefinition = "text") open var openNote: String? = null,
    @field:Column(name = "handover_note", columnDefinition = "text") open var handoverNote: String? = null,
    @field:Column(name = "opened_by_actor_type", columnDefinition = "text") open var openedByActorType: String = "",
    @field:Column(name = "opened_by_actor_id", columnDefinition = "text") open var openedByActorId: String = "",
    @field:Column(name = "closed_by_actor_type", columnDefinition = "text") open var closedByActorType: String? = null,
    @field:Column(name = "closed_by_actor_id", columnDefinition = "text") open var closedByActorId: String? = null,
    @field:Column(name = "opened_at") open var openedAt: Instant = Instant.EPOCH,
    @field:Column(name = "closed_at") open var closedAt: Instant? = null,
    @field:Column(name = "created_at") open var createdAt: Instant = Instant.EPOCH,
    @field:Column(name = "updated_at") open var updatedAt: Instant = Instant.EPOCH,
)
