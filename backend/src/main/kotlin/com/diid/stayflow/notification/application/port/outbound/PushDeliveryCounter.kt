package com.diid.stayflow.notification.application.port.outbound

/**
 * Operational counts of push sends, one call per send attempt that reached (or tried to reach) the provider. A send that
 * was never attempted (a revoked device, a cancelled or expired delivery) is not a delivery result and is not reported.
 * Recording never fails the delivery it observes.
 */
interface PushDeliveryCounter {
    /** One Firebase Cloud Messaging send to a staff device. */
    fun fcm(delivered: Boolean)

    /** One Web Push send to a guest's browser; a retried delivery reports each attempt. */
    fun webPush(delivered: Boolean)

    companion object {
        val NONE =
            object : PushDeliveryCounter {
                override fun fcm(delivered: Boolean) = Unit

                override fun webPush(delivered: Boolean) = Unit
            }
    }
}
