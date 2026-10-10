package com.diid.stayflow.analytic.domain

import com.diid.stayflow.analytic.domain.model.ProcessStepStandard
import com.diid.stayflow.analytic.domain.model.ProcessStepTone
import com.diid.stayflow.analytic.domain.model.ProcessStepTone.BAD
import com.diid.stayflow.analytic.domain.model.ProcessStepTone.GOOD
import com.diid.stayflow.analytic.domain.model.ProcessStepTone.WARN
import com.diid.stayflow.analytic.domain.model.ProcessStepTone.WATCH
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

/** Mirrors the console's `process-step-standard.ts` and `toneAgainstStandard`. */
class ProcessStepToneTest {
    @Test fun `deviation is the percent above the reference, rounded half up, and absent without a positive reference`() {
        assertEquals(20, ProcessStepTone.deviationPercent(36.0, 30.0))
        assertEquals(-17, ProcessStepTone.deviationPercent(25.0, 30.0))
        assertEquals(3, ProcessStepTone.deviationPercent(10.25, 10.0))
        assertEquals(-2, ProcessStepTone.deviationPercent(9.75, 10.0), "Math.round(-2.5) is -2 in the console")
        assertEquals(3, ProcessStepTone.deviationPercent(206.0, 200.0))
        assertNull(ProcessStepTone.deviationPercent(10.0, null))
        assertNull(ProcessStepTone.deviationPercent(10.0, 0.0))
        assertNull(ProcessStepTone.deviationPercent(10.0, -5.0))
    }

    @Test fun `each band the deviation reaches adds one level`() {
        val bands = listOf(20, 40, 60, 80)
        assertEquals(0, ProcessStepTone.level(19, bands))
        assertEquals(1, ProcessStepTone.level(20, bands))
        assertEquals(2, ProcessStepTone.level(59, bands))
        assertEquals(4, ProcessStepTone.level(500, bands))
        assertEquals(0, ProcessStepTone.level(-40, bands))
        assertEquals(0, ProcessStepTone.level(100, emptyList()))
    }

    @Test fun `the first level is a watch, the third or the last band is bad`() {
        assertEquals(GOOD, ProcessStepTone.ofLevel(0, 4))
        assertEquals(WATCH, ProcessStepTone.ofLevel(1, 4))
        assertEquals(WARN, ProcessStepTone.ofLevel(2, 4))
        assertEquals(BAD, ProcessStepTone.ofLevel(3, 4))
        assertEquals(BAD, ProcessStepTone.ofLevel(4, 4))
        assertEquals(WATCH, ProcessStepTone.ofLevel(1, 3))
        assertEquals(WARN, ProcessStepTone.ofLevel(2, 3))
        assertEquals(BAD, ProcessStepTone.ofLevel(3, 3))
        assertEquals(BAD, ProcessStepTone.ofLevel(2, 2))
        assertEquals(BAD, ProcessStepTone.ofLevel(1, 1), "the last band is always bad")
        assertEquals(WATCH, ProcessStepTone.ofLevel(1, 2))
        assertEquals(GOOD, ProcessStepTone.ofLevel(0, 0))
    }

    @Test fun `a length reads against the standard of its step`() {
        val standard = ProcessStepStandard(100.0, listOf(20, 40, 60, 80))
        assertEquals(GOOD, ProcessStepTone.against(60.0, standard))
        assertEquals(GOOD, ProcessStepTone.against(119.0, standard))
        assertEquals(WATCH, ProcessStepTone.against(120.0, standard))
        assertEquals(WARN, ProcessStepTone.against(140.0, standard))
        assertEquals(BAD, ProcessStepTone.against(160.0, standard))
        assertEquals(BAD, ProcessStepTone.against(900.0, standard))
        assertEquals(WARN, ProcessStepTone.against(150.0, ProcessStepStandard(100.0, listOf(20, 40, 60))))
        assertEquals(BAD, ProcessStepTone.against(121.0, ProcessStepStandard(100.0, listOf(20))))
    }

    @Test fun `no standard is no verdict and never inferred`() {
        assertNull(ProcessStepTone.against(10_000.0, null))
        assertNull(ProcessStepTone.against(10_000.0, ProcessStepStandard(null, listOf(20, 40))))
        assertNull(ProcessStepTone.against(10_000.0, ProcessStepStandard(0.0, listOf(20, 40))))
    }

    @Test fun `the worst tone wins and tones without a verdict are skipped`() {
        assertEquals(BAD, ProcessStepTone.worst(listOf(GOOD, BAD, WATCH)))
        assertEquals(WARN, ProcessStepTone.worst(listOf(null, WATCH, WARN)))
        assertEquals(GOOD, ProcessStepTone.worst(listOf(null, GOOD)))
        assertNull(ProcessStepTone.worst(listOf(null, null)))
        assertNull(ProcessStepTone.worst(emptyList()))
    }
}
