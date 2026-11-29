package com.example.Accounting.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Data;

@Data
public class SupplierReq {
    private String name;
    private String email;
    @JsonProperty("phone")
    @JsonAlias("phoneNum")
    private String phone;
    private String addr;
}
