package com.rodr1gu3s.ecommerce.services.exceptions;

/** The owner-restricted lookup has no result; never distinguishes absent from foreign orders. */
public class OwnOrderNotFoundException extends RuntimeException {

    public OwnOrderNotFoundException() {
        super("Order not found");
    }
}
