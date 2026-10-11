package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.port.inbound.PreviewStayQuoteUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.query.PreviewStayQuoteQuery
import com.diid.stayflow.pricing.application.result.StayQuoteResult
import com.diid.stayflow.pricing.domain.exception.conflict

/**
 * Read-only preview for the receptionist; nothing is reserved or redeemed. An external PMS prices its own stays, so its
 * hotel gets no StayFlow quote (T11).
 */
class PreviewStayQuoteService(
    private val work: PricingUnitOfWork,
    private val access: PricingAccess,
    private val quoting: StayQuoting,
    private val properties: PricingProperties,
) : PreviewStayQuoteUseCase {
    override fun execute(query: PreviewStayQuoteQuery): StayQuoteResult =
        pricingOperation {
            work.execute {
                access.requireStayPreview(query.actor, query.stay.accommodationId)
                if (!properties.native(query.stay.accommodationId)) {
                    conflict("PRICING_PMS_MODE_EXTERNAL", "The accommodation's external PMS prices its stays")
                }
                quoting.quote(query.stay).result()
            }
        }
}
