using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using EHub.Domain.Entities;

namespace EHub.Application.Common.Interfaces.Persistence;

public interface IApplicationDbContext
{
    DbSet<User> Users { get; }
    DbSet<Role> Roles { get; }
    DbSet<UserRole> UserRoles { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<PendingRegistration> PendingRegistrations { get; }
    DbSet<Semester> Semesters { get; }
    DbSet<SemesterAuditLog> SemesterAuditLogs { get; }
    DbSet<SemesterStaffAssignment> SemesterStaffAssignments { get; }
    DbSet<Course> Courses { get; }
    DbSet<StartupIndustry> StartupIndustries { get; }
    DbSet<Class> Classes { get; }
    DbSet<ClassLecturer> ClassLecturers { get; }
    DbSet<ClassAuditLog> ClassAuditLogs { get; }
    DbSet<ClassImportSession> ClassImportSessions { get; }
    DbSet<LecturerImportSession> LecturerImportSessions { get; }
    DbSet<MentorImportSession> MentorImportSessions { get; }
    DbSet<MentorImportDraft> MentorImportDrafts { get; }
    DbSet<MentorAllocationSession> MentorAllocationSessions { get; }
    DbSet<MentorAllocationJob> MentorAllocationJobs { get; }
    DbSet<OutboxMessage> OutboxMessages { get; }
    DbSet<Student> Students { get; }
    DbSet<ClassStudent> ClassStudents { get; }
    DbSet<Team> Teams { get; }
    DbSet<TeamMember> TeamMembers { get; }
    DbSet<TeamContinuation> TeamContinuations { get; }
    DbSet<TeamContinuationMember> TeamContinuationMembers { get; }
    DbSet<TeamProposal> TeamProposals { get; }
    DbSet<TeamProposalMember> TeamProposalMembers { get; }
    DbSet<TeamProposalHistory> TeamProposalHistory { get; }
    DbSet<TeamFormation> TeamFormations { get; }
    DbSet<TeamFormationInvitation> TeamFormationInvitations { get; }
    DbSet<ProjectDirection> ProjectDirections { get; }
    DbSet<ProjectDirectionReview> ProjectDirectionReviews { get; }
    DbSet<Project> Projects { get; }
    DbSet<ProjectTag> ProjectTags { get; }
    DbSet<ProjectCompetitionEntry> ProjectCompetitionEntries { get; }
    DbSet<ProjectActivityLog> ProjectActivityLogs { get; }
    DbSet<Checkpoint> Checkpoints { get; }
    DbSet<ClassCheckpointSchedule> ClassCheckpointSchedules { get; }
    DbSet<Submission> Submissions { get; }
    DbSet<SubmissionFile> SubmissionFiles { get; }
    DbSet<SubmissionUploadSession> SubmissionUploadSessions { get; }
    DbSet<SubmissionLink> SubmissionLinks { get; }
    DbSet<SubmissionRequirementContent> SubmissionRequirementContents { get; }
    DbSet<SubmissionFeedback> SubmissionFeedbacks { get; }
    DbSet<TechnicalReviewTemplate> TechnicalReviewTemplates { get; }
    DbSet<SubmissionFileSummary> SubmissionFileSummaries { get; }
    DbSet<CheckpointReviewMarker> CheckpointReviewMarkers { get; }
    DbSet<CheckpointSummaryFeedback> CheckpointSummaryFeedbacks { get; }
    DbSet<Rubric> Rubrics { get; }
    DbSet<RubricCriterion> RubricCriteria { get; }
    DbSet<Evaluation> Evaluations { get; }
    DbSet<EvaluationDetail> EvaluationDetails { get; }
    DbSet<EvaluationMemberScore> EvaluationMemberScores { get; }
    DbSet<EvaluationHistory> EvaluationHistories { get; }
    DbSet<MentorProfile> MentorProfiles { get; }
    DbSet<MentorAssignment> MentorAssignments { get; }
    DbSet<TemporaryMentorAssignment> TemporaryMentorAssignments { get; }
    DbSet<SemesterTemporaryMentor> SemesterTemporaryMentors { get; }
    DbSet<MentoringSession> MentoringSessions { get; }
    DbSet<MentoringActionItem> MentoringActionItems { get; }
    DbSet<MentoringAttendance> MentoringAttendances { get; }
    DbSet<MentoringFeedback> MentoringFeedback { get; }
    DbSet<AcademicDataset> AcademicDatasets { get; }
    DbSet<DataBankColumn> DataBankColumns { get; }
    DbSet<DataBankImportBatch> DataBankImportBatches { get; }
    DbSet<DataBankSnapshot> DataBankSnapshots { get; }
    DbSet<DataBankFieldHistory> DataBankFieldHistories { get; }
    DbSet<DataBankExportTemplate> DataBankExportTemplates { get; }
    DbSet<DataBankAuditLog> DataBankAuditLogs { get; }
    DbSet<ProjectProposal> ProjectProposals { get; }
    DbSet<ProjectProposalVersion> ProjectProposalVersions { get; }
    DbSet<ProjectComment> ProjectComments { get; }
    DbSet<PitchDeck> PitchDecks { get; }
    DbSet<ProjectShortcut> Shortcuts { get; }
    DbSet<StartupLineage> StartupLineages { get; }
    DbSet<Notification> Notifications { get; }
    DbSet<ChatGroup> ChatGroups { get; }
    DbSet<ChatGroupMember> ChatGroupMembers { get; }
    DbSet<ChatMessage> ChatMessages { get; }
    DbSet<Workshop> Workshops { get; }
    DbSet<WorkshopAttendance> WorkshopAttendances { get; }
    DbSet<Milestone> Milestones { get; }
    DbSet<SprintTask> SprintTasks { get; }
    DbSet<WeeklyTask> WeeklyTasks { get; }
    DbSet<WeeklyTaskTeamProgress> WeeklyTaskTeamProgress { get; }
    DbSet<ProjectAnalysis> ProjectAnalyses { get; }
    DbSet<PasswordResetToken> PasswordResetTokens { get; }
    DbSet<ProductFeedback> ProductFeedbacks { get; }
    DbSet<ProductFeedbackAttachment> ProductFeedbackAttachments { get; }
    DbSet<ShowcaseProject> ShowcaseProjects { get; }
    DbSet<ShowcaseComment> ShowcaseComments { get; }
    DbSet<ShowcaseReport> ShowcaseReports { get; }
    DbSet<ShowcaseModerationRule> ShowcaseModerationRules { get; }
    DbSet<ShowcaseViolationCategoryDefinition> ShowcaseViolationCategories { get; }
    DbSet<ShowcaseModerationRuleProposal> ShowcaseModerationRuleProposals { get; }
    DbSet<ShowcaseModerationScan> ShowcaseModerationScans { get; }
    DbSet<ShowcaseUpvote> ShowcaseUpvotes { get; }
    DbSet<ShowcaseViewDaily> ShowcaseViewsDaily { get; }
    DbSet<ShowcaseLink> ShowcaseLinks { get; }
    DbSet<ShowcaseMedia> ShowcaseMedia { get; }
    DbSet<ShowcaseReviewHistory> ShowcaseReviewHistories { get; }
    DbSet<ShowcaseAssistantUserKey> ShowcaseAssistantUserKeys { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
    void ClearChanges();
}
