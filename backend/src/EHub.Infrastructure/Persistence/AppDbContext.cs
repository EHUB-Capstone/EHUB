using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using EHub.Application.Common.Interfaces.Persistence;
using EHub.Application.Common.Interfaces.Services;
using EHub.Domain.Common;
using EHub.Domain.Entities;
using EHub.Domain.Enums;

namespace EHub.Infrastructure.Persistence;

public class AppDbContext : DbContext, IApplicationDbContext
{
    private readonly IOutboxWakeSignal? _outboxWakeSignal;
    private bool _hasUnsignaledOutboxMessages;

    public AppDbContext(
        DbContextOptions<AppDbContext> options,
        IOutboxWakeSignal? outboxWakeSignal = null) : base(options)
    {
        _outboxWakeSignal = outboxWakeSignal;
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<UserRole> UserRoles => Set<UserRole>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<PendingRegistration> PendingRegistrations => Set<PendingRegistration>();
    public DbSet<Semester> Semesters => Set<Semester>();
    public DbSet<SemesterAuditLog> SemesterAuditLogs => Set<SemesterAuditLog>();
    public DbSet<SemesterStaffAssignment> SemesterStaffAssignments => Set<SemesterStaffAssignment>();
    public DbSet<Course> Courses => Set<Course>();
    public DbSet<StartupIndustry> StartupIndustries => Set<StartupIndustry>();
    public DbSet<TechnicalReviewTemplate> TechnicalReviewTemplates => Set<TechnicalReviewTemplate>();
    public DbSet<Class> Classes => Set<Class>();
    public DbSet<ClassLecturer> ClassLecturers => Set<ClassLecturer>();
    public DbSet<ClassAuditLog> ClassAuditLogs => Set<ClassAuditLog>();
    public DbSet<ClassImportSession> ClassImportSessions => Set<ClassImportSession>();
    public DbSet<LecturerImportSession> LecturerImportSessions => Set<LecturerImportSession>();
    public DbSet<MentorImportSession> MentorImportSessions => Set<MentorImportSession>();
    public DbSet<MentorImportDraft> MentorImportDrafts => Set<MentorImportDraft>();
    public DbSet<MentorAllocationSession> MentorAllocationSessions => Set<MentorAllocationSession>();
    public DbSet<MentorAllocationJob> MentorAllocationJobs => Set<MentorAllocationJob>();
    public DbSet<OutboxMessage> OutboxMessages => Set<OutboxMessage>();
    public DbSet<Student> Students => Set<Student>();
    public DbSet<ClassStudent> ClassStudents => Set<ClassStudent>();
    public DbSet<Team> Teams => Set<Team>();
    public DbSet<TeamMember> TeamMembers => Set<TeamMember>();
    public DbSet<TeamContinuation> TeamContinuations => Set<TeamContinuation>();
    public DbSet<TeamContinuationMember> TeamContinuationMembers => Set<TeamContinuationMember>();
    public DbSet<TeamProposal> TeamProposals => Set<TeamProposal>();
    public DbSet<TeamProposalMember> TeamProposalMembers => Set<TeamProposalMember>();
    public DbSet<TeamProposalHistory> TeamProposalHistory => Set<TeamProposalHistory>();
    public DbSet<TeamFormation> TeamFormations => Set<TeamFormation>();
    public DbSet<TeamFormationInvitation> TeamFormationInvitations => Set<TeamFormationInvitation>();
    public DbSet<ProjectDirection> ProjectDirections => Set<ProjectDirection>();
    public DbSet<ProjectDirectionReview> ProjectDirectionReviews => Set<ProjectDirectionReview>();
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<ProjectTag> ProjectTags => Set<ProjectTag>();
    public DbSet<ProjectCompetitionEntry> ProjectCompetitionEntries => Set<ProjectCompetitionEntry>();
    public DbSet<ProjectActivityLog> ProjectActivityLogs => Set<ProjectActivityLog>();
    public DbSet<Checkpoint> Checkpoints => Set<Checkpoint>();
    public DbSet<ClassCheckpointSchedule> ClassCheckpointSchedules => Set<ClassCheckpointSchedule>();
    public DbSet<Submission> Submissions => Set<Submission>();
    public DbSet<SubmissionFile> SubmissionFiles => Set<SubmissionFile>();
    public DbSet<SubmissionUploadSession> SubmissionUploadSessions => Set<SubmissionUploadSession>();
    public DbSet<SubmissionLink> SubmissionLinks => Set<SubmissionLink>();
    public DbSet<SubmissionRequirementContent> SubmissionRequirementContents => Set<SubmissionRequirementContent>();
    public DbSet<SubmissionFeedback> SubmissionFeedbacks => Set<SubmissionFeedback>();
    public DbSet<SubmissionFileSummary> SubmissionFileSummaries => Set<SubmissionFileSummary>();
    public DbSet<CheckpointReviewMarker> CheckpointReviewMarkers => Set<CheckpointReviewMarker>();
    public DbSet<CheckpointSummaryFeedback> CheckpointSummaryFeedbacks => Set<CheckpointSummaryFeedback>();
    public DbSet<Rubric> Rubrics => Set<Rubric>();
    public DbSet<RubricCriterion> RubricCriteria => Set<RubricCriterion>();
    public DbSet<Evaluation> Evaluations => Set<Evaluation>();
    public DbSet<EvaluationDetail> EvaluationDetails => Set<EvaluationDetail>();
    public DbSet<EvaluationMemberScore> EvaluationMemberScores => Set<EvaluationMemberScore>();
    public DbSet<EvaluationHistory> EvaluationHistories => Set<EvaluationHistory>();
    public DbSet<MentorProfile> MentorProfiles => Set<MentorProfile>();
    public DbSet<MentorEmbedding> MentorEmbeddings => Set<MentorEmbedding>();
    public DbSet<MentorAssignment> MentorAssignments => Set<MentorAssignment>();
    public DbSet<TemporaryMentorAssignment> TemporaryMentorAssignments => Set<TemporaryMentorAssignment>();
    public DbSet<SemesterTemporaryMentor> SemesterTemporaryMentors => Set<SemesterTemporaryMentor>();
    public DbSet<MentoringSession> MentoringSessions => Set<MentoringSession>();
    public DbSet<MentoringActionItem> MentoringActionItems => Set<MentoringActionItem>();
    public DbSet<MentoringAttendance> MentoringAttendances => Set<MentoringAttendance>();
    public DbSet<MentoringFeedback> MentoringFeedback => Set<MentoringFeedback>();
    public DbSet<AcademicDataset> AcademicDatasets => Set<AcademicDataset>();
    public DbSet<DataBankColumn> DataBankColumns => Set<DataBankColumn>();
    public DbSet<DataBankImportBatch> DataBankImportBatches => Set<DataBankImportBatch>();
    public DbSet<DataBankSnapshot> DataBankSnapshots => Set<DataBankSnapshot>();
    public DbSet<DataBankFieldHistory> DataBankFieldHistories => Set<DataBankFieldHistory>();
    public DbSet<DataBankExportTemplate> DataBankExportTemplates => Set<DataBankExportTemplate>();
    public DbSet<DataBankAuditLog> DataBankAuditLogs => Set<DataBankAuditLog>();
    public DbSet<ProjectProposal> ProjectProposals => Set<ProjectProposal>();
    public DbSet<ProjectProposalVersion> ProjectProposalVersions => Set<ProjectProposalVersion>();
    public DbSet<ProjectComment> ProjectComments => Set<ProjectComment>();
    public DbSet<PitchDeck> PitchDecks => Set<PitchDeck>();
    public DbSet<ProjectShortcut> Shortcuts => Set<ProjectShortcut>();
    public DbSet<StartupLineage> StartupLineages => Set<StartupLineage>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<ChatGroup> ChatGroups => Set<ChatGroup>();
    public DbSet<ChatGroupMember> ChatGroupMembers => Set<ChatGroupMember>();
    public DbSet<ChatMessage> ChatMessages => Set<ChatMessage>();
    public DbSet<Workshop> Workshops => Set<Workshop>();
    public DbSet<WorkshopAttendance> WorkshopAttendances => Set<WorkshopAttendance>();
    public DbSet<Milestone> Milestones => Set<Milestone>();
    public DbSet<SprintTask> SprintTasks => Set<SprintTask>();
    public DbSet<WeeklyTask> WeeklyTasks => Set<WeeklyTask>();
    public DbSet<WeeklyTaskTeamProgress> WeeklyTaskTeamProgress => Set<WeeklyTaskTeamProgress>();
    public DbSet<ProjectAnalysis> ProjectAnalyses => Set<ProjectAnalysis>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<ProductFeedback> ProductFeedbacks => Set<ProductFeedback>();
    public DbSet<ProductFeedbackAttachment> ProductFeedbackAttachments => Set<ProductFeedbackAttachment>();
    public DbSet<ShowcaseProject> ShowcaseProjects => Set<ShowcaseProject>();
    public DbSet<ShowcaseComment> ShowcaseComments => Set<ShowcaseComment>();
    public DbSet<ShowcaseReport> ShowcaseReports => Set<ShowcaseReport>();
    public DbSet<ShowcaseModerationRule> ShowcaseModerationRules => Set<ShowcaseModerationRule>();
    public DbSet<ShowcaseViolationCategoryDefinition> ShowcaseViolationCategories => Set<ShowcaseViolationCategoryDefinition>();
    public DbSet<ShowcaseModerationRuleProposal> ShowcaseModerationRuleProposals => Set<ShowcaseModerationRuleProposal>();
    public DbSet<ShowcaseModerationScan> ShowcaseModerationScans => Set<ShowcaseModerationScan>();
    public DbSet<ShowcaseUpvote> ShowcaseUpvotes => Set<ShowcaseUpvote>();
    public DbSet<ShowcaseViewDaily> ShowcaseViewsDaily => Set<ShowcaseViewDaily>();
    public DbSet<ShowcaseLink> ShowcaseLinks => Set<ShowcaseLink>();
    public DbSet<ShowcaseMedia> ShowcaseMedia => Set<ShowcaseMedia>();
    public DbSet<ShowcaseReviewHistory> ShowcaseReviewHistories => Set<ShowcaseReviewHistory>();
    public DbSet<ShowcaseAssistantUserKey> ShowcaseAssistantUserKeys => Set<ShowcaseAssistantUserKey>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
        if (Database.ProviderName == "Microsoft.EntityFrameworkCore.InMemory")
            modelBuilder.Ignore<MentorEmbedding>();
        else
            modelBuilder.HasPostgresExtension("vector");
        base.OnModelCreating(modelBuilder);
    }

    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var hasNewOutboxMessages = ChangeTracker.Entries<OutboxMessage>()
            .Any(entry => entry.State == EntityState.Added && entry.Entity.Status == OutboxMessageStatus.Pending);
        var hasExplicitTransaction = Database.CurrentTransaction != null;

        foreach (var entry in ChangeTracker.Entries<AuditableEntity>())
        {
            switch (entry.State)
            {
                case EntityState.Added:
                    entry.Entity.CreatedAt = DateTime.UtcNow;
                    break;

                case EntityState.Modified:
                    entry.Entity.UpdatedAt = DateTime.UtcNow;
                    break;

                case EntityState.Deleted:
                    // Chuyển đổi Hard Delete thành Soft Delete
                    entry.State = EntityState.Modified;
                    entry.Entity.IsDeleted = true;
                    entry.Entity.DeletedAt = DateTime.UtcNow;
                    break;
            }
        }

        var savedChanges = await base.SaveChangesAsync(cancellationToken);
        if (hasNewOutboxMessages && hasExplicitTransaction)
        {
            _hasUnsignaledOutboxMessages = true;
        }
        else if (hasNewOutboxMessages)
        {
            _outboxWakeSignal?.Signal();
        }

        return savedChanges;
    }

    internal void SignalCommittedOutbox()
    {
        if (!_hasUnsignaledOutboxMessages) return;
        _hasUnsignaledOutboxMessages = false;
        _outboxWakeSignal?.Signal();
    }

    internal void DiscardUncommittedOutboxSignal() => _hasUnsignaledOutboxMessages = false;

    public void ClearChanges()
    {
        _hasUnsignaledOutboxMessages = false;
        ChangeTracker.Clear();
    }
}
