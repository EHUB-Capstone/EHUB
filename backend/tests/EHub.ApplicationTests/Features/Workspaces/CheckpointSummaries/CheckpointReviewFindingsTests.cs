using EHub.Infrastructure.Mentoring;
using EHub.Application.Features.Workspaces.CheckpointSummaries;
using EHub.Contracts.Workspaces;
using FluentAssertions;
using Microsoft.Extensions.Configuration;

namespace EHub.ApplicationTests.Features.Workspaces.CheckpointSummaries;

/// <summary>
/// The points a reviewer is shown about a file come from rules, so they are checked on invented text: what must be reported
/// (empty appendix, an item the file never mentions, work the file calls unfinished, figures that disagree) and what must not
/// (a long sentence that happens to contain "add", a deck of pictures that was only read by its titles).
/// </summary>
public sealed class CheckpointReviewFindingsTests
{
    [Theory]
    [InlineData("Link: add folder")]
    [InlineData("Minh chứng: add screenshots here")]
    [InlineData("Phụ lục D – Hóa đơn: add sheet")]
    [InlineData("[insert link]")]
    [InlineData("Link demo: TBD")]
    [InlineData("Lorem ipsum dolor sit amet")]
    [InlineData("Link minh chứng: thêm link vào đây")]
    [InlineData("Video test thanh toán: thêm video")]
    public void PlaceholderLines_FindsLinesThatAreStillNotesToTheAuthor(string line)
    {
        CheckpointReviewFindings.PlaceholderLines("Nội dung bình thường của báo cáo.\n" + line + "\nDòng khác.").Should().ContainSingle().Which.Should().Be(line);
    }

    [Theory]
    [InlineData("Nhóm sẽ add link theo dõi riêng vào mỗi bài đăng để đo lượt truy cập theo từng kênh và từng nhóm khách hàng.")]
    [InlineData("Người dùng có thể upload files để hệ thống tự phân tích chi phí và gợi ý mức giá phù hợp cho từng sản phẩm.")]
    [InlineData("Doanh thu dự kiến sẽ cập nhật theo quý dựa trên số liệu thực tế của các đơn hàng đã hoàn thành.")]
    [InlineData("Chúng tôi đang cập nhật dữ liệu sản phẩm mỗi ngày từ ba nguồn khác nhau, hiện có 414 sản phẩm.")]
    [InlineData("Revenue stream 1: a service fee of 8% on every completed task.")]
    [InlineData("Link demo: https://example.com/demo")]
    public void PlaceholderLines_LeavesOrdinarySentencesAlone(string line)
    {
        CheckpointReviewFindings.PlaceholderLines("Tiêu đề\n" + line).Should().BeEmpty();
    }

    [Fact]
    public void Find_ReportsPlaceholdersWithTheFirstLineAndHowManyThereAre()
    {
        var findings = CheckpointReviewFindings.Find("Phụ lục A\nLink: add folder\nPhụ lục C\nLink: add sheet\n", [], [], [], littleText: false);

        var placeholder = findings.Should().ContainSingle(item => item.Code == CheckpointReviewFindings.Placeholder).Subject;
        placeholder.Count.Should().Be(2);
        placeholder.Quote.Should().Be("Link: add folder");
        placeholder.Evidence.Select(item => item.Quote).Should().Equal("Link: add folder", "Link: add sheet");
        CheckpointReviewFindings.Find("A. Survey results: Link: add folder\nD. Cost log and invoices: TBD\n", [], [], [], littleText: false)
            .Single().Items.Should().Equal("A. Survey results", "D. Cost log and invoices");
    }

    [Fact]
    public void Find_ListsItemsNotMentionedHeaviestFirst_AndNothingForItemsJudgedElsewhere()
    {
        var requirements = new[]
        {
            Requirement(1, "Competitor analysis", CheckpointSummaryEvidence.NotFound, 10),
            Requirement(2, "Team roles", CheckpointSummaryEvidence.NotFound, 20),
            Requirement(3, "Problem", CheckpointSummaryEvidence.Related, 30),
            Requirement(4, "Presentation", CheckpointSummaryEvidence.Live, 20),
            Requirement(5, "MVP built", CheckpointSummaryEvidence.Product, 10)
        };

        var findings = CheckpointReviewFindings.Find("Một báo cáo bình thường.", requirements, [], [], littleText: false);

        var missing = findings.Should().ContainSingle(item => item.Code == CheckpointReviewFindings.NotFound).Subject;
        missing.Items.Should().Equal("Team roles", "Competitor analysis");
        missing.Count.Should().Be(2);
    }

    [Fact]
    public void Find_SaysNothingAboutWhatIsMissingFromAFileThatWasOnlyReadByItsTitles()
    {
        var requirements = new[] { Requirement(1, "Competitor analysis", CheckpointSummaryEvidence.NotFound, 10) };

        CheckpointReviewFindings.Find("Slide 1", requirements, [], [], littleText: true).Should().BeEmpty();
    }

    [Fact]
    public void Find_ReportsOnlyWorkTheFileSaysIsNotStarted_WithTheLineAndPageOfEach_AndNotWorkInProgress()
    {
        const string text = "Progress\nDONE: Login works.\nIN PROGRESS: Chat is half built.\nPENDING: Payment is not built yet; it is done by hand.\n";
        var pages = CheckpointPageLocator.From(new EHub.Application.Common.Interfaces.Services.ExtractedText(text, 1, [text]));
        var statuses = new[]
        {
            new WorkspaceStatusItem { Status = CheckpointStatusLines.Done, Text = "Login works." },
            new WorkspaceStatusItem { Status = CheckpointStatusLines.InProgress, Text = "Chat is half built." },
            new WorkspaceStatusItem { Status = CheckpointStatusLines.Pending, Text = "Payment is not built yet; it is done by hand." }
        };

        var finding = CheckpointReviewFindings.Find(text, [], [], statuses, littleText: false, pages).Should().ContainSingle().Subject;

        finding.Code.Should().Be(CheckpointReviewFindings.Pending);
        finding.Count.Should().Be(1);
        finding.Evidence.Should().ContainSingle().Which.Quote.Should().Be("PENDING: Payment is not built yet; it is done by hand.");
        finding.Evidence.Single().Page.Should().Be(1);
        CheckpointReviewFindings.Find("x", [], [], [statuses[1]], littleText: false).Should().BeEmpty("work in progress is not a gap");
    }

    [Fact]
    public void Find_ReportsEachFigureThatDisagreesAsItsOwnPoint_WithTheSentenceOfEachValue()
    {
        const string text = "Plan\nOur plan assumes a 15% conversion rate from free users.\nThe target is a 30% conversion rate by month 6.\nMargin\nGross margin is 40% in the plan.\nGross margin will reach 55% in year 2.\n";
        var pages = CheckpointPageLocator.From(new EHub.Application.Common.Interfaces.Services.ExtractedText(text, 2,
            ["Plan\nOur plan assumes a 15% conversion rate from free users.\nThe target is a 30% conversion rate by month 6.", "Margin\nGross margin is 40% in the plan.\nGross margin will reach 55% in year 2."]));
        var conflicts = new[]
        {
            new WorkspaceFigureConflict
            {
                Subject = "Conversion rate",
                Values = [new WorkspaceFigureValue { Value = "15%", Quote = "Our plan assumes a 15% conversion rate from free users." },
                          new WorkspaceFigureValue { Value = "30%", Quote = "The target is a 30% conversion rate by month 6." }]
            },
            new WorkspaceFigureConflict
            {
                Subject = "Gross margin",
                Values = [new WorkspaceFigureValue { Value = "40%", Quote = "Gross margin is 40% in the plan." },
                          new WorkspaceFigureValue { Value = "55%", Quote = "Gross margin will reach 55% in year 2." }]
            }
        };

        var findings = CheckpointReviewFindings.Find(text, [], conflicts, [], littleText: false, pages);

        findings.Should().HaveCount(2).And.OnlyContain(item => item.Code == CheckpointReviewFindings.Conflict);
        findings[0].Items.Should().Equal("Conversion rate");
        findings[0].Evidence.Select(item => item.Text).Should().Equal("15%", "30%");
        findings[0].Evidence.Select(item => item.Page).Should().Equal(1, 1);
        findings[1].Evidence.Select(item => item.Page).Should().Equal(2, 2);
        findings[0].Evidence.First().Quote.Should().Contain("15% conversion rate");
    }

    [Theory]
    [InlineData("Costs: fixed costs are about 9.4 million VND per month while revenue so far is 0 VND.")]
    [InlineData("Paying customers outside the team: 0.")]
    [InlineData("We have no paying customers yet.")]
    [InlineData("Hiện chưa có doanh thu từ sản phẩm.")]
    [InlineData("Doanh thu hiện tại là 0 đồng.")]
    public void Find_ReportsWhenTheFileSaysItHasNoRevenueOrPayingCustomers(string line)
    {
        var finding = CheckpointReviewFindings.Find("Slide\n" + line + "\n", [], [], [], littleText: false).Should().ContainSingle().Subject;

        finding.Code.Should().Be(CheckpointReviewFindings.NoRevenue);
        finding.Evidence.Should().ContainSingle().Which.Quote.Should().Be(line);
    }

    [Theory]
    [InlineData("Revenue so far is 0.5 million VND from 12 paying customers.")]
    [InlineData("Paying customers outside the team: 10.")]
    [InlineData("Revenue streams: a service fee of 8% on every task.")]
    [InlineData("Doanh thu năm đầu dự kiến 300 triệu đồng.")]
    public void Find_SaysNothingAboutRevenueWhenThereIsSome(string line)
    {
        CheckpointReviewFindings.Find("Slide\n" + line + "\n", [], [], [], littleText: false).Should().BeEmpty();
    }

    [Theory]
    [InlineData("The data note: the data collector has been off since 14 October.")]
    [InlineData("The product data is not updated since the middle of October.")]
    [InlineData("Dữ liệu đã ngừng cập nhật từ giữa tháng 10.")]
    public void Find_ReportsDataOrASystemThatHasStopped(string line)
    {
        var finding = CheckpointReviewFindings.Find("Slide\n" + line + "\n", [], [], [], littleText: false).Should().ContainSingle().Subject;

        finding.Code.Should().Be(CheckpointReviewFindings.Stale);
    }

    [Theory]
    [InlineData("Our data is updated every day from three sources.")]
    [InlineData("Data was last updated on 13 October.")]
    [InlineData("The server was down for an hour on Tuesday.")]
    public void Find_SaysNothingAboutAnOrdinaryMentionOfUpdatesOrDowntime(string line)
    {
        CheckpointReviewFindings.Find("Slide\n" + line + "\n", [], [], [], littleText: false).Should().BeEmpty();
    }

    [Fact]
    public void PercentLists_FindsShareOfAWholeThatDoesNotAddUp_AndLeavesRoundingRatesAndOverlappingAnswersAlone()
    {
        const string text =
            "Traffic: 198 visits in two weeks. Direct 67%, community posts 22%, Google 9%.\n" +
            "Sources: search 34%, social 33%, direct 33%.\n" +
            "Split: direct 50%, social 30%, search 20%.\n" +
            "Pilot survey: 72% want jobs, 58% found theirs on Facebook, 41% met a fake post, 35% were paid late.\n" +
            "Rates: conversion 15%, churn 5%, margin 40%, commission 8%.\n" +
            "Only two: 60% and 38%.\n";

        var lists = CheckpointReviewFindings.PercentLists(text);

        var list = lists.Should().ContainSingle().Subject;
        list.Sum.Should().Be(98);
        list.Values.Should().Equal("67%", "22%", "9%");
        list.Sentence.Should().Contain("Direct 67%");
    }

    [Fact]
    public void Find_ReportsSharesThatDoNotAddUpWithTheSentence()
    {
        var finding = CheckpointReviewFindings.Find("Traffic: 198 visits. Direct 67%, community posts 22%, Google 9%.", [], [], [], littleText: false)
            .Should().ContainSingle().Subject;

        finding.Code.Should().Be(CheckpointReviewFindings.PercentSum);
        finding.Count.Should().Be(98);
        finding.Items.Should().Equal("67% + 22% + 9%");
        finding.Evidence.Single().Quote.Should().Contain("Direct 67%");
    }

    [Fact]
    public void Select_GivesEverySlideItsBestSentencesFirst_WhenTheFileHasPages()
    {
        // A deck whose titles are not in capitals: without pages the figures of the last slide take the whole budget.
        var slides = new[]
        {
            "Competitor Analysis\nCompetitor analysis: 4 kinds of competitor such as Facebook groups have 0 identity verification and 0 reviews.",
            "Team Roles\nThe team has 6 members and each member has 1 clear role in the project from design to business.",
            "Market Overview\nThe survey of 120 students found 72% look for part-time work and 41% met a fake post and 35% were paid late.",
            "Progress\nThe prototype with 30 job posts and 85 student accounts is live and 22 seconds pass before a fee arrives.\n" +
            "Traffic had 198 visits with 67% direct and 22% from community posts in 2 weeks of testing the product with users.\n" +
            "The revenue target is 500 completed tasks per month by month 6 and break-even after about 18 months of work."
        };
        var text = string.Join("\n", slides);
        var pageOf = new Func<string, int?>(sentence => Array.FindIndex(slides, slide => slide.Contains(sentence, StringComparison.Ordinal)) + 1);
        var terms = new[] { "competitor team survey prototype revenue" };

        var withPages = CheckpointSummaryText.Select(text, terms, 520, pageOf);
        var withoutPages = CheckpointSummaryText.Select(text, terms, 520);

        withPages.Should().Contain("Facebook groups").And.Contain("6 members").And.Contain("survey of 120").And.Contain("revenue target");
        withoutPages.Should().NotContain("6 members", "without pages the team slide gets no sentence while the last slide gets two");
    }

    [Fact]
    public void Find_JoinsAQuoteThatThePdfBrokeOverTwoLines_ButNotAShortLineWithTheNextItem()
    {
        const string text =
            "Progress\n" +
            "Paying customers outside the team: 0. Returning users: 1 of 14 accounts created after 14\n" +
            "October.\n" +
            "A. Survey results: Link: add folder\n" +
            "B. Interview notes: Link: add sheet\n";

        var findings = CheckpointReviewFindings.Find(text, [], [], [], littleText: false);

        findings.Single(item => item.Code == CheckpointReviewFindings.NoRevenue).Evidence.Single().Quote
            .Should().Be("Paying customers outside the team: 0. Returning users: 1 of 14 accounts created after 14 October.");
        findings.Single(item => item.Code == CheckpointReviewFindings.Placeholder).Evidence.Select(item => item.Quote)
            .Should().Equal("A. Survey results: Link: add folder", "B. Interview notes: Link: add sheet");
    }

    private const string EnglishDeck =
        "J4U is a trusted two-sided platform where students find safe short-term jobs.\n" +
        "Pilot survey (n = 120 students): 72% look for part-time work.\n";

    private const string EnglishOverviewSentence = "J4U is a trusted two-sided platform where students find safe short-term jobs.";
    private const string VietnameseOverviewSentence = "J4U là nền tảng hai phía đáng tin cậy, nơi sinh viên tìm việc ngắn hạn an toàn.";
    private const string VietnameseSurvey = "Nghiên cứu thị trường cho thấy 72% sinh viên tìm việc làm bán thời gian.";

    private static string AnswerWithoutTranslations() => System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
    {
        ["overview"] = EnglishOverviewSentence,
        ["keyPoints"] = new[] { EnglishPoint },
        ["questions"] = Array.Empty<string>()
    });

    [Fact]
    public void TryBuild_AsksForTheTranslationWhenTheAnswerHasNoUsableOne_AndUsesTheOneItIsGiven()
    {
        var answer = AnswerWithoutTranslations();
        var grounding = new CheckpointSummaryGrounding(EnglishDeck);
        var asked = new List<string>();

        var first = CheckpointSummaryOutput.TryBuild(answer, new WorkspaceFilePreview(), grounding, onTranslationNeeded: texts => asked.AddRange(texts))!;

        first.Overview.Should().StartWith("J4U is a trusted", "without a translation the English is shown");
        asked.Should().BeEquivalentTo([EnglishOverviewSentence, EnglishPoint], "the English overview sentence and the key point are the texts to translate");

        var second = CheckpointSummaryOutput.TryBuild(answer, new WorkspaceFilePreview(), grounding, extraTranslation: text =>
            text == EnglishOverviewSentence ? VietnameseOverviewSentence : text == EnglishPoint ? VietnameseSurvey : null)!;

        second.Overview.Should().Be(VietnameseOverviewSentence);
        second.OverviewEvidence.Should().NotBeEmpty("the English sentence is still the one cited from the document");
        second.KeyPoints.Should().Equal(EnglishPoint);
        second.KeyPointTranslations.Should().ContainSingle().Which.Vietnamese.Should().Be(VietnameseSurvey);
    }

    [Fact]
    public void TryBuild_KeepsTheEnglishOverviewWhenTheSecondCallDidNotTranslateEverySentence()
    {
        var answer = System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["overview"] = EnglishOverviewSentence + " " + "Pilot survey (n = 120 students): 72% look for part-time work.",
            ["keyPoints"] = Array.Empty<string>(),
            ["questions"] = Array.Empty<string>()
        });

        var content = CheckpointSummaryOutput.TryBuild(answer, new WorkspaceFilePreview(), new CheckpointSummaryGrounding(EnglishDeck),
            extraTranslation: text => text == EnglishOverviewSentence ? VietnameseOverviewSentence : null)!;

        content.Overview.Should().StartWith("J4U is a trusted", "one translated sentence and one not would mix two languages in one paragraph");
    }

    [Fact]
    public void TryBuild_AsksForNothingWhenTheDocumentIsNotEnglishOrTheAnswerCameWithItsTranslations()
    {
        var asked = new List<string>();
        var answer = System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["overview"] = EnglishOverviewSentence,
            ["overviewVi"] = new[] { VietnameseOverviewSentence },
            ["keyPoints"] = new[] { EnglishPoint },
            ["keyPointsVi"] = new[] { VietnamesePoint },
            ["questions"] = Array.Empty<string>()
        });

        CheckpointSummaryOutput.TryBuild(answer, new WorkspaceFilePreview(), new CheckpointSummaryGrounding(EnglishDeck), onTranslationNeeded: texts => asked.AddRange(texts));

        asked.Should().BeEmpty();
    }

    private const string ReportWithFinishedWork =
        "Market research indicates that 72% of students look for part-time work.\n" +
        "DONE: Problem research with 120 student responses and 12 business interviews.\n" +
        "DONE: Web prototype is live with 30 job posts and 85 student accounts.\n" +
        "DONE: Pilot with 18 businesses completed 14 jobs.\n" +
        "DONE: Business model and pricing defined.\n" +
        "IN PROGRESS: Email notification when a student applies to a job.\n" +
        "PENDING: Student ID verification is not built yet; profiles are checked by hand.\n";

    private static WorkspaceFilePreview PreviewOf(string text) => new() { StatusItems = CheckpointStatusLines.Find(text) };

    private static string AnswerWithOnePoint() => System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
    {
        ["overview"] = EnglishOverviewSentence,
        ["overviewVi"] = new[] { VietnameseOverviewSentence },
        ["keyPoints"] = new[] { EnglishPoint },
        ["keyPointsVi"] = new[] { VietnamesePoint },
        ["questions"] = Array.Empty<string>()
    });

    [Fact]
    public void TryBuild_ListsWorkTheFileReportsAsDone_AfterTheModelsPoints_EachWithItsLineAndPage()
    {
        var text = EnglishOverviewSentence + "\n" + ReportWithFinishedWork;
        var pages = CheckpointPageLocator.From(new EHub.Application.Common.Interfaces.Services.ExtractedText(text, 2, [EnglishOverviewSentence, ReportWithFinishedWork]));

        var content = CheckpointSummaryOutput.TryBuild(AnswerWithOnePoint(), PreviewOf(text), new CheckpointSummaryGrounding(text), pages)!;

        content.KeyPoints.Should().HaveCount(4);
        content.KeyPoints.First().Should().Be(EnglishPoint, "the model's own points come first");
        content.KeyPoints.Skip(1).Should().Equal(
            "Problem research with 120 student responses and 12 business interviews.",
            "Web prototype is live with 30 job posts and 85 student accounts.",
            "Pilot with 18 businesses completed 14 jobs.");
        content.KeyPointEvidence.Skip(1).Should().OnlyContain(item => item.Quote.StartsWith("DONE:") && item.Page == 2);
        content.KeyPoints.Should().NotContain(point => point.Contains("Student ID") || point.Contains("Email notification"), "only finished work is a strength");
    }

    [Fact]
    public void TryBuild_AsksForTheTranslationOfFinishedWork_AndShowsItWhenGiven()
    {
        var text = EnglishOverviewSentence + "\n" + ReportWithFinishedWork;
        var grounding = new CheckpointSummaryGrounding(text);
        var asked = new List<string>();
        CheckpointSummaryOutput.TryBuild(AnswerWithOnePoint(), PreviewOf(text), grounding, onTranslationNeeded: items => asked.AddRange(items));
        asked.Should().Contain("Pilot with 18 businesses completed 14 jobs.").And.NotContain(EnglishPoint, "that one came with its own translation");

        var content = CheckpointSummaryOutput.TryBuild(AnswerWithOnePoint(), PreviewOf(text), grounding,
            extraTranslation: item => item.StartsWith("Pilot") ? "Thử nghiệm với 18 doanh nghiệp đã hoàn thành 14 việc." : null)!;

        content.KeyPointTranslations.Select(item => item.Vietnamese).Should().Contain("Thử nghiệm với 18 doanh nghiệp đã hoàn thành 14 việc.");
    }

    [Fact]
    public void TryBuild_DoesNotListFinishedWorkAgainWhenAModelPointAlreadySaysIt_OrWhenThereIsNoGrounding()
    {
        var text = EnglishOverviewSentence + "\n" + ReportWithFinishedWork;
        var answer = System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["overview"] = EnglishOverviewSentence,
            ["keyPoints"] = new[] { "The pilot with 18 businesses completed 14 jobs." },
            ["questions"] = Array.Empty<string>()
        });

        var withGrounding = CheckpointSummaryOutput.TryBuild(answer, PreviewOf(text), new CheckpointSummaryGrounding(text))!;
        withGrounding.KeyPoints.Count(point => point.Contains("14 jobs")).Should().Be(1);

        CheckpointSummaryOutput.TryBuild(AnswerWithOnePoint(), PreviewOf(text))!.KeyPoints.Should().Equal(EnglishPoint);
    }

    [Fact]
    public void TryBuild_DoesNotListFinishedWorkAgain_WhenAModelPointRewordsItButCitesTheSameLine()
    {
        var text = EnglishOverviewSentence + "\n" + ReportWithFinishedWork;
        var answer = System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["overview"] = EnglishOverviewSentence,
            ["keyPoints"] = new[] { "Web prototype is live with 30 job posts and 85 student accounts, so the pilot ran on a real product." },
            ["questions"] = Array.Empty<string>()
        });

        var content = CheckpointSummaryOutput.TryBuild(answer, PreviewOf(text), new CheckpointSummaryGrounding(text))!;

        content.KeyPoints.Count(point => point.Contains("85 student accounts")).Should().Be(1);
    }

    [Theory]
    [InlineData("Điểm mạnh: Nhóm đã có bản mô phỏng web với 85 tài khoản.", "Nhóm đã có bản mô phỏng web với 85 tài khoản.")]
    [InlineData("**Strength:** The team ran a pilot.", "The team ran a pilot.")]
    [InlineData("- Điểm mạnh 2 – kết quả tốt", "Kết quả tốt")]
    [InlineData("Điểm mạnh của nhóm là rõ ràng.", "Điểm mạnh của nhóm là rõ ràng.")]
    public void StripPointLabel_RemovesTheLabelInFrontOfAKeyPointOnly(string input, string expected) =>
        CheckpointSummaryText.StripPointLabel(input).Should().Be(expected);

    [Fact]
    public void TryBuild_ShowsKeyPointsWithoutTheLabelTheModelPutInFront_AndKeepsTheirTranslation()
    {
        var answer = System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["overview"] = EnglishOverviewSentence,
            ["overviewVi"] = new[] { VietnameseOverviewSentence },
            ["keyPoints"] = new[] { "Strength: " + EnglishPoint },
            ["keyPointsVi"] = new[] { "Điểm mạnh: " + VietnamesePoint },
            ["questions"] = Array.Empty<string>()
        });

        var content = CheckpointSummaryOutput.TryBuild(answer, new WorkspaceFilePreview(), new CheckpointSummaryGrounding(EnglishDeck))!;

        content.KeyPoints.Should().Equal(EnglishPoint);
        content.KeyPointTranslations.Select(item => item.Vietnamese).Should().Equal(VietnamesePoint);
    }

    [Fact]
    public void TryBuild_ListsAtMostThreeFinishedItems_AndNoMoreThanSixStrengths()
    {
        var lines = string.Concat(Enumerable.Range(1, 8).Select(number => $"DONE: Finished task number {number} for the checkpoint with {number}0 users.\n"));
        var text = EnglishOverviewSentence + "\n" + lines;

        var content = CheckpointSummaryOutput.TryBuild(AnswerWithOnePoint(), PreviewOf(text), new CheckpointSummaryGrounding(text))!;

        content.KeyPoints.Should().HaveCountLessThanOrEqualTo(6);
        content.KeyPoints.Count(point => point.StartsWith("Finished task")).Should().BeLessThanOrEqualTo(3);
    }

    [Fact]
    public void TryBuild_NeverListsAsAStrengthALineThatTheRulesReportAsAWeakness()
    {
        const string revenueLine = "Revenue so far is 0 VND, because the commission was waived during the pilot.";
        var text = EnglishOverviewSentence + "\n" + EnglishPoint + "\n" + revenueLine + "\nPaying customers outside the team: 0.\n";
        var answer = System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["overview"] = EnglishOverviewSentence,
            ["keyPoints"] = new[] { EnglishPoint, "Revenue so far is 0 VND because the commission was waived during the pilot." },
            ["questions"] = Array.Empty<string>()
        });
        var weaknesses = CheckpointReviewFindings.Find(text, [], [], [], littleText: false);
        weaknesses.Should().Contain(item => item.Code == CheckpointReviewFindings.NoRevenue, "the rules do report it");

        var content = CheckpointSummaryOutput.TryBuild(answer, new WorkspaceFilePreview { Weaknesses = weaknesses }, new CheckpointSummaryGrounding(text))!;

        content.KeyPoints.Should().Equal(EnglishPoint);
        content.KeyPointEvidence.Should().NotContain(item => item.Quote.Contains("Revenue so far"));
    }

    [Fact]
    public void TryBuild_CitesTheDoneLineItselfForAFinishedItem_NotAnotherSentenceThatSharesItsWords()
    {
        var text = EnglishOverviewSentence + "\nVo Khanh Linh – Operations: recruited the 18 pilot businesses, checked every account and followed the 14 completed jobs.\n" +
                   "DONE: Pilot with 18 businesses completed 14 jobs.\n";
        var pages = CheckpointPageLocator.From(new EHub.Application.Common.Interfaces.Services.ExtractedText(text, 2,
            [EnglishOverviewSentence + "\nVo Khanh Linh – Operations: recruited the 18 pilot businesses, checked every account and followed the 14 completed jobs.", "DONE: Pilot with 18 businesses completed 14 jobs."]));
        var answer = System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["overview"] = EnglishOverviewSentence, ["keyPoints"] = Array.Empty<string>(), ["questions"] = Array.Empty<string>()
        });

        var content = CheckpointSummaryOutput.TryBuild(answer, PreviewOf(text), new CheckpointSummaryGrounding(text), pages)!;

        var evidence = content.KeyPointEvidence.Should().ContainSingle().Subject;
        evidence.Quote.Should().Be("DONE: Pilot with 18 businesses completed 14 jobs.");
        evidence.Page.Should().Be(2);
    }

    [Fact]
    public void Prepare_ReportsAFileLongerThanTheReadLimitAsCut_AndAShortFileAsNot()
    {
        var longText = string.Concat(Enumerable.Range(1, 40).Select(number => $"Sentence number {number} of the report states one more result.\n"));
        var extracted = new EHub.Application.Common.Interfaces.Services.ExtractedText(longText, 3, [longText]);

        CheckpointFileText.Prepare(extracted, ".pdf", 300).Value.Truncated.Should().BeTrue("the file is longer than what is read");
        CheckpointFileText.Prepare(extracted, ".pdf", 30_000).Value.Truncated.Should().BeFalse();
    }

    [Fact]
    public void Prepare_ReportsAFileAsCut_EvenWhenWhatWasReadIsShorterThanTheLimitOnceCleaned()
    {
        // The reader returned more than the limit (it stops one character after it), but most of it was spacing that cleaning removes.
        var spaced = string.Concat(Enumerable.Range(1, 40).Select(number => $"Sentence {number} of the report.{new string(' ', 30)}\n"));
        var extracted = new EHub.Application.Common.Interfaces.Services.ExtractedText(spaced, 3, [spaced]);
        extracted.Text.Length.Should().BeGreaterThan(1_500);

        var prepared = CheckpointFileText.Prepare(extracted, ".pdf", 1_500);

        prepared.Value.Text.Length.Should().BeLessThan(1_500, "the cleaned text fits");
        prepared.Value.Truncated.Should().BeTrue("the file was longer than what the reader took");
    }

    [Fact]
    public void Preview_And_TryBuild_CarryTheCutFlag_SoTheReaderIsToldThatTheRestOfTheFileWasNotRead()
    {
        const string body = "Dự báo doanh thu năm 1 đạt 1,4 tỷ đồng.";
        const string answer = """{"overview":"Phụ lục tài chính.","keyPoints":[],"questions":[]}""";

        var cut = CheckpointSummaryEvidence.Preview(body, [], CheckpointSummaryTopics.None, inputCut: true);

        cut.InputCut.Should().BeTrue();
        CheckpointSummaryOutput.TryBuild(answer, cut)!.InputCut.Should().BeTrue();
        CheckpointSummaryEvidence.Preview(body, [], CheckpointSummaryTopics.None).InputCut.Should().BeFalse();
        CheckpointSummaryOutput.TryBuild(answer, CheckpointSummaryEvidence.Preview(body, [], CheckpointSummaryTopics.None))!.InputCut.Should().BeFalse();
    }

    private const string SentenceWithFigures = "The pilot completed 14 jobs with an average rating of 4.6 out of 5, after 120 student responses and 12 business interviews.";

    [Theory]
    [InlineData("Thử nghiệm hoàn thành 14 công việc với điểm trung bình 4,6 trên 5, sau 120 phản hồi sinh viên và 12 cuộc phỏng vấn doanh nghiệp.", true)]
    [InlineData("Thử nghiệm hoàn thành 14 công việc với điểm trung bình 4,6, sau 120 phản hồi sinh viên và 12 cuộc phỏng vấn doanh nghiệp.", true)]
    [InlineData("Thử nghiệm hoàn thành 14 công việc với điểm trung bình 4,6 trên 5, sau 150 phản hồi sinh viên và 12 cuộc phỏng vấn doanh nghiệp.", false)]
    [InlineData("Thử nghiệm hoàn thành 14 công việc với điểm trung bình 4,6 trên 5, sau 120 phản hồi sinh viên và 12 cuộc phỏng vấn doanh nghiệp trong 3 tuần.", false)]
    [InlineData("Thử nghiệm đã hoàn thành các công việc, sau khi khảo sát sinh viên và phỏng vấn doanh nghiệp.", false)]
    [InlineData("Thử nghiệm hoàn thành 14 công việc, sau khảo sát sinh viên và phỏng vấn doanh nghiệp.", false)]
    public void IsFaithfulTranslation_AllowsALeftOutFigure_ButNeverAChangedOrInventedOne_AndNotMostOfThemMissing(string translation, bool expected)
    {
        CheckpointSummaryOutput.IsFaithfulTranslation(SentenceWithFigures, translation).Should().Be(expected);
    }

    [Fact]
    public void IsFaithfulTranslation_RejectsAFigureInTranslationOfASentenceWithoutFigures()
    {
        CheckpointSummaryOutput.IsFaithfulTranslation("The team built a working web prototype.", "Nhóm đã xây dựng bản mẫu web hoạt động trong 3 tuần.").Should().BeFalse();
        CheckpointSummaryOutput.IsFaithfulTranslation("The team built a working web prototype.", "Nhóm đã xây dựng bản mẫu web hoạt động.").Should().BeTrue();
    }

    [Fact]
    public void ReadTranslations_ReadsTheListOfTheTranslationCall_AndNothingFromAnythingElse()
    {
        CheckpointSummaryOutput.ReadTranslations("{\"translations\": [\"* Một.\", \"Hai.\"]}").Should().Equal("Một.", "Hai.");
        CheckpointSummaryOutput.ReadTranslations("{\"overview\": \"x\"}").Should().BeEmpty();
        CheckpointSummaryOutput.ReadTranslations("not json").Should().BeEmpty();
    }

    [Fact]
    public void Find_ReportsNothingForAFileWithNothingToPointOut()
    {
        CheckpointReviewFindings.Find("Một báo cáo đầy đủ.", [Requirement(1, "Problem", CheckpointSummaryEvidence.Related, 30)], [], [], littleText: false)
            .Should().BeEmpty();
    }

    [Fact]
    public void Preview_AddsTheFindingsToWhatIsStoredWithTheFile()
    {
        const string text =
            "Báo cáo checkpoint\n" +
            "Sản phẩm vận hành thật với 414 sản phẩm và thanh toán thật, 66 tài khoản đăng ký.\n" +
            "Phụ lục A – Ảnh trang Growth\n" +
            "Link: add folder\n" +
            "PENDING: Thanh toán gói Pro chưa kích hoạt cho khách ngoài nhóm.\n";
        var checklist = new[] { new ChecklistItem(0, "Requirement", "Phân tích đối thủ cạnh tranh", null) };
        var topics = new CheckpointSummaryTopics(new FileMentorEvidenceGuard(new ConfigurationBuilder().Build()).FindAffirmedTopics);

        var preview = CheckpointSummaryEvidence.Preview(text, checklist, topics);

        preview.Weaknesses.Select(item => item.Code).Should().Contain([CheckpointReviewFindings.Placeholder, CheckpointReviewFindings.Pending]);
        preview.Weaknesses.Should().OnlyContain(item => item.Code != CheckpointReviewFindings.Placeholder || item.Quote == "Link: add folder");
    }

    private const string Deck =
        "J4U student marketplace\n" +
        "Pilot survey (n = 120 students): 72% look for part-time work; 41% met a fake or unclear job post.\n" +
        "Revenue stream 1: a service fee of 8% on every completed task.\n";

    private const string EnglishPoint = "Market research indicates that 72% of students look for part-time work.";
    private const string VietnamesePoint = "Khảo sát thị trường cho thấy 72% sinh viên tìm việc làm bán thời gian.";

    private static WorkspaceFileSummaryContent BuildWith(string[] keyPoints, string[]? keyPointsVi) => CheckpointSummaryOutput.TryBuild(
        System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["overview"] = "J4U is a student marketplace.",
            ["overviewVi"] = new[] { "J4U là một thị trường việc làm cho sinh viên." },
            ["keyPoints"] = keyPoints,
            ["keyPointsVi"] = keyPointsVi,
            ["questions"] = Array.Empty<string>()
        }), new WorkspaceFilePreview(), new CheckpointSummaryGrounding(Deck))!;

    [Fact]
    public void TryBuild_ShowsAKeyPointOfAnEnglishDocumentInVietnameseWhenTheTranslationKeepsItsFigures()
    {
        var content = BuildWith([EnglishPoint], [VietnamesePoint]);

        content.KeyPoints.Should().Equal(EnglishPoint);
        content.KeyPointTranslations.Should().ContainSingle().Which.Should().BeEquivalentTo(new { Text = EnglishPoint, Vietnamese = VietnamesePoint });
        content.KeyPointEvidence.Should().ContainSingle(item => item.Text == EnglishPoint, "the evidence still belongs to the point as checked");
    }

    [Fact]
    public void TryBuild_KeepsTheKeyPointButNotATranslationThatChangesAFigure()
    {
        var content = BuildWith([EnglishPoint], ["Khảo sát thị trường cho thấy 90% sinh viên tìm việc làm bán thời gian."]);

        content.KeyPoints.Should().Equal(EnglishPoint);
        content.KeyPointTranslations.Should().BeEmpty();
    }

    [Fact]
    public void TryBuild_IgnoresTranslationsThatDoNotMatchTheKeyPointsOneToOne()
    {
        BuildWith([EnglishPoint], null).KeyPointTranslations.Should().BeEmpty();
        BuildWith([EnglishPoint], [VietnamesePoint, "Một ý nữa không có trong danh sách ý chính."]).KeyPointTranslations.Should().BeEmpty();
    }

    [Theory]
    [InlineData("Checkpoint 2 (weeks 3 to 6): finish the survey of 120 students, interview 8 small business owners.")]
    [InlineData("Checkpoint 3: complete UI wireframes and a working MVP backend.")]
    [InlineData("Giai đoạn 2: hoàn thiện khảo sát 120 sinh viên và phỏng vấn 8 chủ cửa hàng.")]
    [InlineData("Next steps: interview 8 small business owners.")]
    [InlineData("Launch: public beta at 3 university campuses in the first quarter of 2027.")]
    [InlineData("Prioritization (MoSCoW): must have features 1 to 4; should have feature 5; could have report tools.")]
    public void IsPlanOfWork_RecognisesSentencesThatPlanInsteadOfReport(string sentence)
    {
        CheckpointSummaryText.IsPlanOfWork(sentence).Should().BeTrue();
    }

    [Theory]
    [InlineData("Interviews with 5 small business owners: 4 of 5 struggle to find a reliable part-time worker.")]
    [InlineData("Pilot survey (n = 120 students): 72% look for part-time work; 41% met a fake or unclear job post.")]
    [InlineData("Revenue stream 1: a service fee of 8% on every completed task.")]
    [InlineData("Nhóm đã phỏng vấn 18 sinh viên về cách tìm dịch vụ sửa chữa và in ấn.")]
    public void IsPlanOfWork_LeavesReportedWorkAlone(string sentence)
    {
        CheckpointSummaryText.IsPlanOfWork(sentence).Should().BeFalse();
    }

    private const string PlanDeck =
        "Roadmap\n" +
        "Checkpoint 2 (weeks 3 to 6): finish the survey of 120 students, interview 8 small business owners and define the value proposition.\n" +
        "Market overview\n" +
        "Interviews with 5 small business owners: 4 of 5 struggle to find a reliable part-time worker within 48 hours.\n";

    [Fact]
    public void TryBuild_DoesNotCountAPlanAsAStrength()
    {
        var json = System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["overview"] = "A deck.",
            ["keyPoints"] = new[]
            {
                "The team interviewed 8 small business owners and surveyed 120 students to define the value proposition.",
                "The team interviewed 5 small business owners who struggle to find a reliable part-time worker."
            },
            ["questions"] = Array.Empty<string>()
        });

        var content = CheckpointSummaryOutput.TryBuild(json, new WorkspaceFilePreview(), new CheckpointSummaryGrounding(PlanDeck))!;

        content.KeyPoints.Should().ContainSingle().Which.Should().Contain("5 small business owners");
    }

    [Fact]
    public void TeamNames_FindsANameWrittenTwoWaysAndIgnoresSpellingThatOnlyDiffersInCaseOrPunctuation()
    {
        CheckpointReviewFindings.TeamNames("Group Name: J4U\nTeam Name: J4U\nGroup Name: j-4-u\nGroup Name: J4U_EXE101\nProject Name: J4U Jobs for You")
            .Select(item => item.Value).Should().Equal("J4U", "J4U_EXE101");
        CheckpointReviewFindings.TeamNames("Group Name: J4U\nTeam Name: J4U").Should().ContainSingle();
        CheckpointReviewFindings.TeamNames("Project Name: Alpha\nProject Name: Beta").Should().BeEmpty("only the team or group name is compared");

        var finding = CheckpointReviewFindings.Find("Group Name: J4U\nGroup Name: J4U_EXE101", [], [], [], littleText: false)
            .Should().ContainSingle().Subject;
        finding.Code.Should().Be(CheckpointReviewFindings.NameMismatch);
        finding.Items.Should().Equal("J4U", "J4U_EXE101");
        finding.Evidence.Select(item => item.Quote).Should().Equal("Group Name: J4U", "Group Name: J4U_EXE101");
    }

    [Fact]
    public void LabelFor_GivesTheTitleOfThePageLikeALineOfATableOfContents()
    {
        var pages = CheckpointPageLocator.From(new EHub.Application.Common.Interfaces.Services.ExtractedText("x", 3,
        [
            "Business Model\nRevenue stream 1: a service fee of 8% on every completed task.",
            "There is a huge demand for short-term student work.\nPilot survey (n = 120 students): 72% look for part-time work.",
            "[Slide 3]\nRoadmap & Risks\nCheckpoint 2: finish the survey of 120 students."
        ]))!;

        const string fee = "Revenue stream 1: a service fee of 8% on every completed task.";
        const string survey = "Pilot survey (n = 120 students): 72% look for part-time work.";
        const string roadmap = "Checkpoint 2: finish the survey of 120 students.";
        CheckpointPageLocator.LabelFor(pages, fee, pages.Locate(fee)).Should().Be("Business Model");
        // A first line that is a sentence is not a title: the label in front of the quote is used.
        pages.Locate(survey).Should().Be(2);
        CheckpointPageLocator.LabelFor(pages, survey, 2).Should().Be("Pilot survey (n = 120 students)");
        CheckpointPageLocator.LabelFor(pages, roadmap, pages.Locate(roadmap)).Should().Be("Roadmap & Risks");
        // A Word file has no pages: the quote labels itself.
        CheckpointPageLocator.LabelFor(null, "Team Roles & Contribution … Name: leads the project.", null).Should().Be("Team Roles & Contribution");
        CheckpointPageLocator.QuoteLabel("Smart matching by skills and schedules for students looking for short-term jobs").Should().EndWith("…");
    }

    [Fact]
    public void LabelFor_JoinsATitleThatWasBrokenOverTwoLines()
    {
        var pages = CheckpointPageLocator.From(new EHub.Application.Common.Interfaces.Services.ExtractedText("x", 2,
        [
            "Target Customers &\nBusiness Focus\nGroup Name: J4U_EXE101",
            "Goals of the project and\nthe team\nWe will ship the first version in March."
        ]))!;

        CheckpointPageLocator.LabelFor(pages, "Group Name: J4U_EXE101", pages.Locate("Group Name: J4U_EXE101")).Should().Be("Target Customers & Business Focus");
        CheckpointPageLocator.LabelFor(pages, "We will ship the first version in March.", 2).Should().Be("Goals of the project and the team");
    }

    [Fact]
    public void Preview_GivesEveryQuoteTheLabelOfItsPage()
    {
        var pages = CheckpointPageLocator.From(new EHub.Application.Common.Interfaces.Services.ExtractedText("x", 1,
            ["Business Model\nRevenue stream 1: a service fee of 8% on every completed task.\nPilot survey (n = 120 students): 72% want jobs.\nLink: add folder"]))!;
        const string text = "Business Model\nRevenue stream 1: a service fee of 8% on every completed task.\nPilot survey (n = 120 students): 72% want jobs.\nLink: add folder\n";
        var checklist = new[] { new ChecklistItem(0, "Requirement", "Revenue stream", null) };
        var topics = new CheckpointSummaryTopics(new FileMentorEvidenceGuard(new ConfigurationBuilder().Build()).FindAffirmedTopics);

        var preview = CheckpointSummaryEvidence.Preview(text, checklist, topics, pages: pages);

        preview.Requirements.Single().EvidenceLabel.Should().Be("Business Model");
        preview.Weaknesses.Single(item => item.Code == CheckpointReviewFindings.Placeholder).Label.Should().Be("Business Model");
    }

    private static WorkspaceFileRequirementFinding Requirement(int index, string title, string finding, decimal weight) => new()
    {
        Index = index, Kind = "Criterion", Title = title, Finding = finding, Weight = weight
    };
}
