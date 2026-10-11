package com.diid.stayflow.authorization.application

import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.query.ReadStaffAccessQuery
import com.diid.stayflow.authorization.application.service.ReadStaffAccessBatchService
import com.diid.stayflow.authorization.application.service.ReadStaffAccessService
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.Permission
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessBatchRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import com.diid.stayflow.authorization.domain.service.EffectiveAccessPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Test
import java.time.Instant

class ReadStaffAccessProjectionTest {
    @Test fun `single and batch reads filter permissions without altering stored snapshot or revision`() {
        val raw =
            AccessSnapshot(
                setOf("receptionist"),
                setOf("read", "retired", "owner-only", "unknown"),
                setOf("read", "retired", "owner-only", "unknown"),
            )
        val access = StaffAccess.rehydrate("staff", "hotel", 8, raw, Instant.EPOCH, Instant.EPOCH)
        val repository =
            object : StaffAccessRepository {
                override fun find(
                    staffId: String,
                    accommodationId: String,
                    lock: Boolean,
                ) = access
                    .takeIf { it.staffId == staffId && it.accommodationId == accommodationId }

                override fun create(access: StaffAccess) = error("Read must not create")

                override fun save(
                    access: StaffAccess,
                    expectedRevision: Long,
                ) = error("Read must not save")
            }
        val permissions =
            object : PermissionRepository {
                override fun findAll() =
                    listOf(
                        Permission("read", "property", "Read", null, true, true),
                        Permission("retired", "property", "Retired", null, true, false),
                        Permission("owner-only", "property", "Owner only", null, false, true),
                    )
            }
        val work =
            object : AuthorizationUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            }
        val policy = EffectiveAccessPolicy()
        val single =
            ReadStaffAccessService(work, repository, permissions, policy)
                .execute(ReadStaffAccessQuery("staff", "hotel"))!!
        val batch =
            ReadStaffAccessBatchService(work, StaffAccessBatchRepository { _, _ -> listOf(access) }, permissions, policy)
                .execute("hotel", setOf("staff"))
                .single()
        assertEquals(single, batch)
        assertEquals(8L, single.revision)
        assertEquals(setOf("read"), single.permissionCodes)
        assertEquals(setOf("read"), single.delegatablePermissionCodes)
        assertEquals(raw.roleCodes, single.roleCodes)
        assertSame(raw, access.snapshot)
        assertEquals(setOf("read", "retired", "owner-only", "unknown"), access.snapshot.permissionCodes)
        assertEquals(8L, access.revision)
        assertEquals(Instant.EPOCH, access.updatedAt)
    }
}
