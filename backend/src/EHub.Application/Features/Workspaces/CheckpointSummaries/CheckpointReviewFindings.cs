using System.Globalization;
using System.Text.RegularExpressions;
using EHub.Application.Features.Mentoring.Evidence;
using EHub.Contracts.Workspaces;
using EHub.Shared.Constants;

namespace EHub.Application.Features.Workspaces.CheckpointSummaries;

/// <summary>
/// Points a reviewer should look at, found by rules from the file itself and never by the model: lines that are still empty
/// placeholders, checklist items the file does not mention, work the file itself marks not started, no revenue or paying customers,
/// data or a system that stopped, percentages of one whole that do not add up, figures stated two ways, and a team name written two ways.
/// Each point carries a code, the facts it rests on and the lines of the file (with their pages) that show it; the screen words it.
/// Where a rule cannot be sure it says nothing: a file that is mostly images is not judged on what it "lacks".
/// </summary>
internal static partial class CheckpointReviewFindings
{
    public const string Placeholder = "Placeholder";
    public const string NotFound = "NotFound";
    public const string Pending = "Pending";
    public const string NoRevenue = "NoRevenue";
    public const string Stale = "Stale";
    public const string PercentSum = "PercentSum";
    public const string Conflict = "Conflict";
    public const string NameMismatch = "NameMismatch";

    private const int MaximumItems = 6;
    private const int MaximumItemCharacters = 120;
    private const int MaximumLabelCharacters = 45;
    private const int ShortLineWords = 12;
    private const int MaximumEvidenceLines = 3;
    private const int MinimumPercentages = 3;
    private const int MaximumPercentages = 8;

    // A list of shares that adds up to 99 or 101 is rounding; 98 or 103 is a mistake or a missing share.
    private const double MinimumSumGap = 2;
    private const double MaximumSumGap = 10;

    public static IReadOnlyList<WorkspaceReviewFinding> Find(
        string fileText,
        IReadOnlyCollection<WorkspaceFileRequirementFinding> requirements,
        IReadOnlyCollection<WorkspaceFigureConflict> conflicts,
        IReadOnlyCollection<WorkspaceStatusItem> statusItems,
        bool littleText,
        CheckpointPageLocator? pages = null)
    {
        var findings = new List<WorkspaceReviewFinding>();
        var lines = fileText.Split((char)10).Select(line => line.Trim()).Where(line => line.Length > 0).ToArray();

        var placeholders = PlaceholderLines(fileText);
        if (placeholders.Count > 0)
        {
            var quote = CheckpointSummaryText.Clip(placeholders[0], CheckpointSummaryLimits.MaxEvidenceCharacters);
            var page = pages?.Locate(quote);
            findings.Add(new WorkspaceReviewFinding
            {
                Code = Placeholder, Count = placeholders.Count, Quote = quote, Page = page, Label = CheckpointPageLocator.LabelFor(pages, quote, page),
                // What each empty line is for ("A. Survey results"), so the suggestion can name what to fill in.
                Items = placeholders.Select(LabelOf).Distinct(StringComparer.Ordinal).Take(MaximumItems).ToArray(),
                // Every empty line is shown, not only the first, so the reviewer sees how much of the appendix is empty.
                Evidence = placeholders.Take(MaximumItems).Select(line => EvidenceOf(fileText, line, "Placeholder", pages)).ToArray()
            });
        }

        // "Not mentioned" is only said when the whole file was read: of a deck of pictures the reader saw only the titles.
        var missing = littleText ? [] : requirements
            .Where(item => item.Finding == CheckpointSummaryEvidence.NotFound)
            .OrderByDescending(item => item.Weight ?? 0).ThenBy(item => item.Index)
            .Select(item => item.Title).ToArray();
        if (missing.Length > 0)
            findings.Add(new WorkspaceReviewFinding { Code = NotFound, Count = missing.Length, Items = missing.Take(MaximumItems).ToArray() });

        // Only work the file says is not started (PENDING) is a gap: work that is in progress is what a checkpoint is for.
        var notStarted = statusItems.Where(item => item.Status == CheckpointStatusLines.Pending)
            .GroupBy(item => CheckpointSummaryText.Clip(item.Text, MaximumItemCharacters), StringComparer.Ordinal)
            .Select(group => group.First()).ToArray();
        if (notStarted.Length > 0)
        {
            var shown = notStarted.Take(MaximumItems).ToArray();
            findings.Add(new WorkspaceReviewFinding
            {
                Code = Pending, Count = notStarted.Length,
                Items = shown.Select(item => CheckpointSummaryText.Clip(item.Text, MaximumItemCharacters)).ToArray(),
                Evidence = shown.Select(item => EvidenceOf(fileText, item.Text, item.Status, pages)).ToArray()
            });
        }

        var noRevenue = lines.Where(line => NoRevenueLine().IsMatch(MentorEvidenceText.Normalize(line))).ToArray();
        if (noRevenue.Length > 0)
            findings.Add(new WorkspaceReviewFinding
            {
                Code = NoRevenue, Count = noRevenue.Length,
                Evidence = noRevenue.Take(MaximumEvidenceLines).Select(line => EvidenceOf(fileText, line, "NoRevenue", pages)).ToArray()
            });

        var stale = lines.Where(line => StaleLine().IsMatch(MentorEvidenceText.Normalize(line))).ToArray();
        if (stale.Length > 0)
            findings.Add(new WorkspaceReviewFinding
            {
                Code = Stale, Count = stale.Length,
                Evidence = stale.Take(MaximumEvidenceLines).Select(line => EvidenceOf(fileText, line, "Stale", pages)).ToArray()
            });

        foreach (var list in PercentLists(fileText).Take(MaximumEvidenceLines))
            findings.Add(new WorkspaceReviewFinding
            {
                Code = PercentSum, Count = (int)Math.Round(list.Sum), Items = [string.Join(" + ", list.Values)],
                Evidence = [EvidenceOf(fileText, list.Sentence, "PercentSum", pages)]
            });

        // One point for each figure that disagrees, so its values and the sentences that give them sit together.
        foreach (var conflict in conflicts.Take(MaximumItems))
            findings.Add(new WorkspaceReviewFinding
            {
                Code = Conflict, Count = 1, Items = [CheckpointSummaryText.Clip(conflict.Subject, MaximumItemCharacters)],
                Evidence = conflict.Values.Select(value => EvidenceOf(fileText, value.Quote, value.Value, pages)).ToArray()
            });

        var names = TeamNames(fileText);
        if (names.Count > 1)
            findings.Add(new WorkspaceReviewFinding
            {
                Code = NameMismatch, Count = names.Count, Items = names.Select(item => item.Value).Take(MaximumItems).ToArray(),
                // Both ways of writing the name, each on its own page, so they can be compared.
                Evidence = names.Take(MaximumItems).Select(item => EvidenceOf(fileText, item.Line, item.Value, pages)).ToArray()
            });

        return findings;
    }

    /// <summary>
    /// The different ways the file writes its team name ("Group Name: J4U" on one slide, "Group Name: J4U_EXE101" on another). Only lines
    /// that give the name of the team or group count, and only a different spelling (ignoring case and punctuation) is a difference.
    /// </summary>
    internal static IReadOnlyList<(string Value, string Line)> TeamNames(string text)
    {
        var names = new List<(string Value, string Line)>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var raw in text.Split((char)10))
        {
            var line = raw.Trim();
            var match = TeamNameLine().Match(MentorEvidenceText.Normalize(line));
            if (!match.Success) continue;
            var colon = line.IndexOf(':');
            if (colon < 0) continue;
            var value = line[(colon + 1)..].Trim();
            var key = string.Concat(value.Where(char.IsLetterOrDigit)).ToLowerInvariant();
            if (key.Length == 0 || value.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length > 6) continue;
            if (seen.Add(key)) names.Add((value, line));
        }
        return names;
    }

    /// <summary>
    /// Sentences that list three or more percentages of one whole ("Direct 67%, community posts 22%, Google 9%") and add up to 98% or 103%
    /// instead of 100%. Rates, growth, margins and discounts are not shares of a whole, and a sentence whose figures are far from 100 is
    /// not a breakdown (survey answers overlap), so neither is reported.
    /// </summary>
    internal static IReadOnlyList<(string Sentence, double Sum, string[] Values)> PercentLists(string text)
    {
        var lists = new List<(string Sentence, double Sum, string[] Values)>();
        foreach (var sentence in CheckpointSummaryText.Sentences(text))
        {
            var matches = Percentage().Matches(sentence);
            if (matches.Count < MinimumPercentages || matches.Count > MaximumPercentages) continue;
            if (NotAShare().IsMatch(MentorEvidenceText.Normalize(sentence))) continue;
            var values = matches.Select(match => match.Value.Replace(" ", string.Empty)).ToArray();
            var sum = matches.Sum(match => double.Parse(match.Groups[1].Value.Replace(',', '.'), CultureInfo.InvariantCulture));
            var gap = Math.Abs(sum - 100);
            if (gap >= MinimumSumGap && gap <= MaximumSumGap) lists.Add((sentence, sum, values));
        }
        return lists;
    }

    /// <summary>"A. Survey results: Link: add folder" is for "A. Survey results"; a line without a label is its own first words.</summary>
    private static string LabelOf(string line)
    {
        var colon = line.IndexOf(':');
        var label = colon is > 2 and <= MaximumLabelCharacters ? line[..colon] : line;
        return CheckpointSummaryText.Clip(label.Trim(), MaximumLabelCharacters);
    }

    /// <summary>The line of the file that holds a sentence the quick view took from it, with its page: the whole line as written ("PENDING: …").</summary>
    private static WorkspaceSummaryClaimEvidence EvidenceOf(string fileText, string sentence, string stands, CheckpointPageLocator? pages)
    {
        var key = CheckpointSummaryText.Normalize(sentence);
        key = key[..Math.Min(key.Length, 40)];
        var all = fileText.Split((char)10).Select(candidate => candidate.Trim()).ToArray();
        var index = key.Length == 0 ? -1 : Array.FindIndex(all, candidate => CheckpointSummaryText.Normalize(candidate).Contains(key, StringComparison.Ordinal));
        var quote = CheckpointSummaryText.Clip(index >= 0 ? WithItsWrappedEnd(all, index) : sentence, CheckpointSummaryLimits.MaxEvidenceCharacters);
        var page = pages?.Locate(quote);
        return new WorkspaceSummaryClaimEvidence { Text = stands, Quote = quote, Page = page, Label = CheckpointPageLocator.LabelFor(pages, quote, page) };
    }

    // A PDF breaks a long line where the text box ends ("…created after 14" / "October."): a line that is as long as a box is wide and
    // does not end like a sentence goes on in the next line. A short line (a heading, an item of a list) never does.
    private const int WrappedLineCharacters = 70;

    private static string WithItsWrappedEnd(string[] lines, int index)
    {
        var line = lines[index];
        var wrapped = line.Length >= WrappedLineCharacters && !".!?:;".Contains(line[^1]) && index + 1 < lines.Length && lines[index + 1].Length > 0;
        return wrapped ? line + " " + lines[index + 1] : line;
    }

    [GeneratedRegex(@"^(?:group name|team name|ten nhom)\s*:", RegexOptions.CultureInvariant)]
    private static partial Regex TeamNameLine();

    [GeneratedRegex(@"(\d+(?:[.,]\d+)?)\s?%", RegexOptions.CultureInvariant)]
    private static partial Regex Percentage();

    // Figures that move or are charged on top of something are not parts of a whole.
    [GeneratedRegex(
        @"(?<![a-z0-9])(?:increase|decrease|growth|grow|grew|rise|drop|discount|margin|rate|conversion|churn|interest|tax|vat|commission|fee|up to|tang|giam|loi nhuan|ty le|lai suat|thue|hoa hong|phi|toi da)(?![a-z0-9])",
        RegexOptions.CultureInvariant)]
    private static partial Regex NotAShare();

    // No revenue and no paying customer: stated by the file itself ("revenue so far is 0", "paying customers outside the team: 0").
    [GeneratedRegex(
        @"(?<![a-z0-9])(?:revenue|income|sales)(?: so far| to date| currently| hien tai)? (?:is |was |of |= |: )?(?:0|zero|nil)(?![0-9]|[.,][0-9])" +
        @"|(?<![a-z0-9])(?:no|zero|0) (?:paying|paid) (?:customers?|users?|clients?)" +
        @"|(?<![a-z0-9])paying (?:customers?|users?|clients?)[^:.;]{0,40}[:=] ?(?:0|zero|none)(?![0-9]|[.,][0-9])" +
        @"|(?<![a-z0-9])(?:no|zero) revenue(?: yet| so far)?" +
        @"|chua co (?:doanh thu|khach hang tra tien|nguoi dung tra tien)" +
        @"|doanh thu(?: hien tai)? (?:la |bang |= )?0(?![0-9]|[.,][0-9])",
        RegexOptions.CultureInvariant)]
    private static partial Regex NoRevenueLine();

    // Data or a system that has stopped: "the data collector has been off since 14 October", "not updated since…".
    [GeneratedRegex(
        @"(?<![a-z0-9])(?:off|stopped|down|paused|disabled|offline|not running|ngung|tam dung|da tat|khong chay) (?:since|from|tu)(?![a-z])" +
        @"|(?<![a-z0-9])(?:not|no longer|never) (?:been )?updated" +
        @"|ngung cap nhat|chua (?:duoc )?cap nhat tu",
        RegexOptions.CultureInvariant)]
    private static partial Regex StaleLine();

    /// <summary>
    /// Short lines that tell the author to add something ("Link: add folder", "add screenshots", "TBD", "[insert link]"). A long
    /// sentence is never a placeholder, so "we add links to every post" is left alone. Matched on accent-free text.
    /// </summary>
    internal static IReadOnlyList<string> PlaceholderLines(string text)
    {
        var lines = new List<string>();
        foreach (var raw in text.Split((char)10))
        {
            var line = raw.Trim();
            if (line.Length == 0) continue;
            var plain = MentorEvidenceText.Normalize(line);
            if (plain.Length == 0) continue;
            var words = plain.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;
            if (Marker().IsMatch(plain) || (words <= ShortLineWords && ShortInstruction().IsMatch(plain))) lines.Add(line);
        }
        return lines;
    }

    // Unmistakable on any line: "TBD", "lorem ipsum", "[insert link]", "<add screenshot>".
    [GeneratedRegex(
        @"(?<![a-z0-9])(?:tbd|tba|lorem ipsum)(?![a-z0-9])" +
        @"|[\[<(]\s*(?:\.{3}|link|url|insert|add|paste|attach|chen|dan|dien|them)[^\]>)]{0,40}[\]>)]",
        RegexOptions.CultureInvariant)]
    private static partial Regex Marker();

    // Only in a short line, where it reads as a note to self: "Link: add folder", "add screenshots here", "thêm link vào đây".
    [GeneratedRegex(
        @"(?<![a-z0-9])(?:add|insert|paste|attach|upload) (?:a |the |your |more )?(?:link|links|folder|sheet|screenshots?|images?|photos?|files?|video|videos|evidence|here)(?![a-z0-9])" +
        @"|(?<![a-z0-9])(?:to be (?:added|updated|determined|completed)|coming soon|will be added|will be updated later)(?![a-z0-9])" +
        @"|(?<![a-z0-9])(?:them|dan|dien|chen|bo sung) (?:link|lien ket|anh|hinh|hinh anh|thu muc|sheet|bang|minh chung|video|tep|file)(?: vao day| tai day)?\s*$" +
        @"|(?<![a-z0-9])(?:sap ra mat|dang cap nhat|se bo sung sau|se cap nhat sau)\s*$",
        RegexOptions.CultureInvariant)]
    private static partial Regex ShortInstruction();
}
