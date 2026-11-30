package com.diid.stayflow.finance.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant
import java.time.LocalDate

@Entity
@Table(name = "finance_business_days")
open class BusinessDayJpaEntity(
    @field:Id @field:Column(columnDefinition = "text") open var id: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text") open var accommodationId: String = "",
    @field:Column(name = "business_date") open var businessDate: LocalDate = LocalDate.EPOCH,
    @field:Column(name = "opened_at") open var openedAt: Instant = Instant.EPOCH,
    @field:Column(name = "closed_at") open var closedAt: Instant? = null,
    @field:Column(name = "closed_by_actor_type", columnDefinition = "text") open var closedByActorType: String? = null,
    @field:Column(name = "closed_by_actor_id", columnDefinition = "text") open var closedByActorId: String? = null,
    @field:Column(columnDefinition = "text") open var note: String? = null,
)
