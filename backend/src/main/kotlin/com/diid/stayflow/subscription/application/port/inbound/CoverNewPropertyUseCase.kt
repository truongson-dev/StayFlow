package com.diid.stayflow.subscription.application.port.inbound

import com.diid.stayflow.subscription.application.command.CoverNewPropertyCommand
import java.time.Instant

/** Internal application boundary; the caller owns the enclosing write transaction, which already holds the new hotel. */
interface CoverNewPropertyUseCase {
    /**
     * Starts the Owner's one trial on its first hotel; a later hotel joins the Owner's subscription when the plan's
     * property limit allows it and otherwise stays uncovered. Never creates a second subscription. Returns when the trial
     * that was started ends, or null when no trial was started.
     */
    fun cover(command: CoverNewPropertyCommand): Instant?
}
