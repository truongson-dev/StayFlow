package com.diid.stayflow.task

import com.diid.stayflow.task.domain.model.TaskStaffAccess
import com.diid.stayflow.task.domain.service.TaskAccessPolicy
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class TaskManagerAlertPolicyTest {
    private val policy = TaskAccessPolicy()

    private fun access(
        role: String,
        permission: Boolean = true,
    ) = TaskStaffAccess(setOf(role), if (permission) setOf("task.task.assign") else emptySet())

    @Test fun `default limits alerts to authorized on duty dispatchers`() {
        assertTrue(policy.receivesDispatchAlert(access("manager"), true, false))
        assertTrue(policy.receivesDispatchAlert(access("receptionist"), true, false))
        assertFalse(policy.receivesDispatchAlert(access("manager"), false, false))
        assertFalse(policy.receivesDispatchAlert(access("housekeeper"), true, false))
        assertFalse(policy.receivesDispatchAlert(access("manager", false), true, false))
    }

    @Test fun `opt in extends only manager recipients and never supplies missing grants`() {
        assertTrue(policy.receivesDispatchAlert(access("manager"), false, true))
        assertFalse(policy.receivesDispatchAlert(access("receptionist"), false, true))
        assertFalse(policy.receivesDispatchAlert(access("housekeeper"), false, true))
        assertFalse(policy.receivesDispatchAlert(access("manager", false), false, true))
        assertFalse(policy.receivesDispatchAlert(null, false, true))
    }
}
