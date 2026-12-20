package com.example.Accounting.request;

import com.example.Accounting.model.UserRole;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class InviteUserRequest {

    @NotBlank(message = "Email is required")
    @Email(message = "Please enter a valid email address")
    private String email;

    private String name;
    private String phoneNumber;
    private String addr;
    private UserRole role = UserRole.STAFF;
}
