using EHub.Application.Common.Interfaces.Services;
using EHub.Application.Features.Mentoring;
using EHub.Contracts.Mentoring;
using EHub.Domain.Entities;
using EHub.Domain.Enums;
using EHub.Infrastructure.Persistence;
using EHub.Shared.Constants;
using EHub.Shared.Errors;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using NSubstitute;

namespace EHub.ApplicationTests.Features.Mentoring;

public sealed class MentoringSessionListTests
{
    private static readonly DateTime Now = new(2026, 12, 11, 8, 0, 0, DateTimeKind.Utc);

    private sealed record Fixture(MentoringSessionHandler Handler, Team Team, User Mentor, User Student, User Lecturer);

    private static async Task<Fixture> SeedAsync(params (string Title, int StartOffsetHours, MentoringSessionStatus Status)[] sessions)
    {
        var context = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var mentor = new User { FullName = "Mentor", Email = "mentor@example.test" };
        var studentUser = new User { FullName = "Student", Email = "student@example.test" };
        var lecturer = new User { FullName = "Lecturer", Email = "lecturer@example.test" };
        var team = new Team { TeamName = "Alpha", TeamCode = "T1", Status = TeamStatus.Active,
            Class = new Class { ClassCode = "EXE101-1", Semester = new Semester { Code = "FA26", Name = "Fall 2026", Year = 2026 },
                Course = new Course { Code = "EXE101", Name = "Startup" }, Status = ClassStatus.Active, PrimaryLecturerId = lecturer.Id } };
        var assignment = new MentorAssignment { Team = team, MentorProfile = new MentorProfile { User = mentor, UserId = mentor.Id },
            AssignedById = lecturer.Id, Status = MentorAssignmentStatus.Active };
        var student = new Student { User = studentUser, UserId = studentUser.Id, FullName = "Student" };
        context.Users.AddRange(lecturer, studentUser);
        context.Students.Add(student);
        context.MentorAssignments.Add(assignment);
        context.ClassStudents.Add(new ClassStudent { Class = team.Class, Student = student,
            SemesterId = team.Class.SemesterId, CourseId = team.Class.CourseId });
        context.TeamMembers.Add(new TeamMember { Team = team, ClassId = team.ClassId, StudentId = student.Id });
        foreach (var (title, offset, status) in sessions)
            context.MentoringSessions.Add(new MentoringSession { MentorAssignment = assignment, Title = title, Status = status,
                StartAt = new DateTimeOffset(Now).AddHours(offset), EndAt = new DateTimeOffset(Now).AddHours(offset + 1) });
        await context.SaveChangesAsync();
        var clock = Substitute.For<IDateTimeProvider>();
        clock.UtcNow.Returns(Now);
        return new Fixture(new MentoringSessionHandler(context, clock), team, mentor, studentUser, lecturer);
    }

    private static readonly (string, int, MentoringSessionStatus)[] Mixed =
    [
        ("done-old", -72, MentoringSessionStatus.Completed),
        ("cancelled", -48, MentoringSessionStatus.Cancelled),
        ("ended-not-completed", -5, MentoringSessionStatus.Scheduled),
        ("ongoing", -0, MentoringSessionStatus.Scheduled),
        ("next", 24, MentoringSessionStatus.Scheduled),
        ("later", 48, MentoringSessionStatus.Scheduled),
    ];

    [Fact]
    public async Task UpcomingAndHistoryScopesSplitSessionsAndOrderThem()
    {
        var fixture = await SeedAsync(Mixed);

        var upcoming = await fixture.Handler.ListAsync(new ListMentoringSessionsRequest { Scope = "upcoming" }, fixture.Mentor.Id, SystemRoles.Mentor, default);
        var history = await fixture.Handler.ListAsync(new ListMentoringSessionsRequest { Scope = "history" }, fixture.Mentor.Id, SystemRoles.Mentor, default);
        var all = await fixture.Handler.ListAsync(new ListMentoringSessionsRequest(), fixture.Mentor.Id, SystemRoles.Mentor, default);

        upcoming.Value.Items.Select(item => item.Title).Should().Equal("ongoing", "next", "later");
        history.Value.Items.Select(item => item.Title).Should().Equal("ended-not-completed", "cancelled", "done-old");
        upcoming.Value.TotalItems.Should().Be(3);
        history.Value.TotalItems.Should().Be(3);
        all.Value.TotalItems.Should().Be(6);
    }

    [Fact]
    public async Task PagesAreStableAndReportTotals()
    {
        var fixture = await SeedAsync(Enumerable.Range(1, 5).Select(index => ($"s{index}", -index * 24, MentoringSessionStatus.Completed)).ToArray());
        var request = (int page) => new ListMentoringSessionsRequest { Scope = "history", PageIndex = page, PageSize = 2 };

        var first = (await fixture.Handler.ListAsync(request(1), fixture.Lecturer.Id, SystemRoles.Lecturer, default)).Value;
        var second = (await fixture.Handler.ListAsync(request(2), fixture.Lecturer.Id, SystemRoles.Lecturer, default)).Value;
        var last = (await fixture.Handler.ListAsync(request(3), fixture.Lecturer.Id, SystemRoles.Lecturer, default)).Value;
        var beyond = (await fixture.Handler.ListAsync(request(4), fixture.Lecturer.Id, SystemRoles.Lecturer, default)).Value;

        first.Items.Select(item => item.Title).Should().Equal("s1", "s2");
        second.Items.Select(item => item.Title).Should().Equal("s3", "s4");
        last.Items.Select(item => item.Title).Should().Equal("s5");
        beyond.Items.Should().BeEmpty();
        new[] { first.TotalItems, second.TotalItems, last.TotalItems, beyond.TotalItems }.Should().AllBeEquivalentTo(5);
        first.TotalPages.Should().Be(3);
        first.PageSize.Should().Be(2);
    }

    [Fact]
    public async Task ListIsLimitedToTheCallersOwnTeamsAndFilteredByTeam()
    {
        var fixture = await SeedAsync(Mixed);

        async Task<int> CountFor(Guid userId, string role, Guid? teamId = null) =>
            (await fixture.Handler.ListAsync(new ListMentoringSessionsRequest { TeamId = teamId }, userId, role, default)).Value.TotalItems;

        (await CountFor(fixture.Student.Id, SystemRoles.Student)).Should().Be(6);
        (await CountFor(fixture.Lecturer.Id, SystemRoles.Lecturer)).Should().Be(6);
        (await CountFor(Guid.NewGuid(), SystemRoles.Student)).Should().Be(0, "a student outside the team sees nothing");
        (await CountFor(Guid.NewGuid(), SystemRoles.Mentor)).Should().Be(0, "another mentor sees nothing");
        (await CountFor(Guid.NewGuid(), SystemRoles.Lecturer)).Should().Be(0, "a lecturer of another class sees nothing");
        (await CountFor(Guid.NewGuid(), string.Empty)).Should().Be(0, "a caller without a known role sees nothing");
        (await CountFor(fixture.Mentor.Id, SystemRoles.Mentor, Guid.NewGuid())).Should().Be(0);
        (await CountFor(fixture.Mentor.Id, SystemRoles.Mentor, fixture.Team.Id)).Should().Be(6);
    }

    [Theory]
    [InlineData("weekly", 1, 20)]
    [InlineData("history", 0, 20)]
    [InlineData("history", 1, 0)]
    [InlineData("history", 1, 51)]
    public async Task InvalidScopeOrPagingIsRejected(string scope, int pageIndex, int pageSize)
    {
        var fixture = await SeedAsync(Mixed);

        var result = await fixture.Handler.ListAsync(new ListMentoringSessionsRequest { Scope = scope, PageIndex = pageIndex, PageSize = pageSize },
            fixture.Mentor.Id, SystemRoles.Mentor, default);

        result.IsFailure.Should().BeTrue();
        result.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
    }
}
