package com.diid.stayflow.analytic.adapter.inbound.scheduling

import org.postgresql.PGConnection
import org.slf4j.LoggerFactory
import java.time.Duration
import javax.sql.DataSource

/**
 * Holds one connection in LISTEN mode and wakes the dispatcher on each committed NOTIFY. Every (re)connect
 * also wakes it, covering events committed while no listener was attached, including at startup.
 */
class PostgresProcessEventListener(
    private val dataSource: DataSource,
    private val channel: String,
    private val trigger: ProcessEventDispatchTrigger,
    private val reconnectDelay: Duration = Duration.ofSeconds(5),
) : AutoCloseable {
    private val log = LoggerFactory.getLogger(javaClass)

    @Volatile private var running = false
    private var thread: Thread? = null

    init {
        require(Regex("[a-z_][a-z0-9_]*").matches(channel)) { "LISTEN channel must be a plain identifier" }
    }

    @Synchronized fun start() {
        if (running) return
        running = true
        thread =
            Thread(::listen, "analytic-diflow-listener").apply {
                isDaemon = true
                start()
            }
    }

    private fun listen() {
        while (running) {
            try {
                dataSource.connection.use { connection ->
                    connection.autoCommit = true
                    connection.createStatement().use { it.execute("LISTEN $channel") }
                    val notifications = connection.unwrap(PGConnection::class.java)
                    trigger.wake()
                    while (running) {
                        if (!notifications.getNotifications(WAIT_TIMEOUT_MS).isNullOrEmpty()) trigger.wake()
                    }
                }
            } catch (failure: Exception) {
                if (!running) return
                log.warn("DiFlow outbox listener will reconnect: {}", failure.javaClass.simpleName)
                try {
                    Thread.sleep(reconnectDelay.toMillis())
                } catch (_: InterruptedException) {
                    return
                }
            }
        }
    }

    @Synchronized override fun close() {
        running = false
        thread?.interrupt()
        thread = null
    }

    private companion object {
        /** Bounds how long close() waits for the blocking read to notice shutdown. */
        const val WAIT_TIMEOUT_MS = 1000
    }
}
