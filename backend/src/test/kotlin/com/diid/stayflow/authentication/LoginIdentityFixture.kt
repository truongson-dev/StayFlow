package com.diid.stayflow.authentication

import org.springframework.jdbc.core.JdbcTemplate
import java.util.UUID

/**
 * Login identity prerequisite for integration fixtures that insert Owner, Staff or Agency credentials directly.
 * An email has one identity and one password, so a repeated call for the same email replaces the hash.
 */
object LoginIdentityFixture {
    /** Id of the identity of [email] holding [hash]; the email is normalized as the application normalizes it. */
    fun forEmail(
        jdbc: JdbcTemplate,
        email: String,
        hash: String,
    ): String =
        requireNotNull(
            jdbc.queryForObject(
                "insert into auth_login_identities(id,email,password_hash,created_at,updated_at) " +
                    "values (?,lower(btrim(?)),?,now(),now()) " +
                    "on conflict (email) do update set password_hash=excluded.password_hash,updated_at=now() returning id",
                String::class.java,
                UUID.randomUUID().toString(),
                email,
                hash,
            ),
        )

    /** Id of the identity of an existing Staff profile's email holding [hash]. */
    fun forStaff(
        jdbc: JdbcTemplate,
        staffId: String,
        hash: String,
    ): String =
        forEmail(
            jdbc,
            requireNotNull(jdbc.queryForObject("select email from accommodation_staffs where id=?", String::class.java, staffId)),
            hash,
        )
}
