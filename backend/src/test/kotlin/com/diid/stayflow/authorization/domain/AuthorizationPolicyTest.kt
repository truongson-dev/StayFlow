package com.diid.stayflow.authorization.domain

import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.AuthorizationPropertyContext
import com.diid.stayflow.authorization.domain.model.Permission
import com.diid.stayflow.authorization.domain.model.RoleTemplate
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.model.StaffAccessAction
import com.diid.stayflow.authorization.domain.service.AuthorizationPolicy
import com.diid.stayflow.authorization.domain.service.EffectiveAccessPolicy
import com.diid.stayflow.authorization.domain.service.StaffAccessPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class AuthorizationPolicyTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")
    private val owner = AuthorizationActor(AuthorizationActorType.OWNER, "owner")
    private val staff = AuthorizationActor(AuthorizationActorType.STAFF, "staff", "hotel")
    private val policy = AuthorizationPolicy()
    private val read = Permission("property.room.read", "property", "Read", null, true, true)
    private val property = AuthorizationPropertyContext("hotel", "owner", true, true)

    private fun access(
        id: String = "staff",
        permissionCodes: Set<String> = setOf(read.code),
        delegations: Set<String> = emptySet(),
        roleCodes: Set<String> = setOf("receptionist"),
    ) = StaffAccess.rehydrate(id, "hotel", 0, AccessSnapshot(roleCodes, permissionCodes, delegations), now, now)

    @Test fun `operational staff permissions require duty while reads and supervisor permissions retain their scope`() {
        val write = read.copy(code = "booking.stay.check_in", domainCode = "booking", requiresWorkShift = true)
        val receptionist =
            StaffAccess.rehydrate(
                "staff",
                "hotel",
                0,
                AccessSnapshot(setOf("receptionist"), setOf(write.code, read.code), emptySet()),
                now,
                now,
            )
        assertEquals(
            "WORK_SHIFT_REQUIRED",
            assertThrows(AuthorizationFailure::class.java) { policy.requireDuty(staff, write, receptionist, false) }.code,
        )
        policy.requireDuty(staff, write, receptionist, true)
        policy.requireDuty(staff, read, receptionist, false)
        policy.requireDuty(staff, write, access(permissionCodes = setOf(write.code), roleCodes = setOf("manager")), false)
        policy.requireDuty(owner, write, null, false)
    }

    @Test fun `owner bypasses staff grants but never inactive catalog or foreign ownership`() {
        policy.requireAction(owner, read.code, read, "hotel", property, null)
        assertThrows(AuthorizationFailure::class.java) {
            policy.requireAction(owner, read.code, read.copy(active = false), "hotel", property, null)
        }
        assertEquals(
            AuthorizationFailureKind.NOT_FOUND,
            assertThrows(AuthorizationFailure::class.java) {
                policy.requireAction(owner, read.code, read, "hotel", property.copy(ownerId = "someone-else"), null)
            }.kind,
        )
    }

    @Test fun `staff requires current explicit grant and normalized scope availability`() {
        policy.requireAction(staff, read.code, read, "hotel", property, access())
        for (current in listOf(access(permissionCodes = emptySet()), null)) {
            assertThrows(AuthorizationFailure::class.java) { policy.requireAction(staff, read.code, read, "hotel", property, current) }
        }
        assertThrows(AuthorizationFailure::class.java) {
            policy.requireAction(staff, read.code, read, "hotel", property.copy(availableToStaff = false), access())
        }
        assertThrows(AuthorizationFailure::class.java) { policy.requireAction(staff, read.code, read, "other", property, access()) }
        assertThrows(AuthorizationFailure::class.java) {
            policy.requireAction(staff, read.code, read.copy(staffAssignable = false), "hotel", property, access())
        }
    }

    @Test fun `global catalog access still requires active permission and Owner`() {
        val catalog = Permission("authorization.permission.read", "authorization", "Catalog", null, true, true)
        policy.requireAction(owner, catalog.code, catalog, null, null, null)
        assertThrows(
            AuthorizationFailure::class.java,
        ) { policy.requireAction(owner, catalog.code, catalog.copy(active = false), null, null, null) }
        assertThrows(AuthorizationFailure::class.java) { policy.requireAction(staff, catalog.code, catalog, null, null, null) }
    }

    @Test fun `effective staff access excludes inactive unknown and Owner-only entries from grants and delegation`() {
        val inactive = read.copy(code = "inactive", active = false)
        val ownerOnly = read.copy(code = "owner-only", staffAssignable = false)
        val raw =
            AccessSnapshot(
                setOf("receptionist"),
                setOf(read.code, "inactive", "owner-only", "unknown"),
                setOf(read.code, "inactive", "owner-only", "unknown"),
            )
        val effective = EffectiveAccessPolicy().staff(raw, listOf(read, inactive, ownerOnly))
        assertEquals(setOf(read.code), effective.permissionCodes)
        assertEquals(setOf(read.code), effective.delegatablePermissionCodes)
        assertEquals(setOf("receptionist"), effective.roleCodes)
        assertEquals(setOf(read.code, "owner-only"), EffectiveAccessPolicy().owner(listOf(read, inactive, ownerOnly)))
    }

    @Test fun `role application and delegated mutations are pure policy decisions`() {
        val mutation = StaffAccessPolicy()
        val control = read.copy(code = "authorization.staff_access.update")
        val edit = read.copy(code = "property.room.update")
        val catalog = listOf(read, control, edit).associateBy { it.code }
        val target = access(id = "target", delegations = setOf(read.code))
        val authority = access(permissionCodes = setOf(control.code), delegations = setOf(read.code, edit.code))
        val granted =
            mutation.prepareChange(
                staff,
                authority,
                target,
                true,
                StaffAccessAction.GRANT_PERMISSIONS,
                setOf(edit.code),
                catalog,
                emptyMap(),
            )
        assertEquals(setOf(read.code, edit.code), granted.permissionCodes)
        assertEquals(target.snapshot.roleCodes, granted.roleCodes)
        assertEquals(target.snapshot.delegatablePermissionCodes, granted.delegatablePermissionCodes)
        assertThrows(AuthorizationFailure::class.java) {
            mutation.prepareChange(
                staff,
                authority,
                access(),
                true,
                StaffAccessAction.GRANT_PERMISSIONS,
                setOf(edit.code),
                catalog,
                emptyMap(),
            )
        }
        assertThrows(AuthorizationFailure::class.java) {
            mutation.prepareChange(
                staff,
                authority,
                target,
                false,
                StaffAccessAction.GRANT_PERMISSIONS,
                setOf(edit.code),
                catalog,
                emptyMap(),
            )
        }
        val changed =
            mutation.prepareChange(
                owner,
                null,
                target,
                true,
                StaffAccessAction.APPLY_ROLES,
                setOf("receptionist"),
                catalog,
                mapOf("receptionist" to RoleTemplate("receptionist", "Receptionist", null, true, setOf(read.code))),
            )
        assertEquals(setOf("receptionist"), changed.roleCodes)
        assertEquals(target.snapshot.delegatablePermissionCodes, changed.delegatablePermissionCodes)
    }
}
