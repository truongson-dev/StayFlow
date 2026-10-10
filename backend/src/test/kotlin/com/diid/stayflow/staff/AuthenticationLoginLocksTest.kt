package com.diid.stayflow.staff

import com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.result.LockLoginIdentitiesResult
import com.diid.stayflow.staff.adapter.outbound.crosscontext.AuthenticationStaffIdentityAdapter
import com.diid.stayflow.staff.application.port.outbound.StaffActor
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.mockito.Mockito.mock

class AuthenticationLoginLocksTest {
    private var outcome = LockLoginIdentitiesResult.LOCKED
    private val adapter =
        AuthenticationStaffIdentityAdapter(
            mock(ReadCurrentIdentityUseCase::class.java),
            mock(ReadActorContextUseCase::class.java),
            LockLoginIdentitiesUseCase { outcome },
        )

    @ParameterizedTest
    @ValueSource(strings = ["OWNER", "STAFF"])
    fun `locked identities allow the operation to continue`(type: String) {
        adapter.prepareLocks(listOf(StaffActor(type, "actor", if (type == "STAFF") "hotel" else null)), emptyList())
    }

    @ParameterizedTest
    @ValueSource(strings = ["OWNER", "STAFF"])
    fun `stale identities become the local reload conflict`(type: String) {
        outcome = LockLoginIdentitiesResult.STATE_CHANGED
        val failure =
            assertThrows(StaffFailure::class.java) {
                adapter.prepareLocks(
                    listOf(
                        StaffActor(
                            type,
                            "actor",
                            if (type ==
                                "STAFF"
                            ) {
                                "hotel"
                            } else {
                                null
                            },
                        ),
                    ),
                    emptyList(),
                )
            }
        assertEquals("STAFF_CONFLICT", failure.code)
        assertEquals(StaffFailureKind.CONFLICT, failure.kind)
    }
}
