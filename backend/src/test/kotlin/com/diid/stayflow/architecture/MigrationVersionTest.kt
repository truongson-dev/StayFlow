package com.diid.stayflow.architecture

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import javax.xml.parsers.DocumentBuilderFactory
import kotlin.io.path.listDirectoryEntries
import kotlin.io.path.name

/**
 * Published migrations are immutable. Schema history is independent of later application releases.
 */
@org.junit.jupiter.api.Tag("migration")
class MigrationVersionTest {
    private val resources: Path = Path.of("src/main/resources/db")
    private val filePattern = Regex("""^V(\d+(?:_\d+)*)__[A-Za-z0-9_]+\.sql$""")

    /** `app.version` comes from Surefire (`${project.version}`); `pom.xml` is the fallback for IDE runs. */
    private fun applicationVersion(): String {
        val raw = System.getProperty("app.version")?.takeIf { it.isNotBlank() && !it.startsWith("$") } ?: pomVersion()
        return raw.removeSuffix("-SNAPSHOT")
    }

    private fun pomVersion(): String {
        val pom = Path.of("pom.xml")
        assertTrue(Files.isRegularFile(pom), "pom.xml must be readable from the backend module root")
        val document = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(pom.toFile())
        val root = document.documentElement
        var index = 0
        while (index < root.childNodes.length) {
            val node = root.childNodes.item(index++)
            if (node.nodeName == "version") return node.textContent.trim()
        }
        error("pom.xml has no project version")
    }

    private fun expectedPrefix(): String {
        val version = applicationVersion()
        assertTrue(Regex("""^\d+(\.\d+)*$""").matches(version), "application version without -SNAPSHOT must be numeric, was '$version'")
        return "V" + version.replace('.', '_') + "__"
    }

    private fun sqlFiles(directory: String): List<Path> =
        resources
            .resolve(directory)
            .listDirectoryEntries()
            .filter {
                it.name.endsWith(".sql")
            }.sortedBy { it.name }

    @Test fun `migration chain has unique versions and includes the production baseline and required upgrade`() {
        val migrations = sqlFiles("migration")
        assertTrue(migrations.size >= 2, "Keep the production baseline and its incremental upgrades")
        val versions =
            migrations.map { file ->
                val match = filePattern.matchEntire(file.name)
                assertTrue(match != null, "Invalid migration name: ${file.name}")
                assertEquals(3, match!!.groupValues[1].split('_').size, "Keep one migration per major.minor.patch: ${file.name}")
                org.flywaydb.core.api.MigrationVersion
                    .fromVersion(match.groupValues[1])
            }
        assertEquals(versions.size, versions.toSet().size, "Flyway versions must be unique")
        assertEquals(
            org.flywaydb.core.api.MigrationVersion
                .fromVersion("0.0.0"),
            versions.minOrNull(),
        )
        assertTrue(
            versions.contains(
                org.flywaydb.core.api.MigrationVersion
                    .fromVersion("0.1.0"),
            ),
        )
        val seeds = sqlFiles("seeds")
        assertTrue(seeds.isNotEmpty())
        seeds.forEach { assertTrue(filePattern.matches(it.name) && it.name.startsWith(expectedPrefix())) }
    }

    @Test fun `released v0_1_9 migration bytes remain immutable`() {
        // Verified against tag v0.1.9 (24cd1867); verification scopes begin at V0_1_10.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_9__pms_financial_replay_and_stocktake.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("58738dd69b9146a1491a518fb8f6acf997c6d39635cd2a26faf986a0d7108fcc", sha256)
    }

    @Test fun `released v0_1_10 migration bytes remain immutable`() {
        // Verified against published tag v0.1.10; subsequent schema changes belong to V0_1_11.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_10__owner_communication_and_verification_scopes.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("38d126fba765692e95fb390af1c91661eb4c8f637c98d7e341413bb4cb26451d", sha256)
    }

    @Test fun `released v0_1_11 migration bytes remain immutable`() {
        // Verified against production tag v0.1.11-prod.1; subsequent schema changes belong to V0_1_12.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_11__agency_workspace_and_subscriptions.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("29cf1c4ab4a5d7e7d2b0ad9771f8c888447d86fe3e5d17462f46a0c036731db9", sha256)
    }

    @Test fun `released v0_1_12 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_12__subscription_capacity_quantities.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("0c90ab4811099144b83e3d3871a0e9bcc13fc335b1b93b6d444eeb711a37fd23", sha256)
    }

    @Test fun `released v0_1_13 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_13__subscription_expiry_lock_notice.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("87342463407f7c3844f4c7c513de66786e47d7692d3d9f8db35ee87e4691be09", sha256)
    }

    @Test fun `released v0_1_14 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_14__debt_contact.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("b0470078183d8e0bfe095cb20251bc8e4742fcc8392b236eb5604daad1d2c7b1", sha256)
    }

    @Test fun `released v0_1_15 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_15__folio_money_foundation.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("10c027d2194bbae8e2bd9e5bd6b5ed8f88c2a308e1281204be86e4067e6bfe52", sha256)
    }

    @Test fun `released v0_1_16 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_16__folio_stays_and_modes.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("b6836235948860ff3f43ecd9298ce986dfcdf3bfef86d82e23aa1fd7587c4863", sha256)
    }

    @Test fun `released v0_1_17 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_17__let_receptionists_transfer_receivables.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("90483df93d2b0a2b89c730b713825930bc187cf8a05068a43f8cb5ee614677b6", sha256)
    }

    @Test fun `released v0_1_18 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_18__closed_booking_receivables.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("80159d5734d9753a2f89c1cb48ab3dcb74bd317155fe9d16d43a882c4314bdd3", sha256)
    }

    @Test fun `released v0_1_19 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_19__queue_guests_of_closed_bookings.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("999c042e3aa682d6a39e4f8dec926e354f40934578fa3d7af24d6637e8cf1fe4", sha256)
    }

    @Test fun `released v0_1_20 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_20__guest_anonymisation_marker.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("9f81537135b540d98a92e10b02bfb82cc089f2f9bcca3b66b54878a2776c9169", sha256)
    }

    @Test fun `released v0_1_21 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_21__stock_receipt_payment.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("a2e687bf15a920d6337dc70fe225a611a81e08299195426c05aedc275cb98ea7", sha256)
    }

    @Test fun `released v0_1_22 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_22__owner_manager_analytics.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("89b6ce48aa1aeedc6a79dcd20874ef1e7d66f89d961f6b45e5be3e3e051c7e0a", sha256)
    }

    @Test fun `released v0_1_23 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_23__external_pms_mode_without_profiles.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("76c145c7b29dd34faa14c6dd861c84572fb4c09f6a68684489994fb846f85981", sha256)
    }

    @Test fun `released v0_1_24 migration bytes remain immutable`() {
        // Verified against production tag v0.1.12-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_24__app_release_publication.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("5fa687637d2374889ce209da7935147010f574e478f554a825edd18ce6ab58fd", sha256)
    }

    @Test fun `released v0_1_25 migration bytes remain immutable`() {
        // Verified against production tag v0.1.13-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_25__chatbot_conversation_pin.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("c9ae61679506b118b5ade1fbb43859d11346c38becf23bdfb4289eb2db829f0a", sha256)
    }

    @Test fun `released v0_1_26 migration bytes remain immutable`() {
        // Verified against production tag v0.1.13-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_26__chatbot_request_cancel.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("49a8d376dd3d6a1e3ccf3481c9e82b737c4736e6235d64b0b2d09084b18c86de", sha256)
    }

    @Test fun `released v0_1_27 migration bytes remain immutable`() {
        // Verified against production tag v0.1.13-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_27__cash_entries_created_at_index.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("425683d29cd4a5b6355582d3e3326469a9a1bd6016d3108fad1c0c33aa18ca79", sha256)
    }

    @Test fun `released v0_1_29 migration bytes remain immutable`() {
        // Verified against production tag v0.1.13-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_29__checkout_inspection_choice.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("da9cf9e0a9474599910d7cf6def7dc075548d2963ed4ca69575705e22a3f99b7", sha256)
    }

    @Test fun `released v0_1_30 migration bytes remain immutable`() {
        // Verified against production tag v0.1.13-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_30__pms_navigation_shared_screen_graph.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("6cc297a213f92543e96473578a4815a317ba8aaa8e476845b2897bb24581f6a0", sha256)
    }

    @Test fun `released v0_1_31 migration bytes remain immutable`() {
        // Verified against production tag v0.1.13-prod.1; subsequent schema changes use a new file.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_31__pms_sync_status.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("9dcf3e0f582dc0dd24b8c7da433a15f7f1c7758ec546a2e9f5af35b92b10a5da", sha256)
    }

    @Test fun `production v0_0_0 migration bytes remain immutable`() {
        // Verified against the running production JAR and its Flyway checksum -1362809792 on 2026-09-29.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_0_0__create_schema_and_seed_reference_data.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("097ac846d447f5a0fabb64a975b9620a6b109d14e96396075045784be0be406a", sha256)
    }

    @Test fun `released v0_1_5 migration bytes remain immutable`() {
        // Verified against the published v0.1.5 tag; new schema changes belong to 0.1.6.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_5__separate_persistent_login_from_work_shifts.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("f250769a68df53082333e8efd324d6a8b0875fa4772192e3a3a19b5f48574e84", sha256)
    }

    @Test fun `released v0_1_6 migration bytes remain immutable`() {
        // Verified against the published v0.1.6 tag and the recorded production artifact.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_6__integrated_release_updates.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("93e9d8db8dd552e7956dfbe571fb10eedbc44e6409621e2aefb93f4712aca3af", sha256)
    }

    @Test fun `released v0_1_7 migration bytes remain immutable`() {
        // Verified against the published v0.1.7 tag; new schema changes belong to 0.1.8.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_7__checkout_guest_conversations.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("e98c8502ec64a296e47818e82ebf12127b466ff474c2380d318200b483ef0b8a", sha256)
    }

    @Test fun `released v0_1_8 migration bytes remain immutable`() {
        // Verified against the published v0.1.8 tag; new schema changes belong to 0.1.9.
        val bytes = Files.readAllBytes(resources.resolve("migration/V0_1_8__booking_on_behalf.sql"))
        val sha256 = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("d02a6705a56503971c5951423464b86dfa4db024ea793fef911b3f0e5280a313", sha256)
    }

    @Test fun `resolved application version is numeric`() {
        assertEquals(applicationVersion(), pomVersion().removeSuffix("-SNAPSHOT"), "Surefire app.version must match pom.xml")
    }
}
