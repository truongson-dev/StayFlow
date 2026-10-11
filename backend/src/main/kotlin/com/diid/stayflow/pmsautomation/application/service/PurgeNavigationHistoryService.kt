package com.diid.stayflow.pmsautomation.application.service

import com.diid.stayflow.pmsautomation.application.port.inbound.PurgeNavigationHistoryUseCase
import com.diid.stayflow.pmsautomation.domain.port.outbound.NavigationRepository
import java.time.Clock
import java.time.Duration

/**
 * Runs, decisions and transitions are an audit trail of page hashes, approved targets and
 * screen descriptions; they are kept for [retention]. Learned edges and the screens they join
 * are the hotel's reading recipe and stay; a screen no edge uses is dropped once unused for
 * [retention].
 */
class PurgeNavigationHistoryService(
    private val store: NavigationRepository,
    private val clock: Clock,
    private val retention: Duration,
) : PurgeNavigationHistoryUseCase {
    init {
        require(!retention.isNegative && !retention.isZero)
    }

    override fun execute(): Int {
        val cutoff = clock.instant().minus(retention)
        return store.purge(cutoff, cutoff)
    }
}
