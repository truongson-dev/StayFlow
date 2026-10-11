package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.pricing.application.port.inbound.ReadVoucherUsageFactsUseCase
import com.diid.stayflow.pricing.application.query.VoucherUsageFactsQuery
import com.diid.stayflow.reporting.application.port.outbound.ReportingVouchers
import com.diid.stayflow.reporting.domain.model.VoucherUsageFact
import java.time.LocalDate

class PricingReportingAdapter(
    private val usage: ReadVoucherUsageFactsUseCase,
) : ReportingVouchers {
    override fun usage(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<VoucherUsageFact> =
        reportingContext {
            usage.execute(VoucherUsageFactsQuery(accommodationId, from, to)).map {
                VoucherUsageFact(it.code, it.type, it.redemptions, it.discount)
            }
        }
}
