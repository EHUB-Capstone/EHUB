using EHub.Application.Common.Interfaces.Services;

namespace EHub.Application.Features.Workspaces.CheckpointSummaries;

/// <summary>
/// Tells on which page or slide a quoted sentence of a file is, so a reviewer can open the file there. The summary reads the
/// text after it was tidied (lines joined, split syllables repaired, titles repeated on every slide dropped), so a quote is
/// found by the start of its first part with spaces and punctuation ignored, not by an exact copy. Only PDF and slides have
/// pages; a Word file has none to give, because its pages depend on how it is laid out when opened.
/// </summary>
internal sealed class CheckpointPageLocator
{
    private const int MinimumCharacters = 10;
    private const int MaximumCharacters = 40;

    private const int MaximumTitleWords = 8;
    private const int MaximumTitleCharacters = 60;
    private const int MaximumLabelWords = 6;

    private readonly string[] _pages;
    private readonly string?[] _titles;

    private CheckpointPageLocator(string[] pages, string?[] titles)
    {
        _pages = pages;
        _titles = titles;
    }

    public static CheckpointPageLocator? From(ExtractedText extracted) =>
        extracted.PageTexts is { Count: > 0 } pages
            ? new CheckpointPageLocator(pages.Select(Squash).ToArray(), pages.Select(PageTitle).ToArray())
            : null;

    /// <summary>
    /// A short heading for a quote, as in a table of contents: the title of its page when the page has one, otherwise the label in front
    /// of the quote ("Revenue stream 2"), otherwise its first words. Slides and report pages start with their title.
    /// </summary>
    public static string LabelFor(CheckpointPageLocator? pages, string quote, int? page) =>
        pages?.TitleOf(page) ?? QuoteLabel(quote);

    private string? TitleOf(int? page) => page is { } number && number >= 1 && number <= _titles.Length ? _titles[number - 1] : null;

    internal static string QuoteLabel(string quote)
    {
        // A quote may join a heading and a line ("Team Roles & Contribution … Name: …"); the heading is the label.
        var first = quote.Split(" … ", 2)[0].Trim();
        var colon = first.IndexOf(':');
        if (colon is >= 3 and <= 40 && first[..colon].Split(' ', StringSplitOptions.RemoveEmptyEntries).Length <= MaximumLabelWords)
            return first[..colon].Trim();
        var words = first.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return words.Length <= MaximumLabelWords ? first.TrimEnd('.', ':') : string.Join(' ', words.Take(MaximumLabelWords)) + "…";
    }

    /// <summary>
    /// The first line of a page when it reads as a title: a few words, no full stop, not a slide marker. A title that was broken over two
    /// lines ("Target Customers &" / "Business Focus") is joined.
    /// </summary>
    private static string? PageTitle(string text)
    {
        var lines = text.Split((char)10).Select(line => line.Trim())
            .Where(line => line.Length > 0 && !System.Text.RegularExpressions.Regex.IsMatch(line, @"^\[?slide\s*\d+\]?$", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            .Take(3).ToArray();
        if (lines.Length == 0) return null;
        var title = lines[0];
        for (var next = 1; next < lines.Length && EndsMidTitle(title); next++) title = title + " " + lines[next];
        var words = title.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;
        return words <= MaximumTitleWords && title.Length <= MaximumTitleCharacters && !title.EndsWith('.') && title.Any(char.IsLetter) ? title : null;
    }

    private static readonly string[] DanglingWords = ["and", "or", "of", "for", "to", "the", "in", "with", "va", "cua", "&"];

    private static bool EndsMidTitle(string line) =>
        line.EndsWith(',') || line.EndsWith('-') || DanglingWords.Contains(line.Split(' ', StringSplitOptions.RemoveEmptyEntries)[^1].ToLowerInvariant());

    /// <returns>The 1-based page of the quote, or null when it cannot be told.</returns>
    public int? Locate(string? quote)
    {
        if (string.IsNullOrWhiteSpace(quote)) return null;
        // A quote may join several lines ("Heading … first line"). The lines are next to each other on the page, so the joined
        // start finds a short heading; when the lines were not contiguous, the first part alone is tried.
        foreach (var candidate in new[] { quote.Replace(" … ", " "), quote.Split(" … ", 2)[0] })
        {
            var key = Squash(candidate);
            if (key.Length < MinimumCharacters) continue;
            key = key[..Math.Min(key.Length, MaximumCharacters)];
            for (var i = 0; i < _pages.Length; i++)
                if (_pages[i].Contains(key, StringComparison.Ordinal)) return i + 1;
        }
        return null;
    }

    /// <summary>Lower-case letters and digits only: "bằ ng" and "bằng" become the same, as do a joined and a broken line.</summary>
    private static string Squash(string text) =>
        string.Concat(CheckpointSummaryText.Normalize(text).Where(char.IsLetterOrDigit));
}
