package com.diid.stayflow.authorization.domain

import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.Permission
import com.diid.stayflow.authorization.domain.model.RoleTemplate
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.model.StaffAccessAction
import com.diid.stayflow.authorization.domain.service.StaffAccessPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class StaffAccessPolicyTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")
    private val policy = StaffAccessPolicy()
    private val owner = AuthorizationActor(AuthorizationActorType.OWNER, "owner")
    private val delegate = AuthorizationActor(AuthorizationActorType.STAFF, "delegate", "hotel")
    private val read = "property.room.read"
    private val edit = "property.room.update"
    private val rate = "pricing.rate.update"
    private val update = "authorization.staff_access.update"
    private val catalog = listOf(read, edit, rate, update).associateWith { Permission(it, it.substringBefore('.'), it, null, true, true) }
    private val templates =
        listOf(
            RoleTemplate("receptionist", "Receptionist", null, true, setOf(read)),
            RoleTemplate("housekeeper", "Housekeeper", null, true, setOf(edit)),
            RoleTemplate("manager", "Manager", null, true, setOf(read, edit, rate, update)),
        ).associateBy { it.code }

    // The delegate may hand out room access but not pricing or staff-access management.
    private val delegateAccess = access("delegate", setOf("receptionist"), setOf(update), setOf(read, edit))

    private fun access(
        staffId: String,
        roles: Set<String>,
        grants: Set<String>,
        delegations: Set<String> = emptySet(),
    ) = StaffAccess.rehydrate(staffId, "hotel", 0, AccessSnapshot(roles, grants, delegations), now, now)

    private fun change(
        target: StaffAccess,
        action: StaffAccessAction,
        codes: Set<String>,
        actor: AuthorizationActor = delegate,
    ) = policy.prepareChange(
        actor,
        delegateAccess.takeIf { actor == delegate },
        target,
        true,
        action,
        codes,
        catalog,
        templates,
    )

    private fun refusal(block: () -> Unit) = assertThrows(AuthorizationFailure::class.java) { block() }.code

    @Test fun `delegate adds a role whose permissions all lie in its delegatable scope`() {
        val target = access("target", setOf("receptionist"), setOf(read))
        val after = change(target, StaffAccessAction.APPLY_ROLES, setOf("receptionist", "housekeeper"))
        assertEquals(setOf("receptionist", "housekeeper"), after.roleCodes)
        assertEquals(setOf(read, edit), after.permissionCodes)
    }

    @Test fun `delegate cannot add a role holding a permission outside its scope`() {
        val target = access("target", setOf("receptionist"), setOf(read))
        assertEquals("DELEGATION_SCOPE_EXCEEDED", refusal { change(target, StaffAccessAction.APPLY_ROLES, setOf("manager")) })
    }

    @Test fun `delegate cannot remove a role holding a permission outside its scope even without permission delta`() {
        // The manager's out-of-scope grants were revoked earlier, so only the role code would change.
        val target = access("target", setOf("manager", "receptionist"), setOf(read))
        assertEquals("DELEGATION_SCOPE_EXCEEDED", refusal { change(target, StaffAccessAction.APPLY_ROLES, setOf("receptionist")) })
    }

    @Test fun `delegate cannot edit roles or grants of a staff member holding more access than it may hand out`() {
        val target = access("target", setOf("receptionist"), setOf(read, rate))
        assertEquals("DELEGATION_SCOPE_EXCEEDED", refusal { change(target, StaffAccessAction.GRANT_PERMISSIONS, setOf(edit)) })
        assertEquals("DELEGATION_SCOPE_EXCEEDED", refusal { change(target, StaffAccessAction.REVOKE_PERMISSIONS, setOf(read)) })
        assertEquals(
            "DELEGATION_SCOPE_EXCEEDED",
            refusal { change(target, StaffAccessAction.APPLY_ROLES, setOf("receptionist", "housekeeper")) },
        )
    }

    @Test fun `inactive permission held by the target does not count as more access`() {
        val target = access("target", setOf("receptionist"), setOf(read, rate))
        val inactive = catalog + (rate to catalog.getValue(rate).copy(active = false))
        val action = StaffAccessAction.GRANT_PERMISSIONS
        val after = policy.prepareChange(delegate, delegateAccess, target, true, action, setOf(edit), inactive, templates)
        assertEquals(setOf(read, rate, edit), after.permissionCodes)
    }

    @Test fun `owner keeps full rights over roles and grants`() {
        val target = access("target", setOf("manager"), setOf(read, rate))
        assertEquals(setOf("receptionist"), change(target, StaffAccessAction.APPLY_ROLES, setOf("receptionist"), owner).roleCodes)
        val receptionist = access("target", setOf("receptionist"), setOf(read))
        val promoted = change(receptionist, StaffAccessAction.APPLY_ROLES, setOf("manager"), owner)
        assertEquals(setOf(read, edit, rate, update), promoted.permissionCodes)
        assertEquals(setOf(read, rate, edit), change(target, StaffAccessAction.GRANT_PERMISSIONS, setOf(edit), owner).permissionCodes)
    }
}
