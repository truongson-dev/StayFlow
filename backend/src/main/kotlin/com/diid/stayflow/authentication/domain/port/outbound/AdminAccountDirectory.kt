package com.diid.stayflow.authentication.domain.port.outbound

/** Lists Admin accounts without loading their credentials. */
interface AdminAccountDirectory {
    fun activeIds(): Set<String>

    /** The name and email of every active Admin, by name then id. */
    fun activeContacts(): List<AdminContact>
}

data class AdminContact(
    val id: String,
    val name: String,
    val email: String,
)
