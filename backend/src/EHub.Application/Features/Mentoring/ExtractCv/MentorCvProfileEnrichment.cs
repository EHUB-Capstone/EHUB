using EHub.Domain.Entities;

namespace EHub.Application.Features.Mentoring.ExtractCv;

/// <summary>Adds source-backed professional facts while retaining manually reviewed profile values.</summary>
internal static class MentorCvProfileEnrichment
{
    public static void Apply(MentorProfile profile, MentorCvProfileData extracted)
    {
        profile.Bio = MergeText(profile.Bio, extracted.Bio, 2000);
        profile.Experience = MergeText(profile.Experience, extracted.Experience, 4000);
        profile.Expertise = MergeTags(profile.Expertise, extracted.Expertise);
        profile.StartupDomains = MergeTags(profile.StartupDomains, extracted.StartupDomains);
        profile.TechnologySkills = MergeTags(profile.TechnologySkills, extracted.TechnologySkills);

        foreach (var evidence in extracted.Evidence.Where(item => item.Field is "startupDomain" or "technology"))
        {
            var kind = evidence.Field == "startupDomain" ? "Startup" : "Technology";
            var retained = evidence.Field == "startupDomain" ? profile.StartupDomains : profile.TechnologySkills;
            if (profile.Experiences.Count >= 40 || !retained.Contains(evidence.Value, StringComparer.OrdinalIgnoreCase) ||
                profile.Experiences.Any(item => item.Kind == kind && item.Area.Equals(evidence.Value, StringComparison.OrdinalIgnoreCase)))
                continue;
            // This records a fact from an imported CV; retained rows need not belong to the latest uploaded file.
            profile.Experiences.Add(new MentorExperience
            {
                MentorProfileId = profile.Id, Kind = kind, Area = evidence.Value,
                Notes = "CV: " + evidence.Quote
            });
        }
    }

    private static string[] MergeTags(string[] existing, string[] extracted) =>
        existing.Concat(extracted).Distinct(StringComparer.OrdinalIgnoreCase).Take(20).ToArray();

    private static string? MergeText(string? existing, string? extracted, int maximum)
    {
        if (string.IsNullOrWhiteSpace(extracted)) return existing;
        if (string.IsNullOrWhiteSpace(existing)) return extracted;
        var extractedLines = extracted.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var merged = RemoveLinesRepeatedByTableRows(existing, extractedLines);
        foreach (var line in extractedLines)
        {
            if (merged.Contains(line, StringComparison.Ordinal)) continue;
            // Never truncate an existing manual value or append a partial source sentence.
            var separator = merged.Length == 0 ? "" : "\n";
            if (merged.Length + separator.Length + line.Length <= maximum) merged += separator + line;
        }
        return merged;
    }

    /// <summary>
    /// An earlier import stored every table cell on its own line; the same table now arrives as one line per row.
    /// Appending the rows would leave both forms in the profile, so the old single-cell lines that a new row already
    /// contains are removed. Lines that no row contains (text typed by a reviewer) are never touched.
    /// </summary>
    private static string RemoveLinesRepeatedByTableRows(string existing, string[] extractedLines)
    {
        var rowText = string.Join(' ', extractedLines.Where(IsTableRow).Select(Normalize));
        if (rowText.Length == 0) return existing;

        var lines = existing.Split('\n');
        var kept = lines.Where(line =>
        {
            var plain = Normalize(line);
            return plain.Length == 0 || IsTableRow(line) || !rowText.Contains(plain, StringComparison.Ordinal);
        }).ToArray();
        return kept.Length == lines.Length ? existing : string.Join('\n', kept).Trim();
    }

    // The Infrastructure reader joins the cells of a multi-cell Word table row with this separator.
    private static bool IsTableRow(string line) => line.Contains('|');

    private static string Normalize(string line) =>
        string.Join(' ', line.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToLowerInvariant();
}
