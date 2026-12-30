using EHub.Application.Common.Interfaces.Services;
using EHub.Application.Features.Mentoring;
using EHub.Contracts.Mentoring;
using EHub.Domain.Entities;
using EHub.Domain.Enums;
using EHub.Infrastructure.BackgroundJobs;
using EHub.Infrastructure.Persistence;
using EHub.Shared.Constants;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;

namespace EHub.ApplicationTests.Features.Mentoring;

public sealed class MentoringSessionNotificationTests
{
    private sealed record Fixture(AppDbContext Context, MentoringSessionHandler Handler, IDateTimeProvider Clock,
        Team Team, User Mentor, User Student, User Lecturer, IProjectDirectionRealtimePublisher Realtime);

    private static async Task<Fixture> SeedAsync()
    {
        var context = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var mentor = new User { FullName = "Mentor", Email = "mentor@example.test" };
        var studentUser = new User { FullName = "Student", Email = "student@example.test" };
        var lecturer = new User { FullName = "Lecturer", Email = "lecturer@example.test" };
        var profile = new MentorProfile { User = mentor, UserId = mentor.Id };
        var team = new Team { TeamName = "Alpha", TeamCode = "T1", Status = TeamStatus.Active,
            Class = new Class { ClassCode = "EXE101-1", Semester = new Semester { Code = "FA26", Name = "Fall 2026", Year = 2026 },
                Course = new Course { Code = "EXE101", Name = "Startup" }, Status = ClassStatus.Active,
                PrimaryLecturerId = lecturer.Id } };
        var student = new Student { User = studentUser, UserId = studentUser.Id, FullName = "Student" };
        context.Users.AddRange(lecturer, studentUser);
        context.Students.Add(student);
        context.MentorAssignments.Add(new MentorAssignment { Team = team, MentorProfile = profile, MentorProfileId = profile.Id,
            AssignedById = lecturer.Id, Status = MentorAssignmentStatus.Active });
        context.ClassStudents.Add(new ClassStudent { Class = team.Class, Student = student,
            SemesterId = team.Class.SemesterId, CourseId = team.Class.CourseId });
        context.TeamMembers.Add(new TeamMember { Team = team, ClassId = team.ClassId, StudentId = student.Id });
        await context.SaveChangesAsync();
        var clock = Substitute.For<IDateTimeProvider>();
        clock.UtcNow.Returns(DateTime.UtcNow);
        return new Fixture(context, new MentoringSessionHandler(context, clock), clock, team, mentor, studentUser, lecturer,
            Substitute.For<IProjectDirectionRealtimePublisher>());
    }

    private static NotificationOutboxEventDispatcher Dispatcher(Fixture fixture) => new(fixture.Context,
        Substitute.For<IClassChatMembershipSynchronizer>(), fixture.Realtime, Substitute.For<IClassRealtimePublisher>(),
        Substitute.For<IEmailService>(), NullLogger<NotificationOutboxEventDispatcher>.Instance);

    private static SaveMentoringSessionRequest Request(Team team, string title, DateTimeOffset start) =>
        new() { TeamId = team.Id, Title = title, StartAt = start, EndAt = start.AddHours(1) };

    private static async Task<Notification[]> DispatchAllAsync(Fixture fixture)
    {
        var dispatcher = Dispatcher(fixture);
        foreach (var message in await fixture.Context.OutboxMessages.AsNoTracking()
                     .Where(item => item.Type == MentoringSessionEvents.Changed).ToArrayAsync())
            await dispatcher.DispatchAsync(message);
        return await fixture.Context.Notifications.AsNoTracking().ToArrayAsync();
    }

    [Fact]
    public async Task EveryChangeQueuesOneOutboxEventSavedWithTheSession()
    {
        var fixture = await SeedAsync();
        var start = DateTimeOffset.UtcNow.AddDays(1);

        var created = await fixture.Handler.CreateAsync(Request(fixture.Team, "Discovery", start), fixture.Mentor.Id, SystemRoles.Mentor, default);
        var updated = await fixture.Handler.UpdateAsync(created.Value.Id, Request(fixture.Team, "Discovery v2", start.AddHours(3)),
            fixture.Mentor.Id, SystemRoles.Mentor, default);
        var cancelled = await fixture.Handler.CancelAsync(created.Value.Id, fixture.Mentor.Id, SystemRoles.Mentor, default);
        var second = await fixture.Handler.CreateAsync(Request(fixture.Team, "Pitch", start.AddDays(1)), fixture.Mentor.Id, SystemRoles.Mentor, default);
        fixture.Clock.UtcNow.Returns(DateTime.UtcNow.AddDays(5));
        var completed = await fixture.Handler.CompleteAsync(second.Value.Id, new SaveMentoringNotesRequest { Notes = "Done" },
            fixture.Mentor.Id, SystemRoles.Mentor, default);

        new[] { created.IsSuccess, updated.IsSuccess, cancelled.IsSuccess, second.IsSuccess, completed.IsSuccess }
            .Should().AllBeEquivalentTo(true);
        var actions = (await fixture.Context.OutboxMessages.Where(item => item.Type == MentoringSessionEvents.Changed)
            .OrderBy(item => item.OccurredAtUtc).ToListAsync()).Select(item => item.PayloadJson).ToArray();
        actions.Should().HaveCount(5);
        actions.Should().Contain(json => json.Contains("\"action\":\"Scheduled\""));
        actions.Should().Contain(json => json.Contains("\"action\":\"Updated\""));
        actions.Should().Contain(json => json.Contains("\"action\":\"Cancelled\""));
        actions.Should().Contain(json => json.Contains("\"action\":\"Completed\""));
    }

    [Fact]
    public async Task FailedChangeDoesNotQueueAnEvent()
    {
        var fixture = await SeedAsync();

        var invalid = await fixture.Handler.CreateAsync(Request(fixture.Team, "", DateTimeOffset.UtcNow.AddDays(1)),
            fixture.Mentor.Id, SystemRoles.Mentor, default);
        var denied = await fixture.Handler.CreateAsync(Request(fixture.Team, "Discovery", DateTimeOffset.UtcNow.AddDays(1)),
            Guid.NewGuid(), SystemRoles.Mentor, default);

        invalid.IsFailure.Should().BeTrue();
        denied.IsFailure.Should().BeTrue();
        (await fixture.Context.OutboxMessages.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task TeamStudentsAndMentorAreNotifiedExceptTheUserWhoMadeTheChange()
    {
        var fixture = await SeedAsync();
        var start = DateTimeOffset.UtcNow.AddDays(1);

        // The mentor schedules: only the student is told.
        var created = await fixture.Handler.CreateAsync(Request(fixture.Team, "Discovery", start), fixture.Mentor.Id, SystemRoles.Mentor, default);
        var byMentor = await DispatchAllAsync(fixture);
        byMentor.Should().ContainSingle().Which.RecipientUserId.Should().Be(fixture.Student.Id);
        byMentor.Single().Title.Should().Be("Mentoring session scheduled");
        byMentor.Single().Link.Should().Be("/sessions");
        await fixture.Realtime.Received(1).PublishNotificationReadyAsync(
            Arg.Is<IReadOnlyCollection<Guid>>(ids => ids.Count == 1 && ids.Contains(fixture.Student.Id)),
            fixture.Team.ClassId, fixture.Team.Id, Arg.Any<CancellationToken>());

        // The lecturer cancels: both the student and the mentor are told.
        fixture.Context.Notifications.RemoveRange(fixture.Context.Notifications);
        fixture.Context.OutboxMessages.RemoveRange(fixture.Context.OutboxMessages);
        await fixture.Context.SaveChangesAsync();
        var cancelled = await fixture.Handler.CancelAsync(created.Value.Id, fixture.Lecturer.Id, SystemRoles.Lecturer, default);
        var byLecturer = await DispatchAllAsync(fixture);

        cancelled.IsSuccess.Should().BeTrue();
        byLecturer.Select(item => item.RecipientUserId).Should().BeEquivalentTo([fixture.Student.Id, fixture.Mentor.Id]);
        byLecturer.Should().OnlyContain(item => item.Title == "Mentoring session cancelled");
    }

    [Fact]
    public async Task ReplayingTheSameEventDoesNotDuplicateNotifications()
    {
        var fixture = await SeedAsync();
        await fixture.Handler.CreateAsync(Request(fixture.Team, "Discovery", DateTimeOffset.UtcNow.AddDays(1)),
            fixture.Lecturer.Id, SystemRoles.Lecturer, default);

        await DispatchAllAsync(fixture);
        var replayed = await DispatchAllAsync(fixture);

        replayed.Should().HaveCount(2);
        replayed.Select(item => item.RecipientUserId).Should().BeEquivalentTo([fixture.Student.Id, fixture.Mentor.Id]);
    }

    [Fact]
    public async Task InactiveTeamMembersAreNotNotified()
    {
        var fixture = await SeedAsync();
        var member = await fixture.Context.TeamMembers.SingleAsync();
        member.CountsTowardActiveTeam = false;
        await fixture.Context.SaveChangesAsync();
        await fixture.Handler.CreateAsync(Request(fixture.Team, "Discovery", DateTimeOffset.UtcNow.AddDays(1)),
            fixture.Lecturer.Id, SystemRoles.Lecturer, default);

        var notifications = await DispatchAllAsync(fixture);

        notifications.Should().ContainSingle().Which.RecipientUserId.Should().Be(fixture.Mentor.Id);
    }
}
