package com.diid.stayflow.subscription.adapter.inbound.web

import com.diid.stayflow.subscription.adapter.inbound.web.request.UpdateSubscriptionPricesRequest
import com.diid.stayflow.subscription.adapter.inbound.web.response.PublicSubscriptionPricesResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionEditorTermPriceResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionPriceResponse
import com.diid.stayflow.subscription.adapter.inbound.web.response.SubscriptionPricesResponse
import com.diid.stayflow.subscription.application.command.SubscriptionTermDiscount
import com.diid.stayflow.subscription.application.command.UpdateSubscriptionPricesCommand
import com.diid.stayflow.subscription.application.port.inbound.ManageSubscriptionPricesUseCase
import com.diid.stayflow.subscription.application.port.inbound.ReadPublicSubscriptionPricesUseCase
import com.diid.stayflow.subscription.application.result.SubscriptionPricesResult
import com.diid.stayflow.subscription.domain.exception.invalid
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/subscriptions")
class SubscriptionPricesController(
    private val manage: ManageSubscriptionPricesUseCase,
    private val read: ReadPublicSubscriptionPricesUseCase,
) {
    @GetMapping("/prices")
    fun currentPrices() = manage.currentPrices().map(::editorResponse)

    @PostMapping("/prices/preview")
    fun preview(
        @RequestBody input: UpdateSubscriptionPricesRequest,
    ) = manage.preview(commands(input)).map(::editorResponse)

    @PutMapping("/prices")
    fun update(
        @RequestBody input: UpdateSubscriptionPricesRequest,
    ) = manage.update(commands(input)).map(::editorResponse)

    @GetMapping("/public/prices")
    fun publishedPrices(): ResponseEntity<List<PublicSubscriptionPricesResponse>> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
            read.publishedPrices().map { plan ->
                PublicSubscriptionPricesResponse(
                    plan.code,
                    plan.prices.map { SubscriptionPriceResponse(it.months, it.amount) },
                )
            },
        )

    private fun commands(input: UpdateSubscriptionPricesRequest) =
        input.changes.map { change ->
            UpdateSubscriptionPricesCommand(
                change.code,
                change.expectedVersionId,
                change.monthlyAmount,
                change.discounts.map {
                    SubscriptionTermDiscount(it.months, it.discountBps ?: invalid("Provide a term discount"))
                },
            )
        }

    private fun editorResponse(result: SubscriptionPricesResult) =
        SubscriptionPricesResponse(
            result.code,
            result.versionId,
            result.prices.map { SubscriptionEditorTermPriceResponse(it.months, it.amount, it.discountBps, it.estimated) },
        )
}
