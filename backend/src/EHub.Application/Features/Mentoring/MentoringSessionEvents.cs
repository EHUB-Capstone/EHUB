namespace EHub.Application.Features.Mentoring;

public static class MentoringSessionEvents
{
    /// <summary>Outbox event raised whenever a mentoring session is scheduled, changed, cancelled or completed.</summary>
    public const string Changed = "MentoringSession.Changed.v1";

    public const string Scheduled = "Scheduled";
    public const string Updated = "Updated";
    public const string Cancelled = "Cancelled";
    public const string Completed = "Completed";
}
