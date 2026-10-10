package com.diid.stayflow.authentication.domain

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.service.AdminNetworkPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class AdminNetworkPolicyTest {
    private val policy = AdminNetworkPolicy()

    @Test fun `Admin is permitted only through the admin network`() {
        assertTrue(policy.permits(SubjectType.ADMIN, viaAdminNetwork = true))
        assertFalse(policy.permits(SubjectType.ADMIN, viaAdminNetwork = false))
        val failure = assertThrows(IdentityAuthenticationException::class.java) { policy.require(SubjectType.ADMIN, false) }
        assertEquals("AUTHENTICATION_FAILED", failure.code)
        policy.require(SubjectType.ADMIN, true)
    }

    @Test fun `every other subject type is permitted from anywhere`() {
        for (type in SubjectType.entries.filter { it != SubjectType.ADMIN }) {
            for (viaAdminNetwork in listOf(false, true)) {
                assertTrue(policy.permits(type, viaAdminNetwork), "$type via=$viaAdminNetwork")
                policy.require(type, viaAdminNetwork)
            }
        }
    }
}
