package com.diid.stayflow.booking.application.result

data class BusinessDayBookingIssueResult(
    val kind: String,
    val bookingId: String,
    val code: String,
)

data class BusinessDayBookingFactsResult(
    val issues: List<BusinessDayBookingIssueResult>,
    val occupiedRoomIds: Set<String>,
)
