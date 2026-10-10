package com.diid.stayflow.authorization.domain

import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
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
import com.diid.stayflow.authorization.domain.service.InitialStaffAccessPolicy
import com.diid.stayflow.authorization.domain.service.StaffAccessPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class ManagerTenantAuthorityTest {
    private val actor = AuthorizationActor(AuthorizationActorType.STAFF, "manager", "hotel")
    private val property = AuthorizationPropertyContext("hotel", "owner", true, true)
    private val admin = Permission("authorization.delegation.update", "authorization", "Delegation", null, false, true)
    private val write = Permission("staff.account.create", "staff", "Create", null, true, true)
    private val catalog = listOf(admin, write)
    private val policy = AuthorizationPolicy()

    private fun membership(
        id: String = actor.id,
        scope: String = "hotel",
        roles: Set<String> = setOf("manager"),
    ) = StaffAccess.rehydrate(id, scope, 2, AccessSnapshot(roles, emptySet(), emptySet()), Instant.EPOCH, Instant.EPOCH)

    @Test fun `manager follows all active catalog permissions without copying grants and keeps actual staff identity`() {
        val access = membership()
        policy.requireAction(actor, admin.code, admin, "hotel", property, access)
        policy.requireAction(actor, write.code, write, "hotel", property, access)
        val projected = EffectiveAccessPolicy().staff(access.snapshot, catalog)
        assertEquals(EffectiveAccessPolicy().owner(catalog), projected.permissionCodes)
        assertEquals(emptySet<String>(), access.snapshot.permissionCodes)
        assertEquals(2L, access.revision)
        assertThrows(AuthorizationFailure::class.java) {
            policy.requireAction(actor, admin.code, admin.copy(active = false), "hotel", property, access)
        }
    }

    @Test fun `current manager membership cannot authorize foreign tenants foreign actors or global owner routes`() {
        for (access in listOf(membership(scope = "other"), membership(id = "other"), null)) {
            assertThrows(AuthorizationFailure::class.java) {
                policy.requireAction(actor, admin.code, admin, "hotel", property, access)
            }
        }
        assertThrows(AuthorizationFailure::class.java) {
            policy.requireAction(actor, admin.code, admin, "other", property.copy(id = "other"), membership())
        }
        assertThrows(AuthorizationFailure::class.java) {
            policy.requireAction(
                actor,
                "property.accommodation.read",
                write.copy(code = "property.accommodation.read"),
                null,
                null,
                membership(),
            )
        }
        assertThrows(AuthorizationFailure::class.java) { policy.requireActiveActor(actor, false) }
    }

    @Test fun `removing current manager role immediately lowers rights and duty exemption`() {
        val removed = membership(roles = setOf("receptionist"))
        assertFalse(policy.isTenantAdministrator(actor, removed))
        assertThrows(AuthorizationFailure::class.java) {
            policy.requireAction(actor, admin.code, admin, "hotel", property, removed)
        }
        assertEquals(emptySet<String>(), EffectiveAccessPolicy().staff(removed.snapshot, catalog).permissionCodes)
        val duty = write.copy(requiresWorkShift = true)
        policy.requireDuty(actor, duty, membership(), false)
        assertThrows(AuthorizationFailure::class.java) { policy.requireDuty(actor, duty, removed, false) }
    }

    @Test fun `manager may enter suspended hotel administration while ordinary staff and deleted scopes remain blocked`() {
        val suspended = property.copy(availableToStaff = false)
        policy.requirePropertyMember(actor, "hotel", suspended, membership())
        policy.requireAction(actor, admin.code, admin, "hotel", suspended, membership())
        assertThrows(AuthorizationFailure::class.java) {
            policy.requirePropertyMember(actor, "hotel", suspended, membership(roles = setOf("receptionist")))
        }
        assertThrows(AuthorizationFailure::class.java) {
            policy.requireAction(actor, admin.code, admin, "hotel", suspended.copy(visible = false), membership())
        }
    }

    @Test fun `manager may create or assign managers and delegate without prior owner delegation`() {
        val template = RoleTemplate("manager", "Manager", null, true, setOf(write.code))
        val initial = InitialStaffAccessPolicy().prepare(actor, membership(), "manager", listOf(template), catalog)
        assertEquals(setOf("manager"), initial.roleCodes)
        val target = membership("target", roles = setOf("receptionist"))
        val mutation = StaffAccessPolicy()
        val delegated =
            mutation.prepareChange(
                actor,
                membership(),
                target,
                true,
                StaffAccessAction.SET_DELEGATIONS,
                setOf(write.code),
                catalog.associateBy { it.code },
                mapOf("manager" to template),
            )
        assertEquals(setOf(write.code), delegated.delegatablePermissionCodes)
        val promoted =
            mutation.prepareChange(
                actor,
                membership(),
                target,
                true,
                StaffAccessAction.APPLY_ROLES,
                setOf("manager"),
                catalog.associateBy { it.code },
                mapOf("manager" to template),
            )
        assertEquals(setOf("manager"), promoted.roleCodes)
        assertThrows(AuthorizationFailure::class.java) {
            mutation.prepareChange(
                actor,
                membership(),
                target,
                false,
                StaffAccessAction.APPLY_ROLES,
                setOf("manager"),
                catalog.associateBy { it.code },
                mapOf("manager" to template),
            )
        }
    }

    @Test fun `ordinary delegates cannot acquire implicit manager rights even with every assignable code`() {
        val delegate =
            StaffAccess.rehydrate(
                actor.id,
                "hotel",
                0,
                AccessSnapshot(setOf("receptionist"), setOf(write.code, admin.code), setOf(write.code)),
                Instant.EPOCH,
                Instant.EPOCH,
            )
        val template = RoleTemplate("manager", "Manager", null, true, setOf(write.code))
        assertThrows(AuthorizationFailure::class.java) {
            InitialStaffAccessPolicy().prepare(actor, delegate, "manager", listOf(template), catalog)
        }
        assertThrows(AuthorizationFailure::class.java) {
            StaffAccessPolicy().prepareChange(
                actor,
                delegate,
                membership("target", roles = emptySet()),
                true,
                StaffAccessAction.APPLY_ROLES,
                setOf("manager"),
                catalog.associateBy { it.code },
                mapOf("manager" to template),
            )
        }
    }
}
