package com.diid.stayflow.booking

import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.util.UUID

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("migration")
class ReservationCodeMigrationTest {
    @Test fun `upgrade preserves baseline reservation codes and stays and rejects invalid codes`() {
        val schema = "reservation_codes_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val jdbc = JdbcTemplate(source)

        fun config(target: String = "0.1.0") =
            Flyway
                .configure()
                .dataSource(source)
                .schemas(schema)
                .defaultSchema(schema)
                .target(target)
        try {
            assertEquals(1, config("0.0.0").load().migrate().migrationsExecuted)
            jdbc.execute(
                "insert into accommodation_owner(id,email,password_hash,name,created_at,updated_at) " +
                    "values('o','o@test','hash','Owner',now(),now())",
            )
            jdbc.execute(
                "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                    "values('h','o','Hotel','H','hotel','active',now(),now())",
            )
            jdbc.execute("insert into floors(id,accommodation_id,code,name,created_at,updated_at) values('f','h','F','Floor',now(),now())")
            jdbc.execute(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) " +
                    "values('s','h','READY','Ready',now(),now())",
            )
            jdbc.execute(
                "insert into room_types(id,accommodation_id,code,name,standard_adult," +
                    "standard_children,max_adult,max_children,created_at,updated_at) values('t','h','T'," +
                    "'Type',1,0,2,0,now(),now())",
            )
            jdbc.execute(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id," +
                    "created_at,updated_at) values('r','h','R','t','f','s',now(),now())",
            )
            jdbc.execute(
                "insert into reservations(id,room_id,accommodation_id,code,expires_at) values " +
                    "('old-id','r','h','OLD00001','2020-01-01Z'),('old-id-2','r','h','OLD00002'," +
                    "'2021-01-01Z')",
            )
            for (code in listOf("short", "lower001", "OLD00001")) {
                assertThrows(org.springframework.dao.DataIntegrityViolationException::class.java) {
                    jdbc.execute(
                        "insert into reservations(id,room_id,accommodation_id,code,expires_at) values ('bad','r','h','$code',now())",
                    )
                }
            }
            val before =
                jdbc.queryForList(
                    "select id,room_id,accommodation_id,code,starts_at,expires_at,occupancy_applied_at from reservations order by id",
                )
            assertEquals(1, config().load().migrate().migrationsExecuted)
            assertEquals(
                before,
                jdbc.queryForList(
                    "select id,room_id,accommodation_id,code,starts_at,expires_at,occupancy_applied_at from reservations order by id",
                ),
            )
            for (code in listOf("short", "lower001", "OLD00001")) {
                assertThrows(org.springframework.dao.DataIntegrityViolationException::class.java) {
                    jdbc.execute(
                        "insert into reservations(id,room_id,accommodation_id,code,expires_at) values ('bad','r','h','$code',now())",
                    )
                }
            }
            val codes = jdbc.queryForList("select code from reservations order by id", String::class.java)
            assertEquals(listOf("OLD00001", "OLD00002"), codes)
            assertTrue(codes.all { requireNotNull(it).matches(Regex("[A-Z0-9]{8}")) })
            assertEquals(listOf("h", "h"), jdbc.queryForList("select accommodation_id from reservations order by id", String::class.java))
            assertEquals("s", jdbc.queryForObject("select room_status_id from rooms where id='r'", String::class.java))
            assertEquals(0, config().load().migrate().migrationsExecuted)
            assertEquals(codes, jdbc.queryForList("select code from reservations order by id", String::class.java))
            assertEquals(
                listOf("0.0.0", "0.1.0"),
                jdbc.queryForList(
                    "select version from flyway_schema_history where version is not null and success order by installed_rank",
                    String::class.java,
                ),
            )
            config().load().validate()
        } finally {
            jdbc.execute("drop schema if exists $schema cascade")
        }
    }
}
