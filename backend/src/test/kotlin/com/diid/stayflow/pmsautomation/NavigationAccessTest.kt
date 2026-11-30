package com.diid.stayflow.pmsautomation

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult
import com.diid.stayflow.pmsautomation.adapter.outbound.crosscontext.NavigationAccessAdapter
import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailure
import com.diid.stayflow.pmsautomation.domain.model.NavigationPurpose
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.result.AccommodationPmsModeResult
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class NavigationAccessTest {
    @Test fun `every call rechecks identity hotel permission and PMS mode`() {
        var identity: AuthenticatedIdentityResult? = AuthenticatedIdentityResult("STAFF", "staff", "hotel", null, emptySet(), emptySet())
        var granted = setOf("property.pms_sync.onboard", "property.pms_sync.realtime")
        var native = false
        var checks = 0
        val adapter =
            NavigationAccessAdapter(
                ReadCurrentIdentityUseCase { identity },
                AuthorizeActionUseCase {
                    checks++
                    AuthorizationDecisionResult(it.permissionCode in granted)
                },
                object : ReadAccommodationPmsModeUseCase {
                    override fun execute(accommodationId: String) =
                        AccommodationPmsModeResult(accommodationId, "owner", "active", "Asia/Ho_Chi_Minh", "external", native)
                },
            )
        val both = adapter.current("hotel")
        assertEquals("staff", both.actor.id)
        assertEquals(setOf(NavigationPurpose.ONBOARD, NavigationPurpose.READ), both.purposes)
        // The PMS sync permission alone reads by the active recipe and onboards nothing.
        granted = setOf("property.pms_sync.realtime")
        val reader = adapter.current("hotel")
        assertEquals(setOf(NavigationPurpose.READ), reader.purposes)
        assertEquals("staff", reader.actorFor(NavigationPurpose.READ).id)
        assertEquals(
            "NAVIGATION_FORBIDDEN",
            assertThrows(NavigationFailure::class.java) { reader.actorFor(NavigationPurpose.ONBOARD) }.code,
        )
        granted = setOf("property.pms_sync.onboard")
        assertEquals(setOf(NavigationPurpose.ONBOARD), adapter.current("hotel").purposes)
        granted = emptySet()
        assertEquals("NAVIGATION_FORBIDDEN", assertThrows(NavigationFailure::class.java) { adapter.current("hotel") }.code)
        granted = setOf("property.pms_sync.onboard", "property.pms_sync.realtime")
        native = true
        assertEquals("NAVIGATION_NATIVE_PMS", assertThrows(NavigationFailure::class.java) { adapter.current("hotel") }.code)
        assertEquals(10, checks)
        assertEquals("NAVIGATION_NOT_FOUND", assertThrows(NavigationFailure::class.java) { adapter.current("other") }.code)
        identity = identity!!.copy(type = "GUEST")
        assertEquals("NAVIGATION_FORBIDDEN", assertThrows(NavigationFailure::class.java) { adapter.current("hotel") }.code)
        identity = null
        assertEquals("NAVIGATION_UNAUTHENTICATED", assertThrows(NavigationFailure::class.java) { adapter.current("hotel") }.code)
        assertEquals(10, checks)
    }
}
