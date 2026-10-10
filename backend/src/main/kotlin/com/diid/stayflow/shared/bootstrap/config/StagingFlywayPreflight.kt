package com.diid.stayflow.shared.bootstrap.config

import org.flywaydb.core.Flyway
import org.springframework.jdbc.datasource.DriverManagerDataSource
import javax.sql.DataSource
import kotlin.system.exitProcess

/** Standalone staging tool: reads the candidate JAR's migrations without starting Spring or any application writer. */
object StagingFlywayPreflight {
    @JvmStatic fun main(args: Array<String>) {
        check(System.getenv(DevelopmentClockGuard.DEPLOYMENT) == "staging") { "Flyway preflight requires staging" }
        check(args.isEmpty()) { "Flyway preflight takes no arguments" }
        try {
            val source =
                DriverManagerDataSource(
                    required("SPRING_DATASOURCE_URL"),
                    required("SPRING_DATASOURCE_USERNAME"),
                    required("SPRING_DATASOURCE_PASSWORD"),
                )
            val result = validate(source, "classpath:db/migration")
            if (!result.validationSuccessful) {
                // Report only migration versions/error codes, never datasource settings or SQL/provider secrets.
                result.invalidMigrations.forEach {
                    System.err.println("Flyway migration ${it.version}: ${it.errorDetails.errorCode}")
                }
                System.err.println("Flyway validation failed; applied migrations are frozen. Never repair checksums.")
                exitProcess(1)
            }
            println("Flyway preflight passed (read-only)")
        } catch (failure: Exception) {
            System.err.println("Flyway preflight failed (${failure.javaClass.simpleName}); check DB connectivity/configuration privately.")
            exitProcess(1)
        }
    }

    internal fun validate(
        source: DataSource,
        location: String,
    ) = configuration()
        .dataSource(source)
        .locations(location)
        .load()
        .validateWithResult()

    private fun configuration() =
        Flyway
            .configure()
            .loggers()
            .locations("classpath:db/migration")
            // New migrations are allowed; missing, edited or failed applied migrations are not.
            .ignoreMigrationPatterns("*:pending")
            .validateMigrationNaming(true)
            .cleanDisabled(true)
            .connectRetries(0)
            .initSql("SET default_transaction_read_only = on; SET statement_timeout = '30s'")

    private fun required(key: String) = System.getenv(key)?.takeIf { it.isNotBlank() } ?: error("Missing $key")
}
