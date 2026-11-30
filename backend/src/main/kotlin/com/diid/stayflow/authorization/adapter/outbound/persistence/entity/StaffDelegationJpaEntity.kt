package com.diid.stayflow.authorization.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.IdClass
import jakarta.persistence.Table
import java.io.Serializable

data class StaffDelegationId(
    var staffId: String = "",
    var permissionCode: String = "",
) : Serializable

@Entity
@Table(name = "authorization_staff_delegations")
@IdClass(StaffDelegationId::class)
open class StaffDelegationJpaEntity(
    @field:Id @field:Column(name = "staff_id", columnDefinition = "text") open var staffId: String = "",
    @field:Id @field:Column(name = "permission_code", columnDefinition = "text") open var permissionCode: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text") open var accommodationId: String = "",
)
