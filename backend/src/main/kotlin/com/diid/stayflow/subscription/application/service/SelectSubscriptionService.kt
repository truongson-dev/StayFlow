package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.command.SelectSubscriptionCommand
import com.diid.stayflow.subscription.application.port.inbound.SelectSubscriptionUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.domain.exception.conflict
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import java.time.Clock
import java.time.temporal.ChronoUnit

class SelectSubscriptionService(
    private val work: SubscriptionUnitOfWork,
    private val access: SubscriptionAccess,
    private val repository: SubscriptionRepository,
    private val composer: SubscriptionComposer,
    private val clock: Clock,
) : SelectSubscriptionUseCase {
    /** A price preview for every actor allowed to view the scope; it writes nothing. */
    override fun quote(command: SelectSubscriptionCommand) =
        work.execute { composer.compose(access.current(), command, now(), preview = true).quote }

    /**
     * Only the platform Admin creates, changes or renews a customer's subscription directly; Owners send a request
     * through their Agency ([SubscriptionRequestsService]).
     */
    override fun select(command: SelectSubscriptionCommand) =
        work.execute {
            val actor = access.current()
            access.requirePlanManagement(actor)
            val composed = composer.compose(actor, command, now())
            if (command.expectedQuote == null || command.expectedQuote != composed.quote.token) {
                conflict("SUBSCRIPTION_QUOTE_CHANGED", "Configuration or price changed; review the new quote")
            }
            repository.saveSubscription(composed.subscription, command.expectedRevision)
            configuredResult(composed.subscription, composed.quote)
        }

    private fun now() = clock.instant().truncatedTo(ChronoUnit.MICROS)
}
