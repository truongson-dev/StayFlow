package com.diid.stayflow.authorization.domain

import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffAccessJpaEntity
import com.diid.stayflow.authorization.adapter.outbound.persistence.mapper.AuthorizationPersistenceMapper
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.lang.reflect.Modifier
import java.time.Instant

class StaffAccessEncapsulationTest {
    private val now = Instant.parse("2026-09-07T00:00:00Z")
    private val owner = AuthorizationActor(AuthorizationActorType.OWNER, "owner")
    private val initial = AccessSnapshot(setOf("manager"), setOf("read"), setOf("read"))

    @Test fun `staff access exposes no state constructor copy or setters`() {
        val type = StaffAccess::class.java
        assertTrue(type.constructors.filterNot { it.isSynthetic }.isEmpty())
        assertFalse(type.methods.any { it.name == "copy" || it.name.startsWith("copy$") || it.name.startsWith("set") })
        assertTrue(
            type.declaredFields
                .filterNot { it.isSynthetic || Modifier.isStatic(it.modifiers) }
                .all { Modifier.isPrivate(it.modifiers) && Modifier.isFinal(it.modifiers) },
        )
    }

    @Test fun `snapshot isolates all input sets and rejects mutation through collection casts`() {
        val roles = linkedSetOf("manager")
        val permissions = linkedSetOf("read")
        val delegations = linkedSetOf("read")
        val snapshot = AccessSnapshot(roles, permissions, delegations)
        val (access, history) = StaffAccess.initialize("staff", "hotel", snapshot, owner, "init", now)
        val originalHash = access.hashCode()
        roles.clear()
        permissions.add("write")
        delegations.clear()
        assertEquals(initial, snapshot)
        assertEquals(initial.hashCode(), snapshot.hashCode())
        for (codes in listOf(snapshot.roleCodes, snapshot.permissionCodes, snapshot.delegatablePermissionCodes)) {
            assertThrows(UnsupportedOperationException::class.java) { (codes as MutableSet<String>).add("injected") }
            assertThrows(UnsupportedOperationException::class.java) { (codes as MutableSet<String>).clear() }
            val iterator = (codes as MutableSet<String>).iterator()
            iterator.next()
            assertThrows(UnsupportedOperationException::class.java) { iterator.remove() }
        }
        assertEquals(initial, history.after)
        assertEquals(initial, access.snapshot)
        assertEquals(originalHash, access.hashCode())
    }

    @Test fun `initialization and changes advance revision with exact immutable audit snapshots`() {
        val (access, initialHistory) = StaffAccess.initialize("staff", "hotel", initial, owner, "init", now)
        assertEquals(1L, access.revision)
        assertEquals("INITIALIZE_ACCESS", initialHistory.action)
        assertEquals(AccessSnapshot(emptySet(), emptySet(), emptySet()), initialHistory.before)
        assertEquals(access.snapshot, initialHistory.after)
        val after = AccessSnapshot(initial.roleCodes, setOf("read", "write"), initial.delegatablePermissionCodes)
        val (changed, history) = access.change(after, owner, "GRANT_PERMISSIONS", "change", now.plusSeconds(1))
        assertEquals(2L, changed.revision)
        assertEquals(1L, access.revision)
        assertEquals(initial, access.snapshot)
        assertEquals(initial, history.before)
        assertEquals(changed.snapshot, history.after)
        assertEquals(changed.revision, history.revision)
        assertEquals(access.createdAt, changed.createdAt)
        assertEquals(changed.updatedAt, history.occurredAt)
        assertNotEquals(access, changed)
        assertThrows(AuthorizationFailure::class.java) { changed.requireRevision(access.revision) }
        val exhausted = StaffAccess.rehydrate("staff", "hotel", Long.MAX_VALUE, initial, now, now)
        val failure =
            assertThrows(AuthorizationFailure::class.java) {
                exhausted.change(after, owner, "GRANT_PERMISSIONS", "overflow", now)
            }
        assertEquals("STAFF_ACCESS_REVISION_EXHAUSTED", failure.code)
    }

    @Test fun `persistence restores historical snapshots revision and audit without filtering old permission codes`() {
        val mapper = AuthorizationPersistenceMapper(ObjectMapper())
        val historical = AccessSnapshot(setOf("retired-role"), setOf("retired-permission"), setOf("retired-delegation"))
        // Historical rows did not constrain update ordering; restoration must retain that acceptance.
        val access = StaffAccess.rehydrate("staff", "hotel", 27, historical, now, now.minusSeconds(60))
        val restored =
            mapper.access(
                StaffAccessJpaEntity(
                    access.staffId,
                    access.accommodationId,
                    access.revision,
                    access.createdAt,
                    access.updatedAt,
                ),
                historical.roleCodes,
                historical.permissionCodes,
                historical.delegatablePermissionCodes,
            )
        assertNotSame(access, restored)
        assertEquals(access, restored)
        assertEquals(access.hashCode(), restored.hashCode())
        val (_, history) = restored.change(initial, owner, "APPLY_ROLES", "change", now.plusSeconds(1))
        assertEquals(history, mapper.change(mapper.change(history)))
        assertEquals(historical, history.before)
        assertEquals(28L, history.revision)
        assertThrows(IllegalArgumentException::class.java) { StaffAccess.rehydrate("staff", "hotel", -1, initial, now, now) }
    }
}
