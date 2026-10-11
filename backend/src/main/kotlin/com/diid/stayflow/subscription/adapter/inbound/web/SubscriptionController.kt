package com.diid.stayflow.subscription.adapter.inbound.web

import com.diid.stayflow.subscription.adapter.inbound.web.mapper.SubscriptionWebMapper
import com.diid.stayflow.subscription.adapter.inbound.web.request.ActivateSubscriptionRequestRequest
import com.diid.stayflow.subscription.adapter.inbound.web.request.AssignSubscriptionRequest
import com.diid.stayflow.subscription.adapter.inbound.web.request.ReviewSubscriptionRequestRequest
import com.diid.stayflow.subscription.adapter.inbound.web.request.SavePaymentQrRequest
import com.diid.stayflow.subscription.adapter.inbound.web.request.SaveSubscriptionPlanRequest
import com.diid.stayflow.subscription.adapter.inbound.web.request.SelectSubscriptionRequest
import com.diid.stayflow.subscription.adapter.inbound.web.response.EntitlementDefinitionResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.PaymentQrScopeResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionCapacityViolationResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionConfigurationResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionQuoteLineResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionQuoteResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionReplacedPlanResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionUsageResponse
import com.diid.stayflow.subscription.application.command.ActivateSubscriptionRequestCommand
import com.diid.stayflow.subscription.application.command.AssignSubscriptionCommand
import com.diid.stayflow.subscription.application.command.ReviewSubscriptionRequestCommand
import com.diid.stayflow.subscription.application.command.SavePaymentQrCommand
import com.diid.stayflow.subscription.application.command.SaveSubscriptionPlanCommand
import com.diid.stayflow.subscription.application.command.SelectSubscriptionCommand
import com.diid.stayflow.subscription.application.port.inbound.ManageOwnerSubscriptionsUseCase
import com.diid.stayflow.subscription.application.port.inbound.ManagePaymentQrUseCase
import com.diid.stayflow.subscription.application.port.inbound.ManageSubscriptionPlansUseCase
import com.diid.stayflow.subscription.application.port.inbound.ReadPaymentQrUseCase
import com.diid.stayflow.subscription.application.port.inbound.ReadSubscriptionCatalogUseCase
import com.diid.stayflow.subscription.application.port.inbound.SelectSubscriptionUseCase
import com.diid.stayflow.subscription.application.port.inbound.SubscriptionRequestsUseCase
import com.diid.stayflow.subscription.domain.exception.invalid
import com.diid.stayflow.subscription.domain.model.PaymentQr
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.Base64

@RestController
@RequestMapping("/api/subscriptions")
class SubscriptionController(
    private val selections: SelectSubscriptionUseCase,
    private val catalog: ReadSubscriptionCatalogUseCase,
    private val subscriptions: ManageOwnerSubscriptionsUseCase,
    private val qrs: ReadPaymentQrUseCase,
    private val manage: ManagePaymentQrUseCase,
    private val plans: ManageSubscriptionPlansUseCase,
    private val requests: SubscriptionRequestsUseCase,
) {
    private val mapper = SubscriptionWebMapper()

    @PostMapping("/quote")
    fun quote(
        @RequestBody input: SelectSubscriptionRequest,
    ): SubscriptionQuoteResponse {
        val result = selections.quote(selection(input))
        return SubscriptionQuoteResponse(
            result.token,
            result.planCode,
            result.optionCodes,
            result.months,
            result.amount,
            result.propertyLimit,
            result.roomLimit,
            result.staffLimit,
            result.lines.map {
                SubscriptionQuoteLineResponse(
                    it.code,
                    it.name,
                    it.amount,
                    it.quantity,
                )
            },
            result.startsAt,
            result.expiresAt,
            result.replacedPlan?.let { SubscriptionReplacedPlanResponse(it.code, it.name) },
            result.optionQuantities,
            result.capacityViolations.map { SubscriptionCapacityViolationResponse(it.resource, it.used, it.limit) },
        )
    }

    @PutMapping("/selection")
    fun select(
        @RequestBody input: SelectSubscriptionRequest,
    ) = mapper.subscription(selections.select(selection(input)))

    private fun selection(input: SelectSubscriptionRequest) =
        SelectSubscriptionCommand(
            input.subscriptionId,
            input.expectedRevision,
            input.planCode,
            input.optionCodes,
            input.accommodationIds,
            input.months,
            input.expectedQuote,
            input.optionQuantities,
        )

    @GetMapping("/requests")
    fun requests(
        @RequestParam(required = false) status: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "50") size: Int,
    ) = mapper.requests(requests.list(status, page, size))

    @GetMapping("/requests/{id}")
    fun request(
        @PathVariable id: String,
    ) = mapper.request(requests.get(id))

    @PostMapping("/requests")
    @ResponseStatus(HttpStatus.CREATED)
    fun submit(
        @RequestBody input: SelectSubscriptionRequest,
    ) = mapper.request(requests.submit(selection(input)))

    @PostMapping("/requests/{id}/cancel")
    fun cancel(
        @PathVariable id: String,
        @RequestBody input: ReviewSubscriptionRequestRequest,
    ) = mapper.request(requests.cancel(review(id, input)))

    @PostMapping("/requests/{id}/forward")
    fun forward(
        @PathVariable id: String,
        @RequestBody input: ReviewSubscriptionRequestRequest,
    ) = mapper.request(requests.forward(review(id, input)))

    @PostMapping("/requests/{id}/reject")
    fun reject(
        @PathVariable id: String,
        @RequestBody input: ReviewSubscriptionRequestRequest,
    ) = mapper.request(requests.reject(review(id, input)))

    @PostMapping("/requests/{id}/activate")
    fun activate(
        @PathVariable id: String,
        @RequestBody input: ActivateSubscriptionRequestRequest,
    ) = mapper.subscription(requests.activate(ActivateSubscriptionRequestCommand(id, input.expectedRevision, input.agreedAmount)))

    private fun review(
        id: String,
        input: ReviewSubscriptionRequestRequest,
    ) = ReviewSubscriptionRequestCommand(id, input.expectedRevision, input.text)

    @GetMapping("/payment-qr-scopes")
    fun scopes(
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "100") size: Int,
    ) = qrs.scopes(page, size).map { (id, name) -> PaymentQrScopeResponse(id, name) }

    @GetMapping("/assignments", params = ["!usageAccommodationIds"])
    fun assignments(
        @RequestParam(required = false) accommodationId: String?,
    ) = subscriptions.list(accommodationId).map(mapper::subscription)

    @GetMapping("/assignments", params = ["usageAccommodationIds"])
    fun configuration(
        @RequestParam usageAccommodationIds: List<String>,
    ): SubscriptionConfigurationResponse {
        val result = subscriptions.configuration(usageAccommodationIds)
        return SubscriptionConfigurationResponse(
            result.subscriptions.map(mapper::subscription),
            result.usage.map { SubscriptionUsageResponse(it.accommodationId, it.rooms, it.staff) },
        )
    }

    @PutMapping("/assignments")
    fun assign(
        @RequestBody input: AssignSubscriptionRequest,
    ) = mapper.subscription(
        subscriptions.assign(
            AssignSubscriptionCommand(
                input.subscriptionId,
                input.expectedRevision,
                input.planCode,
                input.accommodationIds,
                input.contractPropertyLimit,
                input.contractRoomLimit,
                input.contractStaffLimit,
                input.months,
            ),
        ),
    )

    @GetMapping("/entitlements")
    fun entitlements() =
        catalog.entitlements().map {
            EntitlementDefinitionResponse(it.code, it.group, it.name, it.description)
        }

    @PutMapping("/plans")
    fun savePlan(
        @RequestBody input: SaveSubscriptionPlanRequest,
    ) = mapper.plan(
        plans.save(
            SaveSubscriptionPlanCommand(
                input.code,
                input.expectedVersionId,
                input.name,
                input.description,
                input.propertyLimit,
                input.roomLimit,
                input.staffLimit,
                input.prices.map(mapper::price),
                input.permissionCodes,
                input.available,
                input.kind,
                input.componentCodes,
            ),
        ),
    )

    @GetMapping("/plans")
    fun catalog(
        @RequestParam(required = false) accommodationId: String?,
    ) = catalog.catalog(accommodationId).map(mapper::plan)

    @GetMapping("/payment-qrs/company")
    fun company() = mapper.qr(qrs.read(null))

    @GetMapping("/payment-qrs/agencies/{id}")
    fun agency(
        @PathVariable id: String,
    ) = mapper.qr(qrs.read(id))

    @GetMapping("/accommodations/{id}/payment-qr")
    fun property(
        @PathVariable id: String,
    ) = mapper.qr(qrs.forProperty(id))

    @PutMapping("/payment-qrs/company")
    fun saveCompany(
        @RequestBody request: SavePaymentQrRequest,
    ) = save(null, request)

    @PutMapping("/payment-qrs/agencies/{id}")
    fun saveAgency(
        @PathVariable id: String,
        @RequestBody request: SavePaymentQrRequest,
    ) = save(id, request)

    @DeleteMapping("/payment-qrs/company")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteCompany(
        @RequestParam expectedRevision: String,
    ) = manage.delete(null, expectedRevision)

    @DeleteMapping("/payment-qrs/agencies/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteAgency(
        @PathVariable id: String,
        @RequestParam expectedRevision: String,
    ) = manage.delete(id, expectedRevision)

    private fun save(
        agencyId: String?,
        request: SavePaymentQrRequest,
    ) = mapper.qr(manage.save(SavePaymentQrCommand(agencyId, request.label, decode(request.imageBase64), request.expectedRevision)))

    private fun decode(value: String): ByteArray {
        if (value.length > MAX_IMAGE_BASE64_LENGTH) invalid("QR image must be at most 1 MiB")
        return try {
            Base64.getDecoder().decode(value)
        } catch (_: IllegalArgumentException) {
            invalid("Invalid image encoding")
        }
    }

    private companion object {
        /** Base64 text of the largest image the domain accepts: four characters per started group of three bytes. */
        const val MAX_IMAGE_BASE64_LENGTH = (PaymentQr.MAX_IMAGE_BYTES + 2) / 3 * 4
    }
}
