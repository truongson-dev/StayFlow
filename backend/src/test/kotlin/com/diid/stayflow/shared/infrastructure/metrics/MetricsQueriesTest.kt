package com.diid.stayflow.shared.infrastructure.metrics

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource

class MetricsQueriesTest {
    @Test fun `a snapshot query runs on the same pool but is cancelled after the timeout`() {
        val source = DriverManagerDataSource("jdbc:h2:mem:metrics-queries;DB_CLOSE_DELAY=-1", "sa", "")
        val shared = JdbcTemplate(source)
        val bounded = MetricsQueries.bounded(shared)
        assertSame(source, bounded.dataSource)
        assertEquals(5, bounded.queryTimeout)
        assertEquals(-1, shared.queryTimeout, "the template other code uses is left untouched")
    }
}
