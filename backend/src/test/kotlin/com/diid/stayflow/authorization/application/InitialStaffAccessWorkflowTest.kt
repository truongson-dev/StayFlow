package com.diid.stayflow.authorization.application

import com.diid.stayflow.authorization.application.command.InitializeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.outbound.ActorContext
import com.diid.stayflow.authorization.application.port.outbound.ActorContextReader
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.port.outbound.CurrentActorReader
import com.diid.stayflow.authorization.application.port.outbound.PropertyContextReader
import com.diid.stayflow.authorization.application.query.PreviewInitialStaffAccessQuery
import com.diid.stayflow.authorization.application.service.AuthorizationGuard
import com.diid.stayflow.authorization.application.service.InitialStaffAccessWorkflow
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.model.AccessChange
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.AuthorizationPropertyContext
import com.diid.stayflow.authorization.domain.model.Permission
import com.diid.stayflow.authorization.domain.model.RoleTemplate
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.port.outbound.AccessChangeRepository
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.RoleTemplateRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import com.diid.stayflow.authorization.domain.service.AuthorizationPolicy
import com.diid.stayflow.authorization.domain.service.InitialStaffAccessPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class InitialStaffAccessWorkflowTest {
    @Test fun `creation inserts first revision with exact template snapshot and empty delegation`() {
        val f = Fixture()
        val preview = f.preview()
        val result = f.workflow.initialize(InitializeStaffAccessCommand("hotel", "new-staff", "receptionist", preview.snapshot))
        assertEquals(1L, result.revision)
        assertEquals(preview.permissionCodes, result.permissionCodes)
        assertTrue(result.delegatablePermissionCodes.isEmpty())
        assertEquals("INITIALIZE_ACCESS", f.history.single().action)
        assertEquals(AccessSnapshot(emptySet(), emptySet(), emptySet()), f.history.single().before)
        assertEquals(f.accesses.getValue("new-staff").snapshot, f.history.single().after)
    }

    @Test fun `template drift invalidates creation before any root or history write`() {
        val f = Fixture()
        val preview = f.preview()
        f.templatePermissions = emptySet()
        assertEquals(
            "STAFF_ACCESS_TEMPLATE_CONFLICT",
            assertThrows(AuthorizationFailure::class.java) {
                f.workflow.initialize(InitializeStaffAccessCommand("hotel", "new-staff", "receptionist", preview.snapshot))
            }.code,
        )
        assertTrue(f.accesses.isEmpty())
        assertTrue(f.history.isEmpty())
    }

    @Test fun `history failure rolls the new root back`() {
        val f = Fixture()
        val preview = f.preview()
        f.failHistory = true
        assertThrows(IllegalStateException::class.java) {
            f.workflow.initialize(InitializeStaffAccessCommand("hotel", "new-staff", "receptionist", preview.snapshot))
        }
        assertTrue(f.accesses.isEmpty())
        assertTrue(f.history.isEmpty())
    }

    @Test fun `duplicate initialization never replaces existing roles permissions or history`() {
        val f = Fixture()
        val command = InitializeStaffAccessCommand("hotel", "new-staff", "receptionist", f.preview().snapshot)
        f.workflow.initialize(command)
        val before = f.accesses.toMap()
        assertEquals("STAFF_ACCESS_ALREADY_EXISTS", assertThrows(AuthorizationFailure::class.java) { f.workflow.initialize(command) }.code)
        assertEquals(before, f.accesses)
        assertEquals(1, f.history.size)
    }

    @Test fun `foreign scope and inactive target cannot be initialized`() {
        val f = Fixture()
        val snapshot = f.preview().snapshot
        assertThrows(AuthorizationFailure::class.java) {
            f.workflow.initialize(InitializeStaffAccessCommand("foreign", "new-staff", "receptionist", snapshot))
        }
        f.targetActive = false
        assertEquals(
            "STAFF_UNAVAILABLE",
            assertThrows(AuthorizationFailure::class.java) {
                f.workflow.initialize(InitializeStaffAccessCommand("hotel", "new-staff", "receptionist", snapshot))
            }.code,
        )
        assertTrue(f.accesses.isEmpty())
    }

    private class Fixture {
        val now = Instant.parse("2026-09-06T12:00:00Z")
        val owner = AuthorizationActor(AuthorizationActorType.OWNER, "owner", null)
        val accesses = mutableMapOf<String, StaffAccess>()
        val history = mutableListOf<AccessChange>()
        var templatePermissions = setOf("staff.account.read")
        var failHistory = false
        var targetActive = true
        val actors =
            object : ActorContextReader {
                override fun find(
                    actor: AuthorizationActor,
                    lock: Boolean,
                ): ActorContext? =
                    when {
                        actor == owner -> ActorContext(owner, true)
                        actor.id == "new-staff" && actor.accommodationId == "hotel" -> ActorContext(actor, targetActive)
                        else -> null
                    }
            }
        val properties =
            object : PropertyContextReader {
                override fun find(
                    accommodationId: String,
                    lock: Boolean,
                ) = if (accommodationId ==
                    "hotel"
                ) {
                    AuthorizationPropertyContext("hotel", "owner", true, true)
                } else {
                    null
                }
            }
        val permissions =
            object : PermissionRepository {
                override fun findAll() =
                    listOf("staff.account.read", "staff.account.create").map { Permission(it, "staff", it, null, true, true) }
            }
        val repository =
            object : StaffAccessRepository {
                override fun find(
                    staffId: String,
                    accommodationId: String,
                    lock: Boolean,
                ) = accesses[staffId]?.takeIf {
                    it.accommodationId ==
                        accommodationId
                }

                override fun create(access: StaffAccess) {
                    check(accesses.putIfAbsent(access.staffId, access) == null)
                }

                override fun save(
                    access: StaffAccess,
                    expectedRevision: Long,
                ) {
                    check(accesses.getValue(access.staffId).revision == expectedRevision)
                    accesses[access.staffId] = access
                }
            }
        val work =
            object : AuthorizationUnitOfWork {
                override fun <T> execute(block: () -> T): T {
                    val previous = accesses.toMap()
                    val audit = history.toList()
                    return try {
                        block()
                    } catch (failure: Throwable) {
                        accesses.clear()
                        accesses.putAll(previous)
                        history.clear()
                        history.addAll(audit)
                        throw failure
                    }
                }
            }
        val changes =
            object : AccessChangeRepository {
                override fun append(change: AccessChange) {
                    check(!failHistory)
                    history += change
                }

                override fun findPage(
                    accommodationId: String,
                    staffId: String?,
                    before: Instant?,
                    beforeId: String?,
                    limit: Int,
                ) = history.toList()
            }
        val workflow =
            InitialStaffAccessWorkflow(
                work,
                object : CurrentActorReader {
                    override fun requireCurrent() = owner
                },
                AuthorizationGuard(
                    actors,
                    properties,
                    permissions,
                    repository,
                    AuthorizationPolicy(),
                    com.diid.stayflow.authorization.application.port.outbound
                        .StaffDutyReader { _, _, _ -> false },
                    com.diid.stayflow.authorization.application.port.outbound
                        .PropertyEntitlementReader { _, _ -> permissions.findAll().map { it.code }.toSet() },
                ),
                actors,
                repository,
                permissions,
                object : RoleTemplateRepository {
                    override fun findAll() = listOf(RoleTemplate("receptionist", "Receptionist", null, true, templatePermissions))
                },
                changes,
                InitialStaffAccessPolicy(),
                Clock.fixed(now, ZoneOffset.UTC),
            )

        fun preview() = workflow.preview(PreviewInitialStaffAccessQuery("hotel", "receptionist"))
    }
}
