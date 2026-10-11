package com.diid.stayflow.notification.adapter.outbound.metrics

import com.diid.stayflow.notification.application.port.outbound.PushDeliveryCounter
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import com.diid.stayflow.shared.infrastructure.metrics.PushChannel

/** `stayflow_push_deliveries_total{result, channel}`. */
class MicrometerPushDeliveryCounter(
    private val metrics: OperationalMetrics,
) : PushDeliveryCounter {
    override fun fcm(delivered: Boolean) = metrics.pushDelivery(PushChannel.FCM, delivered)

    override fun webPush(delivered: Boolean) = metrics.pushDelivery(PushChannel.WEBPUSH, delivered)
}
