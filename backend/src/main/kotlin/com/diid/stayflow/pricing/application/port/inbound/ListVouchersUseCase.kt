package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.query.ListVouchersQuery
import com.diid.stayflow.pricing.application.result.PricingPage
import com.diid.stayflow.pricing.application.result.VoucherResult

fun interface ListVouchersUseCase {
    fun execute(query: ListVouchersQuery): PricingPage<VoucherResult>
}
