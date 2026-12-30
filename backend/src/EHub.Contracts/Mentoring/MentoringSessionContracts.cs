namespace EHub.Contracts.Mentoring;

public sealed class MentoringSessionResponse
{
    public Guid Id { get; init; }
    public Guid TeamId { get; init; }
    public Guid MentorAssignmentId { get; init; }
    public string Title { get; init; } = string.Empty;
    public string? Description { get; init; }
    public DateTimeOffset StartAt { get; init; }
    public DateTimeOffset EndAt { get; init; }
    public string? Location { get; init; }
    public string? MeetingUrl { get; init; }
    public string Status { get; init; } = string.Empty;
    public string? Notes { get; init; }
    public IReadOnlyCollection<MentoringActionItemResponse> ActionItems { get; init; } = [];
}

/// <summary>Filter and paging for the mentoring session list; page numbers start at 1.</summary>
public sealed class ListMentoringSessionsRequest
{
    public const string ScopeAll = "all";
    public const string ScopeUpcoming = "upcoming";
    public const string ScopeHistory = "history";
    public const int DefaultPageSize = 20;
    public const int MaxPageSize = 50;

    public Guid? TeamId { get; init; }
    /// <summary>`upcoming`: scheduled sessions that have not ended, soonest first. `history`: every other session, newest first. `all`: both, newest first.</summary>
    public string? Scope { get; init; }
    public int PageIndex { get; init; } = 1;
    public int PageSize { get; init; } = DefaultPageSize;
}

public sealed class SaveMentoringSessionRequest
{
    public Guid? MentorAssignmentId { get; init; }
    public Guid TeamId { get; init; }
    public string Title { get; init; } = string.Empty;
    public string? Description { get; init; }
    public DateTimeOffset StartAt { get; init; }
    public DateTimeOffset EndAt { get; init; }
    public string? Location { get; init; }
    public string? MeetingUrl { get; init; }
}

public sealed class SaveMentoringNotesRequest { public string Notes { get; init; } = string.Empty; }
public sealed class CreateMentoringActionItemRequest
{
    public string Content { get; init; } = string.Empty;
    public DateTime? DueDate { get; init; }
}
public sealed class MentoringActionItemResponse
{
    public Guid Id { get; init; }
    public string Content { get; init; } = string.Empty;
    public DateTime? DueDate { get; init; }
    public bool Completed { get; init; }
}

public sealed class SaveMentoringFeedbackRequest
{
    public int Rating { get; init; }
    public string Comment { get; init; } = string.Empty;
}

public sealed class MentoringFeedbackResponse
{
    public Guid Id { get; init; }
    public int Rating { get; init; }
    public string Comment { get; init; } = string.Empty;
    public DateTime CreatedAtUtc { get; init; }
}
