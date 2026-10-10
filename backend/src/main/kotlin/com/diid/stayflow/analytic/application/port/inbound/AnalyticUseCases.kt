package com.diid.stayflow.analytic.application.port.inbound

import com.diid.stayflow.analytic.application.command.ReceiveBottleneckAlertCommand
import com.diid.stayflow.analytic.application.command.RecordCheckInProcessCommand
import com.diid.stayflow.analytic.application.command.RecordCheckoutInspectionProgressCommand
import com.diid.stayflow.analytic.application.command.RecordCheckoutProgressCommand
import com.diid.stayflow.analytic.application.command.RecordGuestServiceRequestProgressCommand
import com.diid.stayflow.analytic.application.command.StartGuestServiceRequestCommand
import com.diid.stayflow.analytic.application.port.outbound.ProcessActivitySink
import com.diid.stayflow.analytic.application.query.ListProcessMapsQuery
import com.diid.stayflow.analytic.application.query.ReadBpmnProcessDefinitionQuery
import com.diid.stayflow.analytic.application.query.ReadProcessMapQuery
import com.diid.stayflow.analytic.application.query.WatchProcessActivityQuery
import com.diid.stayflow.analytic.application.result.AbandonGuestServiceRequestsResult
import com.diid.stayflow.analytic.application.result.BpmnProcessDefinitionResult
import com.diid.stayflow.analytic.application.result.CheckoutProgressResult
import com.diid.stayflow.analytic.application.result.DispatchProcessEventsResult
import com.diid.stayflow.analytic.application.result.GuestServiceRequestCaseResult
import com.diid.stayflow.analytic.application.result.ProcessFactOutcome
import com.diid.stayflow.analytic.application.result.ProcessMapListResult
import com.diid.stayflow.analytic.application.result.ProcessMapResult

/** The current guest opens a guest service request case before entering the request. */
fun interface StartGuestServiceRequestUseCase {
    fun execute(command: StartGuestServiceRequestCommand): GuestServiceRequestCaseResult
}

/** Joins the caller's business transaction, so the case progress and its wakeup commit or roll back with it. */
fun interface RecordGuestServiceRequestProgressUseCase {
    fun execute(command: RecordGuestServiceRequestProgressCommand)
}

/**
 * BPMN-04: one committed room check-in, recorded in a check-in case. Joins the caller's business transaction; nothing
 * is recorded while no check-in process is active. The check-in is already done: a case that cannot take it is
 * [ProcessFactOutcome.Refused] and unchanged, never an exception.
 */
fun interface RecordCheckInProcessUseCase {
    fun execute(command: RecordCheckInProcessCommand): ProcessFactOutcome
}

/**
 * BPMN-04: a booking's checkout fact, drawn on its rooms' checkout cases. Joins the caller's business transaction, so
 * the facts and the cases commit or roll back together; `opened` answers the case of each room for its inspection task.
 */
fun interface RecordCheckoutProgressUseCase {
    fun execute(command: RecordCheckoutProgressCommand): CheckoutProgressResult
}

/**
 * BPMN-04: a checkout inspection task's progress into its room's checkout case. Joins the caller's transaction; a step
 * the case no longer waits for (late, stray, or after the desk confirmed the inspection) is not drawn and never fails it.
 */
fun interface RecordCheckoutInspectionProgressUseCase {
    fun execute(command: RecordCheckoutInspectionProgressCommand)
}

/** BPMN-02 sweep: aborts the guest request cases left at entry; run by the scheduler, never by a client. */
fun interface AbandonGuestServiceRequestsUseCase {
    fun execute(): AbandonGuestServiceRequestsResult
}

fun interface DispatchProcessEventsUseCase {
    fun execute(): DispatchProcessEventsResult
}

/** DiFlow reads a published definition the first time it sees (process ID, version) on an event. */
fun interface ReadBpmnProcessDefinitionUseCase {
    fun execute(query: ReadBpmnProcessDefinitionQuery): BpmnProcessDefinitionResult
}

/** Every active process with DiFlow's overall verdict for one accommodation, so a viewer can pick what to inspect. */
fun interface ListProcessMapsUseCase {
    fun execute(query: ListProcessMapsQuery): ProcessMapListResult
}

/** The active drawing of one process with DiFlow's bottleneck verdicts for one accommodation. */
fun interface ReadProcessMapUseCase {
    fun execute(query: ReadProcessMapQuery): ProcessMapResult
}

/** Streams where work stands on that map until the client disconnects or DiFlow is lost. */
fun interface WatchProcessActivityUseCase {
    fun execute(
        query: WatchProcessActivityQuery,
        sink: ProcessActivitySink,
    )
}

/** DiFlow reports a bottleneck episode once; the Owner and everyone monitoring processes hear about it. Repeating an episode changes nothing. */
fun interface ReceiveBottleneckAlertUseCase {
    fun execute(command: ReceiveBottleneckAlertCommand)
}
