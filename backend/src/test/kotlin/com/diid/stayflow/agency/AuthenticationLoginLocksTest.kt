package com.diid.stayflow.agency

import com.diid.stayflow.agency.adapter.outbound.crosscontext.AuthenticationAgencyCredentialsAdapter
import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.exception.AgencyFailureKind
import com.diid.stayflow.authentication.application.port.inbound.ChangeLoginEmailUseCase
import com.diid.stayflow.authentication.application.port.inbound.CreateAgencyCredentialUseCase
import com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase
import com.diid.stayflow.authentication.application.port.inbound.RevokeAgencySessionsUseCase
import com.diid.stayflow.authentication.application.result.LockLoginIdentitiesResult
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock

class AuthenticationLoginLocksTest {
    private var outcome = LockLoginIdentitiesResult.LOCKED
    private val adapter =
        AuthenticationAgencyCredentialsAdapter(
            mock(CreateAgencyCredentialUseCase::class.java),
            mock(ChangeLoginEmailUseCase::class.java),
            mock(RevokeAgencySessionsUseCase::class.java),
            LockLoginIdentitiesUseCase { outcome },
        )

    @Test
    fun `locked identities allow the operation to continue`() {
        adapter.prepareLocks(listOf("member"), listOf("new@example.test"))
    }

    @Test
    fun `stale identities become the local reload conflict`() {
        outcome = LockLoginIdentitiesResult.STATE_CHANGED
        val failure = assertThrows(AgencyFailure::class.java) { adapter.prepareLocks(listOf("member"), listOf("new@example.test")) }
        assertEquals("AGENCY_ACCOUNT_CHANGED", failure.code)
        assertEquals(AgencyFailureKind.CONFLICT, failure.kind)
    }
}
