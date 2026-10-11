package com.diid.stayflow.billing.domain.model

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class ProRataTest {
    @Test fun `shares follow the weights and add up to the total`() {
        assertEquals(listOf(0L, 2L, 8L), ProRata.split(10, listOf(1, 3, 7)))
        assertEquals(listOf(33L, 33L, 34L), ProRata.split(100, listOf(100, 100, 100)))
    }

    @Test fun `a zero weight takes nothing and the rest lands on the last positive weight`() {
        assertEquals(listOf(5L, 5L, 0L), ProRata.split(10, listOf(1, 1, 0)))
        assertEquals(listOf(0L, 0L), ProRata.split(0, listOf(1, 1)))
    }

    @Test fun `no weight at all shares nothing`() {
        assertEquals(listOf(0L, 0L), ProRata.split(10, listOf(0, 0)))
        assertEquals(emptyList<Long>(), ProRata.split(10, emptyList()))
    }

    @Test fun `large money stays exact`() {
        val shares = ProRata.split(9_000_000_000_000_000L, listOf(3_000_000_000_000L, 6_000_000_000_000L))
        assertEquals(listOf(3_000_000_000_000_000L, 6_000_000_000_000_000L), shares)
    }
}
