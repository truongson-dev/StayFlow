package com.diid.stayflow.notification.adapter.outbound.webpush

import com.diid.stayflow.notification.application.port.outbound.GuestWebPushDeliveryResult
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSubscription
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushTransportPort
import com.zerodeplibs.webpush.PushSubscription
import com.zerodeplibs.webpush.VAPIDKeyPair
import com.zerodeplibs.webpush.httpclient.StandardHttpClientRequestPreparer
import java.io.IOException
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.concurrent.TimeUnit

class JdkGuestWebPushTransport internal constructor(
    private val keyPair: VAPIDKeyPair,
    private val subject: String,
    private val validator: GuestWebPushValidator,
    private val exchange: (HttpRequest) -> Int,
) : GuestWebPushTransportPort {
    constructor(keyPair: VAPIDKeyPair, subject: String, validator: GuestWebPushValidator) : this(
        keyPair,
        subject,
        validator,
        defaultExchange(),
    )

    override fun send(
        subscription: GuestWebPushSubscription,
        payload: ByteArray,
    ): GuestWebPushDeliveryResult {
        if (payload.isEmpty() || payload.size > 3000) return GuestWebPushDeliveryResult.PERMANENT_FAILURE
        return try {
            validator.validate(subscription)
            val remote =
                PushSubscription().apply {
                    endpoint = subscription.endpoint
                    keys =
                        PushSubscription.Keys().apply {
                            p256dh = subscription.p256dh
                            auth = subscription.auth
                        }
                }
            val request =
                StandardHttpClientRequestPreparer
                    .getBuilder()
                    .pushSubscription(remote)
                    .pushMessage(payload)
                    .vapidJWTSubject(subject)
                    .vapidJWTExpiresAfter(5, TimeUnit.MINUTES)
                    .ttl(60, TimeUnit.SECONDS)
                    .urgencyNormal()
                    .build(keyPair)
                    .toRequestBuilder()
                    .timeout(Duration.ofSeconds(10))
                    .build()
            when (exchange(request)) {
                in 200..299 -> GuestWebPushDeliveryResult.DELIVERED
                404, 410 -> GuestWebPushDeliveryResult.EXPIRED
                408, 429, in 500..599 -> GuestWebPushDeliveryResult.RETRYABLE_FAILURE
                else -> GuestWebPushDeliveryResult.PERMANENT_FAILURE
            }
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            GuestWebPushDeliveryResult.RETRYABLE_FAILURE
        } catch (_: IOException) {
            GuestWebPushDeliveryResult.RETRYABLE_FAILURE
        } catch (_: RuntimeException) {
            // Never expose provider URLs, browser keys or VAPID credentials through exception logging.
            GuestWebPushDeliveryResult.PERMANENT_FAILURE
        }
    }

    companion object {
        private fun defaultExchange(): (HttpRequest) -> Int {
            val client =
                HttpClient
                    .newBuilder()
                    .connectTimeout(Duration.ofSeconds(5))
                    .followRedirects(HttpClient.Redirect.NEVER)
                    .build()
            return { request -> client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode() }
        }
    }
}
