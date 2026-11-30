package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.port.inbound.RemindExpiringSubscriptionsUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderDirectory
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderFailures
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderMail
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderNotices
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.SubscriptionExpiryReminder
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import java.time.Clock

/**
 * Each due subscription is claimed and announced in its own transaction: the claim marks the period reminded, so a
 * restart, a later tick or a second node never repeats it, and a renewal (new expiry) is reminded again.
 * The same holds for the notice that a period ended and its properties are locked: it goes once per period, and a
 * subscription renewed before its claim has a new expiry, so the stale claim finds nothing to mark and mails nobody.
 */
class RemindExpiringSubscriptionsService(
    private val work: SubscriptionUnitOfWork,
    private val repository: SubscriptionRepository,
    private val directory: SubscriptionReminderDirectory,
    private val notices: SubscriptionReminderNotices,
    private val mail: SubscriptionReminderMail,
    private val failures: SubscriptionReminderFailures,
    private val clock: Clock,
    private val batchSize: Int = 50,
) : RemindExpiringSubscriptionsUseCase {
    override fun execute(): Int {
        val now = clock.instant()
        val until = now.plus(OwnerSubscription.REMINDER_LEAD)
        val due = work.execute { repository.expiringSubscriptions(now, until, batchSize) }
        val ended = work.execute { repository.endedSubscriptions(now, batchSize) }
        return due.count { subscription ->
            try {
                work.execute { remind(subscription) }
            } catch (failure: RuntimeException) {
                failures.expiry(failure)
                false
            }
        } +
            ended.count { subscription ->
                try {
                    work.execute { lock(subscription) }
                } catch (failure: RuntimeException) {
                    failures.lockNotice(failure)
                    false
                }
            }
    }

    private fun lock(subscription: OwnerSubscription): Boolean {
        if (!repository.claimLockNotice(subscription.id, subscription.expiresAt)) return false
        val properties = directory.properties(subscription.accommodationIds).sortedBy { it.name }
        if (properties.isEmpty()) return true
        val recipients = SubscriptionExpiryReminder.recipients(subscription, properties)
        directory.owner(recipients.ownerId)?.let { mail.locked(it, properties, subscription.expiresAt) }
        directory.agencies(recipients.agencies.keys).forEach { agency ->
            mail.locked(agency, recipients.agencies.getValue(agency.id), subscription.expiresAt)
        }
        return true
    }

    private fun remind(subscription: OwnerSubscription): Boolean {
        if (!repository.claimExpiryReminder(subscription.id, subscription.expiresAt)) return false
        val properties = directory.properties(subscription.accommodationIds).sortedBy { it.name }
        if (properties.isEmpty()) return true
        val recipients = SubscriptionExpiryReminder.recipients(subscription, properties)
        val event = SubscriptionExpiryReminder.eventId(subscription)
        properties.forEach { notices.owner(event, recipients.ownerId, it, subscription.expiresAt) }
        recipients.agencies.forEach { (agencyId, managed) ->
            managed.forEach { notices.agency(event, agencyId, it, subscription.expiresAt) }
        }
        directory.owner(recipients.ownerId)?.let { mail.expiring(it, properties, subscription.expiresAt) }
        directory.agencies(recipients.agencies.keys).forEach { agency ->
            mail.expiring(agency, recipients.agencies.getValue(agency.id), subscription.expiresAt)
        }
        return true
    }
}
