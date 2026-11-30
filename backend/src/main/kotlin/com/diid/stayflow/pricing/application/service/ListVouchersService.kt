package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.port.inbound.ListVouchersUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.query.ListVouchersQuery
import com.diid.stayflow.pricing.application.result.PricingPage
import com.diid.stayflow.pricing.application.result.VoucherResult
import com.diid.stayflow.pricing.domain.exception.invalid
import com.diid.stayflow.pricing.domain.port.outbound.VoucherRepository
import java.util.Locale

/** `q` matches a fragment of the code, case-insensitively. */
class ListVouchersService(
    private val work: PricingUnitOfWork,
    private val access: PricingAccess,
    private val vouchers: VoucherRepository,
) : ListVouchersUseCase {
    override fun execute(query: ListVouchersQuery): PricingPage<VoucherResult> =
        pricingOperation {
            val slice = PricingSlice.of(query.pagination)
            val fragment =
                query.q
                    ?.trim()
                    ?.takeIf { it.isNotEmpty() }
                    ?.uppercase(Locale.ROOT)
            if (fragment != null && fragment.length > 40) invalid("q must be at most 40 characters", "q")
            work.execute {
                access.require(query.actor, query.accommodationId, "pricing.voucher.read")
                slice.page(vouchers.page(query.accommodationId, fragment, query.active, slice.offset, slice.probe)) { it.result() }
            }
        }
}
