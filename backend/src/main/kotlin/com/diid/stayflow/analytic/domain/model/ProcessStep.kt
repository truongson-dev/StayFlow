package com.diid.stayflow.analytic.domain.model

import java.time.Instant

/** Who asks for a step: a person's screen may touch human activities only, StayFlow's own facts also the machine's. */
enum class ProcessStepOrigin { CLIENT, SERVER }

/**
 * One transition of a token at an activity. [next] names the element the token goes on to when the process leaves it
 * a choice; [attributes] go on every event the step records. A server fact that completes an activity the token has not
 * reached yet carries the activities before it along; [via] names the one of them that settles the way when the process
 * leaves a choice, which only a fact that knows what was decided can say.
 */
data class ProcessStep(
    val elementId: String,
    val lifecycle: ProcessLifecycle,
    val next: String? = null,
    val attributes: Map<String, Any?> = emptyMap(),
    val via: String? = null,
)

/** A step at the moment it happened, for facts that know the time of each step they carry. */
data class TimedProcessStep(
    val step: ProcessStep,
    val at: Instant,
)
