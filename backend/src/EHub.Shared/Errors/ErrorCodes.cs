namespace EHub.Shared.Errors;

public static class ErrorCodes
{
    // Common error codes
    public const string CommonUnexpectedError = "COMMON_UNEXPECTED_ERROR";
    public const string CommonValidationError = "COMMON_VALIDATION_ERROR";
    public const string CommonNotFoundError = "COMMON_NOT_FOUND";
    public const string CommonConflictError = "COMMON_CONFLICT";
    public const string CommonForbiddenError = "COMMON_FORBIDDEN";
    public const string CommonUnauthorizedError = "COMMON_UNAUTHORIZED";
    public const string CommonBusinessRuleViolation = "COMMON_BUSINESS_RULE_VIOLATION";
    public const string MentorCvExtractionUnavailable = "MENTOR_CV_EXTRACTION_UNAVAILABLE";

    // Auth error codes
    public const string AuthInvalidCredentials = "AUTH_INVALID_CREDENTIALS";
    public const string AuthRegistrationFailed = "AUTH_REGISTRATION_FAILED";
    public const string AuthRateLimited = "AUTH_RATE_LIMITED";
    public const string AuthUserInactive = "AUTH_USER_INACTIVE";
    public const string AuthRefreshTokenInvalid = "AUTH_REFRESH_TOKEN_INVALID";
    public const string AuthRefreshTokenExpired = "AUTH_REFRESH_TOKEN_EXPIRED";

    public const string AuthInvalidRole = "AUTH_INVALID_ROLE";
    public const string AuthAccountPendingApproval = "AUTH_ACCOUNT_PENDING_APPROVAL";
    public const string AuthAccountRejected = "AUTH_ACCOUNT_REJECTED";
    public const string AuthUserBlocked = "AUTH_USER_BLOCKED";
    public const string AuthAccountNotRegistered = "AUTH_ACCOUNT_NOT_REGISTERED";
    public const string AuthInvalidGoogleToken = "AUTH_INVALID_GOOGLE_TOKEN";
    public const string AuthGoogleEmailNotVerified = "AUTH_GOOGLE_EMAIL_NOT_VERIFIED";
    public const string AuthRefreshTokenRevoked = "AUTH_REFRESH_TOKEN_REVOKED";
    public const string AuthPasswordConfirmationMismatch = "AUTH_PASSWORD_CONFIRMATION_MISMATCH";
    public const string AuthStudentMajorRequired = "AUTH_STUDENT_MAJOR_REQUIRED";
    public const string AuthInvalidMajor = "AUTH_INVALID_MAJOR";
    public const string AuthMentorTypeRequired = "AUTH_MENTOR_TYPE_REQUIRED";
    public const string AuthInvalidMentorType = "AUTH_INVALID_MENTOR_TYPE";
    public const string AuthEmailVerificationRequired = "AUTH_EMAIL_VERIFICATION_REQUIRED";
    public const string AuthRegistrationNotFound = "AUTH_REGISTRATION_NOT_FOUND";
    public const string AuthVerificationCodeInvalid = "AUTH_VERIFICATION_CODE_INVALID";
    public const string AuthVerificationCodeExpired = "AUTH_VERIFICATION_CODE_EXPIRED";
    public const string AuthVerificationAttemptsExceeded = "AUTH_VERIFICATION_ATTEMPTS_EXCEEDED";
    public const string AuthVerificationResendTooSoon = "AUTH_VERIFICATION_RESEND_TOO_SOON";
    public const string AuthVerificationRateLimited = "AUTH_VERIFICATION_RATE_LIMITED";
    public const string AuthEmailDeliveryFailed = "AUTH_EMAIL_DELIVERY_FAILED";
    public const string AuthEmailTemporarilyUnavailable = "AUTH_EMAIL_TEMPORARILY_UNAVAILABLE";
    public const string AuthRegistrationAlreadyCompleted = "AUTH_REGISTRATION_ALREADY_COMPLETED";
    public const string AuthProfileImageInvalid = "AUTH_PROFILE_IMAGE_INVALID";
    public const string AuthProfileImageUploadFailed = "AUTH_PROFILE_IMAGE_UPLOAD_FAILED";
    public const string AuthCurrentPasswordInvalid = "AUTH_CURRENT_PASSWORD_INVALID";

    // System error codes
    public const string InternalServerError = "COMMON_INTERNAL_SERVER_ERROR";

    // Admin approval error codes
    public const string UserNotFound = "USER_NOT_FOUND";
    public const string ApprovalUserNotPending = "APPROVAL_USER_NOT_PENDING";
    public const string ApprovalInvalidTargetRole = "APPROVAL_INVALID_TARGET_ROLE";
    public const string ApprovalEmailNotVerified = "APPROVAL_EMAIL_NOT_VERIFIED";

    // Lecturer account import error codes
    public const string LecturerImportFileInvalid = "LECTURER_IMPORT_FILE_INVALID";
    public const string LecturerImportSessionInvalid = "LECTURER_IMPORT_SESSION_INVALID";
    public const string LecturerImportSessionExpired = "LECTURER_IMPORT_SESSION_EXPIRED";
    public const string LecturerImportSessionAlreadyProcessing = "LECTURER_IMPORT_SESSION_ALREADY_PROCESSING";
    public const string LecturerImportNoActionableRows = "LECTURER_IMPORT_NO_ACTIONABLE_ROWS";
    public const string LecturerImportConflict = "LECTURER_IMPORT_CONFLICT";
    public const string MentorImportFileInvalid = "MENTOR_IMPORT_FILE_INVALID";
    public const string MentorImportSessionInvalid = "MENTOR_IMPORT_SESSION_INVALID";
    public const string MentorImportSessionExpired = "MENTOR_IMPORT_SESSION_EXPIRED";
    public const string MentorImportSessionAlreadyProcessing = "MENTOR_IMPORT_SESSION_ALREADY_PROCESSING";
    public const string MentorImportConflict = "MENTOR_IMPORT_CONFLICT";
    public const string MentorIncompleteNotFound = "MENTOR_INCOMPLETE_NOT_FOUND";
    public const string MentorIncompleteInUseConflict = "MENTOR_INCOMPLETE_IN_USE_CONFLICT";
    public const string MentorIncompleteNameConflict = "MENTOR_INCOMPLETE_NAME_CONFLICT";
    public const string MentorAllocationInvalid = "MENTOR_ALLOCATION_INVALID";
    public const string MentorAllocationSessionInvalid = "MENTOR_ALLOCATION_SESSION_INVALID";
    public const string MentorAllocationSessionExpired = "MENTOR_ALLOCATION_SESSION_EXPIRED";
    public const string MentorAllocationSessionAlreadyProcessing = "MENTOR_ALLOCATION_SESSION_ALREADY_PROCESSING";
    public const string MentorAllocationConflict = "MENTOR_ALLOCATION_CONFLICT";

    // Startup industry import error codes
    public const string StartupIndustryImportFileInvalid = "STARTUP_INDUSTRY_IMPORT_FILE_INVALID";
    public const string StartupIndustryImportConflict = "STARTUP_INDUSTRY_IMPORT_CONFLICT";

    // Class management error codes
    public const string ClassAccessDenied = "CLASS_ACCESS_DENIED";
    public const string ClassNotFound = "CLASS_NOT_FOUND";
    public const string ClassArchived = "CLASS_ARCHIVED";

    // Chat error codes
    public const string ChatMessageNotFound = "CHAT_MESSAGE_NOT_FOUND";
    public const string ClassCompleted = "CLASS_COMPLETED";
    public const string ClassCompletionBlocked = "CLASS_COMPLETION_BLOCKED";
    public const string ClassValidationError = "VALIDATION_ERROR";
    public const string ClassScheduleConflict = "SCHEDULE_CONFLICT";
    public const string ClassConcurrencyConflict = "CLASS_CONCURRENCY_CONFLICT";
    public const string ClassInvalidLecturer = "CLASS_INVALID_LECTURER";
    public const string SemesterStaffNotFound = "SEMESTER_STAFF_NOT_FOUND";
    public const string SemesterStaffConflict = "SEMESTER_STAFF_CONFLICT";
    public const string SemesterStaffInUse = "SEMESTER_STAFF_IN_USE";
    public const string ClassLecturerRequired = "CLASS_LECTURER_REQUIRED";
    public const string ClassCodeDuplicated = "CLASS_CODE_DUPLICATED";
    public const string ClassIndexDuplicated = "CLASS_INDEX_DUPLICATED";
    public const string ClassBulkCreateInvalid = "CLASS_BULK_CREATE_INVALID";
    public const string ClassStudentIdentityConflict = "STUDENT_IDENTITY_CONFLICT";
    public const string ClassStudentMajorMismatch = "STUDENT_MAJOR_MISMATCH";
    public const string ClassStudentAlreadyEnrolled = "STUDENT_ALREADY_ENROLLED";
    public const string ClassStudentNotFound = "CLASS_STUDENT_NOT_FOUND";
    public const string ClassStudentIsTeamLeader = "STUDENT_IS_TEAM_LEADER";
    public const string ClassStudentInActiveTeam = "STUDENT_IN_ACTIVE_TEAM";
    public const string ClassStudentEnrollmentConflict = "STUDENT_ENROLLMENT_CONFLICT";
    public const string ClassStudentReEnrollmentRequired = "STUDENT_RE_ENROLLMENT_REQUIRED";
    public const string ClassStudentNotDropped = "STUDENT_NOT_DROPPED";
    public const string ClassAssignmentStudentsRequired = "CLASS_ASSIGNMENT_STUDENTS_REQUIRED";
    public const string ClassAssignmentStudentNotFound = "CLASS_ASSIGNMENT_STUDENT_NOT_FOUND";
    public const string ClassEnrollmentMajorLocked = "MAJOR_LOCKED";
    public const string ClassImportSessionInvalid = "IMPORT_SESSION_INVALID";
    public const string ClassImportSessionExpired = "IMPORT_SESSION_EXPIRED";
    public const string ClassImportSessionAlreadyProcessing = "IMPORT_SESSION_ALREADY_PROCESSING";
    public const string ClassImportNoValidRows = "IMPORT_NO_VALID_ROWS";
    public const string ClassRestoreInvalid = "CLASS_RESTORE_INVALID";
    public const string ClassChatMembershipRepairFailed = "CHAT_MEMBERSHIP_REPAIR_FAILED";

    // Semester lifecycle error codes
    public const string SemesterNotFound = "SEMESTER_NOT_FOUND";
    public const string SemesterInvalidState = "SEMESTER_INVALID_STATE";
    public const string SemesterAlreadyPlanned = "SEMESTER_ALREADY_PLANNED";
    public const string SemesterDateOverlap = "SEMESTER_DATE_OVERLAP";
    public const string SemesterDateInvalid = "SEMESTER_DATE_INVALID";
    public const string SemesterActivationBlocked = "SEMESTER_ACTIVATION_BLOCKED";
    public const string SemesterCompletionBlocked = "SEMESTER_COMPLETION_BLOCKED";
    public const string SemesterConcurrencyConflict = "SEMESTER_CONCURRENCY_CONFLICT";

    // Team, mentor assignment, and project direction error codes
    public const string TeamNotFound = "TEAM_NOT_FOUND";
    public const string TeamInactive = "TEAM_INACTIVE";
    public const string TeamNameDuplicated = "TEAM_NAME_DUPLICATED";
    public const string TeamDeletionBlocked = "TEAM_DELETION_BLOCKED";
    public const string TeamMembershipConflict = "TEAM_MEMBERSHIP_CONFLICT";
    public const string TeamClassMismatch = "TEAM_CLASS_MISMATCH";
    public const string TeamAssignmentStudentsRequired = "TEAM_ASSIGNMENT_STUDENTS_REQUIRED";
    public const string TeamMemberNotInClass = "TEAM_MEMBER_NOT_IN_CLASS";
    public const string TeamMemberLimitExceeded = "TEAM_MEMBER_LIMIT_EXCEEDED";
    public const string TeamMajorCompositionInvalid = "TEAM_MAJOR_COMPOSITION_INVALID";
    public const string TeamProposalNotFound = "TEAM_PROPOSAL_NOT_FOUND";
    public const string TeamProposalInvalid = "TEAM_PROPOSAL_INVALID";
    public const string TeamProposalStateInvalid = "TEAM_PROPOSAL_STATE_INVALID";
    public const string TeamProposalMembershipConflict = "TEAM_PROPOSAL_MEMBERSHIP_CONFLICT";
    public const string TeamFormationRequired = "TEAM_FORMATION_REQUIRED";
    public const string TeamFormationNotFound = "TEAM_FORMATION_NOT_FOUND";
    public const string TeamFormationStateInvalid = "TEAM_FORMATION_STATE_INVALID";
    public const string TeamFormationReservationConflict = "TEAM_FORMATION_RESERVATION_CONFLICT";
    public const string TeamFormationCapacityConflict = "TEAM_FORMATION_CAPACITY_CONFLICT";
    public const string TeamFormationNotReady = "TEAM_FORMATION_NOT_READY";
    public const string TeamFormationPendingConfirmationRequired = "TEAM_FORMATION_PENDING_CONFIRMATION_REQUIRED";
    public const string TeamInvitationExpired = "TEAM_INVITATION_EXPIRED";
    public const string TeamInvitationConflict = "TEAM_INVITATION_CONFLICT";
    public const string TeamApprovalConflict = "TEAM_APPROVAL_CONFLICT";
    public const string MentorNotAvailable = "MENTOR_NOT_AVAILABLE";
    public const string MentorProfileNotFound = "MENTOR_PROFILE_NOT_FOUND";
    public const string MentorProfileConflict = "MENTOR_PROFILE_CONFLICT";
    public const string MentorCapacityReached = "MENTOR_CAPACITY_REACHED";
    public const string MentorAssignmentConflict = "MENTOR_ASSIGNMENT_CONFLICT";
    public const string MentorMatchingUnavailable = "MENTOR_MATCHING_UNAVAILABLE";
    public const string ProjectDirectionNotFound = "PROJECT_DIRECTION_NOT_FOUND";
    public const string ProjectDirectionStateInvalid = "PROJECT_DIRECTION_STATE_INVALID";
    public const string NotificationNotFound = "NOTIFICATION_NOT_FOUND";
    public const string ProductFeedbackNotFound = "PRODUCT_FEEDBACK_NOT_FOUND";
    public const string ProductFeedbackAccessDenied = "PRODUCT_FEEDBACK_ACCESS_DENIED";
    public const string ProductFeedbackValidationError = "PRODUCT_FEEDBACK_VALIDATION_ERROR";

    // Showcase error codes
    public const string ShowcaseNotFound = "SHOWCASE_NOT_FOUND";
    public const string ShowcaseAccessDenied = "SHOWCASE_ACCESS_DENIED";
    public const string ShowcaseValidationError = "SHOWCASE_VALIDATION_ERROR";
    public const string ShowcaseAlreadyExists = "SHOWCASE_ALREADY_EXISTS";
    public const string ShowcaseInvalidState = "SHOWCASE_INVALID_STATE";
    public const string ShowcaseCommentNotFound = "SHOWCASE_COMMENT_NOT_FOUND";
    public const string ShowcaseReportNotFound = "SHOWCASE_REPORT_NOT_FOUND";
    public const string ShowcaseReportAlreadyExists = "SHOWCASE_REPORT_ALREADY_EXISTS";
    public const string ShowcaseRuleProposalNotFound = "SHOWCASE_RULE_PROPOSAL_NOT_FOUND";
    public const string ShowcaseRuleProposalAlreadyExists = "SHOWCASE_RULE_PROPOSAL_ALREADY_EXISTS";
    public const string ShowcaseRuleProposalInvalidPhrase = "SHOWCASE_RULE_PROPOSAL_INVALID_PHRASE";
    public const string ShowcaseCommentInvalid = "SHOWCASE_COMMENT_INVALID";
    public const string ShowcaseCommentDuplicate = "SHOWCASE_COMMENT_DUPLICATE";
    public const string ShowcaseLanguageBlocked = "SHOWCASE_LANGUAGE_BLOCKED";
    public const string ShowcaseLanguageProfanity = "SHOWCASE_LANGUAGE_BLOCKED_PROFANITY";
    public const string ShowcaseLanguageInsult = "SHOWCASE_LANGUAGE_BLOCKED_INSULT";
    public const string ShowcaseLanguageThreat = "SHOWCASE_LANGUAGE_BLOCKED_THREAT";
    public const string ShowcaseLanguageDefamation = "SHOWCASE_LANGUAGE_BLOCKED_DEFAMATION";
    public const string ShowcaseLanguageRacism = "SHOWCASE_LANGUAGE_BLOCKED_RACISM";
    public const string ShowcaseLanguageAdultContent = "SHOWCASE_LANGUAGE_BLOCKED_ADULTCONTENT";
    public const string ShowcaseLanguageSpam = "SHOWCASE_LANGUAGE_BLOCKED_SPAM";
    public const string ShowcaseConcurrencyConflict = "SHOWCASE_CONCURRENCY_CONFLICT";
    public const string ShowcaseImageUploadFailed = "SHOWCASE_IMAGE_UPLOAD_FAILED";
    public const string ShowcaseAssistantUnavailable = "SHOWCASE_ASSISTANT_UNAVAILABLE";
    public const string ShowcaseAssistantKeyRequired = "SHOWCASE_ASSISTANT_KEY_REQUIRED";
    public const string ShowcaseAssistantKeyInvalid = "SHOWCASE_ASSISTANT_KEY_INVALID";
    public const string ShowcaseAssistantKeyStorageUnavailable = "SHOWCASE_ASSISTANT_KEY_STORAGE_UNAVAILABLE";

    // Project data (cross-semester project list and achievements) error codes
    public const string ProjectDataAccessDenied = "PROJECT_DATA_ACCESS_DENIED";
    public const string ProjectDataNotFound = "PROJECT_DATA_NOT_FOUND";
    public const string ProjectDataValidationError = "PROJECT_DATA_VALIDATION_ERROR";
    public const string ProjectDataConcurrencyConflict = "PROJECT_DATA_CONCURRENCY_CONFLICT";

    // Team project workspace error codes
    public const string WorkspaceAccessDenied = "WORKSPACE_ACCESS_DENIED";
    public const string WorkspaceLeaderRequired = "WORKSPACE_LEADER_REQUIRED";
    public const string WorkspaceAlreadyExists = "WORKSPACE_ALREADY_EXISTS";
    public const string WorkspaceNotFound = "WORKSPACE_NOT_FOUND";
    public const string WorkspaceValidationError = "WORKSPACE_VALIDATION_ERROR";
    public const string WorkspaceTagInvalid = "WORKSPACE_TAG_INVALID";
    public const string WorkspaceTagDuplicated = "WORKSPACE_TAG_DUPLICATED";
    public const string WorkspaceConcurrencyConflict = "WORKSPACE_CONCURRENCY_CONFLICT";
    public const string WorkspaceCheckpointNotOpen = "WORKSPACE_CHECKPOINT_NOT_OPEN";
    public const string WorkspaceFilePreviewUnsupported = "WORKSPACE_FILE_PREVIEW_UNSUPPORTED";
    public const string WorkspaceFilePreviewConversionFailed = "WORKSPACE_FILE_PREVIEW_CONVERSION_FAILED";
    public const string WorkspaceFilePreviewUnavailable = "WORKSPACE_FILE_PREVIEW_UNAVAILABLE";
    public const string WorkspaceUploadSessionExpired = "WORKSPACE_UPLOAD_SESSION_EXPIRED";
    public const string WorkspaceUploadObjectMissing = "WORKSPACE_UPLOAD_OBJECT_MISSING";
    public const string WorkspaceUploadTooManyPending = "WORKSPACE_UPLOAD_TOO_MANY_PENDING";
    public const string WorkspaceSummaryDisabled = "WORKSPACE_SUMMARY_DISABLED";
    public const string WorkspaceSummaryUnavailable = "WORKSPACE_SUMMARY_UNAVAILABLE";
    public const string WorkspaceSummaryQueueFull = "WORKSPACE_SUMMARY_QUEUE_FULL";
    public const string WorkspaceSummaryNoContent = "WORKSPACE_SUMMARY_NO_CONTENT";
    public const string WorkspaceSummaryUnreadable = "WORKSPACE_SUMMARY_UNREADABLE";
    // Stored on a failed file summary so reviewers and operators can tell the causes apart. The first three are
    // temporary (infrastructure) and are retried for longer; a bad model answer is not.
    public const string WorkspaceSummaryModelUnreachable = "WORKSPACE_SUMMARY_MODEL_UNREACHABLE";
    public const string WorkspaceSummaryModelTimeout = "WORKSPACE_SUMMARY_MODEL_TIMEOUT";
    public const string WorkspaceSummaryStorageUnavailable = "WORKSPACE_SUMMARY_STORAGE_UNAVAILABLE";
    public const string WorkspaceSummaryModelBadAnswer = "WORKSPACE_SUMMARY_MODEL_BAD_ANSWER";
    public const string WeeklyTaskNotFound = "WEEKLY_TASK_NOT_FOUND";
    public const string WeeklyTaskDuplicated = "WEEKLY_TASK_DUPLICATED";
    public const string ShortcutNotFound = "SHORTCUT_NOT_FOUND";
    public const string ShortcutDuplicated = "SHORTCUT_DUPLICATED";

    // Password reset error codes
    public const string AuthPasswordResetTokenInvalid = "AUTH_PASSWORD_RESET_TOKEN_INVALID";
    public const string AuthPasswordResetRateLimited = "AUTH_PASSWORD_RESET_RATE_LIMITED";
    public const string AuthPasswordResetFailed = "AUTH_PASSWORD_RESET_FAILED";
}
