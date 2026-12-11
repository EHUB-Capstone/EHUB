using System.Text.Json;
using System.Text.RegularExpressions;
using EHub.Application.Common.Interfaces.Persistence;
using EHub.Contracts.Workspaces;
using EHub.Domain.Entities;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Workspaces.CheckpointFeedback;

public sealed class TechnicalReviewTemplateHandler(IApplicationDbContext context)
{
    private static readonly TechnicalReviewCriterion[] Defaults =
    [
        new("mainFunction", "Core features", "The core user flow works and meets the chosen need.", "Live demo"),
        new("interface", "Interface and experience", "Easy to understand and use, displays well on phones.", "Try it on a computer or a phone"),
        new("technology", "Technology and structure", "Suitable technology; the team can explain how the system works.", "Simple diagram, source code"),
        new("security", "Data and basic security", "Input validation, proper authorization, password and API key protection.", "Demo of data handling and access control"),
        new("testing", "Testing and improvement", "Core features are tested, bugs are recorded and rechecked after fixing.", "Test checklist, bug list")
    ];

    public async Task<TechnicalReviewTemplateResponse> GetAsync(CancellationToken ct)
    {
        var template = await context.TechnicalReviewTemplates.AsNoTracking().SingleOrDefaultAsync(ct);
        return template is null ? new(Defaults, null) : new(JsonSerializer.Deserialize<TechnicalReviewCriterion[]>(template.CriteriaJson) ?? [], template.Version);
    }

    public async Task<Result<TechnicalReviewTemplateResponse>> SaveAsync(SaveTechnicalReviewTemplateRequest request, CancellationToken ct)
    {
        var criteria = request.Criteria;
        if (criteria is null || criteria.Count is < 1 or > 50 || criteria.Any(x => x is null || string.IsNullOrWhiteSpace(x.Key) || !Regex.IsMatch(x.Key, "^[A-Za-z][A-Za-z0-9_-]{0,99}$") || string.IsNullOrWhiteSpace(x.Label) || x.Label.Length > 200 || string.IsNullOrWhiteSpace(x.Description) || x.Description.Length > 1000 || string.IsNullOrWhiteSpace(x.Evidence) || x.Evidence.Length > 1000 || x.LabelEn?.Length > 200 || x.LabelVi?.Length > 200 || x.DescriptionEn?.Length > 1000 || x.DescriptionVi?.Length > 1000 || x.EvidenceEn?.Length > 1000 || x.EvidenceVi?.Length > 1000) || criteria.GroupBy(x => x.Key.Trim(), StringComparer.OrdinalIgnoreCase).Any(g => g.Count() > 1) || criteria.GroupBy(x => x.Label.Trim(), StringComparer.OrdinalIgnoreCase).Any(g => g.Count() > 1))
            return Result.Failure<TechnicalReviewTemplateResponse>(ErrorCodes.WorkspaceValidationError, "Invalid or duplicate review criteria.");
        var template = await context.TechnicalReviewTemplates.SingleOrDefaultAsync(ct);
        if ((template is null && request.Version is not null) || (template is not null && template.Version != request.Version))
            return Result.Failure<TechnicalReviewTemplateResponse>(ErrorCodes.WorkspaceValidationError, "The template has changed. Reload before saving.");
        if (template is null) { template = new TechnicalReviewTemplate(); context.TechnicalReviewTemplates.Add(template); }
        template.CriteriaJson = JsonSerializer.Serialize(criteria.Select(x => new TechnicalReviewCriterion(x.Key.Trim(), x.Label.Trim(), x.Description.Trim(), x.Evidence.Trim())
        {
            IsLiteral = true, LabelEn = Normalize(x.LabelEn), LabelVi = Normalize(x.LabelVi),
            DescriptionEn = Normalize(x.DescriptionEn), DescriptionVi = Normalize(x.DescriptionVi),
            EvidenceEn = Normalize(x.EvidenceEn), EvidenceVi = Normalize(x.EvidenceVi)
        }));
        try { await context.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Result.Failure<TechnicalReviewTemplateResponse>(ErrorCodes.WorkspaceValidationError, "The template has changed. Reload before saving."); }
        catch (DbUpdateException) when (request.Version is null) { return Result.Failure<TechnicalReviewTemplateResponse>(ErrorCodes.WorkspaceValidationError, "Could not save the template. Reload and try again."); }
        return Result.Success(new TechnicalReviewTemplateResponse(JsonSerializer.Deserialize<TechnicalReviewCriterion[]>(template.CriteriaJson)!, template.Version));
    }

    private static string? Normalize(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
