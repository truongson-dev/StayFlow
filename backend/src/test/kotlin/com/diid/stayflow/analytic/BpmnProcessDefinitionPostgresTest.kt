package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcBpmnProcessRepository
import com.diid.stayflow.analytic.application.query.ReadBpmnProcessDefinitionQuery
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.result.BpmnProcessDefinitionResult
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ReadBpmnProcessDefinitionService
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class BpmnProcessDefinitionPostgresTest {
    private lateinit var jdbc: JdbcTemplate
    private lateinit var read: ReadBpmnProcessDefinitionService

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val scoped =
            url + (if (url.contains('?')) "&" else "?") + "currentSchema=analytic_definition_test"
        val source =
            DriverManagerDataSource(scoped, System.getenv("AUTH_TEST_DATABASE_USERNAME"), System.getenv("AUTH_TEST_DATABASE_PASSWORD"))
        Flyway
            .configure()
            .dataSource(source)
            .schemas("analytic_definition_test")
            .defaultSchema("analytic_definition_test")
            .load()
            .migrate()
        jdbc = JdbcTemplate(source)
        jdbc.execute("truncate diflow_event_retries, diflow_outbox")
        jdbc.update("delete from bpmn_processes where not (id='Process_GuestServiceRequest' and version=1)")
        jdbc.update("update bpmn_processes set is_active=true")
        read = ReadBpmnProcessDefinitionService(JdbcBpmnProcessRepository(jdbc), AnalyticBoundary())
    }

    private fun failure(
        processId: String,
        version: Int,
    ) = assertThrows(AnalyticOperationException::class.java) { read.execute(ReadBpmnProcessDefinitionQuery(processId, version)) }.kind

    @Test fun `the active version returns the seeded definition verbatim`() {
        val seeded =
            jdbc.queryForMap(
                "select name, description, bpmn_file::text xml from bpmn_processes where id='Process_GuestServiceRequest' and version=1",
            )
        val definition = read.execute(ReadBpmnProcessDefinitionQuery("Process_GuestServiceRequest", 1))
        assertEquals(
            BpmnProcessDefinitionResult(
                "Process_GuestServiceRequest",
                1,
                seeded["name"] as String,
                seeded["description"] as String?,
                seeded["xml"] as String,
            ),
            definition,
        )
        assertTrue(definition.bpmnXml.contains("<bpmn:process id=\"Process_GuestServiceRequest\""))
        assertTrue(definition.bpmnXml.contains("<bpmn:sequenceFlow id=\"Flow_24\""))
    }

    @Test fun `inactive versions are still served and a missing one is not found`() {
        jdbc.update(
            "insert into bpmn_processes(id,version,bpmn_file,name,description,is_active,created_at,updated_at) " +
                "values('Process_GuestServiceRequest',2,'<definitions><process " +
                "id=\"Process_GuestServiceRequest\"/></definitions>','Version two',null,false,now()," +
                "now())",
        )
        assertEquals(
            BpmnProcessDefinitionResult(
                "Process_GuestServiceRequest",
                2,
                "Version two",
                null,
                "<definitions><process id=\"Process_GuestServiceRequest\"/></definitions>",
            ),
            read.execute(ReadBpmnProcessDefinitionQuery("Process_GuestServiceRequest", 2)),
        )
        jdbc.update("update bpmn_processes set is_active=false")
        assertEquals(1, read.execute(ReadBpmnProcessDefinitionQuery("Process_GuestServiceRequest", 1)).processVersion)
        assertEquals(AnalyticOperationFailureKind.NOT_FOUND, failure("Process_GuestServiceRequest", 3))
        assertEquals(AnalyticOperationFailureKind.NOT_FOUND, failure("Process_Unknown", 1))
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure("Process_GuestServiceRequest", 0))
    }
}
