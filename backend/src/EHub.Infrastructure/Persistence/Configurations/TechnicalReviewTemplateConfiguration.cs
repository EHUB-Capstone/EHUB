using EHub.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace EHub.Infrastructure.Persistence.Configurations;

public sealed class TechnicalReviewTemplateConfiguration : IEntityTypeConfiguration<TechnicalReviewTemplate>
{
    public void Configure(EntityTypeBuilder<TechnicalReviewTemplate> builder)
    {
        builder.ToTable("technical_review_templates", table => table.HasCheckConstraint("ck_technical_review_template_singleton", "id = 1"));
        builder.HasKey(item => item.Id);
        builder.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever();
        builder.Property(item => item.CriteriaJson).HasColumnName("criteria_json").HasColumnType("jsonb").IsRequired();
        builder.Property(item => item.Version).HasColumnName("xmin").IsRowVersion();
    }
}
