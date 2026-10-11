package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.command.SaveSubscriptionPlanCommand
import com.diid.stayflow.subscription.application.port.inbound.ManageSubscriptionPlansUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.domain.exception.conflict
import com.diid.stayflow.subscription.domain.exception.invalid
import com.diid.stayflow.subscription.domain.model.SubscriptionComboPricing
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import java.util.UUID

class ManageSubscriptionPlansService(
    private val work: SubscriptionUnitOfWork,
    private val access: SubscriptionAccess,
    private val repository: SubscriptionRepository,
) : ManageSubscriptionPlansUseCase {
    override fun save(command: SaveSubscriptionPlanCommand) =
        work.execute {
            val actor = access.current()
            access.requirePlanManagement(actor)
            repository.lockCapacity()
            val known = access.entitlementCatalog().map { it.code }.toSet()
            if (!known.containsAll(command.permissionCodes)) invalid("Unknown or inactive entitlement")
            val current = repository.catalog().singleOrNull { it.code == command.code }
            if (current?.versionId !=
                command.expectedVersionId
            ) {
                conflict("SUBSCRIPTION_PLAN_CHANGED", "Plan changed; reload before editing")
            }
            val prices =
                if (current != null && SubscriptionComboPricing.supports(current) && command.propertyLimit != null) {
                    val currentTermPrices = current.prices.map { it.copy(discountBps = null) }
                    if (command.prices.sortedBy { it.months } != currentTermPrices.sortedBy { it.months }) {
                        invalid("Use the combo price editor to change published combo prices")
                    }
                    current.prices
                } else {
                    command.prices
                }
            val plan =
                SubscriptionPlan(
                    UUID.randomUUID().toString(),
                    command.code,
                    command.name.trim(),
                    command.propertyLimit,
                    command.roomLimit,
                    command.staffLimit,
                    prices,
                    command.description.trim(),
                    command.permissionCodes,
                    (current?.revision ?: 0) + 1,
                    command.available,
                    command.kind,
                    command.componentCodes,
                )
            if (current != null && current.kind != plan.kind) invalid("Catalog item kind cannot change")
            val catalog = repository.catalog().filter { it.code != plan.code } + plan
            plan.componentCodes.forEach { code ->
                if (catalog.none { it.code == code && it.kind == "FEATURE" }) invalid("Invalid combo component")
            }
            if (plan.kind == "BASE" &&
                !plan.permissionCodes.containsAll(
                    com.diid.stayflow.subscription.domain.model.SubscriptionFoundation
                        .required(known),
                )
            ) {
                invalid("The foundation must retain core and close-out permissions")
            }
            repository.savePlan(plan, command.expectedVersionId, actor.id)
            plan.result()
        }
}
