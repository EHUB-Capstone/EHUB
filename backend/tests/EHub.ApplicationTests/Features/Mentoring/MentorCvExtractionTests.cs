using System.IO.Compression;
using System.Text;
using System.Xml.Linq;
using EHub.Application.Common.Interfaces.Services;
using EHub.Application.Common.Interfaces.Storage;
using EHub.Application.Features.Mentoring;
using EHub.Application.Features.Mentoring.ExtractCv;
using EHub.Contracts.Mentoring;
using EHub.Domain.Entities;
using EHub.Infrastructure.Mentoring;
using EHub.Infrastructure.Persistence;
using EHub.Shared.Constants;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using UglyToad.PdfPig.Core;
using UglyToad.PdfPig.Fonts.Standard14Fonts;
using UglyToad.PdfPig.Writer;

namespace EHub.ApplicationTests.Features.Mentoring;

public sealed class MentorCvExtractionTests
{
    // Entirely synthetic. No details from a real employee/CV are used as test fixtures.
    private const string EmployeeForm = """
        PHIẾU THÔNG TIN NHÂN VIÊN
        I. THÔNG TIN CÁ NHÂN
        Họ và tên: PRIVATE_PERSON_MARKER
        Email: private-marker@example.test
        Số CCCD: PRIVATE_ID_MARKER
        II. THÔNG TIN NGƯỜI THÂN
        PRIVATE_FAMILY_MARKER
        III. QUÁ TRÌNH ĐÀO TẠO
        09/2010-05/2014
        Đại học Demo
        Tài chính
        Cử nhân
        IV. KINH NGHIỆM LÀM VIỆC
        12/2023-nay
        Demo Growth
        Giám đốc Marketing
        Phụ trách kinh doanh và chiến lược marketing
        2015 - 2020
        Demo Operations
        Giám đốc Vận hành
        Điều phối dự án
        V. TRÌNH ĐỘ NGOẠI NGỮ & VI TÍNH
        Tiếng Anh
        TOEFL ibt
        100
        VII. CÁC THÀNH TÍCH, GIẢI THƯỞNG
        Giải thưởng chuyên môn Demo
        6.2. Sở thích:
        PRIVATE_HOBBY_MARKER
        VIII. CÁC CÔNG TRÌNH NGHIÊN CỨU
        Nghiên cứu Marketing
        Hà Nội, ngày 01 tháng 01 năm 2026
        NGƯỜI KHAI
        PRIVATE_SIGNATURE_MARKER
        """;

    [Fact]
    public void EmployeeFormExtractsProfessionalSectionsAndExcludesPrivateSections()
    {
        var result = MentorCvProfileParser.Parse(EmployeeForm);
        result.IsSuccess.Should().BeTrue();
        result.Value.Bio.Should().Contain("Đại học Demo").And.Contain("TOEFL");
        result.Value.Experience.Should().Contain("Demo Growth").And.Contain("Giám đốc Marketing")
            .And.Contain("2015 - 2020");
        result.Value.Expertise.Should().Contain(["Marketing", "Operations management", "Project management", "Strategy"])
            .And.NotContain("Finance");
        (result.Value.Bio + result.Value.Experience).Should().NotContain("PRIVATE_").And.NotContain("private-marker");
    }

    [Theory]
    [InlineData("Vi tính\nWord, Excel, PowerPoint")]
    [InlineData("5.2. Vi tính\nWord, Excel, PowerPoint")]
    [InlineData("Computer skills: Word, Excel, PowerPoint")]
    [InlineData("Computer literacy\nWord, Excel, PowerPoint")]
    [InlineData("Office skills\nWord, Excel, PowerPoint")]
    [InlineData("Tin học văn phòng\nWord, Excel, PowerPoint")]
    public void OfficeLiteracyIsExcludedWhileEducationAndExperienceAreExtracted(string skills)
    {
        var result = MentorCvProfileParser.Parse($"Personal information\nPRIVATE_MARKER\nEducation\nDemo University\n{skills}\nWork experience\nMarketing director\nReferences\nPRIVATE_REFERENCE");
        result.IsSuccess.Should().BeTrue();
        result.Value.Experience.Should().Be("Marketing director");
        result.Value.Bio.Should().Be("Demo University");
        result.Value.Expertise.Should().Equal("Marketing");
        MentorCvProfileParser.Parse(skills).IsFailure.Should().BeTrue();
    }

    [Theory]
    [InlineData("Skills: React, TypeScript, C#; cybersecurity")]
    [InlineData("Technical skills\nReact, TypeScript, C#; cybersecurity")]
    [InlineData("Technology skills\nReact, TypeScript, C#; cybersecurity")]
    [InlineData("Professional skills\nReact, TypeScript, C#; cybersecurity")]
    [InlineData("VI. KỸ NĂNG\nReact, TypeScript, C#; cybersecurity")]
    [InlineData("VI.KỸ NĂNG: React, TypeScript, C#; cybersecurity")]
    [InlineData("(VI) KỸ NĂNG: React, TypeScript, C#; cybersecurity")]
    [InlineData("6.1 Kỹ năng: React, TypeScript, C#; cybersecurity")]
    [InlineData("6: Skills: React, TypeScript, C#; cybersecurity")]
    public void ProfessionalSkillsAreKeptForMatchingWithNumberedAndInlineHeadings(string skills)
    {
        var result = MentorCvProfileParser.Parse($"Education\nDemo University\n{skills}\nWork experience\nSynthetic product delivery");
        result.IsSuccess.Should().BeTrue();
        result.Value.Bio.Should().Be("Demo University\nReact, TypeScript, C#; cybersecurity");
        result.Value.Experience.Should().Be("Synthetic product delivery");
        result.Value.Expertise.Should().Contain("Cybersecurity");
        MentorCvProfileParser.Parse(skills).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void BusinessSkillsKeepTheirProfessionalNarrativeAndStripContactsAndPrivateSections()
    {
        var result = MentorCvProfileParser.Parse("""
            VI. KỸ NĂNG
            Marketing, sales and negotiation for a fictional product
            Reach specialist@example.test or https://example.test/profile or +84 912 345 678
            6.1. THÔNG TIN CÁ NHÂN
            PRIVATE_PERSON_MARKER
            6.2. SỞ THÍCH
            PRIVATE_HOBBY_MARKER
            VIII. CÁC CÔNG TRÌNH NGHIÊN CỨU
            Nghiên cứu chiến lược cho sản phẩm giả định
            NGƯỜI KHAI
            PRIVATE_SIGNATURE_MARKER
            """);
        result.IsSuccess.Should().BeTrue();
        result.Value.Bio.Should().Contain("Marketing, sales and negotiation")
            .And.Contain("Nghiên cứu chiến lược")
            .And.NotContain("PRIVATE_").And.NotContain("example.test").And.NotContain("912");
        result.Value.Expertise.Should().Contain(["Marketing", "Sales", "Strategy"]);
        result.Value.Expertise.Should().NotContain("Software engineering");
    }

    [Fact]
    public void CombinedAwardsAndHobbiesRequireExplicitProfessionalSubheading()
    {
        var result = MentorCvProfileParser.Parse("""
            VII. CÁC THÀNH TÍCH, GIẢI THƯỞNG, SỞ THÍCH
            PRIVATE_AMBIGUOUS_MARKER
            7.1.Giải thưởng
            Chứng nhận thành tích nghiên cứu Demo
            7.2.Sở thích
            PRIVATE_HOBBY_MARKER
            VIII.CÁC CÔNG TRÌNH NGHIÊN CỨU
            Nghiên cứu công nghệ giả định
            """);
        result.IsSuccess.Should().BeTrue();
        result.Value.Bio.Should().Contain("Chứng nhận thành tích nghiên cứu Demo")
            .And.Contain("Nghiên cứu công nghệ giả định").And.NotContain("PRIVATE_");
    }

    [Fact]
    public void CombinedLanguageAndComputerSectionKeepsLanguagesUntilExplicitOfficeSubsection()
    {
        var result = MentorCvProfileParser.Parse("""
            V. TRÌNH ĐỘ NGOẠI NGỮ & VI TÍNH
            TOEFL demo level
            5.2. Vi tính
            Word, Excel, PowerPoint
            VI. KỸ NĂNG
            Marketing and sales
            """);
        result.IsSuccess.Should().BeTrue();
        result.Value.Bio.Should().Contain("TOEFL demo level").And.Contain("Marketing and sales")
            .And.NotContain("Word").And.NotContain("Excel");
    }

    [Fact]
    public void EducationAndExperienceKeepTechnologyNarrativeWithoutASkillsSection()
    {
        var result = MentorCvProfileParser.Parse("Education\nDemo University - Software engineering\nWork experience\nBuilt React applications with PostgreSQL");
        result.IsSuccess.Should().BeTrue();
        result.Value.Bio.Should().Be("Demo University - Software engineering");
        result.Value.Experience.Should().Be("Built React applications with PostgreSQL");
        result.Value.Expertise.Should().NotContain("Software engineering");
    }

    [Fact]
    public void MissingProfessionalSectionsFailsAndLongSectionsRespectProfileLimits()
    {
        MentorCvProfileParser.Parse("Personal information\nPRIVATE_MARKER").IsFailure.Should().BeTrue();
        var result = MentorCvProfileParser.Parse("Education\n" + new string('a', 3000) + "\nWork experience\n" + new string('b', 5000));
        result.Value.Bio.Should().HaveLength(2000);
        result.Value.Experience.Should().HaveLength(4000);
    }

    [Theory]
    [InlineData("Phát triển ứng dụng trên điện thoại bằng Flutter.")]
    [InlineData("Xây hệ thống email marketing cho ngân hàng.")]
    public void ProfessionalPhoneEmailAndBankingNarrativesAreNotContactLabels(string narrative)
    {
        var parsed = MentorCvProfileParser.Parse("Work experience\n" + narrative);
        parsed.IsSuccess.Should().BeTrue();
        parsed.Value.Experience.Should().Be(narrative);
    }

    [Theory]
    [InlineData("Điện thoại: PRIVATE_PHONE")]
    [InlineData("Phone: PRIVATE_PHONE")]
    [InlineData("Ngân hàng: PRIVATE_BANK")]
    [InlineData("Email: PRIVATE_EMAIL")]
    [InlineData("Address: PRIVATE_ADDRESS")]
    public void ContactLabelsStillExcludeTheirPrivateSection(string contact)
    {
        var parsed = MentorCvProfileParser.Parse("Work experience\nMarketing\n" + contact + "\nPRIVATE_VALUE\nTechnical skills\nReact");
        parsed.IsSuccess.Should().BeTrue();
        parsed.Value.Experience.Should().Be("Marketing");
        parsed.Value.Bio.Should().Be("React");
        (parsed.Value.Bio + parsed.Value.Experience).Should().NotContain("PRIVATE_");
    }

    [Fact]
    public async Task DocxReaderPreservesVietnameseRunsAndTableParagraphs()
    {
        var reader = new MentorCvTextReader(Substitute.For<IDocumentPreviewConverter>());
        var result = await reader.ReadAsync(Docx(EmployeeForm), ".docx", default);
        result.IsSuccess.Should().BeTrue();
        result.Value.Should().Contain("QUÁ TRÌNH ĐÀO TẠO").And.Contain("Giám đốc Marketing");
        MentorCvProfileParser.Parse(result.Value).Value.Bio.Should().Contain("Tài chính");
    }

    [Fact]
    public async Task DocxReaderWritesEachMultiCellTableRowAsOneLineAndKeepsEmptyCells()
    {
        var reader = new MentorCvTextReader(Substitute.For<IDocumentPreviewConverter>());
        var bytes = DocxBlocks(
            Para("IV. KINH NGHIỆM LÀM VIỆC"),
            Table(
                Row(Lines("Thời gian", "(Từ tháng/năm", "đến tháng/năm)"), Cell("Tên công ty"), Cell("Chức danh"), Cell("Mô tả")),
                Row(Cell("12/2023-nay"), Cell("DX Tech"), Cell("Giám Đốc"), Cell("Phụ trách kinh doanh & marketing")),
                Row(Cell(), Cell("GMAT"), Cell("680"), Cell("2016")),
                Row(Cell("Tiếng Anh"), Cell("TOEFL iBT"), Cell("106"), Cell("2016"), Cell(), Cell(), Cell(), Cell()),
                Row(Cell("2014"), Cell("Tiếng Ý | B1"), Cell("Đạt")),
                Row(Cell("Trình độ", span: 3), Cell("x")),
                Row(Cell("* Tên chuyên đề: Giám sát hạ tầng", span: 4), Cell(), Cell()),
                Row(Lines("Dòng một", "Dòng hai"), Cell(), Cell()),
                Row(Cell(), Cell("  "), Cell())),
            Para("Ghi chú sau bảng"));

        var result = await reader.ReadAsync(bytes, ".docx", default);

        result.IsSuccess.Should().BeTrue();
        result.Value.Split('\n').Select(line => line.TrimEnd('\r')).Where(line => line.Length > 0).Should().Equal(
            "IV. KINH NGHIỆM LÀM VIỆC",
            "Thời gian (Từ tháng/năm đến tháng/năm) | Tên công ty | Chức danh | Mô tả",
            "12/2023-nay | DX Tech | Giám Đốc | Phụ trách kinh doanh & marketing",
            " | GMAT | 680 | 2016",
            "Tiếng Anh | TOEFL iBT | 106 | 2016",
            "2014 | Tiếng Ý / B1 | Đạt",
            "Trình độ |  |  | x",
            "* Tên chuyên đề: Giám sát hạ tầng",
            "Dòng một",
            "Dòng hai",
            "Ghi chú sau bảng");
    }

    [Fact]
    public async Task DocxReaderRejectsPathologicallyDeepNestingWithoutExhaustingTheStack()
    {
        var reader = new MentorCvTextReader(Substitute.For<IDocumentPreviewConverter>());
        const string ns = "xmlns:w='http://schemas.openxmlformats.org/wordprocessingml/2006/main'";
        var xml = $"<w:document {ns}>" + string.Concat(Enumerable.Repeat("<w:sdt>", 5000)) + "<w:p><w:r><w:t>x</w:t></w:r></w:p>" +
            string.Concat(Enumerable.Repeat("</w:sdt>", 5000)) + "</w:document>";

        (await reader.ReadAsync(ZipXml(xml), ".docx", default)).IsFailure.Should().BeTrue();
    }

    [Fact]
    public async Task TableRowsFromAWordFormSurviveParsingAsOneLineWithEveryCellInItsColumn()
    {
        var reader = new MentorCvTextReader(Substitute.For<IDocumentPreviewConverter>());
        var bytes = DocxBlocks(
            Para("I. THÔNG TIN CÁ NHÂN"),
            Table(Row(Cell("Họ và tên"), Cell("PRIVATE_PERSON_MARKER"))),
            Para("III. QUÁ TRÌNH ĐÀO TẠO"),
            Table(
                Row(Cell("Thời gian"), Cell("Tên trường/cơ sở đào tạo, quốc gia"), Cell("Chuyên ngành đào tạo"), Cell("Loại hình đào tạo"), Cell("Xếp loại/Điểm")),
                Row(Cell("2010-2014"), Cell("Đại học Demo"), Cell("Tài chính"), Cell("Cử nhân"), Cell("Giỏi"))),
            Para("IV. KINH NGHIỆM LÀM VIỆC"),
            Table(
                Row(Cell("Thời gian"), Cell("Tên công ty/đơn vị, lĩnh vực hoạt động"), Cell("Chức danh công việc"), Cell("Mô tả công việc")),
                Row(Cell("12/2023-nay"), Cell("DX Tech"), Cell("Giám đốc Marketing"), Cell("Phụ trách kinh doanh"))),
            Para("V. TRÌNH ĐỘ NGOẠI NGỮ & VI TÍNH"),
            Para("5.1. Ngoại ngữ (Nếu là chứng chỉ IELTS, TOEFL, TOEIC vui lòng cho biết số điểm):"),
            Table(
                Row(Cell("Các ngoại ngữ có thể sử dụng"), Lines("Bằng/", "Chứng chỉ"), Lines("Xếp loại/", "Điểm"), Cell("Ngày cấp"), Cell("Trình độ sử dụng", span: 4)),
                Row(Cell(), Cell(), Cell(), Cell(), Cell("Nghe"), Cell("Nói"), Cell("Đọc"), Cell("Viết")),
                Row(Cell("Tiếng Anh"), Cell("TOEFL iBT"), Cell("106"), Cell("2016"), Cell(), Cell(), Cell(), Cell()),
                Row(Cell(), Cell("GMAT"), Cell("680"), Cell("2016"), Cell(), Cell(), Cell(), Cell())));

        var parsed = MentorCvProfileParser.Parse(await ReadText(reader, bytes));

        parsed.IsSuccess.Should().BeTrue();
        var experience = parsed.Value.Experience!.Split('\n');
        experience.Should().Contain("12/2023-nay | DX Tech | Giám đốc Marketing | Phụ trách kinh doanh");
        var bio = parsed.Value.Bio!.Split('\n');
        bio.Should().Contain("2010-2014 | Đại học Demo | Tài chính | Cử nhân | Giỏi")
            .And.Contain("Tiếng Anh | TOEFL iBT | 106 | 2016")
            .And.Contain("| GMAT | 680 | 2016");
        parsed.Value.Expertise.Should().Contain("Marketing");
        (parsed.Value.Bio + parsed.Value.Experience).Should().NotContain("PRIVATE_");
    }

    [Fact]
    public void TableRowsStillYieldSkillsFromEachCellAndDropRowsThatOnlyHeldContactDetails()
    {
        var parsed = MentorCvProfileParser.Parse("Work experience\n2020-2023 | Demo Co | Marketing director | Led sales\nprivate@example.test | +84 912 345 678");

        parsed.IsSuccess.Should().BeTrue();
        parsed.Value.Experience.Should().Be("2020-2023 | Demo Co | Marketing director | Led sales");
        parsed.Value.Expertise.Should().Contain(["Marketing", "Sales"]);
    }

    [Fact]
    public async Task PdfReaderExtractsRealPdfTextAndRejectsEmptyAndMalformedPdf()
    {
        var reader = new MentorCvTextReader(Substitute.For<IDocumentPreviewConverter>());
        var result = await reader.ReadAsync(Pdf("Education", "Demo University", "Work experience", "Marketing director"), ".pdf", default);
        result.Value.Should().Contain("Demo University");
        MentorCvProfileParser.Parse(result.Value).Value.Experience.Should().Contain("Marketing director");
        (await reader.ReadAsync(Pdf(), ".pdf", default)).Error.Message.Should().Contain("OCR");
        (await reader.ReadAsync("%PDF-not-a-real-pdf"u8.ToArray(), ".pdf", default)).IsFailure.Should().BeTrue();
    }

    [Fact]
    public async Task DocReaderUsesConverterAndReportsUnavailabilitySafely()
    {
        var converter = Substitute.For<IDocumentPreviewConverter>();
        var source = new byte[] { 1, 2, 3 };
        converter.ConvertToPdfAsync(source, ".doc", default).Returns(Result.Success(new DocumentPreviewConversionResult(Pdf("Work experience", "Marketing director"))));
        var reader = new MentorCvTextReader(converter);
        (await reader.ReadAsync(source, ".doc", default)).Value.Should().Contain("Marketing director");
        converter.ConvertToPdfAsync(source, ".doc", default).Returns(Result.Failure<DocumentPreviewConversionResult>(ErrorCodes.WorkspaceFilePreviewUnavailable, "internal details"));
        var unavailable = await reader.ReadAsync(source, ".doc", default);
        unavailable.Error.Code.Should().Be(ErrorCodes.MentorCvExtractionUnavailable);
        unavailable.Error.Message.Should().NotContain("internal details");
    }

    [Fact]
    public async Task DocxReaderRejectsDtdAndOversizedExpandedXmlAndHonorsCancellation()
    {
        var reader = new MentorCvTextReader(Substitute.For<IDocumentPreviewConverter>());
        (await reader.ReadAsync(ZipXml("<!DOCTYPE document [<!ENTITY xxe SYSTEM 'file:///PRIVATE_MARKER'>]><document>&xxe;</document>"), ".docx", default)).IsFailure.Should().BeTrue();
        (await reader.ReadAsync(ZipXml(new string('a', 2 * 1024 * 1024 + 1)), ".docx", default)).IsFailure.Should().BeTrue();
        using var cancelled = new CancellationTokenSource();
        cancelled.Cancel();
        var action = () => reader.ReadAsync(Docx(EmployeeForm), ".docx", cancelled.Token);
        await action.Should().ThrowAsync<OperationCanceledException>();
    }

    [Fact]
    public async Task UploadExtractsSavesDownloadsAndKeepsAdminAndManualFields()
    {
        await using var db = Context();
        var profile = Profile();
        db.MentorProfiles.Add(profile);
        await db.SaveChangesAsync();
        var bytes = Docx(EmployeeForm);
        var storage = Substitute.For<IMentorDocumentStorageService>();
        storage.UploadAsync(Arg.Any<Stream>(), "cv.docx", profile.Id, "cv", default)
            .Returns(Result.Success(("https://storage.example.test/cv", "new-cv")));
        storage.DownloadAsync("https://storage.example.test/cv", default).Returns(Result.Success(bytes));
        var handler = new MentorProfileHandler(db, storage, new MentorCvTextReader(Substitute.For<IDocumentPreviewConverter>()),
            Substitute.For<IMentorRecommendationRanker>());
        using var stream = new MemoryStream(bytes);
        var result = await handler.UploadDocumentAsync(profile.UserId, "cv", stream, "cv.docx", bytes.Length, default);
        result.IsSuccess.Should().BeTrue();
        result.Value.Experience.Should().Contain("Giám đốc Marketing").And.NotContain("PRIVATE");
        result.Value.Bio.Should().Contain("Đại học Demo");
        result.Value.Expertise.Should().Contain(["Manual skill", "Marketing"]).And.NotContain("Finance");
        result.Value.MentorType.Should().Be("Business");
        result.Value.Organization.Should().Be("Manual organization");
        result.Value.Tags.Should().Equal("Manual tag");
        result.Value.TechnologySkills.Should().Equal("Negotiation", "Python");
        db.ChangeTracker.Clear();
        var saved = await db.MentorProfiles.SingleAsync();
        saved.Experience.Should().Be(result.Value.Experience);
        saved.TechnologySkills.Should().Equal("Negotiation", "Python");
        var download = await handler.DownloadDocumentAsync(profile.Id, "cv", profile.UserId, SystemRoles.Mentor, default);
        download.Value.Content.Should().Equal(bytes);
        download.Value.ContentType.Should().Contain("wordprocessingml");
        (await handler.DownloadDocumentAsync(profile.Id, "cv", Guid.NewGuid(), SystemRoles.Mentor, default)).Error.Code.Should().Be(ErrorCodes.ClassAccessDenied);
    }

    [Fact]
    public async Task EmptyExpertiseCanBeSavedWhenProfessionalInformationComesFromCv()
    {
        await using var db = Context();
        var profile = Profile();
        profile.Expertise = [];
        db.MentorProfiles.Add(profile);
        await db.SaveChangesAsync();
        var handler = new MentorProfileHandler(db, Substitute.For<IMentorDocumentStorageService>(),
            Substitute.For<IMentorCvTextReader>(), Substitute.For<IMentorRecommendationRanker>());
        var request = new UpdateMentorProfileRequest
        {
            MentorType = "Business",
            Expertise = [],
            Bio = "Professional skills extracted from the CV",
            Experience = "Marketing experience extracted from the CV"
        };

        var result = await handler.UpdateMineAsync(profile.UserId, request, default);

        result.IsSuccess.Should().BeTrue(result.IsFailure ? result.Error.Message : string.Empty);
        result.Value.Expertise.Should().BeEmpty();
        result.Value.Bio.Should().Be("Professional skills extracted from the CV");
        result.Value.Experience.Should().Be("Marketing experience extracted from the CV");
    }

    [Theory]
    [InlineData("Business", "Rust services and cybersecurity", "Cybersecurity")]
    [InlineData("IT", "Marketing, sales and negotiation", "Marketing")]
    public async Task ProfessionalSkillsUploadKeepsAdminTypeAndManualSkills(string mentorType, string narrative, string expertise)
    {
        await using var db = Context();
        var profile = Profile();
        profile.MentorType = mentorType;
        profile.Experience = "Existing manually reviewed experience";
        db.MentorProfiles.Add(profile);
        await db.SaveChangesAsync();
        var bytes = Docx($"VI. KỸ NĂNG\n{narrative}\nVII. THÔNG TIN NGƯỜI THÂN\nPRIVATE_FAMILY_MARKER");
        var storage = Substitute.For<IMentorDocumentStorageService>();
        storage.UploadAsync(Arg.Any<Stream>(), "skills.docx", profile.Id, "cv", default)
            .Returns(Result.Success(("https://storage.example.test/skills", "skills-cv")));
        var handler = new MentorProfileHandler(db, storage, new MentorCvTextReader(Substitute.For<IDocumentPreviewConverter>()),
            Substitute.For<IMentorRecommendationRanker>());
        using var stream = new MemoryStream(bytes);

        var result = await handler.UploadDocumentAsync(profile.UserId, "cv", stream, "skills.docx", bytes.Length, default);

        result.IsSuccess.Should().BeTrue();
        result.Value.Bio.Should().Be(narrative);
        result.Value.MentorType.Should().Be(mentorType);
        result.Value.TechnologySkills.Should().Contain(["Negotiation", "Python"]);
        if (mentorType == "Business") result.Value.TechnologySkills.Should().Contain("Rust");
        result.Value.Expertise.Should().Contain(["Manual skill", expertise]);
        result.Value.Experience.Should().Be("Existing manually reviewed experience");
        result.Value.Organization.Should().Be("Manual organization");
        result.Value.Tags.Should().Equal("Manual tag");
        db.ChangeTracker.Clear();
        var saved = await db.MentorProfiles.SingleAsync();
        saved.Bio.Should().Be(narrative);
        saved.MentorType.Should().Be(mentorType);
        saved.TechnologySkills.Should().Contain(["Negotiation", "Python"]);
        if (mentorType == "Business") saved.TechnologySkills.Should().Contain("Rust");
    }

    [Theory]
    [InlineData("cv.docx", true)]
    [InlineData("cv.pdf", false)]
    [InlineData("cv.exe", false)]
    public async Task FailedExtractionDoesNotUploadOrReplaceExistingCv(string name, bool noProfessionalSections)
    {
        await using var db = Context();
        var profile = Profile();
        profile.CvFileName = "previous.pdf";
        profile.Experience = "Previous experience";
        db.MentorProfiles.Add(profile);
        await db.SaveChangesAsync();
        var storage = Substitute.For<IMentorDocumentStorageService>();
        var handler = new MentorProfileHandler(db, storage, new MentorCvTextReader(Substitute.For<IDocumentPreviewConverter>()),
            Substitute.For<IMentorRecommendationRanker>());
        var bytes = noProfessionalSections ? Docx("Personal information\nPRIVATE_MARKER") : Encoding.UTF8.GetBytes("invalid document");
        using var stream = new MemoryStream(bytes);
        (await handler.UploadDocumentAsync(profile.UserId, "cv", stream, name, bytes.Length, default)).IsFailure.Should().BeTrue();
        await storage.DidNotReceiveWithAnyArgs().UploadAsync(default!, default!, default, default!, default);
        db.ChangeTracker.Clear();
        var unchanged = await db.MentorProfiles.SingleAsync();
        unchanged.CvFileName.Should().Be("previous.pdf");
        unchanged.Experience.Should().Be("Previous experience");
        unchanged.TechnologySkills.Should().Equal("Negotiation", "Python");
    }

    private static AppDbContext Context() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private static MentorProfile Profile() => new()
    {
        User = new User { Email = "cv-test@example.test", FullName = "Synthetic mentor" },
        Expertise = ["Manual skill"], TechnologySkills = ["Negotiation", "Python"],
        Tags = ["Manual tag"], Organization = "Manual organization"
    };

    private static byte[] Docx(string text)
    {
        XNamespace word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
        var paragraphs = text.Split('\n').Select(line => new XElement(word + "tr", new XElement(word + "tc",
            new XElement(word + "p", new XElement(word + "r", new XElement(word + "t", line[..(line.Length / 2)])),
                new XElement(word + "r", new XElement(word + "t", line[(line.Length / 2)..]))))));
        return ZipXml(new XDocument(new XElement(word + "document", new XElement(word + "body", new XElement(word + "tbl", paragraphs)))).ToString());
    }

    private static readonly XNamespace W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

    private static async Task<string> ReadText(MentorCvTextReader reader, byte[] bytes)
    {
        var result = await reader.ReadAsync(bytes, ".docx", default);
        result.IsSuccess.Should().BeTrue();
        return result.Value;
    }

    private static XElement Para(string text) => new(W + "p", new XElement(W + "r", new XElement(W + "t", text)));

    private static XElement Cell(string text = "", int span = 1) => Lines(span, text);

    // One paragraph per entry, so a cell can hold the several lines Word produces for a wrapped header.
    private static XElement Lines(params string[] paragraphs) => Lines(1, paragraphs);

    private static XElement Lines(int span, params string[] paragraphs) => new(W + "tc",
        new XElement(W + "tcPr", span > 1 ? new XElement(W + "gridSpan", new XAttribute(W + "val", span)) : null),
        paragraphs.Where(text => text.Length > 0).Select(Para).DefaultIfEmpty(new XElement(W + "p")));

    private static XElement Row(params XElement[] cells) => new(W + "tr", cells);
    private static XElement Table(params XElement[] rows) => new(W + "tbl", rows);

    private static byte[] DocxBlocks(params XElement[] blocks) =>
        ZipXml(new XDocument(new XElement(W + "document", new XElement(W + "body", blocks))).ToString());

    private static byte[] ZipXml(string xml)
    {
        using var memory = new MemoryStream();
        using (var archive = new ZipArchive(memory, ZipArchiveMode.Create, leaveOpen: true))
        using (var writer = new StreamWriter(archive.CreateEntry("word/document.xml").Open(), new UTF8Encoding(false)))
            writer.Write(xml);
        return memory.ToArray();
    }

    private static byte[] Pdf(params string[] lines)
    {
        var builder = new PdfDocumentBuilder();
        var page = builder.AddPage(600, 800);
        var font = builder.AddStandard14Font(Standard14Font.Helvetica);
        for (var index = 0; index < lines.Length; index++)
            page.AddText(lines[index], 12, new PdfPoint(30, 750 - 20 * index), font);
        return builder.Build();
    }
}
