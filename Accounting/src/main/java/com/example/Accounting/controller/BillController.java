package com.example.Accounting.controller;

import com.example.Accounting.dto.BillReq;
import com.example.Accounting.model.Bill;
import com.example.Accounting.request.VoidRequest;
import com.example.Accounting.security.SecurityUtils;
import com.example.Accounting.service.BillService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/bill")
@RequiredArgsConstructor
public class BillController {

    private final BillService billService;

    @PostMapping
    public ResponseEntity<Bill> createBill(
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId,
            @RequestBody BillReq req) {
        return ResponseEntity.ok(billService.createBill(req, SecurityUtils.resolveCompanyId(companyId)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Bill> updateBill(
            @PathVariable Long id,
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId,
            @RequestBody BillReq req) {
        return ResponseEntity.ok(billService.updateBill(id, req, SecurityUtils.resolveCompanyId(companyId)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Bill> getBill(
            @PathVariable Long id,
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId) {
        return ResponseEntity.ok(billService.getBillById(id, SecurityUtils.resolveCompanyId(companyId)));
    }

    @GetMapping
    public ResponseEntity<List<java.util.Map<String, Object>>> getAllBills(
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId) {
        List<java.util.Map<String, Object>> result = billService.getAllBills(SecurityUtils.resolveCompanyId(companyId)).stream().map(bill -> {
            java.util.Map<String, Object> map = new java.util.HashMap<>();
            map.put("id", bill.getId());
            map.put("docNumber", bill.getDocNumber());
            map.put("txnDate", bill.getTxnDate());
            map.put("dueDate", bill.getDueDate());
            map.put("totalAmt", bill.getTotalAmt());
            map.put("balance", bill.getBalance());
            map.put("status", bill.getStatus());
            map.put("createdByUserId", bill.getCreatedByUserId());
            map.put("voidedByUserId", bill.getVoidedByUserId());
            map.put("voidedAt", bill.getVoidedAt());
            map.put("voidReason", bill.getVoidReason());
            if (bill.getSupplier() != null) {
                map.put("supplier", java.util.Map.of("id", bill.getSupplier().getId(), "name", bill.getSupplier().getName()));
            }
            return map;
        }).toList();
        return ResponseEntity.ok(result);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteBill(
            @PathVariable Long id,
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId) {
        billService.deleteBill(id, SecurityUtils.resolveCompanyId(companyId));
        return ResponseEntity.ok().build();
    }

    @PostMapping("/{id}/void")
    public ResponseEntity<java.util.Map<String, Object>> voidBill(
            @PathVariable Long id,
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId,
            @RequestBody(required = false) VoidRequest req) {
        Bill bill = billService.voidBill(id, SecurityUtils.resolveCompanyId(companyId), req != null ? req.getReason() : null);
        java.util.Map<String, Object> map = new java.util.HashMap<>();
        map.put("id", bill.getId());
        map.put("docNumber", bill.getDocNumber());
        map.put("status", bill.getStatus());
        map.put("balance", bill.getBalance());
        map.put("voidedByUserId", bill.getVoidedByUserId());
        map.put("voidedAt", bill.getVoidedAt());
        map.put("voidReason", bill.getVoidReason());
        return ResponseEntity.ok(map);
    }

    @PostMapping("/payment")
    public ResponseEntity<Void> receivePayment(
            @RequestHeader(value = "X-Company-Id", required = false) Long companyId,
            @RequestBody com.example.Accounting.request.PaymentReq req) {
        billService.recordBillPayments(req, SecurityUtils.resolveCompanyId(companyId));
        return ResponseEntity.ok().build();
    }
}
