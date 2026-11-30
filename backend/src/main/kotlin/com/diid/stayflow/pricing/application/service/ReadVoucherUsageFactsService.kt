package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.port.inbound.ReadVoucherUsageFactsUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.port.outbound.VoucherUsageFactsReader
import com.diid.stayflow.pricing.application.query.VoucherUsageFactsQuery
import com.diid.stayflow.pricing.application.result.VoucherUsageFactResult
import com.diid.stayflow.pricing.domain.exception.invalid
import java.time.temporal.ChronoUnit

class ReadVoucherUsageFactsService(
    private val work: PricingUnitOfWork,
    private val properties: PricingProperties,
    private val vouchers: VoucherUsageFactsReader,
) : ReadVoucherUsageFactsUseCase {
    override fun execute(query: VoucherUsageFactsQuery): List<VoucherUsageFactResult> =
        pricingOperation {
            requireScope(query.accommodationId)
            if (query.to.isBefore(query.from)) invalid("to must not be before from", "to")
            if (ChronoUnit.DAYS.between(query.from, query.to) >= MAX_DAYS) invalid("The range is at most $MAX_DAYS days", "to")
            work.execute {
                val zone = properties.timeZone(query.accommodationId)
                vouchers.usage(
                    query.accommodationId,
                    query.from.atStartOfDay(zone).toInstant(),
                    query.to
                        .plusDays(1)
                        .atStartOfDay(zone)
                        .toInstant(),
                )
            }
        }

    private companion object {
        const val MAX_DAYS = 366L
    }
}
