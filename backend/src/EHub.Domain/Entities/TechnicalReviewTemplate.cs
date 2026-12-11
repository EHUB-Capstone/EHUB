namespace EHub.Domain.Entities;

public sealed class TechnicalReviewTemplate
{
    public int Id { get; set; } = 1;
    public string CriteriaJson { get; set; } = "[]";
    public uint Version { get; set; }
}
