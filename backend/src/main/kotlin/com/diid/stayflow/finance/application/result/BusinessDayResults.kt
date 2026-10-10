package com.diid.stayflow.finance.application.result

import java.time.Instant
import java.time.LocalDate

data class BusinessDayResult(
    val id: String,
    val accommodationId: String,
    val businessDate: LocalDate,
    val openedAt: Instant,
    val closedAt: Instant?,
    val closedByActorType: String?,
    val closedByActorId: String?,
    val note: String?,
)

data class BusinessDayHistoryResult(
    val items: List<BusinessDayResult>,
    val nextBefore: LocalDate?,
)

data class BusinessDayChecklistResult(
    val businessDate: LocalDate,
    val latestClosableDate: LocalDate,
    val closableFrom: Instant,
    val issues: List<BusinessDayIssueResult>,
    val native: Boolean,
)

data class BusinessDayIssueResult(
    val kind: String,
    val referenceId: String,
    val label: String,
)
