package com.diid.stayflow.shared.testing

/**
 * The sign-in email cases of `login-email-cases.txt`. Staff, Agency and Authentication each own a copy of the rule, so
 * each one's test runs this one table (the frontend test reads the same file) and the copies cannot drift apart.
 */
object LoginEmailCases {
    private val cases: List<Pair<Boolean, String>> =
        requireNotNull(LoginEmailCases::class.java.getResourceAsStream("/login-email-cases.txt"))
            .bufferedReader()
            .useLines { lines ->
                lines
                    .filter { it.isNotBlank() && !it.startsWith("#") }
                    .map { it.substringBefore('\t') to it.substringAfter('\t') }
                    .map { (verdict, email) -> (verdict == "ok") to email }
                    .toList()
            }

    val accepted: List<String> = cases.filter { it.first }.map { it.second }
    val refused: List<String> = cases.filter { !it.first }.map { it.second }
}
