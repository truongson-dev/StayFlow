package com.diid.stayflow.staff

import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.service.EmployeeRosterPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class EmployeeRosterPolicyTest {
    private val policy = EmployeeRosterPolicy()

    @Test fun `supervisors are visible without leaking into employee pools and owners are excluded`() {
        assertEquals(setOf("manager"), policy.roles(setOf("manager", "housekeeper")))
        assertEquals(emptySet<String>(), policy.roles(setOf("owner", "receptionist")))
        assertEquals(emptySet<String>(), policy.roles(emptySet()))
        assertEquals(emptySet<String>(), policy.roles(setOf("unknown")))
        assertEquals(setOf("housekeeper", "receptionist"), policy.roles(setOf("housekeeper", "receptionist")))
        assertEquals(setOf("accountant", "storekeeper"), policy.roles(setOf("accountant", "storekeeper", "unknown")))
        assertEquals(setOf("manager"), policy.roles(setOf("manager", "accountant")))
    }

    @Test fun `only supported employee role filters are accepted`() {
        policy.requireRole(null)
        policy.requireRole("housekeeper")
        policy.requireRole("receptionist")
        policy.requireRole("accountant")
        policy.requireRole("storekeeper")
        policy.requireRole("manager")
        for (role in listOf("owner", "unknown", "")) assertThrows(StaffFailure::class.java) { policy.requireRole(role) }
    }
}
