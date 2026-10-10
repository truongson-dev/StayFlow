package com.diid.stayflow.configuration

import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.result.HousekeepingConfigurationUnavailable
import com.diid.stayflow.configuration.application.service.ReadHousekeepingConfigurationService
import com.diid.stayflow.configuration.domain.model.BusinessPolicy
import com.diid.stayflow.configuration.domain.model.HousekeepingValue
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationSnapshot
import com.diid.stayflow.task.adapter.outbound.crosscontext.ConfigurationTaskHousekeepingAdapter
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Instant
import java.time.LocalTime

class HousekeepingConfigurationTest {
    private val repository = mock(ConfigurationRepository::class.java)
    private val work =
        object : ConfigurationUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val reader = ReadHousekeepingConfigurationService(work, repository)

    @Test fun `stored policy stays scoped and missing policy keeps opt-ins off`() {
        val value = HousekeepingValue(true, 3, LocalTime.of(9, 30), true)
        `when`(
            repository.snapshot("a"),
        ).thenReturn(ConfigurationSnapshot(listOf(BusinessPolicy.create("p", "a", value, Instant.EPOCH)), null))
        `when`(repository.snapshot("b")).thenReturn(ConfigurationSnapshot(emptyList(), null))
        val adapter = ConfigurationTaskHousekeepingAdapter(reader)
        val configured = adapter.read("a")
        assertTrue(configured.schedule.enabled)
        assertEquals(3, configured.schedule.intervalDays)
        assertEquals(LocalTime.of(9, 30), configured.schedule.serviceAt)
        assertTrue(configured.inspectionRequired)
        assertFalse(adapter.read("b").schedule.enabled)
        assertFalse(adapter.read("b").inspectionRequired)
    }

    @Test fun `database failure cannot silently disable inspection`() {
        `when`(repository.snapshot("a")).thenThrow(IllegalStateException("database unavailable"))
        assertThrows(HousekeepingConfigurationUnavailable::class.java) { reader.execute("a") }
        val error = assertThrows(TaskOperationException::class.java) { ConfigurationTaskHousekeepingAdapter(reader).read("a") }
        assertEquals("TASK_CONTEXT_UNAVAILABLE", error.code)
        assertEquals(TaskOperationFailureKind.UNAVAILABLE, error.kind)
    }
}
