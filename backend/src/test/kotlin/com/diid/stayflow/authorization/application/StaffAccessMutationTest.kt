package com.diid.stayflow.authorization.application

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.outbound.ActionChallengeResult
import com.diid.stayflow.authorization.application.port.outbound.ActionProof
import com.diid.stayflow.authorization.application.port.outbound.ActionVerification
import com.diid.stayflow.authorization.application.port.outbound.ActionVerificationResult
import com.diid.stayflow.authorization.application.port.outbound.ActorContext
import com.diid.stayflow.authorization.application.port.outbound.ActorContextReader
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationVerificationAction
import com.diid.stayflow.authorization.application.port.outbound.PropertyContextReader
import com.diid.stayflow.authorization.application.result.canonical
import com.diid.stayflow.authorization.application.service.AuthorizationGuard
import com.diid.stayflow.authorization.application.service.StaffAccessMutation
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.model.AccessChange
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.AuthorizationPropertyContext
import com.diid.stayflow.authorization.domain.model.Permission
import com.diid.stayflow.authorization.domain.model.RoleTemplate
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.model.StaffAccessAction
import com.diid.stayflow.authorization.domain.port.outbound.AccessChangeRepository
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.RoleTemplateRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import com.diid.stayflow.authorization.domain.service.StaffAccessPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class StaffAccessMutationTest {
    private val now = Instant.parse("2026-09-06T00:00:00Z")
    private val owner = AuthorizationActor(AuthorizationActorType.OWNER, "owner")
    private val manager = AuthorizationActor(AuthorizationActorType.STAFF, "manager", "hotel")
    private val read = "property.room.read"
    private val edit = "property.room.update"

    @Test fun `direct revoke still guards revision and delegation`() {
        val world = World()
        val command = ChangeStaffAccessCommand(owner, "hotel", "target", setOf(read), 0)
        assertThrows(AuthorizationFailure::class.java) {
            world.mutation.execute(command.copy(actor = manager), StaffAccessAction.REVOKE_PERMISSIONS)
        }
        assertThrows(AuthorizationFailure::class.java) {
            world.mutation.execute(command.copy(expectedRevision = 99), StaffAccessAction.REVOKE_PERMISSIONS)
        }
        val result = world.mutation.execute(command, StaffAccessAction.REVOKE_PERMISSIONS)
        assertTrue(result.permissionCodes.isEmpty())
        assertEquals(1, result.revision)
        assertEquals(1, world.history.size)
        assertEquals(0, world.attempts)
    }

    @Test fun `grant preserves roles and delegation while history has exact snapshots`() {
        val world = World()
        val command = world.challenge(owner, setOf(edit), StaffAccessAction.GRANT_PERMISSIONS)
        val result = world.mutation.execute(command, StaffAccessAction.GRANT_PERMISSIONS)
        assertEquals(setOf(read, edit), result.permissionCodes)
        assertEquals(setOf("receptionist"), result.roleCodes)
        assertEquals(setOf(read), result.delegatablePermissionCodes)
        assertEquals(1, result.revision)
        val history = world.history.single()
        assertEquals(setOf(read), history.before.permissionCodes)
        assertEquals(world.accesses.getValue("target").snapshot, history.after)
        assertEquals(setOf("role_codes", "permission_codes", "delegatable_permission_codes"), history.before.canonical().keys)
    }

    @Test fun `grant does not consume or depend on OTP`() {
        val world = World()
        val result =
            world.mutation.execute(
                ChangeStaffAccessCommand(owner, "hotel", "target", setOf(edit), 0),
                StaffAccessAction.GRANT_PERMISSIONS,
            )
        assertEquals(setOf(read, edit), result.permissionCodes)
        assertEquals(0, world.attempts)
        assertFalse(world.consumed)
        assertEquals(1, world.history.size)
    }

    @Test fun `history failure rolls back grants revision and consumed OTP`() {
        val world = World()
        val command = world.challenge(owner, setOf(edit), StaffAccessAction.GRANT_PERMISSIONS)
        world.failHistory = true
        val before = world.accesses.getValue("target")
        assertThrows(IllegalStateException::class.java) { world.mutation.execute(command, StaffAccessAction.GRANT_PERMISSIONS) }
        assertEquals(before, world.accesses.getValue("target"))
        assertFalse(world.consumed)
        assertEquals(0, world.attempts)
    }

    @Test fun `role application uses current template with the expected staff revision`() {
        val world = World()
        world.templatePermissions = setOf(read, edit)
        val result =
            world.mutation.execute(
                ChangeStaffAccessCommand(owner, "hotel", "target", setOf("receptionist"), 0),
                StaffAccessAction.APPLY_ROLES,
            )
        assertEquals(setOf(read, edit), result.permissionCodes)
        assertEquals(0, world.attempts)
    }

    @Test fun `template replaces roles and permissions while keeping delegation`() {
        val world = World()
        world.accesses["target"] =
            StaffAccess.rehydrate("target", "hotel", 0, AccessSnapshot(setOf("manager"), setOf(read, edit), setOf(read)), now, now)
        val command = world.challenge(owner, setOf("receptionist"), StaffAccessAction.APPLY_ROLES)
        val result = world.mutation.execute(command, StaffAccessAction.APPLY_ROLES)
        assertEquals(setOf("receptionist"), result.roleCodes)
        assertEquals(setOf(read), result.permissionCodes)
        assertEquals(setOf(read), result.delegatablePermissionCodes)
    }

    @Test fun `staff can only change delegated delta and cannot change itself`() {
        val world = World()
        assertThrows(AuthorizationFailure::class.java) { world.challenge(manager, setOf(edit), StaffAccessAction.GRANT_PERMISSIONS) }
        world.accesses["manager"] =
            StaffAccess.rehydrate(
                "manager",
                "hotel",
                0,
                AccessSnapshot(setOf("receptionist"), setOf("authorization.staff_access.update"), setOf(read, edit)),
                now,
                now,
            )
        val command = world.challenge(manager, setOf(edit), StaffAccessAction.GRANT_PERMISSIONS)
        assertEquals(setOf(read, edit), world.mutation.execute(command, StaffAccessAction.GRANT_PERMISSIONS).permissionCodes)
        val selfFailure =
            assertThrows(AuthorizationFailure::class.java) {
                world.mutation.request(command.copy(staffId = "manager", expectedRevision = 0), StaffAccessAction.GRANT_PERMISSIONS)
            }
        assertEquals("SELF_PERMISSION_CHANGE_FORBIDDEN", selfFailure.code)
    }

    @Test fun `cross accommodation and inactive actors are denied`() {
        val world = World()
        assertThrows(AuthorizationFailure::class.java) {
            world.mutation.request(
                ChangeStaffAccessCommand(manager, "other", "target", setOf(read), 0),
                StaffAccessAction.GRANT_PERMISSIONS,
            )
        }
        world.active = false
        assertThrows(AuthorizationFailure::class.java) { world.challenge(owner, setOf(edit), StaffAccessAction.GRANT_PERMISSIONS) }
    }

    @Test fun `stale revision conflicts without consuming challenge`() {
        val world = World()
        val command = world.challenge(owner, setOf(edit), StaffAccessAction.GRANT_PERMISSIONS)
        val target = world.accesses.getValue("target")
        world.accesses["target"] = target.change(target.snapshot, owner, "GRANT_PERMISSIONS", "concurrent-change", now).first
        assertThrows(AuthorizationFailure::class.java) { world.mutation.execute(command, StaffAccessAction.GRANT_PERMISSIONS) }
        assertFalse(world.consumed)
        assertTrue(world.history.isEmpty())
    }

    @Test fun `owner-only catalog permissions cannot be stored in staff grants`() {
        val world = World()
        val failure =
            assertThrows(AuthorizationFailure::class.java) {
                world.challenge(owner, setOf("authorization.delegation.update"), StaffAccessAction.GRANT_PERMISSIONS)
            }
        assertEquals("INVALID_STAFF_PERMISSION", failure.code)
        assertTrue(world.history.isEmpty())
    }

    @Test fun `template change while acquiring property lock rolls back consumed OTP`() {
        val world = World()
        val command = world.challenge(owner, setOf("receptionist"), StaffAccessAction.APPLY_ROLES)
        world.changeTemplateOnPropertyLock = true
        val failure = assertThrows(AuthorizationFailure::class.java) { world.mutation.execute(command, StaffAccessAction.APPLY_ROLES) }
        assertEquals("STAFF_ACCESS_REVISION_CONFLICT", failure.code)
        assertFalse(world.consumed)
        assertEquals(0, world.attempts)
        assertEquals(
            setOf(read),
            world.accesses
                .getValue("target")
                .snapshot.permissionCodes,
        )
        assertTrue(world.history.isEmpty())
    }

    private inner class World {
        var revokeVerified = false
        var active = true
        var attempts = 0
        var consumed = false
        var failHistory = false
        var expectedMaterial: AuthorizationVerificationAction? = null
        var templatePermissions = setOf(read)
        var changeTemplateOnPropertyLock = false
        val accesses =
            linkedMapOf(
                "target" to
                    StaffAccess.rehydrate("target", "hotel", 0, AccessSnapshot(setOf("receptionist"), setOf(read), setOf(read)), now, now),
                "manager" to
                    StaffAccess.rehydrate(
                        "manager",
                        "hotel",
                        0,
                        AccessSnapshot(setOf("receptionist"), setOf("authorization.staff_access.update"), emptySet()),
                        now,
                        now,
                    ),
            )
        val history = mutableListOf<AccessChange>()
        val permissionRepository =
            object : PermissionRepository {
                override fun findAll() =
                    listOf(read, edit, "authorization.staff_access.update", "authorization.delegation.update").map {
                        Permission(
                            it,
                            it.substringBefore('.'),
                            it,
                            null,
                            it != "authorization.delegation.update",
                            true,
                        )
                    }
            }
        val actors =
            object : ActorContextReader {
                override fun find(
                    actor: AuthorizationActor,
                    lock: Boolean,
                ) = ActorContext(actor, active)
            }
        val properties =
            object : PropertyContextReader {
                override fun find(
                    accommodationId: String,
                    lock: Boolean,
                ): AuthorizationPropertyContext? {
                    if (lock && changeTemplateOnPropertyLock) templatePermissions = setOf(read, edit)
                    return if (accommodationId == "hotel") AuthorizationPropertyContext("hotel", "owner", true, true) else null
                }
            }
        val repository =
            object : StaffAccessRepository {
                override fun create(access: StaffAccess) {
                    check(accesses.putIfAbsent(access.staffId, access) == null)
                }

                override fun find(
                    staffId: String,
                    accommodationId: String,
                    lock: Boolean,
                ) = accesses[staffId]?.takeIf {
                    it.accommodationId ==
                        accommodationId
                }

                override fun save(
                    access: StaffAccess,
                    expectedRevision: Long,
                ) {
                    check(accesses.getValue(access.staffId).revision == expectedRevision)
                    accesses[access.staffId] = access
                }
            }
        val changes =
            object : AccessChangeRepository {
                override fun append(change: AccessChange) {
                    check(!failHistory)
                    history.add(change)
                }

                override fun findPage(
                    accommodationId: String,
                    staffId: String?,
                    before: Instant?,
                    beforeId: String?,
                    limit: Int,
                ) = history.toList()
            }
        val work =
            object : AuthorizationUnitOfWork {
                override fun <T> execute(block: () -> T): T {
                    val saved = accesses.toMap()
                    val audits = history.toList()
                    val used = consumed
                    val tries = attempts
                    return try {
                        block()
                    } catch (failure: Throwable) {
                        accesses.clear()
                        accesses.putAll(saved)
                        history.clear()
                        history.addAll(audits)
                        consumed =
                            used
                        attempts = tries
                        throw failure
                    }
                }
            }
        val proof =
            object : ActionVerification {
                override fun verifyRevoke(
                    actor: AuthorizationActor,
                    actionDigest: AuthorizationVerificationAction,
                    proof: ActionProof?,
                ) = if (proof ==
                    null
                ) {
                    ActionVerificationResult(revokeVerified, "ACTION_VERIFICATION_REQUIRED")
                } else {
                    consume(actor, actionDigest, proof)
                }

                override fun request(
                    actor: AuthorizationActor,
                    actionDigest: AuthorizationVerificationAction,
                ): ActionChallengeResult {
                    expectedMaterial = actionDigest
                    return ActionChallengeResult("challenge")
                }

                override fun consume(
                    actor: AuthorizationActor,
                    actionDigest: AuthorizationVerificationAction,
                    proof: ActionProof,
                ): ActionVerificationResult {
                    attempts++
                    val accepted = !consumed && proof.code == "correct" && expectedMaterial == actionDigest
                    if (accepted) consumed = true
                    return ActionVerificationResult(accepted)
                }
            }
        val mutation =
            StaffAccessMutation(
                work,
                AuthorizationGuard(
                    actors,
                    properties,
                    permissionRepository,
                    repository,
                    com.diid.stayflow.authorization.domain.service
                        .AuthorizationPolicy(),
                    com.diid.stayflow.authorization.application.port.outbound
                        .StaffDutyReader { _, _, _ -> false },
                    com.diid.stayflow.authorization.application.port.outbound
                        .PropertyEntitlementReader { _, _ -> permissionRepository.findAll().map { it.code }.toSet() },
                ),
                actors,
                repository,
                permissionRepository,
                object : RoleTemplateRepository {
                    override fun findAll() = listOf(RoleTemplate("receptionist", "Receptionist", null, true, templatePermissions))
                },
                changes,
                proof,
                StaffAccessPolicy(),
                Clock.fixed(now, ZoneOffset.UTC),
                com.diid.stayflow.authorization.application.port.outbound
                    .AuthorizationAudit { },
            )

        fun challenge(
            actor: AuthorizationActor,
            codes: Set<String>,
            action: StaffAccessAction,
        ): ChangeStaffAccessCommand {
            val command = ChangeStaffAccessCommand(actor, "hotel", "target", codes, accesses.getValue("target").revision)
            mutation.request(command, action)
            return command.copy(proof = ActionProof("challenge", "correct"))
        }
    }
}
