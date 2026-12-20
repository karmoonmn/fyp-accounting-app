package com.example.Accounting.service;

import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Slf4j
@Service
@RequiredArgsConstructor
public class EmailService {

    private final ObjectProvider<JavaMailSender> mailSenderProvider;

    @Value("${spring.mail.host:}")
    private String mailHost;

    @Value("${spring.mail.username:}")
    private String fromEmail;

    /**
     * Sends an employee invitation email with the accept-invite link.
     *
     * @return true if sent via SMTP, false if SMTP is not configured (link is logged instead).
     */
    public boolean sendInviteEmail(String toEmail, String employeeName, String companyName, String inviteUrl) {
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (!StringUtils.hasText(mailHost) || !StringUtils.hasText(fromEmail) || sender == null) {
            log.warn("SMTP is not configured (MAIL_HOST / MAIL_USERNAME missing). Invite link for {} ({}): {}",
                    toEmail, companyName, inviteUrl);
            return false;
        }

        try {
            MimeMessage message = sender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            String senderEmail = StringUtils.hasText(fromEmail) ? fromEmail : "noreply@accounting-app.local";
            helper.setFrom(senderEmail, StringUtils.hasText(companyName) ? companyName : "Accounting App");
            helper.setTo(toEmail);
            helper.setSubject("You're invited to join " + companyName);

            String greetingName = StringUtils.hasText(employeeName) ? employeeName : "there";
            String html = """
                    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #111827;">
                      <h2 style="color: #0F766E;">Join %s</h2>
                      <p>Hi %s,</p>
                      <p>You have been invited to join <strong>%s</strong> on the FinFlow AI Accounting platform.</p>
                      <p>Click the button below to set your password and activate your account (valid for 48 hours):</p>
                      <p style="margin: 24px 0;">
                        <a href="%s"
                           style="background-color: #0F766E; color: #ffffff; padding: 12px 24px;
                                  text-decoration: none; border-radius: 8px; font-weight: bold;">
                          Accept Invitation &amp; Set Password
                        </a>
                      </p>
                      <p style="font-size: 12px; color: #6B7280;">
                        If the button doesn't work, copy and paste this link into your browser:<br/>
                        <a href="%s">%s</a>
                      </p>
                    </div>
                    """.formatted(escapeHtml(companyName), escapeHtml(greetingName),
                    escapeHtml(companyName), inviteUrl, inviteUrl, inviteUrl);

            helper.setText(html, true);
            sender.send(message);
            log.info("Invitation email sent to {} for company {}", toEmail, companyName);
            return true;
        } catch (Exception e) {
            log.error("Failed to send invitation email to {}: {}", toEmail, e.getMessage());
            throw new IllegalStateException("Failed to send invitation email: " + e.getMessage(), e);
        }
    }

    private static String escapeHtml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;");
    }
}
