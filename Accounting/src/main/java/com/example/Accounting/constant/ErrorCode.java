package com.example.Accounting.constant;

import lombok.Getter;

@Getter
public enum ErrorCode {

    //    Invoice
    INVOICE_NOT_FOUND("INV_404", "Invoice not found"),
    BILL_NOT_FOUND("BILL_404", "Bill not found"),
    INVALID_PAYMENT_AMOUNT("PAY_400", "Invalid payment amount"),
    
    //    Document
    DOC_NUMBER_EXISTS("DOC_400", "A bill or invoice with this document number already exists."),
    DOCUMENT_ALREADY_VOIDED("DOC_409", "Document is already voided"),
    DOCUMENT_VOIDED_IMMUTABLE("DOC_400", "Voided documents cannot be modified or paid"),

    //  account
    ACCOUNT_NOT_FOUND("ACC_404", "Account not found");

    private final String code;
    private final String message;

    ErrorCode(String code, String message) {
        this.code = code;
        this.message = message;
    }
}
