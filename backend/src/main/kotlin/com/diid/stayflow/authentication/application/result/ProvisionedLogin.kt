package com.diid.stayflow.authentication.application.result

/**
 * How a new account got its login. usesExistingLogin is true when its email already signed in to StayFlow, so the account
 * was linked to that login and the person keeps the password they already have.
 */
data class ProvisionedLogin(
    val usesExistingLogin: Boolean,
)

/** An Owner account created for a customer, and how it got its login. */
data class CreatedOwnerAccount(
    val id: String,
    val login: ProvisionedLogin,
)
