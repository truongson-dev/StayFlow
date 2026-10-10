package com.diid.stayflow.communication

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult
import com.diid.stayflow.communication.adapter.outbound.crosscontext.AuthorizationCommunicationAdapter
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class AuthorizationCommunicationAdapterTest {
    @Test fun `authorization reason survives the context boundary`() {
        for (code in listOf(
            "WORK_SHIFT_REQUIRED",
            "SUBSCRIPTION_FEATURE_UNAVAILABLE",
            "SUBSCRIPTION_REQUIRED",
            "PERMISSION_DENIED",
            null,
        )) {
            val adapter =
                AuthorizationCommunicationAdapter(AuthorizeActionUseCase { AuthorizationDecisionResult(false, code, "FORBIDDEN") })
            val failure =
                assertThrows(CommunicationFailure::class.java) {
                    adapter.require(
                        CommunicationActor(CommunicationActorKind.STAFF, "staff", "hotel"),
                        "hotel",
                        "communication.channel.read",
                        false,
                    )
                }
            assertEquals(code ?: "COMMUNICATION_FORBIDDEN", failure.code)
        }
    }
}
