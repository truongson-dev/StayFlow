package com.diid.stayflow.property

import com.diid.stayflow.authentication.application.port.inbound.CreateOwnerAccountUseCase
import com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadOwnerContactsUseCase
import com.diid.stayflow.authentication.application.result.LockLoginIdentitiesResult
import com.diid.stayflow.property.adapter.outbound.crosscontext.AuthenticationCustomerAccountsAdapter
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock

class AuthenticationLoginLocksTest {
    private var outcome = LockLoginIdentitiesResult.LOCKED
    private val adapter =
        AuthenticationCustomerAccountsAdapter(
            mock(CreateOwnerAccountUseCase::class.java),
            mock(ReadActorContextUseCase::class.java),
            mock(ReadOwnerContactsUseCase::class.java),
            LockLoginIdentitiesUseCase { outcome },
        )

    @Test
    fun `locked identities allow the operation to continue`() {
        adapter.prepareLocks("agency", "owner", "new@example.test")
    }

    @Test
    fun `stale identities become the local reload conflict`() {
        outcome = LockLoginIdentitiesResult.STATE_CHANGED
        val failure = assertThrows(PropertyFailure::class.java) { adapter.prepareLocks("agency", "owner", "new@example.test") }
        assertEquals("PROPERTY_CONFLICT", failure.code)
        assertEquals(PropertyFailureKind.CONFLICT, failure.kind)
    }
}
