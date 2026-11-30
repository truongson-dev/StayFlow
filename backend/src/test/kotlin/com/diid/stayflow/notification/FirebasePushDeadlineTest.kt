package com.diid.stayflow.notification

import com.diid.stayflow.notification.adapter.outbound.push.FirebaseAndroidPushTransport
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.PushDevice
import com.fasterxml.jackson.databind.ObjectMapper
import com.google.api.client.json.gson.GsonFactory
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class FirebasePushDeadlineTest {
    private val now = Instant.parse("2026-09-08T00:00:00Z")
    private val transport = FirebaseAndroidPushTransport(false, "", Clock.fixed(now, ZoneOffset.UTC))
    private val device = PushDevice.register("device", "hotel", "staff", "android", "fake-registration-token", now)

    @Test fun `FCM payload caps long SLA at provider retention limit without changing business deadline`() {
        val expiry = now.plusSeconds(Int.MAX_VALUE.toLong() * 60)
        val intent = intent(expiry)
        assertEquals("2419200s", ttl(intent))
        assertEquals(expiry, intent.expiresAt)
    }

    @Test fun `FCM payload preserves current shorter deadline and clamps elapsed deadline to zero`() {
        assertEquals("120s", ttl(intent(now.plusSeconds(120))))
        assertEquals("0s", ttl(intent(now.minusSeconds(1))))
    }

    @Test fun `channel payload identifies the message without a task and retains its deadline`() {
        val notification =
            Notification.enqueue(
                "n",
                "hotel",
                null,
                "staff",
                "message:CHANNEL_MESSAGE",
                "CHANNEL_MESSAGE",
                "Sender",
                "Preview",
                now.plusSeconds(86400),
                now,
                "channel",
                "message",
            )
        val payload = ObjectMapper().readTree(GsonFactory.getDefaultInstance().toString(transport.message(notification, device)))
        assertEquals("n", payload["data"]["notificationId"].asText())
        assertEquals("staff", payload["data"]["staffId"].asText())
        assertEquals("staff-notifications", payload["android"]["notification"]["channel_id"].asText())
        assertEquals("channel", payload["data"]["channelId"].asText())
        assertEquals("message", payload["data"]["messageId"].asText())
        assertFalse(payload["data"].has("requestId"))
        assertEquals("86400s", payload["android"]["ttl"].asText())
    }

    @Test
    fun `iOS receives an audible alert with the same task target and deadline`() {
        val expiry = now.plusSeconds(120)
        val payload =
            ObjectMapper()
                .readTree(
                    GsonFactory
                        .getDefaultInstance()
                        .toString(transport.message(intent(expiry), device)),
                )
        assertEquals("alert", payload["apns"]["headers"]["apns-push-type"].asText())
        assertEquals("10", payload["apns"]["headers"]["apns-priority"].asText())
        assertEquals(
            expiry.epochSecond.toString(),
            payload["apns"]["headers"]["apns-expiration"].asText(),
        )
        assertEquals("default", payload["apns"]["payload"]["aps"]["sound"].asText())
        assertEquals("task", payload["data"]["requestId"].asText())
        assertEquals("staff", payload["data"]["staffId"].asText())
    }

    private fun intent(expiry: Instant) =
        Notification.enqueue(
            "intent",
            "hotel",
            "task",
            "staff",
            "event",
            "TASK_AVAILABLE",
            "Task",
            "Preview",
            expiry,
            now,
        )

    private fun ttl(intent: Notification): String {
        val serialized = GsonFactory.getDefaultInstance().toString(transport.message(intent, device))
        return ObjectMapper().readTree(serialized)["android"]["ttl"].asText()
    }
}
