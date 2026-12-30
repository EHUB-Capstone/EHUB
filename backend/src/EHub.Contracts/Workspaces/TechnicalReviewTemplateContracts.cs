namespace EHub.Contracts.Workspaces;

public sealed record TechnicalReviewCriterion(string Key, string Label, string Description, string Evidence)
{
    public bool IsLiteral { get; init; }
    public string? LabelEn { get; init; }
    public string? LabelVi { get; init; }
    public string? DescriptionEn { get; init; }
    public string? DescriptionVi { get; init; }
    public string? EvidenceEn { get; init; }
    public string? EvidenceVi { get; init; }
}
public sealed record TechnicalReviewTemplateResponse(IReadOnlyList<TechnicalReviewCriterion> Criteria, uint? Version);
public sealed record SaveTechnicalReviewTemplateRequest(IReadOnlyList<TechnicalReviewCriterion> Criteria, uint? Version);
