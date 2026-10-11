package com.diid.stayflow.notification.application.port.outbound

/** Sensitive material: never include subscription values in logs. */
class GuestWebPushSubscription(
    val endpoint: String,
    val p256dh: String,
    val auth: String,
)

data class GuestWebPushBinding(
    val accommodationId: String,
    val reservationId: String,
    val deviceSessionId: String,
)

enum class GuestWebPushDeliveryResult { DELIVERED, EXPIRED, RETRYABLE_FAILURE, PERMANENT_FAILURE }

interface GuestWebPushTransportPort {
    fun send(
        subscription: GuestWebPushSubscription,
        payload: ByteArray,
    ): GuestWebPushDeliveryResult
}

interface GuestWebPushSecretsPort {
    fun fingerprint(subscription: GuestWebPushSubscription): String

    fun validate(subscription: GuestWebPushSubscription)

    fun encrypt(
        subscription: GuestWebPushSubscription,
        binding: GuestWebPushBinding,
    ): String

    fun decrypt(
        encrypted: String,
        binding: GuestWebPushBinding,
    ): GuestWebPushSubscription
}
