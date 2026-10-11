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
class BookingHoldNoShowMigrationTest {
    @Test fun `stored booking holds lose noShowAfterHours and other policies are left alone`() {
        val schema = "booking_hold_no_show_" + UUID.randomUUID().toString().replace("-", "")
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

        fun value(id: String) = jdbc.queryForObject("select value::text from business_policies where id = ?", String::class.java, id)
        try {
            migrate("0.1.1")
            jdbc.execute(
                "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) " +
                    "values('o','o@test','hash','Owner',now(),now())",
            )
            for (hotel in listOf("a", "b")) {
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
            jdbc.update(insert, "p-a", "a", "booking.hold", """{"holdMinutes":45,"noShowAfterHours":12}""")
            jdbc.update(insert, "p-b", "b", "booking.hold", """{"holdMinutes":20}""")
            jdbc.update(insert, "p-n", "a", "booking.no_show", """{"charge":"FIRST_NIGHT","noShowAfterHours":1}""")
            migrate("0.1.2")
            assertEquals("""{"holdMinutes": 45}""", value("p-a"))
            assertEquals("""{"holdMinutes": 20}""", value("p-b"))
            assertEquals("""{"charge": "FIRST_NIGHT", "noShowAfterHours": 1}""", value("p-n"))
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }
}
