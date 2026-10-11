package com.diid.stayflow.analytic.application.port.outbound

import com.diid.stayflow.analytic.domain.model.ProcessActivity
import com.diid.stayflow.analytic.domain.model.ProcessCaseReference
import com.diid.stayflow.analytic.domain.model.ProcessDetection
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessGraph
import com.diid.stayflow.analytic.domain.model.ProcessMapLayout
import java.time.Instant

interface AnalyticUnitOfWork {
    fun <T> execute(block: () -> T): T
}

data class AnalyticActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

fun interface AnalyticIdentity {
    fun current(): AnalyticActor
}

/** Fails unless [actor] holds [permission] in [accommodationId]; an Owner holds every permission of their own accommodation. */
fun interface AnalyticAuthorization {
    fun require(
        actor: AnalyticActor,
        accommodationId: String,
        permission: String,
    )
}

/** Expiry of a guest reservation, or null when it does not exist. */
fun interface AnalyticReservationAccess {
    fun expiresAt(reservationId: String): Instant?
}

/** Booking's read of the records a process case is about. */
fun interface AnalyticCaseSubjects {
    /**
     * Whether [subject], a booking, booking room or stay, exists in [accommodationId]. With [ofStay], the stay of a guest
     * session, it must also be that stay or what belongs to it.
     */
    fun exists(
        accommodationId: String,
        subject: ProcessCaseReference,
        ofStay: String?,
    ): Boolean
}

/**
 * Money a booking's folio took or gave back at or after a time (BPMN-04 settlement): [collected] payments other than a
 * transfer to a debtor, [transferred] such transfers, [refunded] refunds; [lastAt] the latest and [firstAt] the earliest,
 * null when none moved.
 */
data class CheckoutMoneyMoved(
    val collected: Long,
    val transferred: Long,
    val refunded: Long,
    val lastAt: Instant?,
    val firstAt: Instant? = null,
)

/** Billing's read of a booking folio's money movements; nothing moved for a booking without a folio. */
fun interface CheckoutPayments {
    fun since(
        accommodationId: String,
        bookingId: String?,
        since: Instant,
        reservationId: String?,
    ): CheckoutMoneyMoved
}

/** Who hears about a bottleneck of [accommodationId]: its Owner and the active staff holding [permission]. Null when the accommodation does not exist. */
fun interface BottleneckAlertAudience {
    fun of(
        accommodationId: String,
        permission: String,
    ): BottleneckAlertRecipients?
}

data class BottleneckAlertRecipients(
    val ownerId: String,
    val staffIds: Set<String>,
)

/** Puts the alert in each recipient's inbox and on their devices; an [eventId] already delivered to a recipient is not repeated. */
fun interface BottleneckAlertNotifier {
    fun notify(
        accommodationId: String,
        processId: String,
        eventId: String,
        recipients: BottleneckAlertRecipients,
        title: String,
        body: String,
        expiresAt: Instant,
        params: Map<String, Any>,
    )
}

/** Signals dispatchers that a new event exists; delivered only if the current transaction commits. */
fun interface ProcessEventWakeup {
    fun recorded()
}

enum class ProcessEventPublishOutcome {
    /** Stored by DiFlow for the first time. */
    ACCEPTED,

    /** DiFlow already holds the same event. */
    DUPLICATE,

    /** DiFlow will never accept this event as sent. */
    REJECTED,

    /** DiFlow answered but cannot accept it now; other events may still be delivered. */
    RETRYABLE,

    /** DiFlow is unreachable; the remaining batch waits for the next run. */
    UNAVAILABLE,
}

/** DiFlow's answer to one event; [reason] says why a [ProcessEventPublishOutcome.REJECTED] event was refused. */
data class ProcessEventPublishResult(
    val outcome: ProcessEventPublishOutcome,
    val reason: String? = null,
) {
    init {
        require(reason == null || outcome == ProcessEventPublishOutcome.REJECTED) { "Only a rejection carries a reason" }
    }
}

fun interface ProcessEventPublisher {
    fun publish(event: ProcessEvent): ProcessEventPublishResult
}

/** Tells operators about an event DiFlow rejected, with [failedEvents] still marked failed in the outbox; never personal data. */
fun interface ProcessEventRejections {
    fun report(
        event: ProcessEvent,
        failedEvents: Long,
    )
}

/** Reads the drawing out of a stored BPMN definition. */
fun interface ProcessMapLayoutReader {
    fun read(bpmnXml: String): ProcessMapLayout
}

/** Reads the flow nodes and sequence flows of one version of [processId] out of its stored BPMN definition. */
fun interface ProcessGraphReader {
    fun read(
        processId: String,
        version: Int,
        bpmnXml: String,
    ): ProcessGraph
}

interface ProcessActivityListener {
    /** Where work stands right now. */
    fun activity(activity: ProcessActivity)

    /** DiFlow is still connected but nothing moved. */
    fun idle()

    /** DiFlow ended the stream or became unreachable; nothing more arrives. */
    fun lost()
}

/** DiFlow's analysis of this installation's events. The accommodation is DiFlow's tenant, so one accommodation never reads another's cases. */
interface ProcessInsightSource {
    /**
     * False when this installation does not deliver events to DiFlow (`analytic.diflow.enabled=false`): there will
     * never be an analysis, which a screen must tell apart from DiFlow not answering right now.
     */
    val enabled: Boolean get() = true

    /** Null when DiFlow cannot answer now. */
    fun detection(
        processId: String,
        accommodationId: String,
    ): ProcessDetection?

    /** Null when DiFlow cannot answer now. */
    fun activity(
        processId: String,
        accommodationId: String,
    ): ProcessActivity?

    /** Pushes the current activity, then again after every change, until the returned handle is closed. */
    fun watch(
        processId: String,
        accommodationId: String,
        listener: ProcessActivityListener,
    ): AutoCloseable
}

/** One client's live connection. */
interface ProcessActivitySink {
    fun send(activity: ProcessActivity)

    fun keepAlive()

    fun close()

    /** Must invoke immediately if already closed, so a disconnect before the DiFlow watch starts cannot leak it. */
    fun onClose(action: () -> Unit)
}
