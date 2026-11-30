package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.command.UpdateSubscriptionPricesCommand
import com.diid.stayflow.subscription.application.port.inbound.ManageSubscriptionPricesUseCase
import com.diid.stayflow.subscription.application.port.inbound.ReadPublicSubscriptionPricesUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.result.PublicSubscriptionPricesResult
import com.diid.stayflow.subscription.application.result.SubscriptionPriceResult
import com.diid.stayflow.subscription.application.result.SubscriptionPricesResult
import com.diid.stayflow.subscription.application.result.SubscriptionTermPriceResult
import com.diid.stayflow.subscription.domain.exception.conflict
import com.diid.stayflow.subscription.domain.exception.invalid
import com.diid.stayflow.subscription.domain.model.SubscriptionComboPricing
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan
import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import java.util.UUID

class SubscriptionPricesService(
    private val work: SubscriptionUnitOfWork,
    private val access: SubscriptionAccess,
    private val repository: SubscriptionRepository,
) : ManageSubscriptionPricesUseCase,
    ReadPublicSubscriptionPricesUseCase {
    override fun currentPrices() =
        work.execute {
            access.requirePlanManagement(access.current())
            catalog().map(::editorResult)
        }

    override fun publishedPrices() =
        work.execute {
            catalog().filter { it.available }.map { plan ->
                PublicSubscriptionPricesResult(plan.code, plan.prices.map { SubscriptionPriceResult(it.months, it.amount) })
            }
        }

    override fun preview(changes: List<UpdateSubscriptionPricesCommand>) =
        work.execute {
            access.requirePlanManagement(access.current())
            drafts(changes).map { (_, draft) -> editorResult(draft) }
        }

    override fun update(changes: List<UpdateSubscriptionPricesCommand>) =
        work.execute {
            val actor = access.current()
            access.requirePlanManagement(actor)
            repository.lockCapacity()
            drafts(changes).map { (current, draft) ->
                if (draft == current) {
                    editorResult(current)
                } else {
                    val published = draft.copy(versionId = UUID.randomUUID().toString(), revision = current.revision + 1)
                    repository.savePlan(published, current.versionId, actor.id)
                    editorResult(published)
                }
            }
        }

    private fun catalog() = repository.catalog().filter(SubscriptionComboPricing::supports)

    private fun drafts(changes: List<UpdateSubscriptionPricesCommand>): List<Pair<SubscriptionPlan, SubscriptionPlan>> {
        if (changes.size !in 1..3 || changes.map { it.code }.distinct().size != changes.size) {
            invalid("Provide one to three distinct combo prices")
        }
        val byCode = catalog().associateBy { it.code }
        return changes.map { change ->
            val current = byCode[change.code] ?: invalid("Select a supported fixed-price combo")
            if (current.versionId != change.expectedVersionId) {
                conflict("SUBSCRIPTION_PLAN_CHANGED", "Plan changed; reload before editing")
            }
            current to current.copy(prices = newPrices(current, change))
        }
    }

    private fun newPrices(
        current: SubscriptionPlan,
        change: UpdateSubscriptionPricesCommand,
    ): List<SubscriptionPlanPrice> {
        val terms = change.discounts.associateBy { it.months }
        if (terms.size != change.discounts.size ||
            terms.values.any { it.months !in SubscriptionComboPricing.discountedTerms || it.discountBps !in 0..9999 }
        ) {
            invalid("Provide a discount below 100% for each changed term")
        }
        val previous = current.prices.associateBy { it.months }
        val oldMonthly = previous[1]
        val monthly =
            change.monthlyAmount?.let { SubscriptionPlanPrice(1, it) } ?: oldMonthly
                ?: invalid("Provide the monthly combo price")
        return listOf(monthly) +
            SubscriptionComboPricing.discountedTerms.map { months ->
                val oldTerm = previous[months]
                val discount = terms[months]?.discountBps
                if (discount == null && monthly == oldMonthly && oldTerm != null) {
                    oldTerm
                } else {
                    SubscriptionComboPricing.price(
                        monthly,
                        months,
                        discount ?: oldTerm?.discountBps ?: invalid("Confirm the discount for every recalculated term"),
                    )
                }
            }
    }

    private fun editorResult(plan: SubscriptionPlan): SubscriptionPricesResult {
        val prices = plan.prices.associateBy { it.months }
        return SubscriptionPricesResult(
            plan.code,
            plan.versionId,
            SubscriptionComboPricing.terms.map { months ->
                val term = prices[months]
                val estimate = term?.takeIf { it.discountBps == null }?.let { SubscriptionComboPricing.inferredDiscount(prices[1], it) }
                SubscriptionTermPriceResult(months, term?.amount, term?.discountBps ?: estimate, estimate != null)
            },
        )
    }
}
