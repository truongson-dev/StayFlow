package com.diid.stayflow.authentication

import org.junit.jupiter.api.Assertions.assertTrue
import org.springframework.jdbc.core.JdbcTemplate
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.LockSupport

/** Pause a real repository call after its lock, then observe the other transaction actually waiting in PostgreSQL. */
class LoginIdentityConcurrency(
    private val jdbc: JdbcTemplate,
) {
    private val locked = CountDownLatch(1)
    private val release = CountDownLatch(1)

    @Volatile private var holder: Thread? = null

    @Volatile private var pid = 0

    fun afterLock() {
        if (Thread.currentThread() != holder || locked.count == 0L) return
        pid = jdbc.queryForObject("select pg_backend_pid()", Int::class.java)!!
        locked.countDown()
        check(release.await(15, TimeUnit.SECONDS)) { "Test did not release the first transaction" }
    }

    fun <A, B> race(
        first: () -> A,
        second: () -> B,
    ): Pair<A, B> {
        val pool = Executors.newFixedThreadPool(2)
        try {
            val a =
                pool.submit(
                    Callable {
                        holder = Thread.currentThread()
                        first()
                    },
                )
            assertTrue(locked.await(15, TimeUnit.SECONDS), "First transaction did not reach its login lock")
            val b = pool.submit(Callable { second() })
            val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
            var waiting = false
            while (!waiting && System.nanoTime() < deadline) {
                waiting = jdbc.queryForObject(
                    "select exists(select 1 from pg_stat_activity where ? = any(pg_blocking_pids(pid)))",
                    Boolean::class.java,
                    pid,
                ) == true
                if (!waiting) LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(10))
            }
            assertTrue(waiting, "Second transaction never waited for the first transaction's database lock")
            release.countDown()
            return a.get(15, TimeUnit.SECONDS) to b.get(15, TimeUnit.SECONDS)
        } finally {
            release.countDown()
            pool.shutdownNow()
            assertTrue(pool.awaitTermination(20, TimeUnit.SECONDS), "Concurrent transactions did not finish")
            holder = null
        }
    }
}
