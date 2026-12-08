package com.rodr1gu3s.ecommerce.dto;

public record ErrorResponseDTO(int status, String error, String message, String path) {
}
