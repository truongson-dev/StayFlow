package com.diid.stayflow.authentication.domain

import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.VerificationScope
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class VerificationScopeTest {
    @Test fun `scope is explicit stable and disjoint from account flows`() {
        val scope = VerificationScope.action("property.accommodation.suspend", "hotel-a")
        assertEquals(scope, VerificationScope.action("property.accommodation.suspend", "hotel-a"))
        assertNotEquals(scope, VerificationScope.action("property.accommodation.suspend", "hotel-b"))
        assertNotEquals(scope, VerificationScope.action("staff.create-manager", "hotel-a"))
        scope.requirePurpose(ChallengePurpose.ACTION_VERIFICATION)
        for (purpose in ChallengePurpose.entries.filter { it != ChallengePurpose.ACTION_VERIFICATION }) {
            VerificationScope.Account.requirePurpose(purpose)
            assertThrows(IllegalArgumentException::class.java) { scope.requirePurpose(purpose) }
        }
        assertThrows(
            IllegalArgumentException::class.java,
        ) { VerificationScope.Account.requirePurpose(ChallengePurpose.ACTION_VERIFICATION) }
    }

    @Test fun `copy and persistence restore cannot bypass scope invariants`() {
        assertThrows(IllegalArgumentException::class.java) { VerificationScope.Account.copy(targetId = "hotel") }
        val scope = VerificationScope.action("property.suspend", "hotel")
        assertThrows(IllegalArgumentException::class.java) { scope.copy(targetId = "") }
        assertThrows(IllegalArgumentException::class.java) { VerificationScope.restore("account", "hotel") }
    }

    @Test fun `scope rejects implicit wildcard empty target or invalid operation`() {
        for (operation in listOf("", "account", "property:suspend", "A", "a".repeat(161))) {
            assertThrows(IllegalArgumentException::class.java) { VerificationScope.action(operation, "hotel") }
        }
        for (target in listOf("", " ", "a".repeat(513))) {
            assertThrows(IllegalArgumentException::class.java) { VerificationScope.action("property.suspend", target) }
        }
    }
}
