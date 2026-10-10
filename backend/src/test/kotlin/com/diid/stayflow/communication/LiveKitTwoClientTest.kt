package com.diid.stayflow.communication
import com.diid.stayflow.communication.adapter.outbound.voice.LiveKitVoiceMedia
import com.diid.stayflow.communication.domain.model.VoiceSession
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import java.time.Clock
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Optional provider acceptance using installed browser tools and a disposable loopback LiveKit. */
@EnabledIfEnvironmentVariable(named = "COMMUNICATION_LIVEKIT_BROWSER", matches = "true")
@org.junit.jupiter.api.Tag("live")
class LiveKitTwoClientTest {
    @Test fun `two browser clients receive simultaneous real audio and mute independently using production join tokens`() {
        val envFile = System.getenv("TASKCOMM_LIVEKIT_ENV") ?: "/tmp/taskcomm-livekit-isolated.env"
        val values =
            Files.readAllLines(Path.of(envFile)).filter { it.contains('=') && !it.startsWith('#') }.associate {
                it.substringBefore('=') to
                    it.substringAfter('=').trim()
            }
        val clock = Clock.systemUTC()
        val json = jacksonObjectMapper().findAndRegisterModules()
        val media =
            LiveKitVoiceMedia(
                values.getValue("LIVEKIT_URL"),
                values.getValue("LIVEKIT_API_KEY"),
                values.getValue("LIVEKIT_API_SECRET"),
                json,
                clock,
            )
        val channel = "verification-" + UUID.randomUUID()
        val now = clock.instant()
        val participants =
            (1..2).map {
                val id =
                    "synthetic-" + UUID.randomUUID()
                media.issue(VoiceSession.join(id, "test", channel, "staff-" + it, now, id, now.plusSeconds(120)))
            }
        val fixture =
            Files.createTempFile(
                "taskcomm-voice-fixture-",
                ".json",
                PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")),
            )
        try {
            Files.writeString(
                fixture,
                json.writeValueAsString(
                    mapOf(
                        "serverUrl" to participants[0].serverUrl,
                        "roomName" to participants[0].roomName,
                        "participants" to participants,
                    ),
                ),
            )
            val log = Files.createTempFile("taskcomm-voice-browser-", ".log")
            val builder =
                ProcessBuilder(
                    "node",
                    "scripts/verify-livekit-two-clients.cjs",
                ).redirectErrorStream(true).redirectOutput(log.toFile())
            builder.environment()["TASKCOMM_LIVEKIT_ENV"] = envFile
            builder.environment()["TASKCOMM_VOICE_FIXTURE"] = fixture.toString()
            val process = builder.start()
            if (!process.waitFor(90, TimeUnit.SECONDS)) {
                process.destroyForcibly()
                fail<Unit>("Two-client voice acceptance timed out")
            }
            assertEquals(0, process.exitValue(), Files.readString(log))
            val result = json.readTree(Files.readString(Path.of("/tmp/taskcomm-livekit-two-clients-result.json")))
            assertTrue(result["simultaneousAudio"].asBoolean())
            assertTrue(result["releaseMutedRemotely"].asBoolean())
            assertTrue(result["otherSpeakerContinued"].asBoolean())
            assertTrue(result["pressResumedAudio"].asBoolean())
        } finally {
            Files.deleteIfExists(fixture)
        }
    }
}
