package com.diid.stayflow.authorization

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.result.LockLoginIdentitiesResult
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.AuthenticationAdminIdentityAdapter
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AdminActor
import com.diid.stayflow.authorization.domain.model.AdminActorType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock

class AuthenticationLoginLocksTest {
    private var outcome = LockLoginIdentitiesResult.LOCKED
    private val adapter =
        AuthenticationAdminIdentityAdapter(
            mock(ReadCurrentIdentityUseCase::class.java),
            mock(ReadActorContextUseCase::class.java),
            LockLoginIdentitiesUseCase { outcome },
            mock(ReadAgencyMemberContextUseCase::class.java),
        )

    @Test
    fun `locked identities allow the operation to continue`() {
        adapter.prepareLocks(listOf(AdminActor(AdminActorType.AGENCY, "member")))
    }

    @Test
    fun `stale identities become the local reload conflict`() {
        outcome = LockLoginIdentitiesResult.STATE_CHANGED
        val failure =
            assertThrows(AuthorizationFailure::class.java) { adapter.prepareLocks(listOf(AdminActor(AdminActorType.AGENCY, "member"))) }
        assertEquals("AUTHORIZATION_CONFLICT", failure.code)
        assertEquals(AuthorizationFailureKind.CONFLICT, failure.kind)
    }
}
