package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.SubscribeCheckinHandoffsCommand
import com.diid.stayflow.guest.application.port.inbound.PulseCheckinHandoffsUseCase
import com.diid.stayflow.guest.application.port.inbound.SubscribeCheckinHandoffsUseCase
import com.diid.stayflow.guest.application.port.outbound.CheckinHandoffConnections
import com.diid.stayflow.guest.application.port.outbound.CheckinHandoffSink
import com.diid.stayflow.guest.application.port.outbound.GuestStreamIdentity
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.result.CheckinHandoffResult

class CheckinHandoffStreamService(
    private val identity: GuestStreamIdentity,
    private val access: CheckinHandoffAccess,
    private val work: GuestUnitOfWork,
    private val boundary: GuestBoundary,
    private val connections: CheckinHandoffConnections,
) : SubscribeCheckinHandoffsUseCase,
    PulseCheckinHandoffsUseCase {
    override fun execute(
        command: SubscribeCheckinHandoffsCommand,
        sink: CheckinHandoffSink,
    ) {
        try {
            val actor = authorize(command)
            connections.register(
                command.accommodationId,
                actor,
                object : CheckinHandoffSink by sink {
                    private fun revalidate() {
                        check(authorize(command) == actor) { "Stream identity changed" }
                    }

                    override fun send(event: CheckinHandoffResult) {
                        revalidate()
                        sink.send(event)
                    }

                    override fun pulse(ready: Boolean) {
                        revalidate()
                        sink.pulse(ready)
                    }
                },
            )
        } catch (failure: Exception) {
            runCatching { sink.close() }
            throw failure
        }
    }

    override fun execute() = connections.pulse()

    private fun authorize(command: SubscribeCheckinHandoffsCommand) =
        boundary.execute {
            identity.authenticate(command.token).also { actor -> work.execute { access.require(actor, command.accommodationId) } }
        }
}
