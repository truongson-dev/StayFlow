package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.ReceiveBottleneckAlertCommand
import com.diid.stayflow.analytic.application.port.inbound.ReceiveBottleneckAlertUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription
import com.diid.stayflow.analytic.application.port.outbound.BottleneckAlertAudience
import com.diid.stayflow.analytic.application.port.outbound.BottleneckAlertNotifier
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.BottleneckAlert
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import java.security.MessageDigest
import java.text.NumberFormat
import java.time.Clock
import java.time.Duration
import java.util.Locale

/**
 * DiFlow owns detection and announces an episode once, so this only turns one alert into notifications.
 * A blank [accessToken] refuses every caller: the route is never open by accident. A property whose plan does not
 * include process monitoring (or has no usable plan) is told nothing: the alert is accepted and dropped.
 */
class ReceiveBottleneckAlertService(
    private val processes: BpmnProcessRepository,
    private val audience: BottleneckAlertAudience,
    private val notifier: BottleneckAlertNotifier,
    private val subscription: AnalyticSubscription,
    private val boundary: AnalyticBoundary,
    private val clock: Clock,
    private val clientSource: String,
    private val accessToken: String,
    private val pushTtl: Duration,
) : ReceiveBottleneckAlertUseCase {
    override fun execute(command: ReceiveBottleneckAlertCommand) =
        boundary.execute receive@{
            analyticRequire(
                accessToken.isNotBlank() && command.accessToken != null &&
                    MessageDigest.isEqual(accessToken.toByteArray(), command.accessToken.toByteArray()),
                AnalyticFailureKind.UNAUTHENTICATED,
                "A valid DiFlow alert token is required",
            )
            analyticRequire(command.source == clientSource, AnalyticFailureKind.INVALID_INPUT, "Alert belongs to another source")
            val alert =
                BottleneckAlert(
                    command.episodeId,
                    command.accommodationId,
                    command.processId,
                    command.processVersion,
                    command.status,
                    command.attentionCount,
                )
            val process = processes.definition(alert.processId, alert.processVersion)
            analyticRequire(process != null, AnalyticFailureKind.NOT_FOUND, "BPMN process definition does not exist")
            val recipients = audience.of(alert.accommodationId, ProcessMapAccess.PERMISSION)
            analyticRequire(recipients != null, AnalyticFailureKind.NOT_FOUND, "Accommodation does not exist")
            if (!subscription.includes(alert.accommodationId, ProcessMapAccess.PERMISSION)) return@receive
            notifier.notify(
                alert.accommodationId,
                alert.processId,
                "${alert.episodeId}:$KIND",
                recipients!!,
                TITLE,
                body(process!!.name, alert.attentionCount),
                clock.instant().plus(pushTtl),
                mapOf("processName" to process.name, "attentionCount" to alert.attentionCount, "status" to alert.status),
            )
        }

    companion object {
        const val KIND = "PROCESS_BOTTLENECK"

        /*
         * The stored title and body are the Vietnamese fallback, like every other notification kind; push and the
         * apps localize from `params` (notification.push.process.bottleneck.* in the notification context).
         */
        const val TITLE = "Điểm nghẽn quy trình"

        fun body(
            processName: String,
            attentionCount: Int,
        ) = "$processName: ${NumberFormat.getIntegerInstance(VIETNAMESE).format(attentionCount)} bước chậm"

        private val VIETNAMESE = Locale.forLanguageTag("vi")
    }
}
