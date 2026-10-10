package com.diid.stayflow.finance.adapter.inbound.web.response

import java.time.Instant
import java.time.LocalDate

data class BusinessDayResponse(
    val id: String,
    val accommodationId: String,
    val businessDate: LocalDate,
    val openedAt: Instant,
    val closedAt: Instant?,
    val closedByActorType: String?,
    val closedByActorId: String?,
    val note: String?,
)

data class BusinessDayHistoryResponse(
    val items: List<BusinessDayResponse>,
    val nextBefore: LocalDate?,
)

data class BusinessDayChecklistResponse(
    val businessDate: LocalDate,
    val latestClosableDate: LocalDate,
    val closableFrom: Instant,
    val issues: List<BusinessDayIssueResponse>,
    val native: Boolean,
)

data class BusinessDayIssueResponse(
    val kind: String,
    val referenceId: String,
    val label: String,
)
