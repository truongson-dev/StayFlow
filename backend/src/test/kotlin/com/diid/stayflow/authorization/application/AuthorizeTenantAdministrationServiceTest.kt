package com.diid.stayflow.authorization.application

import com.diid.stayflow.authorization.application.port.outbound.ActorContext
import com.diid.stayflow.authorization.application.port.outbound.ActorContextReader
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.port.outbound.PropertyContextReader
import com.diid.stayflow.authorization.application.port.outbound.StaffDutyReader
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeTenantAdministrationQuery
import com.diid.stayflow.authorization.application.service.AuthorizationGuard
import com.diid.stayflow.authorization.application.service.AuthorizeTenantAdministrationService
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationPropertyContext
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import com.diid.stayflow.authorization.domain.service.AuthorizationPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class AuthorizeTenantAdministrationServiceTest {
    @Test fun `authority is current active scoped membership independent of unrelated permission catalog`() {
        val world = World()
        assertTrue(world.service.execute(world.manager).allowed)
        assertTrue(world.service.execute(world.manager.copy(actor = AuthorizationActorContext("OWNER", "owner", null))).allowed)
        assertEquals("NOT_FOUND", world.service.execute(world.manager.copy(accommodationId = "other")).failureKind)
        assertEquals(
            "UNAUTHENTICATED",
            world.service.execute(world.manager.copy(actor = AuthorizationActorContext("ADMIN", "admin", null))).failureKind,
        )
        world.roles = emptySet()
        assertFalse(world.service.execute(world.manager).allowed)
        world.roles = setOf("manager")
        world.active = false
        assertEquals("UNAUTHENTICATED", world.service.execute(world.manager).failureKind)
    }

    @Test fun `requested locks keep current actor tenant and access facts stable and never replace real identity`() {
        val world = World()
        assertTrue(world.service.execute(world.manager.copy(lock = true)).allowed)
        assertEquals(listOf("actor:manager:true", "property:hotel:true", "access:manager:hotel:true"), world.reads)
    }

    private class World {
        var active = true
        var roles = setOf("manager")
        val reads = mutableListOf<String>()
        val manager = AuthorizeTenantAdministrationQuery(AuthorizationActorContext("STAFF", "manager", "hotel"), "hotel")
        val service =
            AuthorizeTenantAdministrationService(
                object : AuthorizationUnitOfWork {
                    override fun <T> execute(block: () -> T): T = block()
                },
                AuthorizationGuard(
                    object : ActorContextReader {
                        override fun find(
                            actor: AuthorizationActor,
                            lock: Boolean,
                        ): ActorContext {
                            reads += "actor:${actor.id}:$lock"
                            return ActorContext(actor, active)
                        }
                    },
                    object : PropertyContextReader {
                        override fun find(
                            accommodationId: String,
                            lock: Boolean,
                        ): AuthorizationPropertyContext {
                            reads += "property:$accommodationId:$lock"
                            return AuthorizationPropertyContext(accommodationId, "owner", true, true)
                        }
                    },
                    object : PermissionRepository {
                        override fun findAll() = error("Tenant authority must not depend on an unrelated permission")
                    },
                    object : StaffAccessRepository {
                        override fun find(
                            staffId: String,
                            accommodationId: String,
                            lock: Boolean,
                        ): StaffAccess? {
                            reads += "access:$staffId:$accommodationId:$lock"
                            return if (staffId == "manager" && accommodationId == "hotel") {
                                StaffAccess.rehydrate(
                                    staffId,
                                    accommodationId,
                                    3,
                                    AccessSnapshot(roles, emptySet(), emptySet()),
                                    Instant.EPOCH,
                                    Instant.EPOCH,
                                )
                            } else {
                                null
                            }
                        }

                        override fun create(access: StaffAccess) = error("Read must not write")

                        override fun save(
                            access: StaffAccess,
                            expectedRevision: Long,
                        ) = error("Read must not write")
                    },
                    AuthorizationPolicy(),
                    StaffDutyReader { _, _, _ -> error("A tenant administrator is exempt from work shifts") },
                    com.diid.stayflow.authorization.application.port.outbound
                        .PropertyEntitlementReader { _, _ -> emptySet() },
                ),
            )
    }
}
