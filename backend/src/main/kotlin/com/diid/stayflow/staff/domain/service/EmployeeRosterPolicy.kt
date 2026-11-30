package com.diid.stayflow.staff.domain.service

import com.diid.stayflow.staff.domain.exception.invalid

/** Operational roster includes managers supervising room inspections; owners remain outside staff work. */
class EmployeeRosterPolicy {
    fun searchKey(value: String): String =
        java.text.Normalizer
            .normalize(value.trim().lowercase(java.util.Locale.ROOT), java.text.Normalizer.Form.NFD)
            .replace(Regex("\\p{M}+"), "")
            .replace('đ', 'd')

    fun matchesName(
        name: String,
        query: String?,
    ): Boolean = query == null || searchKey(name).contains(searchKey(query))

    // Managers are listed as supervisors, never projected into employee task pools through secondary roles.
    private val employeeRoles = setOf("manager", "receptionist", "housekeeper", "accountant", "storekeeper")

    fun requireRole(roleCode: String?) {
        if (roleCode != null && roleCode !in employeeRoles) invalid("Unsupported employee role")
    }

    fun roles(roleCodes: Set<String>): Set<String> =
        when {
            "owner" in roleCodes -> emptySet()
            "manager" in roleCodes -> setOf("manager")
            else -> roleCodes.intersect(employeeRoles)
        }
}
