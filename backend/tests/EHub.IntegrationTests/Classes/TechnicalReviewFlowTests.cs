using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ClosedXML.Excel;
using EHub.Application.Common.Interfaces.Identity;
using EHub.Application.Features.Workspaces.CheckpointFeedback;
using EHub.Contracts.Workspaces;
using EHub.Domain.Entities;
using EHub.Domain.Enums;
using EHub.Infrastructure.Persistence;
using EHub.Shared.Constants;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;

namespace EHub.IntegrationTests.Classes;

public sealed partial class TeamWorkflowIntegrationTests
{
    [Fact]
    public async Task TechnicalReview_TemplatePermissionsSnapshotsAndExcelUseMigratedDatabase()
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var seed = await CreateSeedAsync(db, createProposal: false, createTeam: true);
        var courseId = await db.Classes.Where(x => x.Id == seed.ClassId).Select(x => x.CourseId).SingleAsync();
        db.Checkpoints.Add(new Checkpoint { CourseId = courseId, Name = "Review checkpoint", CheckpointNumber = 1, Status = CheckpointStatus.Open, CreatedById = seed.AdminId, CreatedBy = seed.AdminId });
        db.Projects.Add(new Project { TeamId = seed.TeamId!.Value, Name = "Review project", Description = "Synthetic project", Status = ProjectStatus.Draft, CreatedById = seed.ProposerUserId, CreatedBy = seed.ProposerUserId });
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        var admin = await db.Users.SingleAsync(x => x.Id == seed.AdminId);
        var mentor = await db.Users.SingleAsync(x => x.Id == seed.MentorUserId);
        var tokens = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
        using var client = _factory.CreateClient();
        const string route = "/api/workspace/checkpoints/technical-review-template";
        (await client.GetAsync(route)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.GenerateAccessToken(mentor, [SystemRoles.Mentor]).Token);
        var templateHandler = scope.ServiceProvider.GetRequiredService<TechnicalReviewTemplateHandler>();
        var initial = await templateHandler.GetAsync(default);
        var bilingual = initial.Criteria.Select((item, index) => index == 0 ? item with { DescriptionEn = "English assessment", DescriptionVi = "Nội dung tiếng Việt" } : item).ToArray();
        var request = new SaveTechnicalReviewTemplateRequest(bilingual, initial.Version);
        (await client.PutAsJsonAsync(route, request)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.GenerateAccessToken(admin, [SystemRoles.Admin]).Token);
        (await client.PutAsJsonAsync(route, new SaveTechnicalReviewTemplateRequest([], initial.Version))).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.PutAsJsonAsync(route, request)).StatusCode.Should().Be(HttpStatusCode.OK);
        db.ChangeTracker.Clear();
        var old = await templateHandler.GetAsync(default);
        old.Criteria[0].DescriptionEn.Should().Be("English assessment");
        old.Criteria[0].DescriptionVi.Should().Be("Nội dung tiếng Việt");

        var handler = scope.ServiceProvider.GetRequiredService<ICheckpointFeedbackHandler>();
        static string Snapshot(TechnicalReviewCriterion item, string review) => "TECHNICAL REVIEW\nJSON:" + JsonSerializer.Serialize(new { reviewedAt = "10/12/2026", reviewer = "Synthetic mentor", rows = new[] { new { key = item.Key, label = item.Label, description = item.Description, evidence = item.Evidence, review } } });
        var first = await handler.CreateAsync(seed.TeamId.Value, 1, new CreateWorkspaceCheckpointFeedbackRequest { Comment = Snapshot(old.Criteria[0], "Old feedback") }, seed.MentorUserId, SystemRoles.Mentor);
        first.IsSuccess.Should().BeTrue();
        var edited = old.Criteria.Select((item, index) => index == 0 ? item with { Label = "Tiêu chí mới", Description = "Nội dung mới\nDòng hai", Evidence = "Minh chứng mới" } : item).ToArray();
        var save = await templateHandler.SaveAsync(new(edited, old.Version), default);
        save.IsSuccess.Should().BeTrue();
        (await templateHandler.SaveAsync(new(old.Criteria, old.Version), default)).IsFailure.Should().BeTrue();
        // A form submitted after an intervening template edit is still accepted by the server.
        var stale = await handler.CreateAsync(seed.TeamId.Value, 1, new CreateWorkspaceCheckpointFeedbackRequest { Comment = Snapshot(old.Criteria[0], "Stale feedback") }, seed.MentorUserId, SystemRoles.Mentor);
        stale.IsSuccess.Should().BeTrue();
        var second = await handler.CreateAsync(seed.TeamId.Value, 1, new CreateWorkspaceCheckpointFeedbackRequest { Comment = Snapshot(edited[0], "New feedback") }, seed.MentorUserId, SystemRoles.Mentor);
        second.IsSuccess.Should().BeTrue();
        var oldExport = await handler.ExportAsync(seed.TeamId.Value, 1, first.Value.Id, seed.MentorUserId, SystemRoles.Mentor);
        var newExport = await handler.ExportAsync(seed.TeamId.Value, 1, second.Value.Id, seed.MentorUserId, SystemRoles.Mentor);
        oldExport.IsSuccess.Should().BeTrue();
        newExport.IsSuccess.Should().BeTrue();
        using var oldWorkbook = new XLWorkbook(new MemoryStream(oldExport.Value.FileBytes));
        using var newWorkbook = new XLWorkbook(new MemoryStream(newExport.Value.FileBytes));
        oldWorkbook.Worksheet(1).Cell(8, 1).GetString().Should().Be(old.Criteria[0].Label);
        oldWorkbook.Worksheet(1).Cell(8, 2).GetString().Should().Be(old.Criteria[0].Description);
        newWorkbook.Worksheet(1).Cell(8, 1).GetString().Should().Be("Tiêu chí mới");
        newWorkbook.Worksheet(1).Cell(8, 2).GetString().Should().Be("Nội dung mới\nDòng hai");
        newWorkbook.Worksheet(1).Cell(8, 3).GetString().Should().Be("Minh chứng mới");
        newWorkbook.Worksheet(1).Cell(8, 4).GetString().Should().Be("New feedback");
        (await handler.ExportAsync(seed.TeamId.Value, 1, second.Value.Id, seed.ProposerUserId, SystemRoles.Student)).IsFailure.Should().BeTrue();
        var legacy = await handler.CreateAsync(seed.TeamId.Value, 1, new CreateWorkspaceCheckpointFeedbackRequest { Comment = "TECHNICAL REVIEW\nNgày review: 10/12/2026\nGiảng viên review: Mentor\n\n• Core features (Live demo): Earlier feedback" }, seed.MentorUserId, SystemRoles.Mentor);
        legacy.IsSuccess.Should().BeTrue();
        var legacyExport = await handler.ExportAsync(seed.TeamId.Value, 1, legacy.Value.Id, seed.MentorUserId, SystemRoles.Mentor);
        legacyExport.IsSuccess.Should().BeTrue();
        using var legacyWorkbook = new XLWorkbook(new MemoryStream(legacyExport.Value.FileBytes));
        legacyWorkbook.Worksheet(1).Cell(8, 4).GetString().Should().Be("Earlier feedback");
        (await db.Database.GetAppliedMigrationsAsync()).Should().Contain(x => x.EndsWith("_AddTechnicalReviewTemplate"));
        var migrator = db.Database.GetService<IMigrator>();
        await migrator.MigrateAsync("20261125200731_AddShowcaseReportAuditTrail");
        (await db.Database.GetAppliedMigrationsAsync()).Should().NotContain(x => x.EndsWith("_AddTechnicalReviewTemplate"));
        await migrator.MigrateAsync();
        (await db.Database.GetAppliedMigrationsAsync()).Should().Contain(x => x.EndsWith("_AddTechnicalReviewTemplate"));
    }
}
