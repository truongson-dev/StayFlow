package com.diid.stayflow.shared.infrastructure.metrics

import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.util.concurrent.atomic.AtomicBoolean

/**
 * The counters business flows increment. Recording is observation only: it never throws into the flow it observes, and
 * the events that belong to a business transaction ([checkedIn], [checkedOut], [chatMessageSent]) are counted after
 * that transaction commits, so a rolled-back check-in is never counted. Delivery results ([pushDelivery],
 * [mailDelivery]) are facts about an external call that already happened and are counted at once.
 */
class OperationalMetrics(
    private val registry: MeterRegistry,
) {
    private val logger = LoggerFactory.getLogger(javaClass)
    private val warned = AtomicBoolean(false)

    private val checkins = Counter.builder(MetricNames.CHECKINS).register(registry)
    private val checkouts = Counter.builder(MetricNames.CHECKOUTS).register(registry)
    private val push =
        PushChannel.entries.associateWith { channel ->
            listOf("delivered", "failed").associateWith { result ->
                Counter
                    .builder(MetricNames.PUSH_DELIVERIES)
                    .tag("result", result)
                    .tag("channel", channel.tag)
                    .register(registry)
            }
        }
    private val mail =
        listOf("sent", "failed").associateWith { Counter.builder(MetricNames.MAIL_DELIVERIES).tag("result", it).register(registry) }
    private val chat =
        ChatSender.entries.associateWith {
            Counter
                .builder(
                    MetricNames.CHAT_MESSAGES,
                ).tag("sender", it.tag)
                .register(registry)
        }

    /** One room stay was checked in; counted when the surrounding transaction commits. */
    fun checkedIn() = afterCommit { checkins.increment() }

    /** One room stay was checked out; counted when the surrounding transaction commits. */
    fun checkedOut() = afterCommit { checkouts.increment() }

    /** One chat message was stored; counted when the surrounding transaction commits. */
    fun chatMessageSent(sender: ChatSender) = afterCommit { chat.getValue(sender).increment() }

    /** The outcome of one push send attempt on [channel]. */
    fun pushDelivery(
        channel: PushChannel,
        delivered: Boolean,
    ) = safely { push.getValue(channel).getValue(if (delivered) "delivered" else "failed").increment() }

    /** The outcome of one mail send attempt. */
    fun mailDelivery(sent: Boolean) = safely { mail.getValue(if (sent) "sent" else "failed").increment() }

    /** One failure of a request, by the simple class name of its exception and the calling app. */
    fun exception(
        exception: String,
        client: String,
    ) = safely { registry.counter(MetricNames.EXCEPTIONS, "exception", exception, "client", client).increment() }

    /** One failure a frontend reported about itself. */
    fun clientError(
        client: String,
        kind: ClientErrorKind,
    ) = safely { registry.counter(MetricNames.CLIENT_ERRORS, "client", client, "kind", kind.tag).increment() }

    private fun afterCommit(action: () -> Unit) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            try {
                TransactionSynchronizationManager.registerSynchronization(
                    object : TransactionSynchronization {
                        override fun afterCommit() = safely(action)
                    },
                )
            } catch (failure: RuntimeException) {
                report(failure)
            }
        } else {
            safely(action)
        }
    }

    private fun safely(action: () -> Unit) {
        try {
            action()
        } catch (failure: RuntimeException) {
            report(failure)
        }
    }

    private fun report(failure: RuntimeException) {
        if (warned.compareAndSet(false, true)) logger.warn("Recording a metric failed; further failures are not logged", failure)
    }
}
