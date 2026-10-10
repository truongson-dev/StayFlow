package com.diid.stayflow.shared.testing

import org.mockito.ArgumentMatchers

/**
 * Mockito's own `any()` hands Kotlin a null where a non-null value is declared, and Kotlin then fails the call before it
 * reaches the mock. These register the same matcher and return a value Kotlin accepts; use them only while stubbing or verifying.
 */
@Suppress("UNCHECKED_CAST")
fun <T> anyValue(type: Class<T>): T {
    ArgumentMatchers.any(type)
    return null as T
}

inline fun <reified T : Any> anyValue(): T = anyValue(T::class.java)
