package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessStep
import com.diid.stayflow.analytic.domain.model.TimedProcessStep
import java.time.Instant

/**
 * What a process knows from the business that must stand in its case before a screen's step is applied, so the step finds
 * the token where the screen means it to be: the server steps, each at the moment it happened, which the walker applies
 * first as StayFlow's own facts.
 */
interface ProcessStepPreparation {
    val processId: String

    /** The steps to apply before [step], reported at [at], to a case with [history]; none when nothing is missing. */
    fun before(
        history: List<ProcessEvent>,
        step: ProcessStep,
        at: Instant,
    ): List<TimedProcessStep>
}
