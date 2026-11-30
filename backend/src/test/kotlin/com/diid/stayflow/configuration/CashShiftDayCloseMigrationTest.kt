package com.diid.stayflow.configuration

import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.util.UUID

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("migration")
class CashShiftDayCloseMigrationTest {
    @Test fun `stored cash shift modes gain the 06 00 business day close and one already chosen is kept`() {
        val schema = "cash_shift_day_close_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val jdbc = JdbcTemplate(source)

        fun migrate(target: String) =
            Flyway
                .configure()
                .dataSource(source)
                .schemas(schema)
                .defaultSchema(schema)
                .target(target)
                .load()
                .migrate()

        fun values() =
            jdbc
                .queryForList(
                    "select accommodation_id, value::text v from business_policies where key = 'finance.cash_shift_mode' order by 1",
                ).associate { it["accommodation_id"] to it["v"] }
        try {
            migrate("0.1.1")
            jdbc.execute(
                "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) " +
                    "values('o','o@test','hash','Owner',now(),now())",
            )
            for (hotel in listOf("a", "b", "c")) {
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                        "values(?,'o','Hotel',?,'hotel','active',now(),now())",
                    hotel,
                    hotel.uppercase(),
                )
            }
            val insert =
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values(?,?,?,cast(? as jsonb),now(),now())"
            jdbc.update(insert, "p-a", "a", "finance.cash_shift_mode", """{"mode":"HANDOVER"}""")
            jdbc.update(insert, "p-b", "b", "finance.cash_shift_mode", """{"mode":"DAILY","businessDayClosesAt":"04:30"}""")
            jdbc.update(insert, "p-c", "c", "tax.vat", """{"enabled":true,"percent":8}""")
            migrate("0.1.2")
            val upgraded =
                mapOf(
                    "a" to """{"mode": "HANDOVER", "businessDayClosesAt": "06:00"}""",
                    "b" to """{"mode": "DAILY", "businessDayClosesAt": "04:30"}""",
                )
            assertEquals(upgraded, values())
            assertEquals(
                """{"enabled": true, "percent": 8}""",
                jdbc.queryForObject("select value::text from business_policies where id = 'p-c'", String::class.java),
            )
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }
}
