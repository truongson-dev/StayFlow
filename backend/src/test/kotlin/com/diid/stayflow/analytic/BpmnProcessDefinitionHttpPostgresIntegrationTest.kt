package com.diid.stayflow.analytic

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import java.nio.file.Files
import java.util.Base64

@SpringBootTest(
    properties = [
        "notification.push.enabled=false",
        "communication.voice.enabled=false",
    ],
)
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class BpmnProcessDefinitionHttpPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
    ) {
        companion object {
            private val mediaRoot = Files.createTempDirectory("analytic-http-media-")

            @JvmStatic @DynamicPropertySource
            fun properties(r: DynamicPropertyRegistry) {
                r.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                r.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                r.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                // One more Spring context in the suite; keep it from adding a full pool to the shared test database.
                r.add("spring.datasource.hikari.maximum-pool-size") { "2" }
                r.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                r.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                r.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                r.add("reservation.guest-app-url") { "https://guest.example.test/stay" }
                r.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                r.add("task.media.root") { mediaRoot.toString() }
            }
        }

        private val base = "/internal/analytic/bpmn-processes"

        @BeforeEach @AfterEach
        fun removeTestVersion() {
            jdbc.update("delete from bpmn_processes where id='Process_GuestServiceRequest' and version=2")
        }

        private fun call(
            request: MockHttpServletRequestBuilder,
            expected: Int,
        ): JsonNode {
            val response = mvc.perform(request).andReturn().response
            assertEquals(expected, response.status, response.contentAsString)
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        @Test fun `DiFlow reads any published definition without a token`() {
            val seeded =
                jdbc.queryForMap(
                    "select name, bpmn_file::text xml from bpmn_processes where id='Process_GuestServiceRequest' and version=1",
                )
            val active = call(get("$base/Process_GuestServiceRequest/versions/1"), 200)
            assertEquals(
                setOf("process_id", "process_version", "name", "description", "bpmn_xml"),
                active.fieldNames().asSequence().toSet(),
            )
            assertEquals("Process_GuestServiceRequest", active["process_id"].asText())
            assertEquals(1, active["process_version"].asInt())
            assertTrue(active["process_version"].isInt)
            assertEquals(seeded["name"], active["name"].asText())
            assertEquals(seeded["xml"], active["bpmn_xml"].asText())

            jdbc.update(
                "insert into bpmn_processes(id,version,bpmn_file,name,description,is_active,created_at,updated_at) " +
                    "values('Process_GuestServiceRequest',2,'<definitions><process " +
                    "id=\"Process_GuestServiceRequest\"/></definitions>','Version two',null,false,now()," +
                    "now())",
            )
            val inactive = call(get("$base/Process_GuestServiceRequest/versions/2"), 200)
            assertTrue(inactive.has("description"))
            assertTrue(inactive["description"].isNull)
            assertEquals("<definitions><process id=\"Process_GuestServiceRequest\"/></definitions>", inactive["bpmn_xml"].asText())
        }

        @Test fun `missing or malformed versions fail and other analytic routes still require a token`() {
            assertEquals("ANALYTIC_NOT_FOUND", call(get("$base/Process_GuestServiceRequest/versions/99"), 404)["code"].asText())
            call(get("$base/Process_Unknown/versions/1"), 404)
            assertEquals("ANALYTIC_INVALID_INPUT", call(get("$base/Process_GuestServiceRequest/versions/0"), 400)["code"].asText())
            assertEquals("ANALYTIC_INVALID_INPUT", call(get("$base/Process_GuestServiceRequest/versions/abc"), 400)["code"].asText())
            // Only GET is opened on the internal prefix.
            call(post("$base/Process_GuestServiceRequest/versions/1"), 401)
            call(post("/api/analytic/accommodations/hotel/guest-service-requests"), 401)
        }
    }
