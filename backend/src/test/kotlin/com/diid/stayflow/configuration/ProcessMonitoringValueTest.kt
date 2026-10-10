package com.diid.stayflow.configuration

import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.model.BusinessPolicyKey
import com.diid.stayflow.configuration.domain.model.ProcessMonitoringValue
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class ProcessMonitoringValueTest {
    private fun row(
        metric: String = "PROCESSING",
        seconds: Any = 180,
    ) = mapOf(
        "processId" to "checkout",
        "processVersion" to 2,
        "elementId" to "inspect",
        "metricType" to metric,
        "thresholdSeconds" to seconds,
    )

    @Test fun `unconfigured hotel has no inferred threshold`() {
        assertEquals(emptyList<Any>(), ProcessMonitoringValue.DEFAULT.entries)
        assertEquals(mapOf("entries" to emptyList<Any>(), "revision" to 0), BusinessPolicyKey.PROCESS_MONITORING.defaultValue.fields())
    }

    @Test fun `waiting and processing have distinct explicitly applied values`() {
        val input = mapOf("entries" to listOf(row("WAITING", 60), row("PROCESSING", 180L)), "revision" to 1)
        val policy = BusinessPolicyKey.PROCESS_MONITORING.parse(input) as ProcessMonitoringValue
        assertEquals(listOf(60, 180), policy.entries.map { it.thresholdSeconds })
        assertEquals(policy, BusinessPolicyKey.PROCESS_MONITORING.parse(policy.fields()))
    }

    @Test fun `duplicate step metric is rejected instead of picking an arbitrary threshold`() {
        assertThrows(ConfigurationFailure::class.java) {
            BusinessPolicyKey.PROCESS_MONITORING.parse(mapOf("entries" to listOf(row(), row(seconds = 240)), "revision" to 1))
        }
    }

    @Test fun `invalid or unrecognized metric values do not become defaults`() {
        listOf(row("TOTAL"), row(seconds = 0), row(seconds = "180"), row() + ("extra" to true)).forEach { bad ->
            assertThrows(ConfigurationFailure::class.java) {
                BusinessPolicyKey.PROCESS_MONITORING.parse(mapOf("entries" to listOf(bad), "revision" to 1))
            }
        }
    }
}
