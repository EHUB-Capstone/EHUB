using EHub.Application.Features.Workspaces.CheckpointFeedback;
using EHub.Contracts.Workspaces;
using EHub.Infrastructure.Persistence;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace EHub.ApplicationTests.Features.Workspaces;

public sealed class TechnicalReviewTemplateTests
{
    private static AppDbContext Context() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    [Fact]
    public async Task DefaultTemplateCanBeEditedAndReadBack()
    {
        await using var db = Context();
        var handler = new TechnicalReviewTemplateHandler(db);
        var original = await handler.GetAsync(default);
        original.Criteria.Should().HaveCount(5);
        var changed = original.Criteria.Select((item, index) => index == 0 ? item with { Description = "Updated assessment" } : item).ToArray();
        var saved = await handler.SaveAsync(new(changed, original.Version), default);
        saved.IsSuccess.Should().BeTrue();
        (await handler.GetAsync(default)).Criteria[0].Description.Should().Be("Updated assessment");
    }

    [Fact]
    public async Task SavePreservesLiteralEditsInEveryRowAndRetainsLegacyTranslations()
    {
        await using var db = Context();
        var handler = new TechnicalReviewTemplateHandler(db);
        var original = await handler.GetAsync(default);
        var edited = original.Criteria.Select((item, index) => item with
        {
            Label = $"Tiêu chí {index}", Description = $"Nội dung mới {index}",
            Evidence = $"Evidence {index}", DescriptionEn = "Earlier translation"
        }).ToArray();
        (await handler.SaveAsync(new(edited, original.Version), default)).IsSuccess.Should().BeTrue();
        db.ChangeTracker.Clear();
        var loaded = await handler.GetAsync(default);
        loaded.Criteria.Should().HaveCount(edited.Length);
        for (var i = 0; i < edited.Length; i++)
        {
            loaded.Criteria[i].Label.Should().Be(edited[i].Label);
            loaded.Criteria[i].Description.Should().Be(edited[i].Description);
            loaded.Criteria[i].Evidence.Should().Be(edited[i].Evidence);
            loaded.Criteria[i].IsLiteral.Should().BeTrue();
            loaded.Criteria[i].DescriptionEn.Should().Be("Earlier translation");
        }
    }

    [Fact]
    public async Task RejectsEmptyAndDuplicateCriteria()
    {
        await using var db = Context();
        var handler = new TechnicalReviewTemplateHandler(db);
        (await handler.SaveAsync(new([], null), default)).IsFailure.Should().BeTrue();
        var item = new TechnicalReviewCriterion("same", "Name", "Description", "Evidence");
        (await handler.SaveAsync(new([item, item], null), default)).IsFailure.Should().BeTrue();
        (await handler.GetAsync(default)).Criteria.Should().HaveCount(5);
    }

    [Fact]
    public async Task Save_RetainsBothLanguagesAndReadsLegacyCriteria()
    {
        await using var db = Context();
        var handler = new TechnicalReviewTemplateHandler(db);
        var initial = await handler.GetAsync(default);
        var changed = initial.Criteria.Select((item, index) => index == 0 ? item with
        {
            DescriptionEn = "English review", DescriptionVi = "Nhận xét tiếng Việt",
            EvidenceEn = "Example", EvidenceVi = "Ví dụ"
        } : item).ToArray();
        var saved = await handler.SaveAsync(new(changed, initial.Version), default);
        saved.IsSuccess.Should().BeTrue();
        db.ChangeTracker.Clear();
        var loaded = await handler.GetAsync(default);
        loaded.Criteria[0].DescriptionEn.Should().Be("English review");
        loaded.Criteria[0].DescriptionVi.Should().Be("Nhận xét tiếng Việt");
        loaded.Criteria[0].EvidenceEn.Should().Be("Example");
        loaded.Criteria[0].EvidenceVi.Should().Be("Ví dụ");
        loaded.Criteria[1].Label.Should().Be(initial.Criteria[1].Label);
    }
}
