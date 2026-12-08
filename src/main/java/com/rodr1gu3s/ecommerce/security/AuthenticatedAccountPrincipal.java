package com.rodr1gu3s.ecommerce.security;

/** Transient authenticated identity; persistence and permissions stay outside this value. */
public record AuthenticatedAccountPrincipal(Long accountId) {
}
