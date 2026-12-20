package com.example.Accounting.controller;

import com.example.Accounting.dto.CustomerReq;
import com.example.Accounting.model.Customer;
import com.example.Accounting.security.SecurityUtils;
import com.example.Accounting.service.CustomerService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/customer")
@RequiredArgsConstructor
public class CustomerController {

    private final CustomerService customerService;

    @PostMapping
    public ResponseEntity<Customer> createCustomer(
            @RequestBody CustomerReq req,
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId) {
        Customer created = customerService.createCustomer(req, SecurityUtils.resolveCompanyId(companyId));
        return new ResponseEntity<>(created, HttpStatus.CREATED);
    }

    @PutMapping("/{id}")
    public ResponseEntity<Customer> updateCustomer(
            @PathVariable Long id,
            @RequestBody CustomerReq req,
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId) {
        Customer updated = customerService.updateCustomer(id, req, SecurityUtils.resolveCompanyId(companyId));
        return ResponseEntity.ok(updated);
    }

    @GetMapping
    public ResponseEntity<List<java.util.Map<String, Object>>> getAllCustomers(
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId) {
        List<java.util.Map<String, Object>> customers = customerService.getAllCustomers(SecurityUtils.resolveCompanyId(companyId)).stream().map(c -> {
            java.util.Map<String, Object> m = new java.util.HashMap<>();
            m.put("id", c.getId());
            m.put("name", c.getName());
            m.put("email", c.getEmail());
            m.put("phone", c.getPhoneNum());
            m.put("phoneNum", c.getPhoneNum());
            m.put("addr", c.getAddr());
            return m;
        }).toList();
        return ResponseEntity.ok(customers);
    }

    @GetMapping("/{id}")
    public ResponseEntity<Customer> getCustomerById(
            @PathVariable Long id,
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId) {
        Customer customer = customerService.getCustomerById(id, SecurityUtils.resolveCompanyId(companyId));
        return ResponseEntity.ok(customer);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteCustomer(
            @PathVariable Long id,
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId) {
        customerService.deleteCustomer(id, SecurityUtils.resolveCompanyId(companyId));
        return ResponseEntity.noContent().build();
    }
}
