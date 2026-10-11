package com.diid.stayflow.pmsautomation.application.port.outbound

import com.diid.stayflow.pmsautomation.domain.model.GuardBar
import com.diid.stayflow.pmsautomation.domain.model.NavigationAnswer
import com.diid.stayflow.pmsautomation.domain.model.NavigationEvidence
import com.diid.stayflow.pmsautomation.domain.model.NavigationGrant
import com.diid.stayflow.pmsautomation.domain.model.NavigationQuestion

interface NavigationAccess {
    /** The current actor of the hotel and what it may do with its PMS; refused when it may do nothing. */
    fun current(accommodationId: String): NavigationGrant
}

interface NavigationDecisionModel {
    /** [guard]: the bar a GUARD question's YES must clear, set by the server; null for any other question. */
    fun decide(
        goal: String,
        expect: List<String>,
        question: NavigationQuestion,
        guard: GuardBar?,
    ): NavigationAnswer
}

interface NavigationDescriptionModel {
    fun describe(
        evidence: NavigationEvidence,
        previous: String?,
    ): String
}
