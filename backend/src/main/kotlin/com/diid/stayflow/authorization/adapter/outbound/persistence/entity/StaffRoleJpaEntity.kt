package com.diid.stayflow.authorization.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.IdClass
import jakarta.persistence.Table
import java.io.Serializable

data class StaffRoleId(
    var staffId: String = "",
    var roleCode: String = "",
) : Serializable

@Entity
@Table(name = "authorization_staff_roles")
@IdClass(StaffRoleId::class)
open class StaffRoleJpaEntity(
    @field:Id @field:Column(name = "staff_id", columnDefinition = "text") open var staffId: String = "",
    @field:Id @field:Column(name = "role_code", columnDefinition = "text") open var roleCode: String = "",
    @field:Column(name = "accommodation_id", columnDefinition = "text") open var accommodationId: String = "",
)
