package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.OwnerAccountJpaEntity
import com.diid.stayflow.authentication.application.result.AccountProvisioningException
import com.diid.stayflow.authentication.domain.model.OwnerRegistration
import com.diid.stayflow.authentication.domain.port.outbound.OwnerRegistrationRepository
import jakarta.persistence.EntityManager
import org.hibernate.exception.ConstraintViolationException

class JpaOwnerRegistrationRepository(
    private val em: EntityManager,
) : OwnerRegistrationRepository {
    override fun create(owner: OwnerRegistration) =
        try {
            em.persist(
                OwnerAccountJpaEntity(
                    owner.id,
                    owner.email,
                    owner.loginIdentityId,
                    owner.name,
                    owner.phone,
                    true,
                    owner.createdAt,
                    owner.createdAt,
                ),
            )
            em.flush()
        } catch (failure: ConstraintViolationException) {
            if (failure.constraintName in conflicts) {
                throw AccountProvisioningException("ACCOUNT_CONFLICT")
            }
            throw failure
        }

    private companion object {
        /** An Owner already holds the email (or its login), or a Staff account does: one email is never both. */
        val conflicts = setOf("hotel_login_emails_pkey", "accommodation_owner_u1", "accommodation_owner_login_identity_key")
    }
}
