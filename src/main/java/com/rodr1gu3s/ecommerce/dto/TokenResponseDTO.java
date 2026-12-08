package com.rodr1gu3s.ecommerce.dto;

public record TokenResponseDTO(
        String accessToken,
        String tokenType
) {
}
