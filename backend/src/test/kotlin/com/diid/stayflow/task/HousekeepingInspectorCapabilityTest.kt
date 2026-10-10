package com.diid.stayflow.task

import com.diid.stayflow.task.domain.model.TaskStaffAccess
import com.diid.stayflow.task.domain.service.TaskAccessPolicy
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class HousekeepingInspectorCapabilityTest {
    private val policy = TaskAccessPolicy()
    private val grants = setOf("task.task.read", "task.task.claim", "task.task.complete", "task.evidence.read")

    @Test fun `inspection requires manager role and every necessary actual grant`() {
        assertTrue(policy.canInspect(TaskStaffAccess(setOf("manager"), grants)))
        assertFalse(policy.canInspect(TaskStaffAccess(setOf("housekeeper"), grants)))
        assertFalse(policy.canInspect(null))
        grants.forEach { missing -> assertFalse(policy.canInspect(TaskStaffAccess(setOf("manager"), grants - missing))) }
    }
}
