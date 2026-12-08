package com.rodr1gu3s.ecommerce.controllers;

import com.rodr1gu3s.ecommerce.dto.LoginRequestDTO;
import com.rodr1gu3s.ecommerce.dto.TokenResponseDTO;
import com.rodr1gu3s.ecommerce.services.AuthenticationService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class LoginController {

    private final AuthenticationService authenticationService;

    public LoginController(AuthenticationService authenticationService) {
        this.authenticationService = authenticationService;
    }

    @PostMapping("/login")
    public TokenResponseDTO login(@Valid @RequestBody LoginRequestDTO dto) {
        return authenticationService.login(dto.name(), dto.password());
    }
}
