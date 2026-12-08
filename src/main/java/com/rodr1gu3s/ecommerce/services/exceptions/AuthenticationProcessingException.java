package com.rodr1gu3s.ecommerce.services.exceptions;

public class AuthenticationProcessingException extends RuntimeException {

    public AuthenticationProcessingException(String message, Throwable cause) {
        super(message, cause);
    }
}
