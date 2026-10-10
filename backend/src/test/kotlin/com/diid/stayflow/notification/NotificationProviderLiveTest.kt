package com.diid.stayflow.notification

import com.google.auth.oauth2.GoogleCredentials
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.AndroidConfig
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.Message
import com.google.firebase.messaging.Notification
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import java.io.ByteArrayInputStream
import java.util.UUID

/** Explicit opt-in: validates the real FCM service; validateOnly=true cannot deliver to a device/topic. */
@EnabledIfEnvironmentVariable(named = "COMMUNICATION_PROVIDER_LIVE", matches = "true")
@org.junit.jupiter.api.Tag("live")
class NotificationProviderLiveTest {
    @Test fun `configured service account authorizes a HIGH Android validation-only message`() {
        val json = requireNotNull(System.getenv("FCM_CREDENTIALS_JSON"))
        val credentials = ByteArrayInputStream(json.toByteArray(Charsets.UTF_8)).use { GoogleCredentials.fromStream(it) }
        val app =
            FirebaseApp.initializeApp(
                FirebaseOptions
                    .builder()
                    .setCredentials(credentials)
                    .setConnectTimeout(5000)
                    .setReadTimeout(10000)
                    .build(),
                "runtime-validation-" + UUID.randomUUID(),
            )
        try {
            val message =
                Message
                    .builder()
                    .setTopic("codex-validation-no-delivery")
                    .putData("eventId", "validation-only")
                    .setNotification(
                        Notification
                            .builder()
                            .setTitle("Configuration validation")
                            .setBody("Validation only; never delivered")
                            .build(),
                    ).setAndroidConfig(AndroidConfig.builder().setPriority(AndroidConfig.Priority.HIGH).build())
                    .build()
            assertTrue(FirebaseMessaging.getInstance(app).send(message, true).isNotBlank())
        } finally {
            app.delete()
        }
    }
}
