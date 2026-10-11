package com.diid.stayflow.authorization.domain

import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.Permission
import com.diid.stayflow.authorization.domain.model.RoleTemplate
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.service.InitialStaffAccessPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test
import java.time.Instant

class InitialStaffAccessPolicyTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")
    private val policy = InitialStaffAccessPolicy()
    private val owner = AuthorizationActor(AuthorizationActorType.OWNER, "owner", null)
    private val actor = AuthorizationActor(AuthorizationActorType.STAFF, "manager", "hotel")
    private val read = Permission("staff.account.read", "staff", "Read", null, true, true)
    private val create = Permission("staff.account.create", "staff", "Create", null, true, true)
    private val role = RoleTemplate("receptionist", "Receptionist", null, true, setOf(read.code))

    private fun access(
        grants: Set<String> = setOf(create.code),
        delegations: Set<String> = setOf(read.code),
    ) = StaffAccess.rehydrate("manager", "hotel", 0, AccessSnapshot(setOf("receptionist"), grants, delegations), now, now)

    @Test fun `owner copies template permissions without granting delegation`() {
        val snapshot = policy.prepare(owner, null, role.code, listOf(role), listOf(read, create))
        assertEquals(setOf(role.code), snapshot.roleCodes)
        assertEquals(role.permissionCodes, snapshot.permissionCodes)
        assertTrue(snapshot.delegatablePermissionCodes.isEmpty())
    }

    @Test fun `staff creation needs create capability and delegation for every initial grant`() {
        assertEquals(role.permissionCodes, policy.prepare(actor, access(), role.code, listOf(role), listOf(read, create)).permissionCodes)
        assertEquals(
            "DELEGATION_SCOPE_EXCEEDED",
            assertThrows(AuthorizationFailure::class.java) {
                policy.prepare(actor, access(delegations = emptySet()), role.code, listOf(role), listOf(read, create))
            }.code,
        )
        assertEquals(
            "PERMISSION_DENIED",
            assertThrows(AuthorizationFailure::class.java) {
                policy.prepare(actor, access(grants = emptySet()), role.code, listOf(role), listOf(read, create))
            }.code,
        )
    }

    @Test fun `inactive or owner-only permission cannot enter a staff template snapshot`() {
        for (invalid in listOf(read.copy(active = false), read.copy(staffAssignable = false))) {
            assertEquals(
                "INVALID_STAFF_PERMISSION",
                assertThrows(AuthorizationFailure::class.java) {
                    policy.prepare(owner, null, role.code, listOf(role), listOf(invalid, create))
                }.code,
            )
        }
    }

    @Test fun `unknown and inactive templates fail while empty housekeeper template is valid`() {
        assertThrows(AuthorizationFailure::class.java) { policy.prepare(owner, null, "unknown", listOf(role), listOf(read)) }
        assertThrows(
            AuthorizationFailure::class.java,
        ) { policy.prepare(owner, null, role.code, listOf(role.copy(active = false)), listOf(read)) }
        val emptyRole = role.copy(code = "housekeeper", permissionCodes = emptySet())
        assertEquals(
            AccessSnapshot(setOf("housekeeper"), emptySet(), emptySet()),
            policy.prepare(owner, null, "housekeeper", listOf(emptyRole), listOf(read)),
        )
    }
}
