package com.example.Accounting.controller;

import com.example.Accounting.dto.SupplierReq;
import com.example.Accounting.model.Supplier;
import com.example.Accounting.security.SecurityUtils;
import com.example.Accounting.service.SupplierService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/supplier")
@RequiredArgsConstructor
public class SupplierController {

    private final SupplierService supplierService;

    @PostMapping
    public ResponseEntity<Supplier> createSupplier(
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId,
            @RequestBody SupplierReq req) {
        return ResponseEntity.ok(supplierService.createSupplier(req, SecurityUtils.resolveCompanyId(companyId)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Supplier> updateSupplier(
            @PathVariable Long id,
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId,
            @RequestBody SupplierReq req) {
        return ResponseEntity.ok(supplierService.updateSupplier(id, req, SecurityUtils.resolveCompanyId(companyId)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Supplier> getSupplier(
            @PathVariable Long id,
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId) {
        return ResponseEntity.ok(supplierService.getSupplierById(id, SecurityUtils.resolveCompanyId(companyId)));
    }

    @GetMapping
    public ResponseEntity<List<Supplier>> getAllSuppliers(
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId) {
        return ResponseEntity.ok(supplierService.getAllSuppliers(SecurityUtils.resolveCompanyId(companyId)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteSupplier(
            @PathVariable Long id,
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId) {
        supplierService.deleteSupplier(id, SecurityUtils.resolveCompanyId(companyId));
        return ResponseEntity.ok().build();
    }
}
