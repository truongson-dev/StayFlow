package com.diid.stayflow.configuration

import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.application.command.PublishAppReleaseCommand
import com.diid.stayflow.configuration.application.command.SaveAppUpdatePolicyCommand
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.service.AppUpdatePolicyService
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.exception.conflict
import com.diid.stayflow.configuration.domain.model.AppUpdatePolicy
import com.diid.stayflow.configuration.domain.model.ClientPlatform
import com.diid.stayflow.configuration.domain.port.outbound.AppUpdatePolicies
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class AppUpdatePolicyTest {
    private val now = Instant.parse("2026-10-27T00:00:00Z")
    private val records = mutableMapOf<ClientPlatform, AppUpdatePolicy>()
    private val history = mutableListOf<Pair<AppUpdatePolicy, String>>()
    private val repository =
        object : AppUpdatePolicies {
            override fun find(platform: ClientPlatform) = records[platform]

            override fun save(
                policy: AppUpdatePolicy,
                expectedRevision: Long,
                actorId: String,
            ) {
                if ((records[policy.platform]?.revision ?: 0) != expectedRevision) conflict("Stale revision")
                records[policy.platform] = policy
                history.add(policy to actorId)
            }
        }
    private val work =
        object : ConfigurationUnitOfWork {
            override fun <T> execute(block: () -> T) = block()
        }
    private val service = AppUpdatePolicyService(repository, work, Clock.fixed(now, ZoneOffset.UTC), TOKEN)

    private fun release(
        build: String = "3294",
        url: String? = null,
        token: String? = TOKEN,
        platform: String = "ANDROID",
    ) = PublishAppReleaseCommand(token, platform, "0.1.12", build, url)

    private fun command(
        type: String = "ADMIN",
        revision: Long = 0,
        published: Boolean = true,
    ) = SaveAppUpdatePolicyCommand(ConfigurationActor(type, "actor", null), "IOS", "0.1.11", "15", "Release notes", published, revision)

    @Test fun `only Admin can inspect or publish platform policy`() {
        for (type in listOf("OWNER", "STAFF", "AGENCY", "GUEST")) {
            assertThrows(ConfigurationFailure::class.java) { service.save(command(type)) }
            assertThrows(ConfigurationFailure::class.java) { service.list(ConfigurationActor(type, "actor", null)) }
        }
        assertTrue(records.isEmpty())
    }

    @Test fun `public reads exclude drafts and withdrawn policies`() {
        assertNull(service.published("IOS"))
        service.save(command(published = false))
        assertNull(service.published("IOS"))
        val published = service.save(command(revision = 1))
        assertEquals("https://apps.apple.com/vn/app/stayflow/id6819527962", published.storeUrl)
        assertEquals(2L, published.revision)
        assertNotNull(service.published("IOS"))
        service.save(command(revision = 2, published = false))
        assertNull(service.published("IOS"))
        assertEquals(3, history.size)
    }

    @Test fun `stale editor cannot republish withdrawn notice`() {
        service.save(command())
        service.save(command(revision = 1, published = false))
        assertThrows(ConfigurationFailure::class.java) { service.save(command(revision = 1)) }
        assertNull(service.published("IOS"))
    }

    @Test fun `invalid identities versions payloads and revision overflow are rejected`() {
        for (version in listOf("", "latest", "1.0", "1.2.3<script>", "1234567.1.1")) {
            assertThrows(ConfigurationFailure::class.java) { service.save(command().copy(version = version)) }
        }
        assertThrows(ConfigurationFailure::class.java) { service.save(command().copy(build = "https://evil.test")) }
        assertThrows(ConfigurationFailure::class.java) { service.save(command().copy(notes = "x".repeat(501))) }
        assertThrows(ConfigurationFailure::class.java) { service.save(command().copy(platform = "UNKNOWN")) }
        assertThrows(ConfigurationFailure::class.java) { service.save(command(revision = Long.MAX_VALUE)) }
        assertTrue(history.isEmpty())
    }

    @Test fun `pipeline publication requires the configured token and is disabled when none is configured`() {
        for (token in listOf(null, "", "wrong-token", TOKEN.dropLast(1), "$TOKEN ")) {
            val failure = assertThrows(ConfigurationFailure::class.java) { service.publishRelease(release(token = token)) }
            assertEquals("APP_RELEASE_PUBLISH_UNAUTHENTICATED", failure.code)
        }
        val disabled = AppUpdatePolicyService(repository, work, Clock.fixed(now, ZoneOffset.UTC), " ")
        for (token in listOf(null, "", " ", TOKEN)) {
            val failure = assertThrows(ConfigurationFailure::class.java) { disabled.publishRelease(release(token = token)) }
            assertEquals("APP_RELEASE_PUBLISH_DISABLED", failure.code)
        }
        assertTrue(history.isEmpty())
    }

    @Test fun `a shipped build is published once with its destination and audited as the pipeline`() {
        val published = service.publishRelease(release())
        assertEquals("3294", published.build)
        assertEquals("https://play.google.com/store/apps/details?id=com.diid.stayflow", published.storeUrl)
        assertTrue(published.published)
        assertEquals(published, service.publishRelease(release()))
        assertEquals(listOf("release-pipeline"), history.map { it.second })
        assertEquals("3294", service.published("ANDROID")!!.build)
        val next = service.publishRelease(release(build = "3300", url = "https://play.google.com/apps/internaltest/4700000000000000000"))
        assertEquals(2L, next.revision)
        assertEquals("https://play.google.com/apps/internaltest/4700000000000000000", service.published("ANDROID")!!.storeUrl)
        assertEquals(2, history.size)
    }

    @Test fun `a rerun keeps the Administrator's notes and withdrawal while a new build starts clean`() {
        service.publishRelease(release())
        service.save(
            SaveAppUpdatePolicyCommand(ConfigurationActor("ADMIN", "actor", null), "ANDROID", "0.1.12", "3294", "Sửa lỗi", false, 1),
        )
        val rerun = service.publishRelease(release())
        assertEquals("Sửa lỗi", rerun.notes)
        assertNull(service.published("ANDROID"))
        assertNull(records[ClientPlatform.ANDROID]!!.actionUrl)
        val next = service.publishRelease(release(build = "3300"))
        assertEquals("", next.notes)
        assertTrue(next.published)
        assertEquals(3, history.size)
    }

    @Test fun `pipeline destinations and builds are validated per platform`() {
        val invalid =
            listOf(
                release(url = "http://play.google.com/store/apps/details?id=com.diid.stayflow"),
                release(url = "javascript:alert(1)"),
                release(url = "https://user:pass@example.test/a"),
                release(url = "itms-beta://beta.itunes.apple.com/v1/app/6819527962"),
                release(url = "https:///missing-host"),
                release(build = "12a"),
                release(build = "1.2.3.4.5"),
                release(build = "https://evil.test"),
                release(platform = "CONSOLE", url = "https://console.example.test/"),
                release(platform = "UNKNOWN"),
            )
        for (command in invalid) assertThrows(ConfigurationFailure::class.java) { service.publishRelease(command) }
        assertTrue(history.isEmpty())
        val ios =
            service.publishRelease(
                release(platform = "IOS", build = "12.3294", url = "itms-beta://beta.itunes.apple.com/v1/app/6819527962"),
            )
        assertEquals("itms-beta://beta.itunes.apple.com/v1/app/6819527962", ios.storeUrl)
        val extension =
            service.publishRelease(
                release(
                    platform = "EXTENSION",
                    build = "0.1.12.3294",
                    url = "https://staging.example.test:14000/downloads/stayflow-extension-v0.1.12-rc.4.zip",
                ),
            )
        assertEquals("0.1.12.3294", extension.build)
    }

    private companion object {
        const val TOKEN = "release-token-for-tests-0123456789"
    }
}
