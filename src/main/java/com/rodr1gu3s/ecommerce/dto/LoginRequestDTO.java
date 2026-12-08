package com.rodr1gu3s.ecommerce.dto;

import com.rodr1gu3s.ecommerce.validation.ValidLoginPassword;
import jakarta.validation.constraints.NotBlank;

public record LoginRequestDTO(
        @NotBlank String name,
        @ValidLoginPassword String password
) {
}
