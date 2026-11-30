package com.diid.stayflow.analytic.application

import com.diid.stayflow.analytic.application.command.ReceiveBottleneckAlertCommand
import com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription
import com.diid.stayflow.analytic.application.port.outbound.BottleneckAlertRecipients
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ReceiveBottleneckAlertService
import com.diid.stayflow.analytic.domain.model.BpmnProcessDefinition
import com.diid.stayflow.analytic.domain.model.BpmnProcessSummary
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

class ReceiveBottleneckAlertServiceTest {
    private data class Sent(
        val eventId: String,
        val title: String,
        val body: String,
        val expiresAt: Instant,
        val params: Map<String, Any>,
    )

    private val now = Instant.parse("2026-10-05T03:00:00Z")
    private val sent = mutableListOf<Sent>()
    private var monitored = true
    private val subscription =
        object : AnalyticSubscription {
            override fun requireAssigned(accommodationId: String) = error("Alerts need no guest-facing plan check")

            override fun includes(
                accommodationId: String,
                permission: String,
            ) = monitored && accommodationId == "hotel" && permission == "analytic.process.monitor"
        }
    private val processes =
        object : BpmnProcessRepository {
            override fun activeProcesses() = emptyList<BpmnProcessSummary>()

            override fun activeVersion(processId: String) = 1

            override fun definition(
                processId: String,
                version: Int,
            ) = BpmnProcessDefinition(processId, version, "Nhận phòng", null, "<bpmn:definitions/>")
        }
    private val service =
        ReceiveBottleneckAlertService(
            processes,
            { _, _ -> BottleneckAlertRecipients("owner", setOf("manager")) },
            { _, _, eventId, _, title, body, expiresAt, params -> sent += Sent(eventId, title, body, expiresAt, params) },
            subscription,
            AnalyticBoundary(),
            Clock.fixed(now, ZoneOffset.UTC),
            "stayflow",
            "alert-token",
            Duration.ofHours(6),
        )

    private fun alert(attentionCount: Int) =
        ReceiveBottleneckAlertCommand("alert-token", "episode-1", "stayflow", "hotel", "Process_CheckIn", 1, "ORANGE", attentionCount)

    @Test fun `stores the Vietnamese fallback text and keeps the params the apps localize from`() {
        service.execute(alert(2))
        service.execute(alert(1200))

        assertEquals(listOf("Điểm nghẽn quy trình", "Điểm nghẽn quy trình"), sent.map { it.title })
        // Vietnamese has no plural; the count is grouped the Vietnamese way.
        assertEquals(listOf("Nhận phòng: 2 bước chậm", "Nhận phòng: 1.200 bước chậm"), sent.map { it.body })
        assertEquals("episode-1:PROCESS_BOTTLENECK", sent.first().eventId)
        assertEquals(now.plus(Duration.ofHours(6)), sent.first().expiresAt)
        assertEquals(mapOf("processName" to "Nhận phòng", "attentionCount" to 2, "status" to "ORANGE"), sent.first().params)
    }

    @Test fun `a plan without process monitoring, or no usable plan, tells nobody`() {
        monitored = false

        service.execute(alert(2))

        assertEquals(emptyList<Sent>(), sent)
    }
}
