package com.diid.stayflow.configuration

import com.diid.stayflow.configuration.adapter.outbound.crosscontext.PropertyContextAdapter
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.result.TaskSlaConfigurationUnavailable
import com.diid.stayflow.configuration.application.service.ReadTaskSlaConfigurationService
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.model.BusinessPolicy
import com.diid.stayflow.configuration.domain.model.ConfigurationScope
import com.diid.stayflow.configuration.domain.model.SystemFlag
import com.diid.stayflow.configuration.domain.model.TaskSlaValue
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationSnapshot
import com.diid.stayflow.configuration.domain.service.ConfigurationAccessPolicy
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.result.AccommodationContextResult
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class ConfigurationInvariantTest {
    @Test fun `SLA requires ordered positive integer minute durations`() {
        for ((reminder, escalation) in listOf(0 to 10, -1 to 5, 5 to 5, 8 to 5)) {
            assertThrows(ConfigurationFailure::class.java) { TaskSlaValue(reminder, escalation) }
        }
        assertEquals(1, TaskSlaValue(1, Int.MAX_VALUE).reminderMinutes)
    }

    @Test fun `same value updates and clock regressions still advance persisted revision timestamp`() {
        val now = Instant.parse("2026-09-08T00:00:00.123456789Z")
        val policy = BusinessPolicy.create("p", "hotel", TaskSlaValue.DEFAULT, now)
        val changed = policy.update(TaskSlaValue.DEFAULT, now.minusSeconds(10))
        assertEquals(123456000, policy.updatedAt.nano)
        assertTrue(changed.updatedAt > policy.updatedAt)
        assertEquals(policy.createdAt, changed.createdAt)
        assertEquals(policy.value, changed.value)
        val flag = SystemFlag.create("f", "hotel", true, now)
        assertTrue(flag.update(true, now).updatedAt > flag.updatedAt)
    }

    @Test fun `reader storage failure propagates as public exception without a default`() {
        val failure = IllegalStateException("database unavailable")
        val repository =
            object : ConfigurationRepository {
                override fun snapshot(accommodationId: String): ConfigurationSnapshot = throw failure

                override fun save(policy: BusinessPolicy) = error("unused")

                override fun save(flag: SystemFlag) = error("unused")

                override fun delete(policy: BusinessPolicy) = error("unused")

                override fun delete(flag: SystemFlag) = error("unused")
            }
        val work =
            object : ConfigurationUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            }
        val actual =
            assertThrows(TaskSlaConfigurationUnavailable::class.java) { ReadTaskSlaConfigurationService(work, repository).execute("hotel") }
        assertSame(failure, actual.cause)
    }

    @Test fun `scope policy enforces ownership active staff scope and rejects Guest access`() {
        val policy = ConfigurationAccessPolicy()
        val active = ConfigurationScope("hotel", "owner", "active", null)
        policy.requireScope("OWNER", "owner", null, active)
        policy.requireScope("STAFF", "staff", "hotel", active)
        assertThrows(ConfigurationFailure::class.java) { policy.requireScope("GUEST", "guest", "hotel", active) }
        assertThrows(ConfigurationFailure::class.java) { policy.requireScope("OWNER", "other-owner", null, active) }
        assertThrows(ConfigurationFailure::class.java) { policy.requireScope("STAFF", "staff", "other-hotel", active) }
        assertThrows(ConfigurationFailure::class.java) { policy.requireScope("STAFF", "staff", "hotel", active.copy(status = "suspended")) }
        assertThrows(
            ConfigurationFailure::class.java,
        ) { policy.requireScope("OWNER", "owner", null, active.copy(deletedAt = Instant.EPOCH)) }
    }

    @Test fun `Property adapter maps context facts and forwards requested lock without applying access policy`() {
        var requestedLock = false
        val reader =
            object : ReadAccommodationContextUseCase {
                override fun execute(
                    accommodationId: String,
                    lock: Boolean,
                ): AccommodationContextResult? {
                    requestedLock = lock
                    return if (accommodationId ==
                        "hotel"
                    ) {
                        AccommodationContextResult("hotel", "owner", "Hotel", "suspended", null)
                    } else {
                        null
                    }
                }
            }
        val adapter = PropertyContextAdapter(reader)
        assertEquals(ConfigurationScope("hotel", "owner", "suspended", null), adapter.find("hotel", true))
        assertTrue(requestedLock)
        assertNull(adapter.find("missing"))
        assertFalse(requestedLock)
    }
}
