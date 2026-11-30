package com.diid.stayflow.authorization.application

import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.ListPermissionsQuery
import com.diid.stayflow.authorization.application.query.ListRoleTemplatesQuery
import com.diid.stayflow.authorization.application.service.AuthorizationGuard
import com.diid.stayflow.authorization.application.service.ListPermissionsService
import com.diid.stayflow.authorization.application.service.ListRoleTemplatesService
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.RoleTemplateRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.calls
import org.mockito.Mockito.mock
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions

class AuthorizationCatalogQueryTest {
    private val work =
        object : AuthorizationUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val guard = mock(AuthorizationGuard::class.java)
    private val permissions = mock(PermissionRepository::class.java)
    private val roles = mock(RoleTemplateRepository::class.java)
    private val listPermissions = ListPermissionsService(work, guard, permissions)
    private val listRoles = ListRoleTemplatesService(work, guard, roles)

    @Test fun `catalog queries map application actor and preserve authorization checks`() {
        val actor = AuthorizationActorContext("STAFF", "staff", "hotel")
        val expected = AuthorizationActor(AuthorizationActorType.STAFF, "staff", "hotel")
        assertTrue(listPermissions.execute(ListPermissionsQuery(actor)).isEmpty())
        assertTrue(listRoles.execute(ListRoleTemplatesQuery(actor)).isEmpty())
        verify(guard, times(2)).requireCatalog(expected)
        verify(permissions).findAll()
        verify(roles).findAll()
    }

    @Test fun `unknown actor and the migration history names fail before catalog access`() {
        val calls =
            listOf("UNKNOWN", "SYSTEM").map { AuthorizationActorContext(it, "staff", "hotel") }.flatMap { actor ->
                listOf<() -> Unit>(
                    { listPermissions.execute(ListPermissionsQuery(actor)) },
                    { listRoles.execute(ListRoleTemplatesQuery(actor)) },
                )
            }
        calls.forEach { call ->
            val failure = assertThrows(AuthorizationFailure::class.java) { call() }
            assertEquals(AuthorizationFailureKind.UNAUTHENTICATED, failure.kind)
        }
        verifyNoInteractions(guard, permissions, roles)
    }
}
