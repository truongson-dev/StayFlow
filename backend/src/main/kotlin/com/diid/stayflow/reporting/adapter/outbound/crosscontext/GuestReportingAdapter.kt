package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.reporting.application.port.outbound.ReportingGuests
import com.diid.stayflow.reporting.domain.model.GuestFact

/** Names and phones go straight into the report; they are never logged. */
class GuestReportingAdapter(
    private val summaries: ReadGuestSummariesUseCase,
) : ReportingGuests {
    override fun guests(
        accommodationId: String,
        guestIds: Set<String>,
    ): List<GuestFact> =
        reportingContext {
            guestIds.sorted().chunked(ID_PAGE).flatMap { page ->
                summaries.execute(accommodationId, page).map { GuestFact(it.id, it.fullName, it.phone) }
            }
        }
}
