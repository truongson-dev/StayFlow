package com.diid.stayflow.einvoice.adapter.outbound.persistence

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceProviderLocks
import com.diid.stayflow.einvoice.domain.exception.conflict
import java.sql.Connection
import java.time.Duration
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock
import javax.sql.DataSource

/**
 * Serializes MISA operations per `(accommodation, serial)` without pinning pooled connections while waiting: callers
 * of this instance queue on an in-memory fair lock first, and only its holder borrows a connection to take the
 * session-level PostgreSQL advisory lock on `(accommodation, einvoice:provider:<serial>)` that blue and green share.
 * The advisory lock is polled with `pg_try_advisory_lock`, returning the connection between tries, and is held on
 * that connection for the whole operation; it ends with the connection even if the process dies. A caller that
 * cannot get both within [wait] fails with `EINVOICE_CONFLICT`.
 */
class JdbcEinvoiceProviderLocks(
    private val dataSource: DataSource,
    private val wait: Duration = Duration.ofSeconds(30),
    private val retry: Duration = Duration.ofMillis(200),
) : EinvoiceProviderLocks {
    private val local = ConcurrentHashMap<Pair<String, String>, LocalLock>()

    /** [users] counts holders and waiters so an idle key leaves the map. */
    private class LocalLock {
        val lock = ReentrantLock(true)
        var users = 0
    }

    override fun <T> withLock(
        accommodationId: String,
        serial: String,
        block: () -> T,
    ): T {
        val deadline = System.nanoTime() + wait.toNanos()
        val key = accommodationId to serial
        val advisoryKey = "einvoice:provider:$serial"
        val entry = local.compute(key) { _, held -> (held ?: LocalLock()).also { it.users++ } }!!
        try {
            if (!entry.lock.tryLock(wait.toNanos(), TimeUnit.NANOSECONDS)) busy()
            try {
                return advisory(accommodationId, advisoryKey, deadline).use { connection ->
                    try {
                        block()
                    } finally {
                        connection.advisory("SELECT pg_advisory_unlock(hashtext(?), hashtext(?))", accommodationId, advisoryKey)
                    }
                }
            } finally {
                entry.lock.unlock()
            }
        } finally {
            local.computeIfPresent(key) { _, held -> held.also { it.users-- }.takeIf { it.users > 0 } }
        }
    }

    /** A connection holding the advisory lock; another instance's holder is waited for without keeping a connection. */
    private fun advisory(
        accommodationId: String,
        key: String,
        deadline: Long,
    ): Connection {
        while (true) {
            val connection = dataSource.connection
            val locked =
                try {
                    connection.autoCommit = true
                    connection.advisory("SELECT pg_try_advisory_lock(hashtext(?), hashtext(?))", accommodationId, key)
                } catch (failure: Throwable) {
                    connection.close()
                    throw failure
                }
            if (locked) return connection
            connection.close()
            val left = deadline - System.nanoTime()
            if (left <= 0) busy()
            TimeUnit.NANOSECONDS.sleep(minOf(left, retry.toNanos()))
        }
    }

    private fun Connection.advisory(
        sql: String,
        accommodationId: String,
        key: String,
    ): Boolean =
        prepareStatement(sql).use {
            it.setString(1, accommodationId)
            it.setString(2, key)
            it.executeQuery().use { rows -> rows.next() && rows.getBoolean(1) }
        }

    private fun busy(): Nothing = conflict("Another MISA operation for this serial is still running; retry")
}
