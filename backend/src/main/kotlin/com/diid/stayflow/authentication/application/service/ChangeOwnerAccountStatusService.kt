package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.ChangeOwnerAccountStatusCommand
import com.diid.stayflow.authentication.application.port.inbound.ChangeOwnerAccountStatusUseCase
import com.diid.stayflow.authentication.application.port.outbound.AccountSecurityMail
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import com.diid.stayflow.authentication.domain.port.outbound.OwnerAccountStatusRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import java.time.Clock

class ChangeOwnerAccountStatusService(
    private val access: OwnerAccountAdministration,
    private val owners: OwnerAccountStatusRepository,
    private val sessions: RefreshSessionRepository,
    private val challenges: OtpChallengeRepository,
    private val mail: AccountSecurityMail,
    private val transaction: AuthenticationTransaction,
    private val clock: Clock,
) : ChangeOwnerAccountStatusUseCase {
    override fun execute(command: ChangeOwnerAccountStatusCommand) {
        transaction.execute {
            access.requireAdmin()
            val owner = access.owner(command.ownerId, true)
            val now = clock.instant()
            if (owner.active != command.active) {
                owners.update(owner.subject.id, command.active, now)
                mail.ownerAccountStatusChanged(owner.email, owner.name, command.active)
            }
            // Repeated disable is safe; enabling never resurrects previous sessions or challenges.
            if (!command.active) {
                sessions.revokeSubject(owner.subject, now)
                ChallengePurpose.entries.forEach { challenges.invalidate(owner.subject, it, now) }
            }
        }
    }
}
