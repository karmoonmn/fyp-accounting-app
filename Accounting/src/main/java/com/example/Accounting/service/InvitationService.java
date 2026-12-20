package com.example.Accounting.service;

import com.example.Accounting.config.FirebaseConfig;
import com.example.Accounting.model.Company;
import com.example.Accounting.model.InvitationStatus;
import com.example.Accounting.model.User;
import com.example.Accounting.model.UserInvitation;
import com.example.Accounting.model.UserRole;
import com.example.Accounting.repo.CompanyRepo;
import com.example.Accounting.repo.UserInvitationRepo;
import com.example.Accounting.repo.UserRepo;
import com.example.Accounting.request.AcceptInviteRequest;
import com.example.Accounting.request.InviteUserRequest;
import com.example.Accounting.security.AccountingPrincipal;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.UserRecord;
import lombok.Builder;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;

@Service
@RequiredArgsConstructor
public class InvitationService {

    private static final long INVITE_EXPIRY_HOURS = 48;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserInvitationRepo invitationRepo;
    private final UserRepo userRepo;
    private final CompanyRepo companyRepo;
    private final EmailService emailService;

    @Value("${app.frontend-url:http://localhost:5173}")
    private String frontendUrl;

    @Transactional
    public InviteResult createAndSendInvite(InviteUserRequest body, AccountingPrincipal principal) {
        requireAdmin(principal);
        if (principal.getCompanyId() == null) {
            throw new IllegalArgumentException("No company in context");
        }

        UserRole role = body.getRole() != null ? body.getRole() : UserRole.STAFF;
        if (role == UserRole.SUPER_ADMIN) {
            throw new IllegalArgumentException("Cannot assign SUPER_ADMIN via invitation");
        }

        String email = body.getEmail().trim().toLowerCase();
        Long companyId = principal.getCompanyId();

        // Exception Flow 1: Already registered under the company
        if (userRepo.existsByEmailIgnoreCaseAndCompanyId(email, companyId)) {
            throw new IllegalArgumentException("This email is already registered under your company.");
        }

        // Also guard against duplicate active (non-expired) pending invite
        var existingPending = invitationRepo.findFirstByEmailIgnoreCaseAndCompanyIdAndStatus(
                email, companyId, InvitationStatus.PENDING);
        if (existingPending.isPresent()) {
            UserInvitation existing = existingPending.get();
            if (existing.getExpiresAt().isAfter(Instant.now())) {
                throw new IllegalArgumentException(
                        "An active invitation has already been sent to this email. Use Resend if needed.");
            }
            existing.setStatus(InvitationStatus.EXPIRED);
            invitationRepo.save(existing);
        }

        Company company = companyRepo.findById(companyId)
                .orElseThrow(() -> new IllegalArgumentException("Company not found"));

        UserInvitation invitation = new UserInvitation();
        invitation.setCompany(company);
        invitation.setEmail(email);
        invitation.setName(StringUtils.hasText(body.getName()) ? body.getName().trim() : null);
        invitation.setPhoneNumber(StringUtils.hasText(body.getPhoneNumber()) ? body.getPhoneNumber().trim() : null);
        invitation.setAddr(StringUtils.hasText(body.getAddr()) ? body.getAddr().trim() : null);
        invitation.setRole(role);
        invitation.setToken(generateToken());
        invitation.setStatus(InvitationStatus.PENDING);
        invitation.setCreatedAt(Instant.now());
        invitation.setExpiresAt(Instant.now().plus(INVITE_EXPIRY_HOURS, ChronoUnit.HOURS));
        invitation = invitationRepo.save(invitation);

        String inviteUrl = buildInviteUrl(invitation.getToken());
        boolean emailSent = emailService.sendInviteEmail(
                email, invitation.getName(), company.getName(), inviteUrl);

        return InviteResult.builder()
                .id(invitation.getId())
                .email(invitation.getEmail())
                .name(invitation.getName())
                .role(invitation.getRole().name())
                .status(invitation.getStatus().name())
                .expiresAt(invitation.getExpiresAt().toString())
                .emailSent(emailSent)
                .inviteUrl(emailSent ? null : inviteUrl)
                .build();
    }

    @Transactional
    public InviteResult resendInvite(Long inviteId, AccountingPrincipal principal) {
        requireAdmin(principal);
        UserInvitation invitation = invitationRepo.findById(inviteId)
                .orElseThrow(() -> new IllegalArgumentException("Invitation not found"));

        if (!invitation.getCompany().getId().equals(principal.getCompanyId())) {
            throw new IllegalArgumentException("Unauthorized");
        }
        if (invitation.getStatus() == InvitationStatus.ACCEPTED) {
            throw new IllegalArgumentException("This invitation has already been accepted.");
        }
        if (userRepo.existsByEmailIgnoreCaseAndCompanyId(invitation.getEmail(), principal.getCompanyId())) {
            throw new IllegalArgumentException("This email is already registered under your company.");
        }

        invitation.setToken(generateToken());
        invitation.setStatus(InvitationStatus.PENDING);
        invitation.setExpiresAt(Instant.now().plus(INVITE_EXPIRY_HOURS, ChronoUnit.HOURS));
        invitation = invitationRepo.save(invitation);

        String inviteUrl = buildInviteUrl(invitation.getToken());
        boolean emailSent = emailService.sendInviteEmail(
                invitation.getEmail(), invitation.getName(), invitation.getCompany().getName(), inviteUrl);

        return InviteResult.builder()
                .id(invitation.getId())
                .email(invitation.getEmail())
                .name(invitation.getName())
                .role(invitation.getRole().name())
                .status(invitation.getStatus().name())
                .expiresAt(invitation.getExpiresAt().toString())
                .emailSent(emailSent)
                .inviteUrl(emailSent ? null : inviteUrl)
                .build();
    }

    @Transactional
    public void revokeInvite(Long inviteId, AccountingPrincipal principal) {
        requireAdmin(principal);
        UserInvitation invitation = invitationRepo.findById(inviteId)
                .orElseThrow(() -> new IllegalArgumentException("Invitation not found"));

        if (!invitation.getCompany().getId().equals(principal.getCompanyId())) {
            throw new IllegalArgumentException("Unauthorized");
        }
        if (invitation.getStatus() == InvitationStatus.ACCEPTED) {
            throw new IllegalArgumentException("Cannot revoke an already accepted invitation.");
        }
        invitation.setStatus(InvitationStatus.CANCELLED);
        invitationRepo.save(invitation);
    }

    @Transactional
    public ValidateResult validateInvite(String token) {
        UserInvitation invitation = requireValidPendingInvitation(token);
        return ValidateResult.builder()
                .valid(true)
                .email(invitation.getEmail())
                .name(invitation.getName())
                .companyName(invitation.getCompany().getName())
                .role(invitation.getRole().name())
                .expiresAt(invitation.getExpiresAt().toString())
                .build();
    }

    @Transactional
    public AcceptResult acceptInvite(AcceptInviteRequest body) {
        if (!FirebaseConfig.firebaseInitialized()) {
            throw new IllegalStateException("Firebase is not configured on this server");
        }

        UserInvitation invitation = requireValidPendingInvitation(body.getToken());
        Company company = invitation.getCompany();

        if (userRepo.existsByEmailIgnoreCaseAndCompanyId(invitation.getEmail(), company.getId())) {
            throw new IllegalArgumentException("An account with this email is already active under this company.");
        }

        String displayName = StringUtils.hasText(body.getName())
                ? body.getName().trim()
                : (StringUtils.hasText(invitation.getName()) ? invitation.getName() : invitation.getEmail());

        UserRecord firebaseUser;
        try {
            var create = new UserRecord.CreateRequest()
                    .setEmail(invitation.getEmail())
                    .setPassword(body.getPassword())
                    .setDisplayName(displayName)
                    .setEmailVerified(true);
            firebaseUser = FirebaseAuth.getInstance().createUser(create);
        } catch (FirebaseAuthException e) {
            String code = e.getAuthErrorCode() != null ? e.getAuthErrorCode().name() : "";
            if (code.contains("EMAIL_ALREADY_EXISTS") || code.contains("EMAIL_EXISTS")) {
                try {
                    UserRecord existingFb = FirebaseAuth.getInstance().getUserByEmail(invitation.getEmail());
                    if (userRepo.existsByFirebaseUid(existingFb.getUid())) {
                        throw new IllegalArgumentException("This email is already active in another company.");
                    }
                    var update = new UserRecord.UpdateRequest(existingFb.getUid())
                            .setPassword(body.getPassword())
                            .setDisplayName(displayName)
                            .setEmailVerified(true);
                    firebaseUser = FirebaseAuth.getInstance().updateUser(update);
                } catch (FirebaseAuthException ex) {
                    throw new IllegalArgumentException("Could not link existing Firebase user: " + ex.getMessage());
                }
            } else {
                throw new IllegalArgumentException("Could not create Firebase user: " + e.getMessage());
            }
        }

        User user = new User();
        user.setFirebaseUid(firebaseUser.getUid());
        user.setRole(invitation.getRole());
        user.setName(displayName);
        user.setEmail(invitation.getEmail());
        user.setPhoneNumber(invitation.getPhoneNumber());
        user.setAddr(invitation.getAddr());
        user.setCompany(company);
        userRepo.save(user);

        invitation.setStatus(InvitationStatus.ACCEPTED);
        invitation.setAcceptedAt(Instant.now());
        invitationRepo.save(invitation);

        return AcceptResult.builder()
                .email(user.getEmail())
                .companyName(company.getName())
                .message("Account activated successfully. You can now log in.")
                .build();
    }

    public List<UserInvitation> listCompanyInvites(Long companyId) {
        return invitationRepo.findByCompanyIdOrderByCreatedAtDesc(companyId).stream()
                .filter(inv -> inv.getStatus() == InvitationStatus.PENDING || inv.getStatus() == InvitationStatus.EXPIRED)
                .peek(inv -> {
                    if (inv.getStatus() == InvitationStatus.PENDING && inv.getExpiresAt().isBefore(Instant.now())) {
                        inv.setStatus(InvitationStatus.EXPIRED);
                    }
                })
                .toList();
    }

    private UserInvitation requireValidPendingInvitation(String token) {
        if (!StringUtils.hasText(token)) {
            throw new IllegalArgumentException("Invalid invitation link.");
        }
        UserInvitation invitation = invitationRepo.findByToken(token.trim())
                .orElseThrow(() -> new IllegalArgumentException(
                        "Invalid invitation link. Please ask your company administrator to resend the invitation."));

        if (invitation.getStatus() == InvitationStatus.ACCEPTED) {
            throw new IllegalArgumentException("This invitation has already been accepted. Please log in.");
        }
        if (invitation.getStatus() == InvitationStatus.CANCELLED) {
            throw new IllegalArgumentException(
                    "This invitation has been cancelled. Please ask your company administrator to resend it.");
        }
        if (invitation.getStatus() == InvitationStatus.EXPIRED || invitation.getExpiresAt().isBefore(Instant.now())) {
            if (invitation.getStatus() != InvitationStatus.EXPIRED) {
                invitation.setStatus(InvitationStatus.EXPIRED);
                invitationRepo.save(invitation);
            }
            throw new IllegalArgumentException(
                    "This invitation link has expired. Please ask your company administrator to resend the invitation.");
        }
        return invitation;
    }

    private static void requireAdmin(AccountingPrincipal principal) {
        if (principal.getRole() != UserRole.ADMIN && principal.getRole() != UserRole.SUPER_ADMIN) {
            throw new IllegalArgumentException("Only company admins can manage invitations");
        }
    }

    private String buildInviteUrl(String token) {
        String base = frontendUrl.endsWith("/") ? frontendUrl.substring(0, frontendUrl.length() - 1) : frontendUrl;
        return base + "/accept-invite?token=" + token;
    }

    private static String generateToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    @Data
    @Builder
    public static class InviteResult {
        private Long id;
        private String email;
        private String name;
        private String role;
        private String status;
        private String expiresAt;
        private boolean emailSent;
        private String inviteUrl;
    }

    @Data
    @Builder
    public static class ValidateResult {
        private boolean valid;
        private String email;
        private String name;
        private String companyName;
        private String role;
        private String expiresAt;
    }

    @Data
    @Builder
    public static class AcceptResult {
        private String email;
        private String companyName;
        private String message;
    }
}
