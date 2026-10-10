package com.diid.stayflow.subscription.adapter.inbound.web.mapper

import com.diid.stayflow.subscription.adapter.inbound.web.request.SubscriptionTermPriceRequest
import com.diid.stayflow.subscription.adapter.inbound.web.response.OwnerSubscriptionResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.PaymentQrEnvelope
import com.diid.stayflow.subscription.adapter.inbound.web.response.PaymentQrResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionPlanResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionPriceResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionRequestPageResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionRequestResponse
import com.diid.stayflow.subscription.application.result.OwnerSubscriptionResult
import com.diid.stayflow.subscription.application.result.PaymentQrResult
import com.diid.stayflow.subscription.application.result.SubscriptionPlanResult
import com.diid.stayflow.subscription.application.result.SubscriptionRequestPage
import com.diid.stayflow.subscription.application.result.SubscriptionRequestResult
import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice
import java.util.Base64

class SubscriptionWebMapper {
    fun subscription(it: OwnerSubscriptionResult) =
        OwnerSubscriptionResponse(
            it.id,
            it.ownerId,
            it.planCode,
            it.revision,
            it.accommodationIds,
            it.contractPropertyLimit,
            it.contractRoomLimit,
            it.contractStaffLimit,
            it.updatedAt,
            it.configured,
            it.optionCodes,
            it.months,
            it.agreedAmount,
            it.effectivePropertyLimit,
            it.effectiveRoomLimit,
            it.effectiveStaffLimit,
            it.startsAt,
            it.expiresAt,
            it.optionQuantities,
        )

    fun request(it: SubscriptionRequestResult) =
        SubscriptionRequestResponse(
            it.id,
            it.ownerId,
            it.agencyId,
            it.accommodationIds,
            it.subscriptionId,
            it.operation,
            it.planCode,
            it.optionCodes,
            it.months,
            it.quotedAmount,
            it.status,
            it.revision,
            it.createdAt,
            it.updatedAt,
            it.forwardedAt,
            it.forwardNote,
            it.decidedAt,
            it.rejectReason,
            it.agreedAmount,
            it.optionQuantities,
        )

    fun requests(page: SubscriptionRequestPage) =
        SubscriptionRequestPageResponse(page.items.map(::request), page.page, page.size, page.hasNext)

    fun price(it: SubscriptionTermPriceRequest) = SubscriptionPlanPrice(it.months, it.amount)

    fun plan(plan: SubscriptionPlanResult) =
        SubscriptionPlanResponse(
            plan.versionId,
            plan.code,
            plan.name,
            plan.roomLimit,
            plan.staffLimit,
            plan.propertyLimit,
            plan.prices.map {
                SubscriptionPriceResponse(it.months, it.amount)
            },
            plan.description,
            plan.permissionCodes,
            plan.revision,
            plan.available,
            plan.kind,
            plan.componentCodes,
        )

    fun qr(qr: PaymentQrResult?) =
        PaymentQrEnvelope(
            qr?.let {
                PaymentQrResponse(
                    it.scope,
                    it.agencyId,
                    it.label,
                    "data:image/png;base64," + Base64.getEncoder().encodeToString(it.png),
                    it.revision,
                    it.updatedAt,
                )
            },
        )
}
