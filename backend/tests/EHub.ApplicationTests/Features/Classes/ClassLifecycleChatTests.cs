using EHub.Application.Common.Interfaces.Persistence;
using EHub.Application.Features.Classes.ClassLifecycle;
using EHub.ApplicationTests.Features.Chat;
using EHub.Contracts.Classes;
using EHub.Domain.Entities;
using EHub.Domain.Enums;
using EHub.Infrastructure.Persistence;
using EHub.Shared.Constants;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;

namespace EHub.ApplicationTests.Features.Classes;

/// <summary>Archiving and restoring a class must keep its chat groups' read-only flag in step with the class status.</summary>
public sealed class ClassLifecycleChatTests
{
    private static ClassLifecycleCommandHandler NewHandler(AppDbContext db)
    {
        var unitOfWork = Substitute.For<IUnitOfWork>();
        unitOfWork
            .ExecuteInSerializableTransactionAsync(Arg.Any<Func<CancellationToken, Task<EHub.Shared.Results.Result<ClassLifecycleResponse>>>>(), Arg.Any<CancellationToken>())
            .Returns(call => call.Arg<Func<CancellationToken, Task<EHub.Shared.Results.Result<ClassLifecycleResponse>>>>()(CancellationToken.None));
        return new ClassLifecycleCommandHandler(db, unitOfWork, NullLogger<ClassLifecycleCommandHandler>.Instance);
    }

    private static async Task<(Class Class, ChatGroup ClassGroup, ChatGroup TeamGroup)> SeedAsync(
        AppDbContext db, ClassStatus status, ClassStatus? statusBeforeArchive, bool readOnly)
    {
        var course = new Course { Code = "EXE101", Name = "Course", Status = CourseStatus.Active };
        var semester = new Semester { Code = "FA26", Name = "Fall", Year = 2026, Status = SemesterStatus.Active };
        db.Courses.Add(course);
        db.Semesters.Add(semester);
        await db.SaveChangesAsync();

        var item = new Class
        {
            ClassCode = "EXE101_1",
            CourseId = course.Id,
            SemesterId = semester.Id,
            Status = status,
            StatusBeforeArchive = statusBeforeArchive
        };
        db.Classes.Add(item);
        await db.SaveChangesAsync();

        var classGroup = await ChatTestData.AddGroupAsync(db, item, "EXE101_1 - Class", readOnly: readOnly);
        var teamGroup = await ChatTestData.AddGroupAsync(db, item, "Team", readOnly: readOnly);
        return (item, classGroup, teamGroup);
    }

    private static ChangeClassLifecycleRequest Request(Class item) =>
        new() { RowVersion = item.Version.ToString(), Reason = "Testing the lifecycle" };

    [Fact]
    public async Task Archive_MakesEveryChatGroupOfTheClassReadOnly()
    {
        await using var db = ChatTestData.NewContext();
        var (item, classGroup, teamGroup) = await SeedAsync(db, ClassStatus.Active, null, readOnly: false);

        var result = await NewHandler(db).ArchiveAsync(item.Id, Request(item), Guid.NewGuid(), SystemRoles.Admin);

        Assert.True(result.IsSuccess, result.IsFailure ? result.Error.Message : null);
        Assert.True((await db.ChatGroups.AsNoTracking().SingleAsync(g => g.Id == classGroup.Id)).IsReadOnly);
        Assert.True((await db.ChatGroups.AsNoTracking().SingleAsync(g => g.Id == teamGroup.Id)).IsReadOnly);
    }

    [Fact]
    public async Task Restore_ToAnOperationalStatus_MakesChatWritableAgain()
    {
        await using var db = ChatTestData.NewContext();
        var (item, classGroup, teamGroup) = await SeedAsync(db, ClassStatus.Archived, ClassStatus.Draft, readOnly: true);

        var result = await NewHandler(db).RestoreAsync(item.Id, Request(item), Guid.NewGuid(), SystemRoles.Admin);

        Assert.True(result.IsSuccess, result.IsFailure ? result.Error.Message : null);
        Assert.False((await db.ChatGroups.AsNoTracking().SingleAsync(g => g.Id == classGroup.Id)).IsReadOnly);
        Assert.False((await db.ChatGroups.AsNoTracking().SingleAsync(g => g.Id == teamGroup.Id)).IsReadOnly);
    }

    [Fact]
    public async Task Restore_BackToCompleted_KeepsChatReadOnly()
    {
        await using var db = ChatTestData.NewContext();
        var (item, classGroup, _) = await SeedAsync(db, ClassStatus.Archived, ClassStatus.Completed, readOnly: true);

        var result = await NewHandler(db).RestoreAsync(item.Id, Request(item), Guid.NewGuid(), SystemRoles.Admin);

        Assert.True(result.IsSuccess, result.IsFailure ? result.Error.Message : null);
        Assert.True((await db.ChatGroups.AsNoTracking().SingleAsync(g => g.Id == classGroup.Id)).IsReadOnly);
    }
}
