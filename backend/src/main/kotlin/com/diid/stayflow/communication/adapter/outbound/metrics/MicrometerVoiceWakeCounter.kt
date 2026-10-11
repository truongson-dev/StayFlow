package com.diid.stayflow.communication.adapter.outbound.metrics

import com.diid.stayflow.communication.application.port.outbound.VoiceWakeCounter
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import com.diid.stayflow.shared.infrastructure.metrics.PushChannel

/** `stayflow_push_deliveries_total{channel="apns_ptt"}`: the APNs wake-up of a device, accepted by Apple or not. */
class MicrometerVoiceWakeCounter(
    private val metrics: OperationalMetrics,
) : VoiceWakeCounter {
    override fun sent(delivered: Boolean) = metrics.pushDelivery(PushChannel.APNS_PTT, delivered)
}
