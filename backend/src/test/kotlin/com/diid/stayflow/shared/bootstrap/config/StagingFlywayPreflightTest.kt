package com.diid.stayflow.shared.bootstrap.config

import org.flywaydb.core.Flyway
import org.flywaydb.core.api.FlywayException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.junit.jupiter.api.io.TempDir
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.nio.file.Files
import java.nio.file.Path
import java.util.Properties
import java.util.UUID

/** Real PostgreSQL proves the preflight neither applies pending SQL nor repairs applied history. */
@Tag("integration")
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
class StagingFlywayPreflightTest {
    @TempDir lateinit var migrations: Path

    @Test fun `unchanged and pending migrations validate without changing history or data`() =
        withDatabase { source, jdbc ->
            migrate(source)
            val history = jdbc.queryForList("select * from flyway_schema_history")
            Files.writeString(migrations.resolve("V2__pending.sql"), "insert into proof values (2)")
            assertTrue(StagingFlywayPreflight.validate(source, location()).validationSuccessful)
            assertEquals(history, jdbc.queryForList("select * from flyway_schema_history"))
            assertEquals(listOf(1), jdbc.queryForList("select id from proof", Int::class.java))
        }

    @Test fun `an edited applied migration fails and never repairs its checksum`() =
        withDatabase { source, jdbc ->
            migrate(source)
            val history = jdbc.queryForList("select * from flyway_schema_history")
            Files.writeString(migrations.resolve("V1__initial.sql"), "create table proof (id bigint); insert into proof values (99)")
            val result = StagingFlywayPreflight.validate(source, location())
            assertFalse(result.validationSuccessful)
            assertEquals(
                "CHECKSUM_MISMATCH",
                result.invalidMigrations
                    .single()
                    .errorDetails.errorCode
                    .toString(),
            )
            assertEquals(history, jdbc.queryForList("select * from flyway_schema_history"))
            assertEquals(listOf(1), jdbc.queryForList("select id from proof", Int::class.java))
        }

    @Test fun `an applied migration missing from the candidate fails`() =
        withDatabase { source, jdbc ->
            migrate(source)
            Files.writeString(migrations.resolve("V2__later.sql"), "insert into proof values (2)")
            Flyway
                .configure()
                .dataSource(source)
                .locations(location())
                .load()
                .migrate()
            val history = jdbc.queryForList("select * from flyway_schema_history")
            Files.delete(migrations.resolve("V2__later.sql"))
            assertFalse(StagingFlywayPreflight.validate(source, location()).validationSuccessful)
            assertEquals(history, jdbc.queryForList("select * from flyway_schema_history"))
        }

    @Test fun `validation connections reject writes even from a Flyway callback`() =
        withDatabase { source, jdbc ->
            migrate(source)
            Files.writeString(migrations.resolve("beforeValidate.sql"), "create table forbidden_write (id int)")
            assertThrows(FlywayException::class.java) { StagingFlywayPreflight.validate(source, location()) }
            assertFalse(jdbc.queryForObject("select to_regclass('forbidden_write') is not null", Boolean::class.java)!!)
        }

    @Test fun `an empty schema validates without creating Flyway history`() =
        withDatabase { source, jdbc ->
            Files.writeString(migrations.resolve("V1__initial.sql"), "create table proof (id int)")
            assertTrue(StagingFlywayPreflight.validate(source, location()).validationSuccessful)
            assertFalse(jdbc.queryForObject("select to_regclass('flyway_schema_history') is not null", Boolean::class.java)!!)
        }

    private fun migrate(source: DriverManagerDataSource) {
        Files.writeString(migrations.resolve("V1__initial.sql"), "create table proof (id int); insert into proof values (1)")
        Flyway
            .configure()
            .dataSource(source)
            .locations(location())
            .load()
            .migrate()
    }

    private fun location() = "filesystem:$migrations"

    private fun withDatabase(run: (DriverManagerDataSource, JdbcTemplate) -> Unit) {
        val source =
            DriverManagerDataSource(
                System.getenv("AUTH_TEST_DATABASE_URL"),
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val schema = "staging_preflight_${UUID.randomUUID().toString().replace("-", "")}"
        val admin = JdbcTemplate(source)
        admin.execute("create schema $schema")
        try {
            source.setConnectionProperties(Properties().apply { setProperty("currentSchema", schema) })
            run(source, JdbcTemplate(source))
        } finally {
            admin.execute("drop schema $schema cascade")
        }
    }
}
