package com.example.Accounting.service;

import com.example.Accounting.exception.AccountNotFoundException;
import com.example.Accounting.model.Invoice;
import com.example.Accounting.request.InvoiceReq;
import com.example.Accounting.request.PaymentReq;

import java.util.List;

public interface InvoiceService {

    Invoice createInvoice(InvoiceReq invoiceReq) throws AccountNotFoundException;

    Invoice getInvoiceById(Long id);

    List<Invoice> listInvoicesForCurrentCompany();

    List<Invoice> getInvoicesByCustomerId(Long customerId);

    Invoice updateInvoice(Long id, InvoiceReq invoiceReq);

    void deleteInvoice(Long id);

    Invoice voidInvoice(Long id, String reason);

    void recordPayments(PaymentReq req);
}
