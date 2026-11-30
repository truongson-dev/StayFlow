package com.diid.stayflow.analytic.application

import com.diid.stayflow.analytic.application.command.ProcessStandardMode
import com.diid.stayflow.analytic.application.command.UpdateProcessStandardCommand
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessStandardWriter
import com.diid.stayflow.analytic.application.port.outbound.ProcessStandardsEviction
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.UpdateProcessStandardService
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`

class UpdateProcessStandardServiceTest {
    private var actor = AnalyticActor("OWNER", "owner", "hotel")
    private var allowed = true
    private val written = mutableListOf<Pair<UpdateProcessStandardCommand, String>>()
    private val evicted = mutableListOf<Pair<String, String>>()
    private var writeFailure: RuntimeException? = null
    private val processes = mock(BpmnProcessRepository::class.java).also { `when`(it.activeVersion("Process_CheckIn")).thenReturn(3) }

    private fun service() =
        UpdateProcessStandardService(
            AnalyticIdentity { actor },
            AnalyticAuthorization { _, _, _ ->
                if (!allowed) {
                    throw com.diid.stayflow.analytic.domain.exception.AnalyticFailure(
                        "ANALYTIC_ACCESS_DENIED",
                        com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind.FORBIDDEN,
                        "Operation is not permitted",
                    )
                }
            },
            processes,
            ProcessStandardWriter { command, actorId ->
                writeFailure?.let { throw it }
                written += command to actorId
            },
            ProcessStandardsEviction { hotel, process -> evicted += hotel to process },
            AnalyticBoundary(),
        )

    private fun command(
        mode: ProcessStandardMode = ProcessStandardMode.MANUAL,
        seconds: Int? = 90,
        version: Int = 3,
        metric: String = "PROCESSING",
    ) = UpdateProcessStandardCommand("hotel", "Process_CheckIn", version, "Task_Verify", metric, mode, seconds)

    private fun kindOf(block: () -> Unit) = assertThrows(AnalyticOperationException::class.java, block).kind

    @Test fun `a manual value and the switch back to automatic both reach the writer with the owner as actor`() {
        service().update(command())
        service().update(command(ProcessStandardMode.AUTO, null))

        assertEquals(listOf(90, null), written.map { it.first.manualSeconds })
        assertTrue(written.all { it.second == "owner" })
    }

    @Test fun `only an owner who can monitor the process may change a standard`() {
        allowed = false
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, kindOf { service().update(command()) })
        allowed = true
        actor = AnalyticActor("STAFF", "staff", "hotel")
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, kindOf { service().update(command()) })
        assertTrue(written.isEmpty())
    }

    @Test fun `a manual standard needs one value in range and automatic takes none`() {
        listOf(
            command(seconds = null),
            command(seconds = 0),
            command(seconds = 24 * 3600 + 1),
            command(ProcessStandardMode.AUTO, 60),
            command(metric = "CASE"),
        ).forEach { assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, kindOf { service().update(it) }) }
        assertTrue(written.isEmpty())
    }

    @Test fun `a standard of an outdated process version is refused`() {
        assertEquals(AnalyticOperationFailureKind.CONFLICT, kindOf { service().update(command(version = 2)) })
        assertTrue(written.isEmpty())
    }

    @Test fun `a saved standard evicts what is remembered of its process, after the write`() {
        service().update(command())
        assertEquals(listOf("hotel" to "Process_CheckIn"), evicted)
    }

    @Test fun `a refused or failed request evicts only when the write was attempted`() {
        assertEquals(AnalyticOperationFailureKind.CONFLICT, kindOf { service().update(command(version = 2)) })
        assertTrue(evicted.isEmpty())
        writeFailure = IllegalStateException("timeout")
        assertThrows(RuntimeException::class.java) { service().update(command()) }
        assertEquals(1, evicted.size)
    }
}
