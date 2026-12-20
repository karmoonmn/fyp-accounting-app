package com.example.Accounting.service;

import com.example.Accounting.constant.ErrorCode;
import com.example.Accounting.dto.BillReq;
import com.example.Accounting.exception.AccountNotFoundException;
import com.example.Accounting.exception.AccountingException;
import com.example.Accounting.model.*;
import com.example.Accounting.repo.*;
import com.example.Accounting.request.AccountReq;
import com.example.Accounting.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class BillServiceImpl implements BillService {

    private final BillRepo billRepo;
    private final SupplierRepo supplierRepo;
    private final AccountRepo accountRepo;
    private final JournalEntryService journalEntryService;
    private final JournalEntryRepo journalEntryRepo;
    private final JournalEntryLineRepo journalEntryLineRepo;
    private final CompanyRepo companyRepo;
    private final AccountService accountService;
    private final PaymentRepo paymentRepo;
    private final PaymentAllocationRepo paymentAllocationRepo;

    @Override
    @Transactional
    public Bill createBill(BillReq req, Long companyId) {
        Company company = companyRepo.findById(companyId)
                .orElseThrow(() -> new RuntimeException("Company not found"));
        
        String docNumber = req.getDocNumber() != null ? req.getDocNumber().trim() : "";
        if (docNumber.isEmpty()) {
            throw new IllegalArgumentException("Bill number is required.");
        }

        if (billRepo.existsByDocNumberAndCompanyId(docNumber, companyId)) {
            throw new AccountingException(ErrorCode.DOC_NUMBER_EXISTS);
        }
        
        Bill bill = new Bill();
        bill.setDocNumber(docNumber);
        bill.setTxnDate(req.getTxnDate());
        bill.setDueDate(req.getDueDate());
        bill.setStatus(TransactionStatus.UNPAID);
        bill.setCompany(company);
        bill.setCreatedByUserId(SecurityUtils.currentUserId().orElse(null));

        if (req.getSupplierId() != null) {
            Supplier supplier = supplierRepo.findByIdAndCompanyId(req.getSupplierId(), companyId)
                    .orElseThrow(() -> new RuntimeException("Supplier not found"));
            bill.setSupplier(supplier);
        }

        List<Line> lines = new ArrayList<>();
        BigDecimal totalAmt = BigDecimal.ZERO;

        if (req.getLines() != null) {
            for (var lineReq : req.getLines()) {
                BigDecimal amount = lineReq.getAmount();
                if (amount == null) {
                    if (lineReq.getQuantity() != null && lineReq.getUnitPrice() != null) {
                        amount = lineReq.getQuantity().multiply(lineReq.getUnitPrice());
                    } else {
                        amount = BigDecimal.ZERO;
                    }
                }
                totalAmt = totalAmt.add(amount);

                Account account = null;
                if (lineReq.getAccountId() != null) {
                    account = accountRepo.findByIdAndCompanyId(lineReq.getAccountId(), companyId)
                            .orElseThrow(() -> new RuntimeException("Account not found for line"));
                    if (account.getAccountType() == AccountType.REVENUE) {
                        throw new RuntimeException("Revenue accounts cannot be used on Bills.");
                    }
                } else {
                    throw new RuntimeException("Account is required for Bill lines");
                }

                Line line = Line.builder()
                        .lineNum(lineReq.getLineNum())
                        .amount(amount)
                        .quantity(lineReq.getQuantity())
                        .unitPrice(lineReq.getUnitPrice())
                        .description(lineReq.getDescription())
                        .account(account)
                        .transaction(bill)
                        .build();
                lines.add(line);
            }
        }
        bill.setLines(lines);
        bill.setTotalAmt(totalAmt);
        bill.setBalance(totalAmt);

        billRepo.save(bill);

        // Journal Entry creation
        Account apAccount = accountRepo.findByNameAndCompanyId("Accounts Payable", companyId)
                .orElseGet(() -> {
                    try {
                        return accountService.createAccount(new AccountReq(null, "Accounts Payable", AccountType.LIABILITY, null));
                    } catch (AccountNotFoundException e) {
                        throw new RuntimeException(e);
                    }
                });

        List<JournalLine> jeLines = new ArrayList<>();
        
        // Debit lines (Expenses/Assets based on bill lines)
        int lineNumber = 1;
        for (Line billLine : bill.getLines()) {
            JournalLine debitLine = journalEntryService.createJournalLine(billLine.getAccount(), true, billLine.getAmount(), lineNumber++, null);
            jeLines.add(debitLine);
        }

        // Credit line (Accounts Payable)
        JournalLine creditLine = journalEntryService.createJournalLine(apAccount, false, totalAmt, lineNumber, null);
        jeLines.add(creditLine);

        JournalEntry journalEntry = JournalEntry.builder()
                .company(company)
                .lines(jeLines)
                .docNumber("JE-BILL-" + docNumber)
                .txnDate(req.getTxnDate())
                .totalDebit(totalAmt)
                .totalCredit(totalAmt)
                .build();

        journalEntryService.saveJournalEntry(journalEntry);
        
        for (JournalLine jl : jeLines) {
            jl.setJournalEntry(journalEntry);
        }
        journalEntryLineRepo.saveAll(jeLines);

        billRepo.save(bill);

        return bill;
    }

    @Override
    @Transactional
    public Bill updateBill(Long id, BillReq req, Long companyId) {
        Bill bill = billRepo.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new AccountingException(ErrorCode.BILL_NOT_FOUND));

        if (bill.getStatus() == TransactionStatus.VOIDED) {
            throw new AccountingException(ErrorCode.DOCUMENT_VOIDED_IMMUTABLE);
        }

        if (bill.getPayments() != null && !bill.getPayments().isEmpty()) {
            throw new RuntimeException("Cannot update a bill that has payments allocated to it.");
        }

        String docNumber = req.getDocNumber() != null ? req.getDocNumber().trim() : "";
        if (docNumber.isEmpty()) {
            throw new IllegalArgumentException("Bill number is required.");
        }

        String oldDocNumber = bill.getDocNumber();
        if (!docNumber.equals(oldDocNumber) && billRepo.existsByDocNumberAndCompanyId(docNumber, companyId)) {
            throw new AccountingException(ErrorCode.DOC_NUMBER_EXISTS);
        }
        bill.setDocNumber(docNumber);
        bill.setTxnDate(req.getTxnDate());
        bill.setDueDate(req.getDueDate());

        if (req.getSupplierId() != null) {
            Supplier supplier = supplierRepo.findByIdAndCompanyId(req.getSupplierId(), companyId)
                    .orElseThrow(() -> new RuntimeException("Supplier not found"));
            bill.setSupplier(supplier);
        } else {
            bill.setSupplier(null);
        }

        BigDecimal oldTotalAmt = bill.getTotalAmt();
        // Update existing lines or create new ones
        BigDecimal totalAmt = BigDecimal.ZERO;

        if (req.getLines() != null && !req.getLines().isEmpty()) {
            // Keep track of line IDs that are being updated
            java.util.Set<Long> updatedLineIds = new java.util.HashSet<>();
            
            for (var lineReq : req.getLines()) {
                BigDecimal amount = lineReq.getAmount();
                if (amount == null) {
                    if (lineReq.getQuantity() != null && lineReq.getUnitPrice() != null) {
                        amount = lineReq.getQuantity().multiply(lineReq.getUnitPrice());
                    } else {
                        amount = BigDecimal.ZERO;
                    }
                }
                totalAmt = totalAmt.add(amount);

                Account account = accountRepo.findByIdAndCompanyId(lineReq.getAccountId(), companyId)
                        .orElseThrow(() -> new RuntimeException("Account not found for line"));

                Line line;
                if (lineReq.getId() != null) {
                    // Update existing line
                    line = bill.getLines().stream()
                            .filter(l -> l.getId().equals(lineReq.getId()))
                            .findFirst()
                            .orElseGet(() -> {
                                Line newLine = new Line();
                                newLine.setId(lineReq.getId());
                                bill.getLines().add(newLine);
                                return newLine;
                            });
                } else {
                    // Create new line
                    line = new Line();
                    bill.getLines().add(line);
                }

                line.setLineNum(lineReq.getLineNum());
                line.setAmount(amount);
                line.setQuantity(lineReq.getQuantity());
                line.setUnitPrice(lineReq.getUnitPrice());
                line.setDescription(lineReq.getDescription());
                line.setAccount(account);
                line.setTransaction(bill);
                
                if (lineReq.getId() != null) {
                    updatedLineIds.add(lineReq.getId());
                }
            }
            
            // Remove lines that were not in the update request (deleted lines)
            bill.getLines().removeIf(line -> line.getId() != null && !updatedLineIds.contains(line.getId()));
        } else {
            // No lines provided - clear all
            bill.getLines().clear();
        }

        bill.setTotalAmt(totalAmt);
        bill.setBalance(totalAmt);

        // Delete old journal entry and create new one
        deleteMatchingBillJournalEntry("JE-BILL-" + oldDocNumber, companyId, oldTotalAmt);

        Account apAccount = accountRepo.findByNameAndCompanyId("Accounts Payable", companyId)
                .orElseThrow(() -> new RuntimeException("Accounts Payable not found"));

        List<JournalLine> jeLines = new ArrayList<>();
        int lineNumber = 1;
        for (Line billLine : bill.getLines()) {
            JournalLine debitLine = journalEntryService.createJournalLine(billLine.getAccount(), true, billLine.getAmount(), lineNumber++, null);
            jeLines.add(debitLine);
        }

        JournalLine creditLine = journalEntryService.createJournalLine(apAccount, false, totalAmt, lineNumber, null);
        jeLines.add(creditLine);

        JournalEntry journalEntry = JournalEntry.builder()
                .company(bill.getCompany())
                .lines(jeLines)
                .docNumber("JE-BILL-" + docNumber)
                .txnDate(req.getTxnDate())
                .totalDebit(totalAmt)
                .totalCredit(totalAmt)
                .build();

        journalEntry = journalEntryRepo.save(journalEntry);
        for (JournalLine jl : jeLines) {
            jl.setJournalEntry(journalEntry);
        }
        journalEntryLineRepo.saveAll(jeLines);

        return billRepo.save(bill);
    }

    @Override
    public Bill getBillById(Long id, Long companyId) {
        Bill bill = billRepo.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new AccountingException(ErrorCode.BILL_NOT_FOUND));
        if (SecurityUtils.isStaff() && bill.getStatus() == TransactionStatus.VOIDED) {
            throw new AccessDeniedException("Only Admin can view voided bills.");
        }
        return bill;
    }

    @Override
    public List<Bill> getAllBills(Long companyId) {
        List<Bill> bills = billRepo.findAllByCompanyId(companyId);
        java.time.LocalDate today = java.time.LocalDate.now();
        for (Bill bill : bills) {
            // Dynamically mark as OVERDUE if past due date and not fully paid or voided
            if (bill.getDueDate() != null
                    && bill.getDueDate().isBefore(today)
                    && bill.getStatus() != TransactionStatus.PAID
                    && bill.getStatus() != TransactionStatus.VOIDED
                    && bill.getBalance() != null
                    && bill.getBalance().compareTo(BigDecimal.ZERO) > 0) {
                bill.setStatus(TransactionStatus.OVERDUE);
                billRepo.save(bill);
            }
        }
        if (SecurityUtils.isStaff()) {
            return bills.stream()
                    .filter(b -> b.getStatus() != TransactionStatus.VOIDED)
                    .toList();
        }
        return bills;
    }

    @Override
    @Transactional
    public void deleteBill(Long id, Long companyId) {
        Bill bill = billRepo.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new AccountingException(ErrorCode.BILL_NOT_FOUND));

        if (bill.getStatus() == TransactionStatus.VOIDED) {
            throw new AccountingException(ErrorCode.DOCUMENT_VOIDED_IMMUTABLE);
        }
                
        if (bill.getPayments() != null && !bill.getPayments().isEmpty()) {
            throw new RuntimeException("Cannot delete a bill that has payments allocated to it.");
        }

        deleteMatchingBillJournalEntry("JE-BILL-" + bill.getDocNumber(), companyId, bill.getTotalAmt());

        billRepo.delete(bill);
    }

    @Override
    @Transactional
    public Bill voidBill(Long id, Long companyId, String reason) {
        Bill bill = billRepo.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new AccountingException(ErrorCode.BILL_NOT_FOUND));

        if (bill.getStatus() == TransactionStatus.VOIDED) {
            throw new AccountingException(ErrorCode.DOCUMENT_ALREADY_VOIDED);
        }

        Long currentUserId = SecurityUtils.currentUserId().orElse(null);
        boolean hasPayments = bill.getStatus() == TransactionStatus.PAID
                || bill.getStatus() == TransactionStatus.PARTIALLY_PAID
                || (bill.getPayments() != null && !bill.getPayments().isEmpty());

        if (!SecurityUtils.isAdmin()) {
            if (bill.getCreatedByUserId() == null || !bill.getCreatedByUserId().equals(currentUserId)) {
                throw new AccessDeniedException("Staff can only void bills they created.");
            }
            if (hasPayments) {
                throw new AccessDeniedException("Only Admin can void bills that have payments.");
            }
        }

        Account apAccount = accountRepo.findByNameAndCompanyId("Accounts Payable", companyId)
                .orElseThrow(() -> new AccountingException(ErrorCode.ACCOUNT_NOT_FOUND, "Accounts Payable account not found"));

        // Admin cascade-voids any allocated payments
        if (bill.getPayments() != null && !bill.getPayments().isEmpty()) {
            for (PaymentAllocation alloc : List.copyOf(bill.getPayments())) {
                Payment payment = alloc.getPayment();
                BigDecimal allocAmt = alloc.getAmount() != null ? alloc.getAmount() : BigDecimal.ZERO;
                if (payment != null && allocAmt.compareTo(BigDecimal.ZERO) > 0) {
                    String bankName = payment.getDepositTo() != null ? payment.getDepositTo() : "Bank";
                    Account bankAccount = accountRepo.findByNameAndCompanyId(bankName, companyId)
                            .orElseThrow(() -> new AccountingException(ErrorCode.ACCOUNT_NOT_FOUND, "Bank account not found: " + bankName));

                    // Reverse bill payment (original was Debit AP, Credit Bank)
                    JournalLine revDebit = journalEntryService.createJournalLine(bankAccount, true, allocAmt, 1, "Void Payment for Bill " + bill.getDocNumber());
                    JournalLine revCredit = journalEntryService.createJournalLine(apAccount, false, allocAmt, 2, "Void Payment for Bill " + bill.getDocNumber());
                    String payRef = payment.getDocNumber() != null ? payment.getDocNumber() : String.valueOf(payment.getId());
                    JournalEntry revPayJe = JournalEntry.builder()
                            .company(bill.getCompany())
                            .lines(List.of(revDebit, revCredit))
                            .docNumber("VOID-JE-PAY-" + payRef)
                            .txnDate(LocalDate.now())
                            .totalDebit(allocAmt)
                            .totalCredit(allocAmt)
                            .build();
                    journalEntryService.saveJournalEntry(revPayJe);
                    revDebit.setJournalEntry(revPayJe);
                    revCredit.setJournalEntry(revPayJe);
                    journalEntryLineRepo.saveAll(List.of(revDebit, revCredit));

                    BigDecimal remainingPay = (payment.getTotalAmount() != null ? payment.getTotalAmount() : BigDecimal.ZERO).subtract(allocAmt);
                    payment.setTotalAmount(remainingPay.max(BigDecimal.ZERO));
                    if (payment.getTotalAmount().compareTo(BigDecimal.ZERO) == 0) {
                        payment.setVoidedByUserId(currentUserId);
                        payment.setVoidedAt(LocalDateTime.now());
                        payment.setVoidReason("Cascade voided from Bill " + bill.getDocNumber());
                    }
                    if (payment.getAllocations() != null) {
                        payment.getAllocations().remove(alloc);
                    }
                    paymentRepo.save(payment);
                }
                paymentAllocationRepo.delete(alloc);
            }
            bill.getPayments().clear();
        }

        BigDecimal totalAmt = bill.getTotalAmt() != null ? bill.getTotalAmt() : BigDecimal.ZERO;
        if (totalAmt.compareTo(BigDecimal.ZERO) > 0 && bill.getLines() != null && !bill.getLines().isEmpty()) {
            List<JournalLine> revLines = new ArrayList<>();
            int lineNumber = 1;
            revLines.add(journalEntryService.createJournalLine(apAccount, true, totalAmt, lineNumber++, "Void Bill " + bill.getDocNumber()));
            for (Line billLine : bill.getLines()) {
                if (billLine.getAccount() != null && billLine.getAmount() != null && billLine.getAmount().compareTo(BigDecimal.ZERO) > 0) {
                    revLines.add(journalEntryService.createJournalLine(billLine.getAccount(), false, billLine.getAmount(), lineNumber++, "Void Bill " + bill.getDocNumber()));
                }
            }
            JournalEntry reversingJe = JournalEntry.builder()
                    .company(bill.getCompany())
                    .lines(revLines)
                    .docNumber("VOID-JE-BILL-" + bill.getDocNumber())
                    .txnDate(LocalDate.now())
                    .totalDebit(totalAmt)
                    .totalCredit(totalAmt)
                    .build();
            journalEntryService.saveJournalEntry(reversingJe);
            for (JournalLine jl : revLines) {
                jl.setJournalEntry(reversingJe);
            }
            journalEntryLineRepo.saveAll(revLines);
        }

        bill.setStatus(TransactionStatus.VOIDED);
        bill.setBalance(BigDecimal.ZERO);
        bill.setVoidedByUserId(currentUserId);
        bill.setVoidedAt(LocalDateTime.now());
        bill.setVoidReason(reason != null && !reason.trim().isEmpty() ? reason.trim() : null);

        return billRepo.save(bill);
    }

    private void deleteMatchingBillJournalEntry(String jeDocNumber, Long companyId, BigDecimal expectedAmt) {
        List<JournalEntry> matches = journalEntryRepo.findAllByDocNumberAndCompanyId(jeDocNumber, companyId);
        if (matches.isEmpty()) {
            return;
        }
        if (matches.size() == 1) {
            journalEntryRepo.delete(matches.get(0));
            return;
        }
        JournalEntry bestMatch = matches.stream()
                .filter(je -> expectedAmt != null && je.getTotalDebit() != null
                        && je.getTotalDebit().compareTo(expectedAmt) == 0)
                .findFirst()
                .orElse(matches.get(0));
        journalEntryRepo.delete(bestMatch);
    }

    @Override
    @Transactional
    public void recordBillPayments(com.example.Accounting.request.PaymentReq req, Long companyId) {
        Company company = companyRepo.findById(companyId)
                .orElseThrow(() -> new RuntimeException("Company not found"));

        BigDecimal totalPaymentAmount = BigDecimal.ZERO;

        for (com.example.Accounting.request.PaymentReq.InvoicePaymentItem item : req.getPayments()) {
            if (item.getBillId() == null || item.getAmount() == null || item.getAmount().compareTo(BigDecimal.ZERO) <= 0) {
                continue;
            }

            Bill bill = billRepo.findByIdAndCompanyId(item.getBillId(), companyId)
                    .orElseThrow(() -> new AccountingException(ErrorCode.BILL_NOT_FOUND));

            if (bill.getStatus() == TransactionStatus.VOIDED) {
                throw new AccountingException(ErrorCode.DOCUMENT_VOIDED_IMMUTABLE);
            }

            BigDecimal currentBalance = bill.getBalance() != null ? bill.getBalance() : bill.getTotalAmt();
            BigDecimal newBalance = currentBalance.subtract(item.getAmount());
            if (newBalance.compareTo(BigDecimal.ZERO) < 0) {
                throw new RuntimeException("Payment amount cannot exceed the remaining bill balance.");
            }

            bill.setBalance(newBalance);

            BigDecimal totalAmt = bill.getTotalAmt() != null ? bill.getTotalAmt() : BigDecimal.ZERO;
            if (newBalance.compareTo(BigDecimal.ZERO) == 0 && totalAmt.compareTo(BigDecimal.ZERO) > 0) {
                bill.setStatus(TransactionStatus.PAID);
            } else {
                bill.setStatus(TransactionStatus.PARTIALLY_PAID);
            }

            billRepo.save(bill);
            totalPaymentAmount = totalPaymentAmount.add(item.getAmount());
        }

        if (totalPaymentAmount.compareTo(BigDecimal.ZERO) > 0) {
            Payment payment = Payment.builder()
                    .company(company)
                    .docNumber(req.getRefNo())
                    .txnDate(req.getPaymentDate())
                    .depositTo(req.getDepositTo() != null ? req.getDepositTo() : "Bank")
                    .paymentType("BILL_PAYMENT")
                    .totalAmount(totalPaymentAmount)
                    .build();
            payment = paymentRepo.save(payment);

            List<PaymentAllocation> allocations = new ArrayList<>();
            List<String> paidDocNumbers = new ArrayList<>();
            for (com.example.Accounting.request.PaymentReq.InvoicePaymentItem item : req.getPayments()) {
                if (item.getBillId() == null || item.getAmount() == null || item.getAmount().compareTo(BigDecimal.ZERO) <= 0) {
                    continue;
                }
                Bill bill = billRepo.findByIdAndCompanyId(item.getBillId(), companyId).orElseThrow();
                if (bill.getDocNumber() != null) {
                    paidDocNumbers.add(bill.getDocNumber());
                }
                PaymentAllocation allocation = PaymentAllocation.builder()
                        .payment(payment)
                        .bill(bill)
                        .amount(item.getAmount())
                        .build();
                allocations.add(allocation);
            }
            paymentAllocationRepo.saveAll(allocations);
            String paymentDesc = paidDocNumbers.isEmpty()
                    ? "Bill Payment"
                    : "Bill Payment for Bill " + String.join(", ", paidDocNumbers);
            
            // Create Journal Entry for Bill Payment
            Account apAccount = accountRepo.findByNameAndCompanyId("Accounts Payable", companyId)
                    .orElseThrow(() -> new RuntimeException("Accounts Payable account not found"));
            
            String bankName = req.getDepositTo() != null ? req.getDepositTo() : "Bank";
            Account bankAccount = accountRepo.findByNameAndCompanyId(bankName, companyId)
                    .orElseGet(() -> {
                        try {
                            return accountService.createAccount(new AccountReq(null, bankName, AccountType.ASSET, null));
                        } catch (Exception e) {
                            throw new RuntimeException("Could not create Bank account", e);
                        }
                    });

            // Bill payment: Debit AP, Credit Bank
            JournalLine debitLine = journalEntryService.createJournalLine(apAccount, true, totalPaymentAmount, 1, paymentDesc);
            JournalLine creditLine = journalEntryService.createJournalLine(bankAccount, false, totalPaymentAmount, 2, paymentDesc);

            JournalEntry journalEntry = JournalEntry.builder()
                    .company(company)
                    .lines(List.of(debitLine, creditLine))
                    .docNumber("JE-PAY-" + req.getRefNo())
                    .txnDate(req.getPaymentDate())
                    .totalDebit(totalPaymentAmount)
                    .totalCredit(totalPaymentAmount)
                    .build();

            journalEntryService.saveJournalEntry(journalEntry);
            debitLine.setJournalEntry(journalEntry);
            creditLine.setJournalEntry(journalEntry);
            journalEntryLineRepo.saveAll(List.of(debitLine, creditLine));
        }
    }
}
