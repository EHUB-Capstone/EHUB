using System.Reflection;
using EHub.Application.Features.Admin.Users.ApproveUser;
using EHub.Application.Features.Admin.Users.GetPendingApprovalUsers;
using EHub.Application.Features.Admin.Users.ManageUsers;
using EHub.Application.Features.Admin.Users.RejectUser;
using EHub.Application.Features.Auth.ForgotPassword;
using EHub.Application.Features.Auth.ChangePassword;
using EHub.Application.Features.Auth.GetCurrentUser;
using EHub.Application.Features.Auth.GoogleLogin;
using EHub.Application.Features.Auth.Login;
using EHub.Application.Features.Auth.Logout;
using EHub.Application.Features.Auth.RefreshToken;
using EHub.Application.Features.Auth.Register;
using EHub.Application.Features.Auth.UpdateProfile;
using EHub.Application.Features.Auth.UpdateOwnMajor;
using EHub.Application.Features.Auth.ResetPassword;
using EHub.Application.Features.Auth.ResendRegistrationOtp;
using EHub.Application.Features.Auth.VerifyRegistrationOtp;
using EHub.Application.Features.Dashboard.GetAdminDashboard;
using EHub.Application.Features.Dashboard.GetAcademicOverview;
using EHub.Application.Features.Dashboard.GetSubmissionAnalytics;
using EHub.Application.Features.Notifications.GetNotifications;
using EHub.Application.Features.Notifications.MarkNotificationRead;
using EHub.Application.Features.ProjectData.GetProjectAchievementHistory;
using EHub.Application.Features.ProjectData.GetProjectData;
using EHub.Application.Features.ProjectData.GetProjectDataDistribution;
using EHub.Application.Features.ProjectData.GetProjectDataFilterOptions;
using EHub.Application.Features.ProjectData.GetProjectDataTrends;
using EHub.Application.Features.ProjectData.GetProjectEvidence;
using EHub.Application.Features.ProjectData.GetProjectStartupIndustryHistory;
using EHub.Application.Features.ProjectData.GetProjectDataSummary;
using EHub.Application.Features.ProjectData.ExportProjectData;
using EHub.Application.Features.ProjectData.ManageAchievements;
using EHub.Application.Features.ProjectData.ManageCompetitions;
using EHub.Application.Features.ProjectData.ManageStartupIndustries;
using EHub.Application.Features.Rankings.TeamRankings;
using EHub.Application.Features.Subjects.Curriculum;
using EHub.Application.Features.Subjects.ManageSemester;
using EHub.Application.Features.Subjects.ManageSubjects;
using EHub.Application.Features.Subjects.ManageTeachingStaff;
using EHub.Application.Features.Subjects.Roadmap;
using EHub.Application.Features.Subjects.Rubrics;
using EHub.Application.Features.Subjects.TeachingStaff;
using EHub.Application.Features.StartupIndustries.ImportStartupIndustries;
using EHub.Application.Features.StartupIndustries.ManageStartupIndustries;
using EHub.Application.Features.Tracking;
using EHub.Application.Features.Mentoring;
using EHub.Application.Features.Workspaces.GetCheckpointOverview;
using EHub.Application.Features.Checkpoints.LecturerManagement;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace EHub.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(Assembly.GetExecutingAssembly());
        services.AddScoped<EHub.Application.Features.Showcase.Reports.IShowcaseAutoReportScanner, EHub.Application.Features.Showcase.Reports.ShowcaseAutoReportScanner>();
        services.AddScoped<EHub.Application.Features.Showcase.Reports.ShowcaseModerationRuleHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Reports.ShowcaseRuleProposalHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Reports.ShowcaseViolationCategoryQueryHandler>();

        services.AddScoped<IRegisterCommandHandler, RegisterCommandHandler>();
        services.AddScoped<IUpdateProfileCommandHandler, UpdateProfileCommandHandler>();
        services.AddScoped<IUpdateOwnMajorCommandHandler, UpdateOwnMajorCommandHandler>();
        services.AddScoped<ILoginCommandHandler, LoginCommandHandler>();
        services.AddScoped<IGoogleLoginCommandHandler, GoogleLoginCommandHandler>();
        services.AddScoped<IGetCurrentUserQueryHandler, GetCurrentUserQueryHandler>();
        services.AddScoped<IRefreshTokenCommandHandler, RefreshTokenCommandHandler>();
        services.AddScoped<ILogoutCommandHandler, LogoutCommandHandler>();
        services.AddScoped<IForgotPasswordCommandHandler, ForgotPasswordCommandHandler>();
        services.AddScoped<IChangePasswordCommandHandler, ChangePasswordCommandHandler>();
        services.AddScoped<IResetPasswordCommandHandler, ResetPasswordCommandHandler>();
        services.AddScoped<IVerifyRegistrationOtpCommandHandler, VerifyRegistrationOtpCommandHandler>();
        services.AddScoped<IResendRegistrationOtpCommandHandler, ResendRegistrationOtpCommandHandler>();

        services.AddScoped<IGetPendingApprovalUsersQueryHandler, GetPendingApprovalUsersQueryHandler>();
        services.AddScoped<IApproveUserCommandHandler, ApproveUserCommandHandler>();
        services.AddScoped<IRejectUserCommandHandler, RejectUserCommandHandler>();
        services.AddScoped<IUserManagementHandler, UserManagementHandler>();
        services.AddScoped<EHub.Application.Features.Admin.Users.ImportLecturers.ILecturerImportHandler, EHub.Application.Features.Admin.Users.ImportLecturers.LecturerImportHandler>();
        services.AddScoped<EHub.Application.Features.Admin.Mentors.MentorAdminHandler>();
        services.AddScoped<EHub.Application.Features.Admin.Mentors.IMentorAdminHandler>(provider =>
            provider.GetRequiredService<EHub.Application.Features.Admin.Mentors.MentorAdminHandler>());
        services.AddScoped<EHub.Application.Common.Interfaces.Services.MentorRankingExecution>();
        services.AddScoped<EHub.Application.Features.Admin.Mentors.AllocationJobs.IMentorAllocationJobHandler,
            EHub.Application.Features.Admin.Mentors.AllocationJobs.MentorAllocationJobHandler>();
        services.AddScoped<EHub.Application.Features.Admin.Mentors.AllocationJobs.IMentorAllocationJobProcessor,
            EHub.Application.Features.Admin.Mentors.AllocationJobs.MentorAllocationJobProcessor>();
        services.AddScoped<EHub.Application.Features.Admin.MentorProfiles.IMentorProfileHandler, EHub.Application.Features.Admin.MentorProfiles.MentorProfileHandler>();

        services.AddScoped<IGetAdminDashboardQueryHandler, GetAdminDashboardQueryHandler>();
        services.AddScoped<IGetAcademicOverviewQueryHandler, GetAcademicOverviewQueryHandler>();
        services.AddScoped<IGetSubmissionAnalyticsQueryHandler, GetSubmissionAnalyticsQueryHandler>();
        services.AddScoped<ITrackingQueryHandler, TrackingQueryHandler>();
        services.AddScoped<ITeamRankingQueryHandler, TeamRankingQueryHandler>();
        services.AddScoped<EHub.Application.Features.Chat.ChatReadAccessHandler>();
        services.AddScoped<EHub.Application.Features.Chat.GetMyChatGroups.IGetMyChatGroupsQueryHandler, EHub.Application.Features.Chat.GetMyChatGroups.GetMyChatGroupsQueryHandler>();
        services.AddScoped<EHub.Application.Features.Chat.GetChatMessages.IGetChatMessagesQueryHandler, EHub.Application.Features.Chat.GetChatMessages.GetChatMessagesQueryHandler>();
        services.AddScoped<EHub.Application.Features.Chat.GetChatMembers.IGetChatMembersQueryHandler, EHub.Application.Features.Chat.GetChatMembers.GetChatMembersQueryHandler>();
        services.AddScoped<EHub.Application.Features.Chat.UpdateChatNickname.IUpdateChatNicknameCommandHandler, EHub.Application.Features.Chat.UpdateChatNickname.UpdateChatNicknameCommandHandler>();
        services.AddScoped<EHub.Application.Features.Chat.MarkChatRead.IMarkChatReadCommandHandler, EHub.Application.Features.Chat.MarkChatRead.MarkChatReadCommandHandler>();
        services.AddScoped<EHub.Application.Features.Chat.ChatWriterResolver>();
        services.AddScoped<EHub.Application.Features.Chat.ChatMentionResolver>();
        services.AddScoped<EHub.Application.Features.Chat.ChatBroadcaster>();
        services.AddScoped<EHub.Application.Features.Chat.SendChatMessage.ISendChatMessageCommandHandler, EHub.Application.Features.Chat.SendChatMessage.SendChatMessageCommandHandler>();
        services.AddScoped<EHub.Application.Features.Chat.EditChatMessage.IEditChatMessageCommandHandler, EHub.Application.Features.Chat.EditChatMessage.EditChatMessageCommandHandler>();
        services.AddScoped<EHub.Application.Features.Chat.RevokeChatMessage.IRevokeChatMessageCommandHandler, EHub.Application.Features.Chat.RevokeChatMessage.RevokeChatMessageCommandHandler>();
        services.AddScoped<EHub.Application.Features.Chat.ReactChatMessage.IReactChatMessageCommandHandler, EHub.Application.Features.Chat.ReactChatMessage.ReactChatMessageCommandHandler>();
        services.AddScoped<EHub.Application.Features.Chat.UploadChatAttachment.IUploadChatAttachmentCommandHandler, EHub.Application.Features.Chat.UploadChatAttachment.UploadChatAttachmentCommandHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.StudentPreviousScores.StudentPreviousScoresHandler>();
        services.AddScoped<IGetProjectDataQueryHandler, GetProjectDataQueryHandler>();
        services.AddScoped<IGetProjectDataFilterOptionsQueryHandler, GetProjectDataFilterOptionsQueryHandler>();
        services.AddScoped<IGetProjectDataSummaryQueryHandler, GetProjectDataSummaryQueryHandler>();
        services.AddScoped<IGetProjectDataDistributionQueryHandler, GetProjectDataDistributionQueryHandler>();
        services.AddScoped<IGetProjectDataTrendsQueryHandler, GetProjectDataTrendsQueryHandler>();
        services.AddScoped<IGetProjectAchievementHistoryQueryHandler, GetProjectAchievementHistoryQueryHandler>();
        services.AddScoped<IGetProjectEvidenceQueryHandler, GetProjectEvidenceQueryHandler>();
        services.AddScoped<IUpdateProjectAchievementsCommandHandler, UpdateProjectAchievementsCommandHandler>();
        services.AddScoped<IGetProjectStartupIndustryHistoryQueryHandler, GetProjectStartupIndustryHistoryQueryHandler>();
        services.AddScoped<IUpdateProjectStartupIndustriesCommandHandler, UpdateProjectStartupIndustriesCommandHandler>();
        services.AddScoped<IUpdateProjectCompetitionsCommandHandler, UpdateProjectCompetitionsCommandHandler>();
        services.AddScoped<IExportProjectDataQueryHandler, ExportProjectDataQueryHandler>();
        services.AddScoped<IGetNotificationsQueryHandler, GetNotificationsQueryHandler>();
        services.AddScoped<IMarkNotificationReadCommandHandler, MarkNotificationReadCommandHandler>();

        services.AddScoped<ISubjectManagementHandler, SubjectManagementHandler>();
        services.AddScoped<ICurrentSemesterHandler, CurrentSemesterHandler>();
        services.AddScoped<ITeachingStaffQueryHandler, TeachingStaffQueryHandler>();
        services.AddScoped<ISemesterTeachingStaffCommandHandler, SemesterTeachingStaffCommandHandler>();
        services.AddScoped<IGetSubjectCurriculumQueryHandler, GetSubjectCurriculumQueryHandler>();
        services.AddScoped<ISynchronizeSubjectCheckpointsHandler, SynchronizeSubjectCheckpointsHandler>();
        services.AddScoped<ISubjectRoadmapHandler, SubjectRoadmapHandler>();
        services.AddScoped<ISubjectRubricHandler, SubjectRubricHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointFeedback.TechnicalReviewTemplateHandler>();
        services.AddScoped<IStartupIndustryManagementHandler, StartupIndustryManagementHandler>();
        services.AddScoped<IMentorProfileHandler, MentorProfileHandler>();
        services.AddScoped<EHub.Application.Features.Mentoring.UploadCv.IAdminMentorCvUploadHandler,
            EHub.Application.Features.Mentoring.UploadCv.AdminMentorCvUploadHandler>();
        services.AddScoped<EHub.Application.Features.Mentoring.UploadCv.IAdminMentorCvMatchHandler,
            EHub.Application.Features.Mentoring.UploadCv.AdminMentorCvMatchHandler>();
        services.AddScoped<EHub.Application.Common.Interfaces.Services.IMentorRecommendationRanker, MentorRecommendationRanker>();
        services.AddScoped<EHub.Application.Features.Mentoring.ManageProfiles.IAdminMentorProfileHandler,
            EHub.Application.Features.Mentoring.ManageProfiles.AdminMentorProfileHandler>();
        services.AddScoped<IMentoringSessionHandler, MentoringSessionHandler>();
        services.AddScoped<IStartupIndustryImportHandler, StartupIndustryImportHandler>();

        services.AddScoped<EHub.Application.Features.Classes.GetClasses.IGetClassesQueryHandler, EHub.Application.Features.Classes.GetClasses.GetClassesQueryHandler>();
        services.AddScoped<EHub.Application.Features.Classes.CreateClass.ICreateClassCommandHandler, EHub.Application.Features.Classes.CreateClass.CreateClassCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.CreateBulkClasses.ICreateBulkClassesCommandHandler, EHub.Application.Features.Classes.CreateBulkClasses.CreateBulkClassesCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.UpdateClass.IUpdateClassCommandHandler, EHub.Application.Features.Classes.UpdateClass.UpdateClassCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.UpdateClassSchedule.IUpdateClassScheduleCommandHandler, EHub.Application.Features.Classes.UpdateClassSchedule.UpdateClassScheduleCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.GetClassDetail.IGetClassDetailQueryHandler, EHub.Application.Features.Classes.GetClassDetail.GetClassDetailQueryHandler>();
        services.AddScoped<EHub.Application.Features.Classes.GetClassRoster.IGetClassRosterQueryHandler, EHub.Application.Features.Classes.GetClassRoster.GetClassRosterQueryHandler>();
        services.AddScoped<EHub.Application.Features.Classes.GroupProjectConsistency.IGetGroupProjectConsistencyQueryHandler, EHub.Application.Features.Classes.GroupProjectConsistency.GetGroupProjectConsistencyQueryHandler>();
        services.AddScoped<EHub.Application.Features.Classes.AddStudentToClass.IAddStudentToClassCommandHandler, EHub.Application.Features.Classes.AddStudentToClass.AddStudentToClassCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.AssignStudents.IAssignStudentsCommandHandler, EHub.Application.Features.Classes.AssignStudents.AssignStudentsCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.UpdateClassStudent.IUpdateClassStudentCommandHandler, EHub.Application.Features.Classes.UpdateClassStudent.UpdateClassStudentCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.RemoveStudentFromClass.IRemoveStudentFromClassCommandHandler, EHub.Application.Features.Classes.RemoveStudentFromClass.RemoveStudentFromClassCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.DropAllStudents.IDropAllStudentsCommandHandler, EHub.Application.Features.Classes.DropAllStudents.DropAllStudentsCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.ReEnrollStudent.IReEnrollStudentCommandHandler, EHub.Application.Features.Classes.ReEnrollStudent.ReEnrollStudentCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.ImportStudents.IPreviewImportStudentsCommandHandler, EHub.Application.Features.Classes.ImportStudents.PreviewImportStudentsCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.ImportStudents.ICommitImportStudentsCommandHandler, EHub.Application.Features.Classes.ImportStudents.CommitImportStudentsCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.ExportClassRoster.IExportClassRosterQueryHandler, EHub.Application.Features.Classes.ExportClassRoster.ExportClassRosterQueryHandler>();
        services.AddScoped<EHub.Application.Features.Classes.ExportAdminClassData.IExportAdminClassDataQueryHandler, EHub.Application.Features.Classes.ExportAdminClassData.ExportAdminClassDataQueryHandler>();
        services.AddScoped<EHub.Application.Features.Admin.Mentors.ExportAssignments.IMentorAssignmentExportHandler, EHub.Application.Features.Admin.Mentors.ExportAssignments.MentorAssignmentExportHandler>();
        services.AddScoped<EHub.Application.Features.Classes.GetImportTemplate.IGetImportTemplateQueryHandler, EHub.Application.Features.Classes.GetImportTemplate.GetImportTemplateQueryHandler>();
        services.AddScoped<EHub.Application.Features.Classes.GetMajorVerificationTemplate.IGetMajorVerificationTemplateQueryHandler, EHub.Application.Features.Classes.GetMajorVerificationTemplate.GetMajorVerificationTemplateQueryHandler>();
        services.AddScoped<EHub.Application.Features.Classes.VerifyClassMajors.IVerifyClassMajorsCommandHandler, EHub.Application.Features.Classes.VerifyClassMajors.VerifyClassMajorsCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.ImportSemesterGroups.IImportSemesterGroupsCommandHandler, EHub.Application.Features.Classes.ImportSemesterGroups.ImportSemesterGroupsCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.SynchronizeProfileMajors.ISynchronizeProfileMajorsCommandHandler, EHub.Application.Features.Classes.SynchronizeProfileMajors.SynchronizeProfileMajorsCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.SetEnrollmentMajorLock.ISetEnrollmentMajorLockCommandHandler, EHub.Application.Features.Classes.SetEnrollmentMajorLock.SetEnrollmentMajorLockCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.ClassLifecycle.IClassLifecycleCommandHandler, EHub.Application.Features.Classes.ClassLifecycle.ClassLifecycleCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.ClassCompletion.IClassCompletionCommandHandler, EHub.Application.Features.Classes.ClassCompletion.ClassCompletionCommandHandler>();
        services.AddScoped<EHub.Application.Features.Classes.ClassAudit.IGetClassAuditQueryHandler, EHub.Application.Features.Classes.ClassAudit.GetClassAuditQueryHandler>();
        services.AddScoped<EHub.Application.Features.Classes.CheckpointDeadlines.IClassCheckpointDeadlineHandler, EHub.Application.Features.Classes.CheckpointDeadlines.ClassCheckpointDeadlineHandler>();
        services.AddScoped<EHub.Application.Features.Classes.RepairChatMemberships.IRepairClassChatMembershipsCommandHandler, EHub.Application.Features.Classes.RepairChatMemberships.RepairClassChatMembershipsCommandHandler>();
        services.AddScoped<EHub.Application.Features.Teams.ManageTeams.ITeamManagementHandler, EHub.Application.Features.Teams.ManageTeams.TeamManagementHandler>();
        services.AddScoped<EHub.Application.Features.Teams.Continuations.ITeamContinuationService, EHub.Application.Features.Teams.Continuations.TeamContinuationService>();
        services.AddScoped<EHub.Application.Features.Teams.Lineage.ITeamLineageHandler, EHub.Application.Features.Teams.Lineage.TeamLineageHandler>();
        services.AddScoped<EHub.Application.Features.Teams.FeedbackOverview.ITeamFeedbackOverviewHandler, EHub.Application.Features.Teams.FeedbackOverview.TeamFeedbackOverviewHandler>();
        services.AddScoped<EHub.Application.Features.Teams.MentorAssignments.IMentorAssignmentHandler, EHub.Application.Features.Teams.MentorAssignments.MentorAssignmentHandler>();
        services.AddScoped<EHub.Application.Features.Teams.TeamProposals.ITeamProposalHandler, EHub.Application.Features.Teams.TeamProposals.TeamProposalHandler>();
        services.AddScoped<EHub.Application.Features.Teams.TeamFormations.ITeamFormationHandler, EHub.Application.Features.Teams.TeamFormations.TeamFormationHandler>();
        services.AddScoped<EHub.Application.Features.Teams.TeamFormations.ITeamFormationExpirationService, EHub.Application.Features.Teams.TeamFormations.TeamFormationExpirationService>();
        services.AddScoped<EHub.Application.Features.Teams.ProjectDirections.IProjectDirectionHandler, EHub.Application.Features.Teams.ProjectDirections.ProjectDirectionHandler>();
        services.AddScoped<EHub.Application.Features.Classes.StudentSelfService.IStudentClassSelfServiceHandler, EHub.Application.Features.Classes.StudentSelfService.StudentClassSelfServiceHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.IProjectWorkspaceHandler, EHub.Application.Features.Workspaces.ProjectWorkspaceHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.IWorkspaceToolsHandler, EHub.Application.Features.Workspaces.WorkspaceToolsHandler>();
        services.AddScoped<IGetWorkspaceCheckpointOverviewQueryHandler, GetWorkspaceCheckpointOverviewQueryHandler>();
        services.AddScoped<ILecturerCheckpointManagementHandler, LecturerCheckpointManagementHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointFiles.ICheckpointFileHandler, EHub.Application.Features.Workspaces.CheckpointFiles.CheckpointFileHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointFiles.ICheckpointPreviewGenerator, EHub.Application.Features.Workspaces.CheckpointFiles.CheckpointPreviewGenerator>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointFiles.ICheckpointFileUploadHandler, EHub.Application.Features.Workspaces.CheckpointFiles.CheckpointFileUploadHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointLinks.ICheckpointLinkHandler, EHub.Application.Features.Workspaces.CheckpointLinks.CheckpointLinkHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointRequirements.ICheckpointRequirementHandler, EHub.Application.Features.Workspaces.CheckpointRequirements.CheckpointRequirementHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointFeedback.ICheckpointFeedbackHandler, EHub.Application.Features.Workspaces.CheckpointFeedback.CheckpointFeedbackHandler>();
        // CheckpointSummarySettings, the summarizer and the text extractor are registered by Infrastructure.
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointSummaries.ICheckpointSummaryHandler, EHub.Application.Features.Workspaces.CheckpointSummaries.CheckpointSummaryHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.ReviewDesk.IReviewDeskHandler, EHub.Application.Features.Workspaces.ReviewDesk.ReviewDeskHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointSummaries.ICheckpointSummaryDiagnosticsHandler, EHub.Application.Features.Workspaces.CheckpointSummaries.CheckpointSummaryDiagnosticsHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointSummaries.ICheckpointSummaryFeedbackHandler, EHub.Application.Features.Workspaces.CheckpointSummaries.CheckpointSummaryFeedbackHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointSummaries.ICheckpointSummaryGenerator, EHub.Application.Features.Workspaces.CheckpointSummaries.CheckpointSummaryGenerator>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointSummaries.ICheckpointSummaryPreviewer, EHub.Application.Features.Workspaces.CheckpointSummaries.CheckpointSummaryPreviewer>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointSummaries.CheckpointFileText>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointSummaries.ICheckpointFigureHistoryHandler, EHub.Application.Features.Workspaces.CheckpointSummaries.CheckpointFigureHistoryHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointSummaries.ICheckpointVersionChangesHandler, EHub.Application.Features.Workspaces.CheckpointSummaries.CheckpointVersionChangesHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointSummaries.ICheckpointProgressHandler, EHub.Application.Features.Workspaces.CheckpointSummaries.CheckpointProgressHandler>();

        services.AddScoped<EHub.Application.Features.Workspaces.CheckpointEvaluations.ICheckpointEvaluationHandler, EHub.Application.Features.Workspaces.CheckpointEvaluations.CheckpointEvaluationHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.CourseAssessmentEvaluations.ICourseAssessmentEvaluationHandler, EHub.Application.Features.Workspaces.CourseAssessmentEvaluations.CourseAssessmentEvaluationHandler>();
        services.AddScoped<EHub.Application.Features.Workspaces.EvaluationReportExport.IEvaluationReportExportHandler, EHub.Application.Features.Workspaces.EvaluationReportExport.EvaluationReportExportHandler>();

        services.AddScoped<EHub.Application.Features.ProductFeedback.IProductFeedbackHandler, EHub.Application.Features.ProductFeedback.ProductFeedbackHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Manage.IShowcaseManageHandler, EHub.Application.Features.Showcase.Manage.ShowcaseManageHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Moderation.IShowcaseModerationHandler, EHub.Application.Features.Showcase.Moderation.ShowcaseModerationHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Query.IShowcaseQueryHandler, EHub.Application.Features.Showcase.Query.ShowcaseQueryHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Discovery.IGetShowcasesQueryHandler, EHub.Application.Features.Showcase.Discovery.GetShowcasesQueryHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Featured.IShowcaseFeaturedHandler, EHub.Application.Features.Showcase.Featured.ShowcaseFeaturedHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Upvote.IShowcaseUpvoteHandler, EHub.Application.Features.Showcase.Upvote.ShowcaseUpvoteHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Views.IShowcaseViewHandler, EHub.Application.Features.Showcase.Views.ShowcaseViewHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Insights.IShowcaseInsightsHandler, EHub.Application.Features.Showcase.Insights.ShowcaseInsightsHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Comments.IShowcaseCommentHandler, EHub.Application.Features.Showcase.Comments.ShowcaseCommentHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Reports.IShowcaseReportHandler, EHub.Application.Features.Showcase.Reports.ShowcaseReportHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Assistant.IShowcaseAssistantHandler, EHub.Application.Features.Showcase.Assistant.ShowcaseAssistantHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Assistant.ShowcaseAssistantKeyHandler>();
        services.AddScoped<EHub.Application.Features.Showcase.Assistant.IShowcaseAssistantKeyHandler>(provider => provider.GetRequiredService<EHub.Application.Features.Showcase.Assistant.ShowcaseAssistantKeyHandler>());
        services.AddScoped<EHub.Application.Features.Showcase.Assistant.IStoredShowcaseAssistantKey>(provider => provider.GetRequiredService<EHub.Application.Features.Showcase.Assistant.ShowcaseAssistantKeyHandler>());


        services.AddScoped<EHub.Application.Common.Interfaces.Authorization.IPermissionService, EHub.Application.Common.Services.Authorization.PermissionService>();

        return services;
    }
}
